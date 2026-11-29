import { describe, expect, it } from "vitest";
import { directionsLink, readSharedRoute, writeSharedRoute } from "../demo/src/lib/route-url";
import { MY_LOCATION_LABEL } from "../demo/src/lib/places";
import { qrCardGroups } from "../demo/src/lib/qr-cards";

describe("shared demo route URLs", () => {
  it("reads a complete directions request", () => {
    expect(readSharedRoute(new URL("https://map.example/?from=Main+Gate&to=Library&profile=drive&route=2"))).toEqual({
      from: "Main Gate",
      to: "Library",
      profile: "drive",
      routeIndex: 2,
    });
  });

  it("requires both endpoints and defaults optional values", () => {
    expect(readSharedRoute(new URL("https://map.example/?from=Main+Gate"))).toBeNull();
    expect(readSharedRoute(new URL("https://map.example/?from=Main+Gate&to=Library"))).toEqual({
      from: "Main Gate",
      to: "Library",
      profile: "walk",
      routeIndex: 0,
    });
  });

  it("reads the QR short form as directions from my location to the page's place", () => {
    const link = directionsLink("https://map.example/iitbmap/", "Department of Physics");
    expect(link.href).toBe("https://map.example/iitbmap/b/department-of-physics/?directions");
    expect(readSharedRoute(link)).toEqual({ from: MY_LOCATION_LABEL, to: "Department of Physics", profile: "walk", routeIndex: 0 });
    expect(readSharedRoute(new URL("https://map.example/iitbmap/b/no-such-place/?directions"))).toBeNull();
    expect(readSharedRoute(new URL("https://map.example/iitbmap/?directions"))).toBeNull();
  });

  it("writes a compact URL without discarding unrelated state", () => {
    const url = writeSharedRoute(
      new URL("https://map.example/?theme=dark#map"),
      { from: "Main Gate", to: "Library", profile: "walk", routeIndex: 0 },
    );
    expect(url.href).toBe("https://map.example/?theme=dark&from=Main+Gate&to=Library&profile=walk#map");
  });

  it("sends every QR card's link to that card's place", () => {
    const names = qrCardGroups().flatMap((g) => g.cards.map((c) => c.name));
    const wrong = names.filter((n) => readSharedRoute(directionsLink("https://map.example/iitbmap/", n))?.to !== n);
    expect(wrong).toEqual([]);
  });
});
