import type { Route, RouteStep } from "../../../src/index";

/** Farther than this from the shown route, live directions search again. */
export const OFF_ROUTE_M = 25;

/** Where a GPS fix sits on a route's roads: metres off them, and metres along the route from its start. */
export function routeProgress(route: Route, at: [number, number]): { off: number; along: number } {
  const c = route.coordinates;
  const kx = 111320 * Math.cos((at[1] * Math.PI) / 180);
  const flat = (p: [number, number]) => [(p[0] - at[0]) * kx, (p[1] - at[1]) * 110540];
  let off = Infinity, along = 0;
  let [ax, ay] = flat(c[0]);
  let [bx, by] = flat(c[1]);
  // the ends follow no road: a fix behind the building is near the last one, and far from arriving
  let total = Math.hypot(bx - ax, by - ay);
  const roads = c.length - 1;
  [ax, ay] = [bx, by];
  // ponytail: a route passing the same spot twice reports the first pass
  for (let i = 2; i < roads; i++) {
    [bx, by] = flat(c[i]);
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    const t = len ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / (len * len))) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < off) {
      off = d;
      along = total + t * len;
    }
    total += len;
    ax = bx;
    ay = by;
  }
  if (off === Infinity) [off, along] = [Math.hypot(ax, ay), total]; // both ends on one road point
  [bx, by] = flat(c[roads]);
  total += Math.hypot(bx - ax, by - ay);
  // edge weights follow road curves
  return { off, along: total ? (along * route.distanceMeters) / total : 0 };
}

export interface Turn {
  step: RouteStep;
  inMeters: number;
  /** The step after, when it follows within 40 m. */
  then?: RouteStep;
}

/** The first step still ahead, with the metres to it; null once only the walk to the door is left. */
export function nextTurn(steps: RouteStep[], along: number): Turn | null {
  let start = 0;
  for (let i = 1; i < steps.length; i++) {
    start += steps[i - 1].distanceMeters;
    if (start > along) return { step: steps[i], inMeters: start - along, then: steps[i].distanceMeters < 40 ? steps[i + 1] : undefined };
  }
  return null;
}

/** "Turn left in 40 m", "1.2 km to Hostel 13, 60 m off the road"; under 15 m the turn is now. */
export function turnLine(turn: Turn): string {
  const { text } = turn.step;
  if (turn.inMeters < 15) return `${text} now`;
  const m = Math.round(turn.inMeters / 10) * 10;
  const far = m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`;
  // the last step already carries a distance from the road
  return text.startsWith("Arrive") ? `${far} to ${text.replace(/^Arrive(?: at)?,? ?/, "") || "the end"}` : `${text} in ${far}`;
}

/** Per route, "via <street>": its longest named street that some other listed route leaves out, else its longest; "" where routes would share a label. */
export function viaLabels(routes: Route[]): string[] {
  const lengths = routes.map((route) => {
    const byStreet = new Map<string, number>();
    for (let i = 1; i < route.coordinates.length; i++) {
      const street = route.streets[i - 1]; // streets[k] names the stretch from point k
      if (!street || street === "the parking lot") continue; // an unnamed lot tells routes apart no better than no label
      const [a, b] = [route.coordinates[i - 1], route.coordinates[i]];
      byStreet.set(street, (byStreet.get(street) ?? 0) + 111320 * Math.hypot((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]));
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
