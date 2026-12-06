import { describe, expect, it } from "vitest";
import { findRoute, findRoutes, routeSteps } from "../src/routing";
import { buildingCentroid, IITB_BUILDINGS } from "../src/buildings";
import type { Feature, Polygon } from "geojson";

const from = buildingCentroid(IITB_BUILDINGS.features[0] as Feature<Polygon>);
const to = buildingCentroid(IITB_BUILDINGS.features[IITB_BUILDINGS.features.length - 1] as Feature<Polygon>);

const at = (name: string): [number, number] => {
  const f = IITB_BUILDINGS.features.find((f) => f.properties!.name === name)!;
  return f.geometry.type === "Point" ? (f.geometry.coordinates as [number, number]) : buildingCentroid(f as Feature<Polygon>);
};

describe("findRoute", () => {
  it.each(["walk", "drive"] as const)("finds a %s route between two campus buildings", (profile) => {
    const route = findRoute(from, to, profile);
    expect(route).not.toBeNull();
    expect(route!.coordinates.length).toBeGreaterThan(1);
    expect(route!.coordinates[0]).toEqual(from);
    expect(route!.coordinates[route!.coordinates.length - 1]).toEqual(to);
    expect(route!.distanceMeters).toBeGreaterThan(0);
    expect(Number.isFinite(route!.distanceMeters)).toBe(true);
  });

  it("routing a point to itself only pays the round-trip snap to the street network", () => {
    const route = findRoute(from, from, "walk");
    expect(route).not.toBeNull();
    expect(route!.distanceMeters).toBeLessThan(1000);
  });

  // Regression guard: a walk-graph coverage gap once left a building snapped to a
  // street node over 1km away, drawing a route straight across the lake.
  it.each(IITB_BUILDINGS.features.filter((_, i) => i % 15 === 0))(
    "snaps $properties.name to a nearby walk-network node",
    (feature) => {
      const point = buildingCentroid(feature as Feature<Polygon>);
      const route = findRoute(point, point, "walk");
      expect(route!.distanceMeters).toBeLessThan(600);
    },
  );
  // Regression guard: osmnx's "drive" network once dropped every campus road (service, access=private).
  it.each(IITB_BUILDINGS.features.filter((_, i) => i % 15 === 0))(
    "snaps $properties.name to a nearby drive-network node",
    (feature) => {
      const point = buildingCentroid(feature as Feature<Polygon>);
      expect(findRoute(point, point, "drive")!.distanceMeters).toBeLessThan(400);
    },
  );
});

describe("findRoutes", () => {
  it.each(["walk", "drive"] as const)("returns up to k %s routes, ranked shortest first", (profile) => {
    const routes = findRoutes(from, to, profile, 3);
    expect(routes.length).toBeGreaterThan(0);
    expect(routes.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < routes.length; i++) {
      expect(routes[i].distanceMeters).toBeGreaterThanOrEqual(routes[i - 1].distanceMeters);
    }
  });

  it("returns distinct route shapes, not the same path repeated", () => {
    const routes = findRoutes(from, to, "walk", 3);
    const shapes = new Set(routes.map((r) => JSON.stringify(r.coordinates)));
    expect(shapes.size).toBe(routes.length);
  });

  it("offers the drive up Main Gate Road and right at Hostel 10 as a way from the Main Gate to Physics", () => {
    const routes = findRoutes(at("Main Gate (Gate 2)"), at("Department of Physics"), "drive", 3);
    const turn = [72.91541, 19.12955]; // Main Gate Road at Hostel 10's north corner
    const passes = routes.map((r) => r.coordinates.some(([lng, lat]) => Math.abs(lng - turn[0]) < 1e-5 && Math.abs(lat - turn[1]) < 1e-5));
    expect(passes).toEqual([false, false, true]);
  });

  it("a route index names the same route whether two or three are asked for", () => {
    expect(findRoutes(from, to, "drive", 2)).toEqual(findRoutes(from, to, "drive", 3).slice(0, 2));
  });

  it("findRoute(...) matches the first result of findRoutes(..., 1)", () => {
    const single = findRoute(from, to, "walk");
    const [first] = findRoutes(from, to, "walk", 1);
    expect(single).toEqual(first);
  });
});

describe("driving", () => {
  it("stays inside the campus from quarters by the south wall", () => {
    // the highway outside the wall is the road nearest these quarters
    for (const from of ["2B-12 (67-72)", "2B-17 (97-102)"]) {
      const routes = findRoutes(at(from), at("SITAC"), "drive", 3);
      expect(routes.length).toBeGreaterThan(0);
      for (const r of routes) expect(r.streets.join()).not.toMatch(/Jogeshwari/);
    }
  });
});

describe("alternative routes", () => {
  it("never step out of the Main Gate and back in", () => {
    // KCDH's spot in KReSIT; the highway outside the gate lies south of 19.1255
    for (const profile of ["walk", "drive"] as const) {
      const routes = findRoutes(at("Main Gate (Gate 2)"), [72.91592, 19.13026], profile, 3);
      expect(routes.length).toBeGreaterThan(1);
      for (const r of routes) expect(Math.min(...r.coordinates.slice(1).map((c) => c[1]))).toBeGreaterThan(at("Main Gate (Gate 2)")[1] - 0.0002);
    }
  });
});

describe("routeSteps", () => {
  // roads only, with the end's off-road leg at zero length
  const route = (coordinates: [number, number][], streets: (string | null)[], distanceMeters = 0) => ({
    coordinates: [...coordinates, coordinates[coordinates.length - 1]], streets: [...streets, null], distanceMeters, junctions: coordinates.map((_, i) => i).slice(0, -1),
  });
  const texts = (r: ReturnType<typeof findRoute>) => routeSteps(r!).map((s) => s.text);

  it("turns left at a right-angle junction and names the new street", () => {
    // north ~110 m, then west ~105 m
    const steps = routeSteps(route([[72.91, 19.13], [72.91, 19.131], [72.909, 19.131]], ["A Road", "B Road"], 215));
    expect(steps.map((s) => s.text)).toEqual(["Head north on A Road", "Turn left onto B Road", "Arrive"]);
    expect(steps[0].distanceMeters + steps[1].distanceMeters).toBeCloseTo(215);
  });

  it("turns right the other way round", () => {
    const steps = routeSteps(route([[72.91, 19.13], [72.91, 19.131], [72.911, 19.131]], [null, null]));
    expect(steps.map((s) => s.text)).toEqual(["Head north", "Turn right", "Arrive"]);
  });

  it("keeps gentle bends in one step and announces a renamed street", () => {
    const r = route([[72.91, 19.13], [72.9101, 19.131], [72.9102, 19.132]], ["A Road", "C Road"]);
    expect(routeSteps(r).map((s) => s.text)).toEqual(["Head north on A Road", "Continue onto C Road", "Arrive"]);
  });

  it("announces both turns of a short jog", () => {
    // north ~110 m, east ~10 m, north ~110 m
    const r = route([[72.91, 19.13], [72.91, 19.131], [72.9101, 19.131], [72.9101, 19.132]], [null, null, null]);
    expect(routeSteps(r).map((s) => s.text)).toEqual(["Head north", "Turn right", "Turn left", "Arrive"]);
  });

  it("turns once at a corner that follows a short stretch", () => {
    // north ~110 m, north ~10 m, east ~105 m
    const r = route([[72.91, 19.13], [72.91, 19.131], [72.91, 19.1311], [72.911, 19.1311]], [null, null, null]);
    expect(routeSteps(r).map((s) => s.text)).toEqual(["Head north", "Turn right", "Arrive"]);
  });

  it("names the parking lot a walk crosses", () => {
    // KCDH's spot in KReSIT, beyond Physics Parking Lot 1
    const texts = routeSteps(findRoute(at("Main Gate (Gate 2)"), [72.91592, 19.13026])!).map((s) => s.text);
    expect(texts.some((t) => t.endsWith("across Physics Parking Lot 1 (PPL1)"))).toBe(true);
  });

  it("keeps a street's name across an unnamed link", () => {
    const r = route([[72.91, 19.13], [72.91, 19.131], [72.91, 19.1311], [72.91, 19.132]], ["A Road", null, "A Road"]);
    expect(routeSteps(r).map((s) => s.text)).toEqual(["Head north on A Road", "Arrive"]);
  });

  it("walks from the Main Gate to the Research Park up Main Gate Road", () => {
    const r = findRoute(at("Main Gate (Gate 2)"), at("ASPIRE Research Park"), "walk")!;
    expect(texts(r)).toEqual(["Head northwest on Main Gate Road", "Turn right", "Turn left", "Arrive, 40 m to your right"]);
    const steps = routeSteps(r);
    expect(steps[0].distanceMeters).toBeGreaterThan(1500); // Main Gate Road runs to the hostels
    expect(steps.reduce((a, s) => a + s.distanceMeters, 0)).toBeCloseTo(r.distanceMeters);
  });

  it("drives from the Main Gate to the Research Park up Main Gate Road", () => {
    // the gate's nearest node is the junction outside it; a route from there loops round on the highway
    const steps = routeSteps(findRoute(at("Main Gate (Gate 2)"), at("ASPIRE Research Park"), "drive")!);
    expect(steps[0].text).toBe("Head north on Main Gate Road");
    expect(steps[0].distanceMeters).toBeGreaterThan(1500);
  });

  it("leaves out code-like street names no sign shows", () => {
    const texts = routeSteps(findRoute(at("Hostel 4"), at("Hostel 13"))!, "Hostel 13").map((s) => s.text);
    expect(texts.some((t) => t.startsWith("Turn right"))).toBe(true);
    expect(texts.join()).not.toMatch(/\bs1\b/);
    expect(texts.at(-1)).toBe("Arrive at Hostel 13, 60 m off the road");
  });

  it("drives from Staff Hostel to VMCC on campus roads", () => {
    const texts = routeSteps(findRoute(at("Staff Hostel"), at("Viktor Menezes Convention Centre"), "drive")!).map((s) => s.text);
    expect(texts).toContain("Turn right onto Main Gate Road");
    expect(texts).toContain("Turn right onto Hillside Road");
  });

  it("starts every step on the route and ends with Arrive", () => {
    for (const profile of ["walk", "drive"] as const) {
      const r = findRoute(from, to, profile)!;
      const steps = routeSteps(r);
      expect(steps.at(-1)!.text).toMatch(/^Arrive/);
      for (const s of steps) expect(r.coordinates).toContainEqual(s.at);
    }
  });
});
