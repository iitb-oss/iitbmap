import graphs from "./campus-routing.json";
import { haversineMeters } from "./geo";

export type RoutingProfile = "walk" | "drive";

export interface Route {
  coordinates: [number, number][];
  distanceMeters: number;
  /** Street name of each segment (coordinates[i] -> coordinates[i + 1]), null where unnamed. */
  streets: (string | null)[];
  /** Indices into coordinates of the junctions passed; turns happen only there. */
  junctions: number[];
}

/** [from, to, metres, index into names or -1, road shape between the two nodes]. */
type GraphEdge = [number, number, number, number, [number, number][]];

interface ProfileGraph {
  nodes: [number, number][];
  edges: GraphEdge[];
  names: string[];
}

const RAW_GRAPHS = graphs as Record<RoutingProfile, ProfileGraph>;


interface Neighbor {
  to: number;
  weight: number;
  name: string | null;
  /** Points strictly between the two nodes, in travel order. */
  shape: [number, number][];
}

interface Adjacency {
  nodes: [number, number][];
  neighbors: Neighbor[][];
}

const adjacencyCache = new Map<RoutingProfile, Adjacency>();

function getAdjacency(profile: RoutingProfile): Adjacency {
  let adjacency = adjacencyCache.get(profile);
  if (adjacency) return adjacency;

  const graph = RAW_GRAPHS[profile];
  const neighbors: Neighbor[][] = graph.nodes.map(() => []);
  for (const [u, v, weight, n, shape] of graph.edges) {
    const name = graph.names[n] ?? null;
    neighbors[u].push({ to: v, weight, name, shape });
    if (profile === "walk") neighbors[v].push({ to: u, weight, name, shape: [...shape].reverse() });
  }
  adjacency = { nodes: graph.nodes, neighbors };
  adjacencyCache.set(profile, adjacency);
  return adjacency;
}

/** Metres past its nearest road an end may snap; reaches the far carriageway of a divided road. */
const SNAP_SLACK_M = 25;

interface RoadPoint {
  node: number;
  /** Metres from the point to the road. */
  off: number;
}

/** How much farther than the nearest road the nearest junction may be and still be a way on; a longer straight line there crosses whatever lies between. */
const JUNCTION_SLACK_M = 60;

/** Metres per degree of latitude, on haversineMeters' sphere. */
const DEG_M = (6371000 * Math.PI) / 180;

/** Splits each road near the point at its closest spot; the nearest node can be a junction beyond a one-way gate. */
function splitRoads(adjacency: Adjacency, point: [number, number], graphNodes: number): RoadPoint[] {
  const { nodes, neighbors } = adjacency;
  const [px, py] = point;
  // flat metres: this runs over every road segment on each GPS fix
  const kx = Math.cos((py * Math.PI) / 180);
  const metres = (x: number, y: number) => Math.hypot((x - px) * kx, y - py) * DEG_M;
  // the nearest junction is a way on beyond the roads' slack; a node split for the other end is no junction
  let junction = 0;
  let junctionOff = Infinity;
  for (let i = 0; i < graphNodes; i++) {
    const off = metres(nodes[i][0], nodes[i][1]);
    if (off < junctionOff) [junction, junctionOff] = [i, off];
  }

  const snaps: { u: number; edge: Neighbor; at: [number, number]; off: number; along: number; next: number }[] = [];
  let nearest = Infinity;
  for (let u = 0; u < neighbors.length; u++) {
    for (const edge of neighbors[u]) {
      const { shape } = edge;
      let a = nodes[u];
      let [x, y, off, along, next, walked] = [a[0], a[1], Infinity, 0, 0, 0];
      for (let i = 0; i <= shape.length; i++) {
        const b = i < shape.length ? shape[i] : nodes[edge.to];
        const dx = (b[0] - a[0]) * kx;
        const dy = b[1] - a[1];
        const len2 = dx * dx + dy * dy;
        const t = len2 ? Math.min(1, Math.max(0, ((px - a[0]) * kx * dx + (py - a[1]) * dy) / len2)) : 0;
        const [sx, sy] = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
        const d = metres(sx, sy);
        const seg = Math.sqrt(len2) * DEG_M;
        if (d < off) [x, y, off, along, next] = [sx, sy, d, walked + t * seg, i];
        walked += seg;
        a = b;
      }
      nearest = Math.min(nearest, off);
      if (off > nearest + SNAP_SLACK_M) continue;
      // weights are OSM lengths, shapes are simplified
      snaps.push({ u, edge, at: [x, y], off, along: walked ? Math.min(edge.weight, (along * edge.weight) / walked) : 0, next });
    }
  }

  const offs = new Map<number, number>();
  if (junctionOff <= nearest + JUNCTION_SLACK_M) offs.set(junction, junctionOff);
  const added: (RoadPoint & { u: number; v: number })[] = [];
  for (const { u, edge, at, off, along, next } of snaps) {
    if (off > nearest + SNAP_SLACK_M) continue;
    // a snap at a road's end is that junction; splitting there leaves a zero-length road and a turn of 0 m
    const end = along < 0.5 ? u : edge.weight - along < 0.5 ? edge.to : -1;
    // the other end's split point is a way on only for a point that sits at it; farther off, it is a hop along the road
    if (end >= graphNodes && off - nearest >= 0.5) continue;
    if (end >= 0) {
      offs.set(end, Math.min(off, offs.get(end) ?? Infinity));
      continue;
    }
    // both directions share one node; no route doubles back through it
    let hit = added.find((p) => p.u === edge.to && p.v === u && haversineMeters(nodes[p.node], at) < 0.5);
    if (!hit) {
      hit = { node: nodes.length, off, u, v: edge.to };
      nodes.push(at);
      neighbors.push([]);
      added.push(hit);
      offs.set(hit.node, off);
    }
    const { node } = hit;
    neighbors[u] = neighbors[u].map((n) => (n === edge ? { ...edge, to: node, weight: along, shape: edge.shape.slice(0, next) } : n));
    neighbors[node].push({ ...edge, weight: edge.weight - along, shape: edge.shape.slice(next) });
  }
  return [...offs].map(([node, off]) => ({ node, off }));
}

interface PathResult {
  path: number[];
  /** Metres along the roads. */
  distance: number;
}

/** Distances from source and each node's predecessor; stops at target, or covers the graph for target -1. */
function shortestTree(
  adjacency: Adjacency,
  source: number,
  target: number,
  /** Weight multiplier per roadKey. */
  reuse?: Map<number, number>,
): { dist: Float64Array; prev: Int32Array } {
  const { neighbors } = adjacency;
  const dist = new Float64Array(neighbors.length).fill(Infinity);
  const prev = new Int32Array(neighbors.length).fill(-1);
  const penalty = reuse?.size ? reuse : undefined;
  dist[source] = 0;
  // binary min-heap of (distance, node) pairs, flat; an entry beaten since it was pushed is skipped
  const heap = [0, source];
  while (heap.length) {
    const d = heap[0];
    const u = heap[1];
    const lastU = heap.pop()!;
    const lastD = heap.pop()!;
    const size = heap.length / 2;
    if (size) {
      let k = 0;
      for (let c = 1; c < size; c = 2 * k + 1) {
        if (c + 1 < size && heap[2 * c + 2] < heap[2 * c]) c++;
        if (heap[2 * c] >= lastD) break;
        heap[2 * k] = heap[2 * c];
        heap[2 * k + 1] = heap[2 * c + 1];
        k = c;
      }
      heap[2 * k] = lastD;
      heap[2 * k + 1] = lastU;
    }
    if (d > dist[u]) continue;
    if (u === target) break;
    for (const { to, weight } of neighbors[u]) {
      const alt = d + weight * (penalty?.get(roadKey(u, to)) ?? 1);
      if (alt >= dist[to]) continue;
      dist[to] = alt;
      prev[to] = u;
      let k = heap.length / 2;
      heap.push(alt, to);
      for (let parent = (k - 1) >> 1; k > 0 && heap[2 * parent] > alt; parent = (k - 1) >> 1) {
        heap[2 * k] = heap[2 * parent];
        heap[2 * k + 1] = heap[2 * parent + 1];
        k = parent;
      }
      heap[2 * k] = alt;
      heap[2 * k + 1] = to;
    }
  }

  return { dist, prev };
}

function dijkstra(adjacency: Adjacency, source: number, target: number, reuse?: Map<number, number>): number[] | null {
  const { dist, prev } = shortestTree(adjacency, source, target, reuse);
  if (dist[target] === Infinity) return null;
  const path: number[] = [];
  for (let at = target; at !== -1; at = prev[at]) path.push(at);
  return path.reverse();
}

/** Cheapest edge u -> v; Dijkstra takes it over any parallel one. */
function edgeBetween(adjacency: Adjacency, u: number, v: number): Neighbor {
  let best = adjacency.neighbors[u][0];
  for (const n of adjacency.neighbors[u]) if (n.to === v && (best.to !== v || n.weight < best.weight)) best = n;
  return best;
}

/** One key for both directions of a road. */
function roadKey(u: number, v: number): number {
  return u < v ? u * 0x100000 + v : v * 0x100000 + u;
}

/** Weight factor for a road each time a listed route uses it. */
const REUSE_PENALTY = 1.5;
/** Share of a route's length allowed on roads the listed routes use; more is a small detour of one of them. */
const MAX_SHARED = 0.8;
/** How much longer than the shortest route an alternative may be. */
const MAX_DETOUR = 1.25;

/** An alternative may reach any point on it in this many times the shortest way there, plus LOOP_SLACK_M. */
const MAX_LOOP = 1.5;
const LOOP_SLACK_M = 30;

/** The shortest path, then up to k - 1 between its ends over different roads, shortest first. */
function alternativePaths(adjacency: Adjacency, shortest: number[], k: number, twoWay: boolean): PathResult[] {
  const found: PathResult[] = [];
  const [start, end] = [shortest[0], shortest[shortest.length - 1]];
  // dodging penalised roads, a search can step out of a gate and back in; such a path wanders at some point on it
  const fromStart = k > 1 ? shortestTree(adjacency, start, -1).dist : null;
  // ponytail: one-way roads would need the reversed graph for this end; the start's check covers drive
  const fromEnd = k > 1 && twoWay ? shortestTree(adjacency, end, -1).dist : null;
  const reuse = new Map<number, number>();
  const listed = new Set<number>();
  for (let attempt = 0; found.length < k && attempt < k * 2; attempt++) {
    const path = attempt ? dijkstra(adjacency, start, end, reuse) : shortest;
    if (!path) break;
    let distance = 0;
    let shared = 0;
    const along = [0];
    for (let i = 1; i < path.length; i++) {
      const road = roadKey(path[i - 1], path[i]);
      const { weight } = edgeBetween(adjacency, path[i - 1], path[i]);
      distance += weight;
      along.push(distance);
      if (listed.has(road)) shared += weight;
      reuse.set(road, (reuse.get(road) ?? 1) * REUSE_PENALTY);
    }
    if (found.length && (shared > MAX_SHARED * distance || !distance || distance > MAX_DETOUR * found[0].distance)) continue;
    const wanders = found.length > 0 && path.some(
      (node, i) =>
        along[i] > MAX_LOOP * fromStart![node] + LOOP_SLACK_M || (fromEnd && distance - along[i] > MAX_LOOP * fromEnd[node] + LOOP_SLACK_M),
    );
    if (wanders) continue;
    found.push({ path, distance });
    for (let i = 1; i < path.length; i++) listed.add(roadKey(path[i - 1], path[i]));
  }
  return found.sort((a, b) => a.distance - b.distance);
}

function toRoute(adjacency: Adjacency, result: PathResult, from: [number, number], to: [number, number], graphNodes: number): Route {
  const { nodes } = adjacency;
  const { path } = result;
  const coordinates: [number, number][] = [from, nodes[path[0]]];
  const streets: (string | null)[] = [null];
  const junctions = [1];
  for (let i = 1; i < path.length; i++) {
    const edge = edgeBetween(adjacency, path[i - 1], path[i]);
    for (const p of [...edge.shape, nodes[path[i]]]) {
      coordinates.push(p);
      streets.push(edge.name);
    }
    // a road split for a snap candidate has no turn there
    if (path[i] < graphNodes || i === path.length - 1) junctions.push(coordinates.length - 1);
  }
  coordinates.push(to);
  streets.push(null);
  // edge weights follow road curves
  const distanceMeters = haversineMeters(from, nodes[path[0]]) + result.distance + haversineMeters(nodes[path[path.length - 1]], to);
  return { coordinates, distanceMeters, streets, junctions };
}

export interface RouteStep {
  /** "Turn left onto Hillside Road", "Head north", "Arrive, on your left". */
  text: string;
  /** Metres covered by this step, before the next instruction. */
  distanceMeters: number;
  /** Where the step starts, [lng, lat]. */
  at: [number, number];
}

function bearing(a: [number, number], b: [number, number]): number {
  const [lng1, lat1, lng2, lat2] = [a[0], a[1], b[0], b[1]].map((d) => (d * Math.PI) / 180);
  const y = Math.sin(lng2 - lng1) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(lng2 - lng1);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const COMPASS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
/** Smallest announced bend, in degrees. */
const STRAIGHT_DEG = 30;
/** How far along the route to look either side of a junction for its heading, in metres. */
const LOOK_M = 15;
/** A parking lot's edges carry its name (build-routing-graph.py); one is crossed, where a street is followed. */
const isLot = (street: string) => /parking/i.test(street);

/** Junctions closer together than this read as one turn. */
const JOINED_M = 6;
/** A door farther than this from the road gets its distance in the last step. */
const FAR_DOOR_M = 40;

function turnText(delta: number): string {
  const side = delta > 0 ? "right" : "left";
  const a = Math.abs(delta);
  if (a < 60) return `Bear ${side}`;
  if (a < 135) return `Turn ${side}`;
  if (a < 165) return `Turn sharp ${side}`;
  return "Make a U-turn";
}

/** Turn-by-turn instructions, one per junction where the route bends past STRAIGHT_DEG or changes street. */
export function routeSteps(route: Route, destination?: string): RouteStep[] {
  const pts = route.coordinates;
  // cumulative metres along the route at each point
  const along = [0];
  for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + haversineMeters(pts[i - 1], pts[i]));
  const scale = along[pts.length - 1] > 0 ? route.distanceMeters / along[pts.length - 1] : 1;
  // the point so many metres along the route from pts[i] (dir -1 back, +1 ahead), or the route's end
  const reach = (i: number, dir: 1 | -1, metres = LOOK_M): [number, number] => {
    let j = i;
    while (j + dir >= 0 && j + dir < pts.length && Math.abs(along[j + dir] - along[i]) < metres) j += dir;
    const k = j + dir;
    if (k < 0 || k >= pts.length) return pts[j];
    // a vertex past the mark can sit round the next corner
    const t = (metres - Math.abs(along[j] - along[i])) / Math.abs(along[k] - along[j]);
    return [pts[j][0] + t * (pts[k][0] - pts[j][0]), pts[j][1] + t * (pts[k][1] - pts[j][1])];
  };

  // first heading is the street's, up to its first junction; the snap onto it can point anywhere
  const first = route.junctions[0];
  const b0 = bearing(pts[first], reach(first, 1, Math.min(LOOK_M, along[route.junctions[1] ?? pts.length - 1] - along[first]) || LOOK_M));
  const steps: RouteStep[] = [
    { text: `Head ${COMPASS[Math.round(b0 / 45) % 8]}${route.streets[first] ? ` ${isLot(route.streets[first]!) ? "across" : "on"} ${route.streets[first]}` : ""}`, distanceMeters: 0, at: pts[first] },
  ];
  let stepStart = 0;
  // unnamed links between two stretches of one street keep its name
  let named = route.streets[first];
  let side = "";
  const turns = route.junctions.slice(1);
  let before = first;
  for (let n = 0; n < turns.length; n++) {
    const j = turns[n];
    if (j >= pts.length - 1) break;
    // junctions a few metres apart are one turn, taken from before the first to after the last
    let last = j;
    while (j < pts.length - 2 && turns[n + 1] < pts.length - 2 && along[turns[n + 1]] - along[last] < JOINED_M) last = turns[++n];
    // looking past the neighbouring junction would count its turn here too
    const back = Math.min(LOOK_M, along[j] - along[before]) || LOOK_M;
    const ahead = Math.min(LOOK_M, along[turns[n + 1] ?? pts.length - 1] - along[last]) || LOOK_M;
    before = last;
    const delta = ((bearing(pts[last], reach(last, 1, ahead)) - bearing(reach(j, -1, back), pts[j]) + 540) % 360) - 180;
    if (j === pts.length - 2) {
      // the way from the road to the door is no turn; it says which side the place is on
      const leg = along[j + 1] - along[j];
      const hand = Math.abs(delta) >= STRAIGHT_DEG && Math.abs(delta) < 150 ? (delta > 0 ? "right" : "left") : "";
      // a long leg is a walk from where the road ends, which a driver has to know
      if (leg >= FAR_DOOR_M) side = `, ${Math.round(leg / 10) * 10} m ${hand ? `to your ${hand}` : "off the road"}`;
      else if (leg >= LOOK_M && hand) side = `, on your ${hand}`;
      break;
    }
    const next = route.streets[last];
    let text: string | null = null;
    const onto = next ? ` ${isLot(next) ? "across" : "onto"} ${next}` : "";
    if (Math.abs(delta) >= STRAIGHT_DEG) text = `${turnText(delta)}${onto}`;
    else if (next && next !== named) text = `Continue${onto}`;
    if (next) named = next;
    if (!text) continue;
    steps[steps.length - 1].distanceMeters = (along[j] - along[stepStart]) * scale;
    steps.push({ text, distanceMeters: 0, at: pts[j] });
    stepStart = j;
  }
  steps[steps.length - 1].distanceMeters = (along[pts.length - 1] - along[stepStart]) * scale;
  steps.push({ text: `${destination ? `Arrive at ${destination}` : "Arrive"}${side}`, distanceMeters: 0, at: pts[pts.length - 1] });
  return steps;
}

/** Routes searched for whenever more than one is asked for. */
const ROUTE_CHOICES = 3;

export function findRoute(from: [number, number], to: [number, number], profile: RoutingProfile = "walk"): Route | null {
  return findRoutes(from, to, profile, 1)[0] ?? null;
}

export function findRoutes(
  from: [number, number],
  to: [number, number],
  profile: RoutingProfile = "walk",
  k = ROUTE_CHOICES,
): Route[] {
  const base = getAdjacency(profile);
  const adjacency: Adjacency = { nodes: [...base.nodes], neighbors: [...base.neighbors] };
  const starts = splitRoads(adjacency, from, base.nodes.length);
  const ends = splitRoads(adjacency, to, base.nodes.length);
  // ends join the nearby roads with the shortest trip door to door
  const source = adjacency.nodes.length;
  adjacency.nodes.push(from, to);
  adjacency.neighbors.push(starts.map(({ node, off }) => ({ to: node, weight: off, name: null, shape: [] })), []);
  // copied: a junction's list belongs to the cached graph
  for (const { node, off } of ends) adjacency.neighbors[node] = [...adjacency.neighbors[node], { to: source + 1, weight: off, name: null, shape: [] }];
  const path = dijkstra(adjacency, source, source + 1);
  if (!path) return [];
  // a shared link's route index must name the same route whatever k its reader asks for; one route skips the search
  const paths = alternativePaths(adjacency, path.slice(1, -1), k === 1 ? 1 : Math.max(k, ROUTE_CHOICES), profile === "walk");
  return paths.slice(0, k).map((r) => toRoute(adjacency, r, from, to, base.nodes.length));
}
