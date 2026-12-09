// key shared with assets/sw.js, which serves tiles and glyphs from it cache-first
export const TILE_CACHE = "iitb-campus-map-tiles-v1";

/** Tile [z, x, y] covering a [[w, s], [e, n]] box at each zoom. */
export function tilesIn([[w, s], [e, n]]: [[number, number], [number, number]], minZoom: number, maxZoom: number): [number, number, number][] {
  const tiles: [number, number, number][] = [];
  for (let z = minZoom; z <= maxZoom; z++) {
    const size = 2 ** z;
    const x = (lng: number) => Math.floor(((lng + 180) / 360) * size);
    const y = (lat: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * size);
    for (let tx = x(w); tx <= x(e); tx++) for (let ty = y(n); ty <= y(s); ty++) tiles.push([z, tx, ty]);
  }
  return tiles;
}

/** Fetches uncached URLs into the tile cache; background mode runs two at a time at low priority. */
export async function saveOffline(urls: string[], onProgress: (done: number, total: number) => void, { background = false } = {}): Promise<void> {
  const cache = await caches.open(TILE_CACHE);
  let done = 0;
  let failed = 0;
  const queue = [...urls];
  const worker = async () => {
    for (let url = queue.pop(); url; url = queue.pop()) {
      if (!(await cache.match(url))) {
        const res = await fetch(url, background ? ({ priority: "low" } as RequestInit) : undefined).catch(() => null);
        if (res?.ok) {
          // a controlling service worker has already saved it
          if (!navigator.serviceWorker?.controller) await cache.put(url, res);
        } else if (res?.status !== 404) failed++; // tiles outside the data are 404s
      }
      onProgress(++done, urls.length);
    }
  };
  await Promise.all(Array.from({ length: background ? 2 : 8 }, worker));
  if (failed) throw new Error(`${failed} files didn't download; try again on a better connection`);
}

type Connection = { saveData?: boolean; effectiveType?: string };

/** Background saves run only where they cost little: never with Data Saver on or on 2G. */
export function backgroundSaveAllowed(): boolean {
  const c = (navigator as Navigator & { connection?: Connection }).connection;
  return navigator.onLine && !c?.saveData && !/(^|-)2g$/.test(c?.effectiveType ?? "");
}

/** Runs f once the browser has nothing better to do (Safari has no requestIdleCallback: a few seconds later). */
export function whenIdle(f: () => void): void {
  if ("requestIdleCallback" in window) requestIdleCallback(f, { timeout: 10_000 });
  else setTimeout(f, 3000);
}
