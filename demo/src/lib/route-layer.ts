import type maplibregl from "maplibre-gl";
import type { Route } from "../../../src/index";
import { PALETTE } from "../../../src/style";

/** The route and room-floor layers the app draws over the campus style. */
export const ROUTE_SOURCE_ID = "demo-route";
export const ROUTE_LAYER_ID = "demo-route-line";
export const ROUTE_LEG_LAYER_ID = "demo-route-leg";
export const ROUTE_HIT_LAYER_ID = "demo-route-hit";
export const ROUTE_ARROW_LAYER_ID = "demo-route-arrow";
export const ROOM_FLOOR_ID = "demo-room-floor";

// alternatives in the theme's routeAlt, which keeps 4:1 against the campus green
export function routeColor(dark: boolean): maplibregl.ExpressionSpecification {
  const c = PALETTE[dark ? "dark" : "light"];
  return ["case", ["get", "selected"], c.route, c.routeAlt];
}

/** Direction marks on the route line, which is pale in the dark theme. */
export const arrowColor = (dark: boolean) => PALETTE[dark ? "dark" : "light"].markerFill;

// map.setStyle() wipes custom sources/layers, so this is called from both the
// route-sync effect and the style.load handler (the tile/glyph-URL "Apply" path
// still rebuilds the whole style). Dark mode uses setCampusTheme() instead, which
// doesn't call setStyle(), so it doesn't need this.
export function drawRouteLayer(map: maplibregl.Map, routes: Route[], selectedIndex: number) {
  const features = routes
    .map((route, index) => ({ route, index, selected: index === selectedIndex }))
    .sort((a, b) => Number(a.selected) - Number(b.selected))
    // endpoint-to-road legs follow no mapped path; the other routes' legs would stack their dashes on these
    .flatMap(({ route: { coordinates: c }, index, selected }): GeoJSON.Feature<GeoJSON.LineString>[] =>
      [
        { leg: true, coordinates: selected ? c.slice(0, 2) : [] },
        { leg: true, coordinates: selected ? c.slice(-2) : [] },
        { leg: false, coordinates: c.slice(1, -1) },
      ]
        .filter(({ coordinates }) => coordinates.length > 1) // both ends on one road point leave a single vertex
        .map(({ leg, coordinates }) => ({
          type: "Feature",
          properties: { selected, leg, index },
          geometry: { type: "LineString", coordinates },
        })),
    );
  const data: GeoJSON.FeatureCollection<GeoJSON.LineString> = { type: "FeatureCollection", features };

  const source = map.getSource(ROUTE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
  if (source) {
    source.setData(data);
  } else {
    map.addSource(ROUTE_SOURCE_ID, { type: "geojson", data });
    const paint = {
      "line-color": routeColor(document.documentElement.classList.contains("dark")),
      "line-width": ["case", ["get", "selected"], 5, 3],
      "line-opacity": ["case", ["get", "selected"], 0.9, 0.6],
    } satisfies maplibregl.LineLayerSpecification["paint"];
    map.addLayer({
      id: ROUTE_LAYER_ID,
      type: "line",
      source: ROUTE_SOURCE_ID,
      filter: ["!", ["get", "leg"]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint,
    });
    map.addLayer({
      id: ROUTE_LEG_LAYER_ID,
      type: "line",
      source: ROUTE_SOURCE_ID,
      filter: ["get", "leg"],
      paint: { ...paint, "line-dasharray": [0.5, 1.5] },
    });
    // a finger-wide target over each route, so a tap on a grey one picks it
    map.addLayer({
      id: ROUTE_HIT_LAYER_ID,
      type: "line",
      source: ROUTE_SOURCE_ID,
      filter: ["!", ["get", "leg"]],
      paint: { "line-width": 24, "line-opacity": 0 },
    });
    map.addLayer({
      id: ROUTE_ARROW_LAYER_ID,
      type: "symbol",
      source: ROUTE_SOURCE_ID,
      filter: ["all", ["get", "selected"], ["!", ["get", "leg"]]],
      layout: {
        "symbol-placement": "line",
        "symbol-spacing": 90,
        "text-field": ">",
        "text-font": ["Inter Regular"],
        "text-size": 13,
        "text-keep-upright": false,
        "text-allow-overlap": true,
        "text-ignore-placement": true,
      },
      paint: { "text-color": arrowColor(document.documentElement.classList.contains("dark")) },
    });
  }
}

/** The picked room's storey, in the pin's colour; 3D view only, where height reads as a floor. */
export function drawRoomFloor(map: maplibregl.Map, band: GeoJSON.Feature | null, shown: boolean, dark: boolean) {
  const data: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: band ? [band] : [] };
  const source = map.getSource(ROOM_FLOOR_ID) as maplibregl.GeoJSONSource | undefined;
  if (source) source.setData(data);
  else {
    map.addSource(ROOM_FLOOR_ID, { type: "geojson", data });
    map.addLayer({
      id: ROOM_FLOOR_ID,
      type: "fill-extrusion",
      source: ROOM_FLOOR_ID,
      paint: { "fill-extrusion-base": ["get", "base"], "fill-extrusion-height": ["get", "top"], "fill-extrusion-opacity": 0.9 },
    });
  }
  map.setPaintProperty(ROOM_FLOOR_ID, "fill-extrusion-color", PALETTE[dark ? "dark" : "light"].pin);
  map.setLayoutProperty(ROOM_FLOOR_ID, "visibility", shown ? "visible" : "none");
}
