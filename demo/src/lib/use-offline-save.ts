import * as React from "react";
import type maplibregl from "maplibre-gl";

import { CAMPUS_SOURCE_ID, MAX_ZOOM, MIN_ZOOM } from "../../../src/index";
import { backgroundSaveAllowed, saveOffline, tilesIn, whenIdle } from "./offline";
import { toErrorMessage } from "./utils";

// the service worker serves saved tiles, and it runs in production builds only
export const OFFLINE_OK = "caches" in window && "serviceWorker" in navigator && !import.meta.env.DEV;
// the glyphs the labels use: Latin and general punctuation
const GLYPH_RANGES = ["0-255", "8192-8447"];

type OfflineState = { phase: "idle" | "saving" | "saved" | "failed"; text: string };

/** Saves the campus for offline use: from Settings, and in the background once ready. */
export function useOfflineSave(mapRef: React.RefObject<maplibregl.Map | null>, ready: boolean): { offline: OfflineState; saveForOffline: () => Promise<void> } {
  const [offline, setOffline] = React.useState<OfflineState>({ phase: "idle", text: "" });
  /** What the live style fetches: its tile source over the campus, and the glyphs of every font stack it uses. */
  const offlineUrls = (map: maplibregl.Map): string[] => {
    const style = map.getStyle();
    const source = style.sources[CAMPUS_SOURCE_ID] as maplibregl.VectorSourceSpecification;
    const tileUrl = source.tiles![0];
    const stacks = new Set(
      style.layers.flatMap((l) => {
        const font = l.type === "symbol" ? l.layout?.["text-font"] : undefined;
        return Array.isArray(font) && font.every((f) => typeof f === "string") ? [font.join(",")] : [];
      }),
    );
    const bounds = map.getMaxBounds()!;
    return [
      ...tilesIn([bounds.getSouthWest().toArray(), bounds.getNorthEast().toArray()], source.minzoom ?? MIN_ZOOM, source.maxzoom ?? MAX_ZOOM).map(
        ([z, x, y]) => tileUrl.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y)),
      ),
      ...[...stacks].flatMap((stack) => GLYPH_RANGES.map((range) => style.glyphs!.replace("{fontstack}", stack).replace("{range}", range))),
    ];
  };
  const saveForOffline = async () => {
    const map = mapRef.current;
    if (!map) return;
    const urls = offlineUrls(map);
    if (!navigator.onLine) {
      setOffline({ phase: "failed", text: "You're offline. Connect to the internet to save the map." });
      return;
    }
    setOffline({ phase: "saving", text: "Saving…" });
    try {
      await saveOffline(urls, (done, total) => {
        const text = `Saving… ${Math.round((done / total) * 100)}%`;
        // same percent, same state: no render per tile
        setOffline((s) => (s.text === text ? s : { phase: "saving", text }));
      });
      setOffline({ phase: "saved", text: "Saved. The map now works without a connection." });
    } catch (err) {
      setOffline({ phase: "failed", text: err instanceof DOMException && err.name === "QuotaExceededError" ? "This device is out of storage space." : toErrorMessage(err) });
    }
  };

  // after the first draw, when idle; saved tiles are skipped, so later visits only check the cache
  React.useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !OFFLINE_OK) return;
    let cancelled = false;
    map.once("idle", () =>
      whenIdle(() => {
        if (cancelled || !backgroundSaveAllowed()) return;
        saveOffline(offlineUrls(map), () => {}, { background: true }).then(
          () => !cancelled && setOffline((s) => (s.phase === "idle" ? { phase: "saved", text: "Saved. The map works without a connection." } : s)),
          () => {}, // a dropped connection: the next visit carries on
        );
      }),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  return { offline, saveForOffline };
}
