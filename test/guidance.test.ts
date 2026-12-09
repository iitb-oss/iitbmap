import { describe, expect, it } from "vitest";
import { guidanceCue, nextTurn, routeIntro, routeProgress, turnLine, viaLabels, whereIs, withLandmarks } from "../demo/src/lib/guidance";
import type { Route } from "../src/index";

// north ~111 m on A Road, then east ~105 m on B Road
const route: Route = {
  coordinates: [[72.91, 19.13], [72.91, 19.13], [72.91, 19.131], [72.911, 19.131], [72.911, 19.131]],
  streets: [null, "A Road", "B Road", null],
  junctions: [1, 2, 3],
  distanceMeters: 216,
};
const steps = [
  { text: "Head north on A Road", distanceMeters: 111, at: route.coordinates[1], bearing: 0 },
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

  it("counts the walk to the door as on the route, but not as arrived", () => {
    // a reroute from there would send the user back to the road
    const far: Route = { ...route, coordinates: [...route.coordinates.slice(0, 4), [72.911, 19.132]] };
    const p = routeProgress(far, [72.911, 19.1318]);
    expect(p.off).toBeLessThan(1);
    expect(p.along).toBeLessThan(far.distanceMeters);
  });

  it("counts the walk from the start to the road as on the route", () => {
    const start: Route = { ...route, coordinates: [[72.9095, 19.13], ...route.coordinates.slice(1)] };
    expect(routeProgress(start, [72.9097, 19.13]).off).toBeLessThan(1);
  });

  it("names the turn ahead, then the one after it once passed", () => {
    expect(turnLine(nextTurn(steps, 55)!)).toBe("In 60 m, turn right onto B Road");
    expect(turnLine(nextTurn(steps, 105)!)).toBe("Turn right onto B Road now");
    expect(turnLine(nextTurn(steps, 120)!)).toBe("100 m to the end");
    expect(turnLine({ step: { ...steps[2], text: "Arrive at Hostel 13, 60 m off the road" }, index: 2, inMeters: 1240 })).toBe("1.2 km to Hostel 13, 60 m off the road");
    expect(nextTurn(steps, 216)).toBeNull();
  });

  it("labels each route by a street the others leave out", () => {
    const other: Route = { ...route, coordinates: [[72.91, 19.13], [72.91, 19.13], [72.91, 19.131], [72.909, 19.131], [72.909, 19.131]], streets: [null, "A Road", "C Road", null] };
    expect(viaLabels([route, other])).toEqual(["via B Road", "via C Road"]);
    expect(viaLabels([route])).toEqual(["via A Road"]);
    expect(viaLabels([route, route])).toEqual(["", ""]);
  });

  it("announces each turn far, near and now, and the arrival only on arriving", () => {
    const say = (along: number, o = {}) => guidanceCue(nextTurn(steps, along), o);
    expect(say(5, { intro: "Head north on A Road." })!.text).toBe("Head north on A Road. In 110 m, turn right onto B Road");
    // a first fix past the first turn still hears the intro
    expect(say(120, { intro: "Head north on A Road." })!.text).toBe("Head north on A Road. 100 m to the end");
    expect(say(60)!.text).toBe("In 50 m, turn right onto B Road");
    expect(say(105)).toMatchObject({ text: "Turn right onto B Road now", now: true });
    // a long last leg says how far, not "Arrive"
    expect(say(120)!.text).toBe("100 m to the end");
    expect(say(180)!.text).toBe("In 40 m, arrive");
    expect(say(210, { arrivedText: "You've arrived" })!.text).toBe("You've arrived");
    // a wobble inside one stage keeps the key, so nothing repeats
    expect(say(20)!.key).toBe(say(40)!.key);
    expect(say(20)!.key).not.toBe(say(60)!.key);
  });

  it("re-announces a turn worded like the one before", () => {
    const twice = [steps[0], { ...steps[1], text: "Turn right" }, { ...steps[1], text: "Turn right" }, steps[2]];
    expect(guidanceCue(nextTurn(twice, 105), {})!.key).not.toBe(guidanceCue(nextTurn(twice, 216), {})!.key);
  });

  it("says when the user walks back along the route", () => {
    expect(guidanceCue(nextTurn(steps, 60), { wrongWay: true })!.text).toBe("Wrong way. Turn around.");
  });

  it("turns compass words toward the way the phone faces", () => {
    expect(whereIs(90, null)).toBe("to the east");
    expect(whereIs(90, 0)).toBe("to your right");
    expect(whereIs(270, 0)).toBe("to your left");
    expect(whereIs(10, 350)).toBe("straight ahead");
    expect(whereIs(180, 0)).toBe("behind you");
    const start: Route = { ...route, coordinates: [[72.9095, 19.13], ...route.coordinates.slice(1)] };
    expect(routeIntro(start, steps, 0)).toBe("The path is 50 m to your right. Head north on A Road, straight ahead.");
    expect(routeIntro(route, steps, null)).toBe("Head north on A Road.");
  });

  it("names a building beside a turn", () => {
    const box = (name: string, x: number, y: number): GeoJSON.Feature => ({
      type: "Feature",
      properties: { name },
      geometry: { type: "Polygon", coordinates: [[[x, y], [x + 0.0002, y], [x + 0.0002, y + 0.0002], [x, y + 0.0002], [x, y]]] },
    });
    // 10 m east of the turn, and one far away
    const out = withLandmarks(steps, [box("Library", 72.9101, 19.1309), box("Far Hall", 72.92, 19.14)]);
    expect(out.map((s) => s.text)).toEqual(["Head north on A Road", "Turn right onto B Road, by Library", "Arrive"]);
  });
});
