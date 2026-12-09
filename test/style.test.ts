import type { Feature, Polygon } from "geojson";
import { describe, expect, it } from "vitest";
import { BUILDING_LABEL_FILTER, BUILDING_LABEL_LAYER_ID, IITB_BUILDINGS } from "../src/buildings";
import { MAP_BG, MAP_BG_DARK, STOREY_M } from "../src/geo";
import { LANDMARK_LOOKS, landmarkParts } from "../src/landmarks";
import { addedBuildingsLayer, addedParkingLayer, BUILDINGS_3D_LAYER_ID, buildings3dLayer, buildings3dRoofLayer, PALETTE, campusLayers, filterBuildings, HILLS_LAYER_ID, IITB_HILLS, PEAK_LAYER_ID, getCampusStyle, mergeCampusLayers } from "../src/style";

describe("campusLayers", () => {
  it("defines one layer per campus source-layer, bottom to top", () => {
    expect(campusLayers().map((l) => l.id)).toEqual([
      "campus-green",
      "campus-parking",
      "campus-streets",
      "campus-paths",
      "campus-building",
      "campus-water",
      "campus-waterway",
    ]);
  });

  it("every layer reads from the campus vector source", () => {
    for (const layer of campusLayers()) {
      expect(layer.source).toBe("campus");
    }
  });

  it("light and dark produce different paint colors per layer", () => {
    const light = campusLayers(false);
    const dark = campusLayers(true);
    for (let i = 0; i < light.length; i++) {
      expect(light[i].paint).not.toEqual(dark[i].paint);
    }
  });

  it("colors buildings by type, with distinct academic / hostel / residence fills", () => {
    for (const dark of [false, true]) {
      const fill = addedBuildingsLayer(dark).paint!["fill-color"] as unknown[];
      expect(fill[0]).toBe("match");
      const colors = [fill[3], fill[5], fill[7], fill[8]];
      expect(new Set(colors).size).toBe(4);
    }
  });

  it("draws added parking lots in the tiles' parking colour, apart from every building kind", () => {
    for (const dark of [false, true]) {
      const c = PALETTE[dark ? "dark" : "light"];
      expect(addedParkingLayer(dark).paint!["fill-color"]).toBe(c.parking);
      expect([c.building, c.academic, c.hostel, c.residence, c.green, c.water]).not.toContain(c.parking);
    }
  });

  it("leaves academic tile buildings plain, since the tiles reach off campus", () => {
    const fill = (campusLayers().find((l) => l.id === "campus-building")!.paint as Record<string, unknown>)["fill-color"] as unknown[];
    expect(fill[5]).toBe(fill[8]);
  });

  it("splits streets and footpaths into separate layers, only footpaths dashed", () => {
    const byId = Object.fromEntries(campusLayers().map((l) => [l.id, l]));
    expect((byId["campus-paths"].paint as Record<string, unknown>)["line-dasharray"]).toBeDefined();
    expect((byId["campus-streets"].paint as Record<string, unknown>)["line-dasharray"]).toBeUndefined();
  });

  it("dark streets are darker than light streets (no glare at night)", () => {
    const lineOf = (dark: boolean) =>
      (campusLayers(dark).find((l) => l.id === "campus-streets")!.paint as Record<string, unknown>)["line-color"] as string;
    expect(hexLightness(lineOf(true))).toBeLessThan(hexLightness(lineOf(false)));
  });
});

function hexLightness(hex: string): number {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (r + g + b) / 3;
}

describe("getCampusStyle", () => {
  it("requires a tileUrl/glyphsUrl when neither an override nor a default is available", () => {
    expect(() => getCampusStyle({ tileUrl: "", glyphsUrl: "" })).toThrow(/no (tileUrl|glyphsUrl) configured/);
  });

  it("falls back to the package's default tileUrl/glyphsUrl when none is passed", () => {
    const style = getCampusStyle();
    expect(style.sources.campus).toBeDefined();
  });

  it("builds a full style when urls are passed explicitly", () => {
    const style = getCampusStyle({ tileUrl: "https://example.com/{z}/{x}/{y}.pbf", glyphsUrl: "https://example.com/{fontstack}/{range}.pbf" });
    expect(style.sources.campus).toBeDefined();
    expect(style.sources.buildings).toBeDefined();
    expect(style.layers.map((l) => l.id)).toContain("campus-building");
    expect(style.layers.map((l) => l.id)).toContain("building-label");
  });

  it("keeps the terrain (3D hills and their summit heights) hidden until switched on", () => {
    const { layers } = getCampusStyle({ tileUrl: "https://example.com/{z}/{x}/{y}.pbf", glyphsUrl: "https://example.com/{fontstack}/{range}.pbf" });
    for (const id of [HILLS_LAYER_ID, PEAK_LAYER_ID]) expect(layers.find((l) => l.id === id)?.layout?.visibility).toBe("none");
    const ids = layers.map((l) => l.id);
    expect(ids.indexOf(HILLS_LAYER_ID)).toBe(ids.indexOf("campus-parking") + 1);
  });

  it("stacks each hill's slabs without gaps and marks its two summits", () => {
    const slabs = IITB_HILLS.features.filter((f) => !f.properties?.peak).map((f) => f.properties as { base: number; height: number });
    expect(slabs.length).toBeGreaterThan(0);
    const tops = new Set(slabs.map((p) => p.height));
    expect(slabs.every((p) => p.base === 0 || tops.has(p.base))).toBe(true);
    expect(IITB_HILLS.features.filter((f) => f.properties?.peak).map((f) => f.properties?.ele)).toEqual([150, 120]);
  });
});

describe("mergeCampusLayers", () => {
  const baseUrl = { tileUrl: "https://example.com/{z}/{x}/{y}.pbf" };

  it("appends campus layers to an existing style by default", () => {
    const base = { version: 8 as const, sources: {}, layers: [{ id: "my-layer", type: "background" as const, paint: {} }] };
    const merged = mergeCampusLayers(base, baseUrl);
    expect(merged.layers[0].id).toBe("my-layer");
    expect(merged.layers.at(-1)?.id).toBe("campus-waterway");
  });

  it("inserts before a given layer id when beforeId is set", () => {
    const base = { version: 8 as const, sources: {}, layers: [{ id: "markers", type: "circle" as const, source: "x", paint: {} }] };
    const merged = mergeCampusLayers(base, { ...baseUrl, beforeId: "markers" });
    expect(merged.layers[0].id).toBe("campus-green");
    expect(merged.layers.at(-1)?.id).toBe("markers");
  });

  it("throws if the target style already has a source with the same id", () => {
    const base = { version: 8 as const, sources: { campus: { type: "vector" as const, tiles: [] } }, layers: [] };
    expect(() => mergeCampusLayers(base, baseUrl)).toThrow(/already has a source/);
  });
});

describe("buildings3dLayer", () => {
  it("extrudes buildings with a storey count except landmarks, hidden until switched on, below the labels", () => {
    const layer = buildings3dLayer();
    expect(layer.filter).toEqual(["all", ["has", "levels"], ["!", ["has", "landmark"]]]);
    expect(layer.layout?.visibility).toBe("none");
    expect(layer.paint?.["fill-extrusion-height"]).toEqual(["*", ["get", "levels"], STOREY_M]);
    const ids = getCampusStyle({ tileUrl: "t", glyphsUrl: "g" }).layers.map((l) => l.id);
    expect(ids.indexOf(BUILDINGS_3D_LAYER_ID)).toBeLessThan(ids.indexOf("building-label"));
  });
});

describe("buildings3dRoofLayer", () => {
  it("caps the walls in each kind's paler colour, with windowed walls textured in the kind's colour", () => {
    const walls = buildings3dLayer(true).paint!["fill-extrusion-pattern"] as unknown[];
    expect(JSON.stringify(walls)).toContain('"dormitory"],"hostel"');
    expect(walls.at(-1)).toBe("-dark");
    const roof = buildings3dRoofLayer().paint!;
    expect(roof["fill-extrusion-base"]).toEqual(buildings3dLayer().paint!["fill-extrusion-height"]);
    expect(JSON.stringify(roof["fill-extrusion-color"])).toContain(PALETTE.light.hostelRoof);
  });
});

describe("filterBuildings", () => {
  it("narrows the label and 3D layers to the names, and null restores their own filters", () => {
    const filters = new Map<string, unknown>();
    const map = { getLayer: () => ({}), setFilter: (id: string, f: unknown) => filters.set(id, f) } as never;
    filterBuildings(map, ["Hostel 1"]);
    const only = ["in", ["get", "name"], ["literal", ["Hostel 1"]]];
    expect(filters.get(BUILDINGS_3D_LAYER_ID)).toEqual(["all", buildings3dLayer().filter, only]);
    expect(filters.get(BUILDING_LABEL_LAYER_ID)).toEqual(["all", BUILDING_LABEL_FILTER, only]);
    filterBuildings(map, null);
    expect(filters.get(BUILDINGS_3D_LAYER_ID)).toEqual(buildings3dLayer().filter);
    expect(filters.get(BUILDING_LABEL_LAYER_ID)).toEqual(BUILDING_LABEL_FILTER);
  });

  it("leaves the captioned building's label off, and only its label", () => {
    const filters = new Map<string, unknown>();
    const map = { getLayer: () => ({}), setFilter: (id: string, f: unknown) => filters.set(id, f) } as never;
    filterBuildings(map, null, "Hostel 1");
    expect(filters.get(BUILDING_LABEL_LAYER_ID)).toEqual(["all", BUILDING_LABEL_FILTER, ["!=", ["get", "name"], "Hostel 1"]]);
    expect(filters.get(BUILDINGS_3D_LAYER_ID)).toEqual(buildings3dLayer().filter);
  });
});

describe("landmarkParts", () => {
  const parts = (name: string) => landmarkParts().features.filter((f) => f.properties!.name === name);
  const props = (name: string) => parts(name).map((f) => f.properties!);

  it("stacks a temple's plinth, sanctum and shikhara up to the flag, and pitches a shed's roof", () => {
    const temple = props("Padmavati Devi Temple");
    temple.slice(1).forEach((p, i) => expect(p.base).toBe(temple[i].height));
    expect(temple.at(-1)!.tone).toBe("saffron");
    const [walls, ...gable] = props("Machine Lab");
    expect(walls).toMatchObject({ base: 0, tone: "academic", pattern: "ribs" });
    expect(gable.length).toBeGreaterThan(2);
    expect(gable[0]).toMatchObject({ base: walls.height, tone: "academicRoof" });
  });

  it("arches a vault across the short side only, and leaves a courtyard open", () => {
    const span = (f: Feature<Polygon>) => {
      const xs = f.geometry.coordinates[0].map((p) => p[0]), ys = f.geometry.coordinates[0].map((p) => p[1]);
      return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    };
    const [walls, ...slabs] = parts("Indoor Basketball Court");
    expect(slabs.length).toBeGreaterThan(3);
    // the top slab is a narrow ridge still as long as the hall
    expect(span(slabs.at(-1)!)).toBeGreaterThan(span(walls) * 0.8);
    expect(slabs.every((f) => f.properties!.tone === "buildingRoof")).toBe(true);
    expect(parts("SAC")[0].geometry.coordinates).toHaveLength(2);
  });

  it("sets the Main Building's vaults on its roof, inside the footprint", () => {
    const [walls, cap, ...vaults] = parts("Nandan Nilekani Main Building");
    expect(vaults).toHaveLength(7 * 4);
    expect(vaults[0].properties).toMatchObject({ base: cap.properties!.height, tone: "buildingRoof" });
    const xs = walls.geometry.coordinates[0].map((p) => p[0]), ys = walls.geometry.coordinates[0].map((p) => p[1]);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    for (const [x, y] of vaults.flatMap((f) => f.geometry.coordinates[0])) {
      expect(x > minX && x < maxX && y > minY && y < maxY).toBe(true);
    }
  });

  it("names only buildings that exist, so a rename can't silently drop a look", () => {
    const names = new Set(IITB_BUILDINGS.features.map((f) => f.properties!.name));
    expect(Object.keys(LANDMARK_LOOKS).filter((n) => !names.has(n))).toEqual([]);
  });

  it("marks exactly the buildings it draws, for the plain 3D layer to skip", () => {
    const drawn = new Set(landmarkParts().features.map((f) => f.properties!.name));
    const marked = new Set(IITB_BUILDINGS.features.filter((f) => f.properties!.landmark).map((f) => f.properties!.name));
    expect(marked).toEqual(drawn);
    expect(marked).toContain("Padmavati Devi Temple");
  });
});

describe("WCAG contrast: AAA for labels, AA for lines", () => {
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  // every literal colour inside a paint value, so case/match expressions count each branch
  const colors = (v: unknown): string[] =>
    typeof v === "string" ? (/^#[0-9a-f]{6}$/i.test(v) ? [v] : []) : Array.isArray(v) ? v.flatMap(colors) : [];
  const opts = { tileUrl: "https://example.com/{z}/{x}/{y}.pbf", glyphsUrl: "https://example.com/{fontstack}/{range}.pbf" };

  for (const dark of [false, true]) {
    it(`every map label is at least 7:1 on its halo (AAA) (${dark ? "dark" : "light"})`, () => {
      const low: string[] = [];
      for (const l of getCampusStyle({ ...opts, dark }).layers) {
        if (l.type !== "symbol" || !l.paint) continue;
        const paint = l.paint as Record<string, unknown>;
        for (const t of colors(paint["text-color"]))
          for (const h of colors(paint["text-halo-color"])) if (ratio(t, h) < 7) low.push(`${l.id} ${t} on ${h}: ${ratio(t, h).toFixed(2)}`);
      }
      expect(low).toEqual([]);
    });

    it(`paths, pipeline, boundary, routes and pin are at least 3:1 on the background (${dark ? "dark" : "light"})`, () => {
      const c = dark ? PALETTE.dark : PALETTE.light;
      const bg = dark ? MAP_BG_DARK : MAP_BG;
      for (const k of ["path", "pipeline", "boundary", "route", "routeAlt", "pin"] as const)
        expect(ratio(c[k], bg), k).toBeGreaterThanOrEqual(3);
    });
  }
});
