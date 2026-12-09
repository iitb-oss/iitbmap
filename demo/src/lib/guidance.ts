import type { Route, RouteStep } from "../../../src/index";
import { COMPASS, bearing, haversineMeters } from "../../../src/geo";
import { formatMetres } from "./places";

/** Farther than this from the shown route, live directions search again. */
export const OFF_ROUTE_M = 25;

/** Planar metres around origin: exact enough across the campus. */
export const flatFrom = (origin: [number, number]) => {
  const kx = 111320 * Math.cos((origin[1] * Math.PI) / 180);
  return (p: number[]) => [(p[0] - origin[0]) * kx, (p[1] - origin[1]) * 110540];
};

/** Distance from the origin to segment a-b (planar), how far along it the nearest point is (0..1), and its length. */
function toSegment([ax, ay]: number[], [bx, by]: number[]): { d: number; t: number; len: number } {
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
  const t = len ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / (len * len))) : 0;
  return { d: Math.hypot(ax + t * dx, ay + t * dy), t, len };
}

/** Where a GPS fix sits on a route: metres off it, and metres along it from its start. */
export function routeProgress(route: Route, at: [number, number]): { off: number; along: number } {
  const pts = route.coordinates.map(flatFrom(at));
  // the end legs count as on the route, but only roads place a fix along it
  let roadOff = Infinity, endOff = Infinity, along = 0, total = 0;
  for (let i = 1; i < pts.length; i++) {
    const { d, t, len } = toSegment(pts[i - 1], pts[i]);
    // ponytail: a route passing the same spot twice reports the first pass
    if (i === 1 || i === pts.length - 1) endOff = Math.min(endOff, d);
    else if (d < roadOff) [roadOff, along] = [d, total + t * len];
    total += len;
  }
  // both ends on one road point: there, at the end of the first leg
  if (roadOff === Infinity) [roadOff, along] = [Math.hypot(pts[1][0], pts[1][1]), toSegment(pts[0], pts[1]).len];
  // edge weights follow road curves
  return { off: Math.min(roadOff, endOff), along: total ? (along * route.distanceMeters) / total : 0 };
}

export interface Turn {
  step: RouteStep;
  /** its place in the steps */
  index: number;
  inMeters: number;
  /** The step after, when it follows within 40 m. */
  then?: RouteStep;
}

/** The first step still ahead, with the metres to it; null once only the walk to the door is left. */
export function nextTurn(steps: RouteStep[], along: number): Turn | null {
  let start = 0;
  for (let i = 1; i < steps.length; i++) {
    start += steps[i - 1].distanceMeters;
    if (start > along) return { step: steps[i], index: i, inMeters: start - along, then: steps[i].distanceMeters < 40 ? steps[i + 1] : undefined };
  }
  return null;
}

/** Under this many metres a turn is close: "In 40 m, turn left"; under NOW_M it is now. */
const NEAR_M = 60;
const NOW_M = 15;
const lower = (s: string) => s[0].toLowerCase() + s.slice(1);

/** "In 40 m, turn left", "1.2 km to Hostel 13, 60 m off the road"; under 15 m the turn is now. */
export function turnLine(turn: Turn): string {
  const { text } = turn.step;
  if (turn.inMeters < NOW_M) return `${text} now`;
  const far = formatMetres(turn.inMeters);
  // the last step already carries a distance from the road
  // distance first: a landmark ends the text ("turn left, by the Library")
  return text.startsWith("Arrive") ? `${far} to ${text.replace(/^Arrive(?: at)?,? ?/, "") || "the end"}` : `In ${far}, ${lower(text)}`;
}

/** Per route, "via <street>": its longest named street that some other listed route leaves out, else its longest; "" where routes would share a label. */
export function viaLabels(routes: Route[]): string[] {
  const lengths = routes.map((route) => {
    const byStreet = new Map<string, number>();
    for (let i = 1; i < route.coordinates.length; i++) {
      const street = route.streets[i - 1]; // streets[k] names the stretch from point k
      if (!street || street === "the parking lot") continue; // an unnamed lot tells routes apart no better than no label
      const [a, b] = [route.coordinates[i - 1], route.coordinates[i]];
      byStreet.set(street, (byStreet.get(street) ?? 0) + Math.hypot(...flatFrom(a)(b)));
    }
    return byStreet;
  });
  const labels = lengths.map((byStreet) => {
    // a few metres of a street name nothing
    const streets = [...byStreet].filter(([, metres]) => metres >= 60).sort((a, b) => b[1] - a[1]).map(([street]) => street);
    const street = streets.find((s) => lengths.some((other) => !other.has(s))) ?? streets[0];
    return street ? `via ${street}` : "";
  });
  return labels.map((label) => (labels.filter((l) => l === label).length > 1 ? "" : label));
}

/** Where a bearing lies for someone facing heading: "to your left"; with none, "to the east". */
export function whereIs(bearing: number, heading: number | null): string {
  if (heading === null) return `to the ${COMPASS[Math.round(bearing / 45) % 8]}`;
  const d = ((bearing - heading + 540) % 360) - 180;
  if (Math.abs(d) <= 30) return "straight ahead";
  if (Math.abs(d) >= 150) return "behind you";
  return d > 0 ? "to your right" : "to your left";
}

/** Said once as guidance starts: "The path is 40 m to your left. Head east on Main Road, to your right." */
export function routeIntro(route: Route, steps: RouteStep[], heading: number | null): string {
  const [a, b] = route.coordinates;
  const leg = haversineMeters(a, b);
  const toPath = leg >= NOW_M ? `The path is ${formatMetres(leg)} ${whereIs(bearing(a, b), heading)}. ` : "";
  const first = steps[0]?.bearing;
  const side = first !== undefined && heading !== null ? `, ${whereIs(first, heading)}` : "";
  return `${toPath}${steps[0]?.text ?? ""}${side}.`;
}

/** One announcement: a new key is said, and the text under a key is fixed when it first appears, so a wobbling fix or compass repeats nothing. */
export interface Cue {
  key: string;
  text: string;
  /** a turn to take now: worth a buzz */
  now?: boolean;
}

/** Next words: each turn far ("In 200 m, turn left"), near and now; the first also carries the intro. */
export function guidanceCue(turn: Turn | null, { arrivedText, wrongWay, intro }: { arrivedText?: string; wrongWay?: boolean; intro?: string }): Cue | null {
  if (arrivedText) return { key: "arrived", text: arrivedText };
  if (!turn) return null;
  // keyed by text too: after a reroute, a different turn at the same index is news
  const id = `${turn.index}:${turn.step.text}`;
  if (wrongWay) return { key: `wrong:${id}`, text: "Wrong way. Turn around." };
  const then = turn.then ? `, then ${lower(turn.then.text)}` : "";
  const stage = turn.inMeters < NOW_M ? "now" : turn.inMeters < NEAR_M ? "near" : "far";
  // a far turn says only itself; close ones add a turn right after
  let text = stage === "near" && turn.step.text.startsWith("Arrive") ? `In ${formatMetres(turn.inMeters)}, ${lower(turn.step.text)}` : turnLine(turn);
  if (stage !== "far") text += then;
  if (intro) text = `${intro} ${text}`;
  return { key: `${id}:${stage}`, text, now: stage === "now" };
}

type Ring = number[][];
const ringsOf = (g: GeoJSON.Geometry): Ring[] => (g.type === "Polygon" ? g.coordinates : g.type === "MultiPolygon" ? g.coordinates.flat() : []);

/** Metres from p to the nearest edge of a building's outline. */
function toOutline(p: [number, number], rings: Ring[]): number {
  const flat = flatFrom(p);
  let best = Infinity;
  for (const ring of rings) for (let i = 1; i < ring.length; i++) best = Math.min(best, toSegment(flat(ring[i - 1]), flat(ring[i])).d);
  return best;
}

/** A turn's nearest building, so "Turn left" becomes "Turn left, by Central Library". */
const LANDMARK_M = 30;

/** Adds the nearest named building to each turn; the first step and the arrival are left as they are. */
export function withLandmarks(steps: RouteStep[], buildings: GeoJSON.Feature[]): RouteStep[] {
  const named = buildings.filter((f) => typeof f.properties?.name === "string").map((f) => ({ name: f.properties!.name as string, rings: ringsOf(f.geometry) }));
  return steps.map((step, i) => {
    if (i === 0 || i === steps.length - 1) return step;
    let best: { name: string; d: number } | null = null;
    for (const b of named) {
      const d = toOutline(step.at, b.rings);
      if (d < LANDMARK_M && (!best || d < best.d)) best = { name: b.name, d };
    }
    return best && !step.text.includes(best.name) ? { ...step, text: `${step.text}, by ${best.name}` } : step;
  });
}
