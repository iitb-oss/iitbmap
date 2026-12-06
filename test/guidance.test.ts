import { describe, expect, it } from "vitest";
import { nextTurn, routeProgress, turnLine, viaLabels } from "../demo/src/lib/guidance";
import type { Route } from "../src/index";

// north ~111 m on A Road, then east ~105 m on B Road
const route: Route = {
  coordinates: [[72.91, 19.13], [72.91, 19.13], [72.91, 19.131], [72.911, 19.131], [72.911, 19.131]],
  streets: [null, "A Road", "B Road", null],
  junctions: [1, 2, 3],
  distanceMeters: 216,
};
const steps = [
  { text: "Head north on A Road", distanceMeters: 111, at: route.coordinates[1] },
  { text: "Turn right onto B Road", distanceMeters: 105, at: route.coordinates[2] },
  { text: "Arrive", distanceMeters: 0, at: route.coordinates[4] },
];

describe("live guidance", () => {
  it("places a fix along the route and beside it", () => {
    const p = routeProgress(route, [72.9101, 19.1305]);
    expect(p.along).toBeGreaterThan(50);
    expect(p.along).toBeLessThan(60);
    expect(p.off).toBeGreaterThan(9);
    expect(p.off).toBeLessThan(12);
  });

  it("measures against the roads, so a fix by the door's off-road leg is off the route", () => {
    const far: Route = { ...route, coordinates: [...route.coordinates.slice(0, 4), [72.911, 19.132]] };
    expect(routeProgress(far, [72.911, 19.1318]).off).toBeGreaterThan(80);
  });

  it("names the turn ahead, then the one after it once passed", () => {
    expect(turnLine(nextTurn(steps, 55)!)).toBe("Turn right onto B Road in 60 m");
    expect(turnLine(nextTurn(steps, 105)!)).toBe("Turn right onto B Road now");
    expect(turnLine(nextTurn(steps, 120)!)).toBe("100 m to the end");
    expect(turnLine({ step: { ...steps[2], text: "Arrive at Hostel 13, 60 m off the road" }, inMeters: 1240 })).toBe("1.2 km to Hostel 13, 60 m off the road");
    expect(nextTurn(steps, 216)).toBeNull();
  });

  it("labels each route by a street the others leave out", () => {
    const other: Route = { ...route, coordinates: [[72.91, 19.13], [72.91, 19.13], [72.91, 19.131], [72.909, 19.131], [72.909, 19.131]], streets: [null, "A Road", "C Road", null] };
    expect(viaLabels([route, other])).toEqual(["via B Road", "via C Road"]);
    expect(viaLabels([route])).toEqual(["via A Road"]);
    expect(viaLabels([route, route])).toEqual(["", ""]);
  });
});
