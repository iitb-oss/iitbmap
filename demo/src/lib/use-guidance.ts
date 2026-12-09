import * as React from "react";
import type { Route, RouteStep } from "../../../src/index";
import { haversineMeters } from "../../../src/geo";
import { guidanceCue, nextTurn, routeIntro, routeProgress, type Cue, type Turn } from "./guidance";
import { formatRouteInfo } from "./places";
import { speak, useHeading, useWakeLock } from "./walking";

// a building's centroid can sit this far inside it
const ARRIVE_M = 30;
// this far back from the farthest point reached is walking the wrong way
const WRONG_WAY_M = 30;
/** How long the first words wait for the compass; a phone held flat or in a pocket never gives one. */
const COMPASS_WAIT_MS = 1000;

export interface GuidanceInput {
  /** the shown route, followed when live */
  route: Route | undefined;
  steps: RouteStep[];
  /** directions from "my location": the compass and the intro wait for this */
  live: boolean;
  at: [number, number] | null;
  /** the fix's accuracy, metres: the wrong-way margin grows with it */
  accuracy: number;
  destination: string;
  profile: Parameters<typeof formatRouteInfo>[1];
  /** bumped by each reroute, so the next words start "Off the route" */
  reroutes: number;
  /** speak in the phone's voice */
  voice: boolean;
}

export interface Guidance {
  progress: { off: number; along: number } | null;
  turn: Turn | null;
  arrived: boolean;
  /** "You've arrived at Hostel 13, 60 m off the road" */
  arrivedText: string;
  /** the latest announcement; n changes with each, so the same words twice are read twice */
  cue: (Cue & { n: number }) | null;
}

/** Live turn-by-turn; each cue key is said once per route, so GPS or compass wobble repeats nothing. */
export function useGuidance({ route, steps, live, at, accuracy, destination, profile, reroutes, voice }: GuidanceInput): Guidance {
  const progress = live && at && route ? routeProgress(route, at) : null;
  const turn = progress ? nextTurn(steps, progress.along) : null;
  // arrival is the end of the road; the back of a large building is near its centre too
  const lastLeg = route ? haversineMeters(route.coordinates.at(-2)!, route.coordinates.at(-1)!) : 0;
  // once arrived, a fix wobbling back over the line doesn't undo it
  const [arrivedFor, setArrivedFor] = React.useState("");
  const arriveM = arrivedFor === destination ? 3 * ARRIVE_M : ARRIVE_M;
  // near the end itself too, so a short road between two far-off doors doesn't arrive at once
  const arrived = !!progress && route!.distanceMeters - lastLeg - progress.along < arriveM && haversineMeters(at!, route!.coordinates.at(-1)!) < lastLeg + arriveM;
  React.useEffect(() => setArrivedFor(arrived ? destination : ""), [arrived, destination]);
  React.useEffect(() => {
    if (arrived) navigator.vibrate?.([100, 50, 100]);
  }, [arrived]);
  // a locked phone stops the page, and the directions with it
  useWakeLock(!!progress && !arrived);

  // the farthest the fix has got along this route; well short of it, the user is walking back
  const furthest = React.useRef<{ route: Route | undefined; along: number }>({ route: undefined, along: 0 });
  if (progress) {
    const f = furthest.current;
    if (f.route !== route) furthest.current = { route, along: progress.along };
    else f.along = Math.max(f.along, progress.along);
  }
  const wrongWay = !!progress && !arrived && furthest.current.along - progress.along > WRONG_WAY_M + accuracy;

  // the intro goes with the first words for a route; a reroute starts from elsewhere, so it gets its own
  const routeKey = route ? `${profile} ${route.distanceMeters} ${route.coordinates[0].join()} ${route.coordinates.at(-1)!.join()}` : "";
  const introSaid = React.useRef("");
  const needsIntro = !!route && live && introSaid.current !== routeKey;
  // only the intro uses the compass, so it listens until then
  const heading = useHeading(needsIntro);
  // the first fix beats the first compass reading; wait up to COMPASS_WAIT_MS for a heading
  const [waitedFor, setWaitedFor] = React.useState("");
  React.useEffect(() => {
    if (!needsIntro) return;
    const timer = setTimeout(() => setWaitedFor(routeKey), COMPASS_WAIT_MS);
    return () => clearTimeout(timer);
  }, [needsIntro, routeKey]);
  const holdForCompass = needsIntro && heading === null && waitedFor !== routeKey;
  const intro = needsIntro && progress ? `${formatRouteInfo(route!, profile)} to ${destination}. ${routeIntro(route!, steps, heading)}` : undefined;
  const arrivedText = steps.length ? steps[steps.length - 1].text.replace(/^Arrive/, "You've arrived") : "";

  const nextCue = progress && !holdForCompass ? guidanceCue(turn, { arrivedText: arrived ? arrivedText : undefined, wrongWay, intro }) : null;
  const [cue, setCue] = React.useState<(Cue & { n: number }) | null>(null);
  const seenReroutes = React.useRef(reroutes);
  const said = React.useRef({ route: "", keys: new Set<string>() });
  React.useEffect(() => {
    const rerouted = reroutes !== seenReroutes.current;
    seenReroutes.current = reroutes;
    if (!nextCue) {
      setCue(null);
      if (voice) window.speechSynthesis?.cancel();
      return;
    }
    if (said.current.route !== routeKey) said.current = { route: routeKey, keys: new Set() };
    // ponytail: a second wrong turn before the same corner stays silent; a seen-at time would allow it
    if (said.current.keys.has(nextCue.key)) return;
    said.current.keys.add(nextCue.key);
    const text = rerouted ? `Off the route. New directions: ${nextCue.text}` : nextCue.text;
    setCue((c) => ({ ...nextCue, text, n: (c?.n ?? 0) + 1 }));
    if (intro && nextCue.text.startsWith(intro)) introSaid.current = routeKey;
    if (voice) speak(text);
    if (nextCue.now) navigator.vibrate?.(200);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextCue?.key, reroutes, routeKey]);

  return { progress, turn, arrived, arrivedText, cue };
}
