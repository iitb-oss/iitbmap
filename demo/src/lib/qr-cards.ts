import { BUILDING_GROUPS, FOOD_GROUPS } from "./building-groups";
import { buildingSlug } from "./building-url";
import { findPlaceCentroid, placeForSlug } from "./places";

export interface QrCard {
  name: string;
  slug: string;
  centroid: [number, number];
}

/** The qr/ page's cards by group, one per share page. */
export function qrCardGroups(): { label: string; cards: QrCard[] }[] {
  const seen = new Set<string>();
  const groups = [...BUILDING_GROUPS, { label: "Food", names: FOOD_GROUPS.flatMap((g) => g.names) }];
  return groups.map(({ label, names }) => ({
    label,
    cards: names.flatMap((n) => {
      const slug = buildingSlug(n);
      if (seen.has(slug)) return [];
      const name = placeForSlug(slug);
      const centroid = name && findPlaceCentroid(name);
      if (!name || !centroid) return [];
      seen.add(slug);
      return [{ name, slug, centroid }];
    }),
  }));
}
