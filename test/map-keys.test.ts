import { describe, expect, it } from "vitest";

import { across, centreText, freeCentre, placeAt, zoomText } from "../demo/src/lib/map-keys";

describe("map keyboard text", () => {
  it("rounds the view width so steps read as changes", () => {
    expect(across(437)).toBe("about 450 m");
    expect(across(63)).toBe("about 60 m");
    expect(across(1234)).toBe("about 1.2 km");
    expect(across(2000)).toBe("about 2 km");
    expect(across(980)).toBe("about 1 km");
    expect(across(99)).toBe("about 100 m");
  });

  it("says which way the zoom went, and the limits", () => {
    expect(zoomText(15, 16, 900, 13, 19)).toBe("Zoomed in. The map shows about 900 m across.");
    expect(zoomText(16, 15, 1800, 13, 19)).toBe("Zoomed out. The map shows about 1.8 km across.");
    expect(zoomText(18, 19, 60, 13, 19)).toMatch(/^Zoomed in, as close as it goes\./);
    expect(zoomText(14, 13, 5000, 13, 19)).toMatch(/^Zoomed out, as far out as it goes\./);
    expect(zoomText(15, 15, 900, 13, 19)).toBeNull();
    // maxBounds stops zoom-out before minZoom
    expect(zoomText(15.08, 15.08, 2600, 13, 19, "out")).toBe("Can't zoom out any further. The map shows about 2.6 km across.");
  });

  it("names what the crosshair is on, and what Enter does there", () => {
    expect(centreText("Main Building", null, false)).toBe("Crosshair on Main Building. Press Enter to pick it.");
    expect(centreText(null, null, false)).toBe("Crosshair on no named place. Press Enter to drop a pin here.");
    expect(centreText("Main Building", null, true)).toBe("Crosshair on Main Building.");
    expect(centreText("Main Building", { n: 2, chosen: false }, true)).toBe("Crosshair on route 2. Press Enter to choose it.");
    expect(centreText(null, { n: 1, chosen: true }, true)).toBe("Crosshair on route 1, the chosen route.");
  });
});

describe("freeCentre", () => {
  const map = { left: 0, top: 0, right: 1000, bottom: 600 };
  it("is the map's middle with no panel over it", () => {
    expect(freeCentre(map, null)).toEqual({ x: 500, y: 300 });
    expect(freeCentre(map, { left: 1100, top: 0, right: 1300, bottom: 100 })).toEqual({ x: 500, y: 300 });
  });
  it("sits right of a side panel", () => {
    expect(freeCentre(map, { left: 12, top: 12, right: 400, bottom: 580 })).toEqual({ x: 700, y: 300 });
  });
  it("falls back to the middle when the panel covers it all", () => {
    expect(freeCentre(map, { left: 0, top: 0, right: 1000, bottom: 600 })).toEqual({ x: 500, y: 300 });
  });
  it("sits below a top panel on a phone", () => {
    expect(freeCentre({ left: 0, top: 0, right: 390, bottom: 800 }, { left: 0, top: 0, right: 390, bottom: 300 })).toEqual({ x: 195, y: 550 });
  });
});

describe("placeAt", () => {
  const square = (name: string, x: number, y: number, s: number) => ({
    geometry: { type: "Polygon", coordinates: [[[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]]] },
    properties: { name },
  });
  const courtyard = {
    geometry: { type: "Polygon", coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]] },
    properties: { name: "Hostel" },
  };
  it("names the shape the point is in", () => {
    expect(placeAt([1, 1], [square("A", 0, 0, 2), square("B", 5, 5, 2)])).toBe("A");
    expect(placeAt([6, 6], [square("A", 0, 0, 2), square("B", 5, 5, 2)])).toBe("B");
    expect(placeAt([3, 3], [square("A", 0, 0, 2)])).toBeNull();
  });
  it("picks the smallest shape, so a court inside a ground is reachable", () => {
    expect(placeAt([5, 5], [square("Ground", 0, 0, 10), square("Court", 4, 4, 2)])).toBe("Court");
    expect(placeAt([1, 1], [square("Ground", 0, 0, 10), square("Court", 4, 4, 2)])).toBe("Ground");
  });
  it("leaves out a courtyard", () => {
    expect(placeAt([1, 1], [courtyard])).toBe("Hostel");
    expect(placeAt([5, 5], [courtyard])).toBeNull();
  });
});
