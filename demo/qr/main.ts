import QRCode from "qrcode";
import { BUILDING_ALIASES } from "../src/lib/aliases";
import { BUILDING_GROUPS, FOOD_GROUPS } from "../src/lib/building-groups";
import { buildingSlug } from "../src/lib/building-url";
import { encodeDigipin } from "../src/lib/digipin";
import { searchMatches } from "../src/lib/fuzzy";
import { findPlaceCentroid } from "../src/lib/places";
import { directionsLink } from "../src/lib/route-url";
import { el } from "../src/lib/utils";

// canonical site: printed codes outlive any one deployment
const SITE = new URL("../", document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href);
const groups = [...BUILDING_GROUPS, { label: "Food", names: FOOD_GROUPS.flatMap((g) => g.names) }];
const root = document.getElementById("groups")!;
const LOGO = `${import.meta.env.BASE_URL}iitb-logo.svg`;

function addCard(grid: HTMLElement, name: string, slug: string, centroid: [number, number]) {
  const link = directionsLink(SITE, name).href;
  const card = el(grid, "article", { id: slug, className: "qr-card flex flex-col items-center gap-2 rounded-lg border bg-card p-3 text-center" });
  card.dataset.name = name;
  el(card, "div", { className: "name font-semibold leading-tight", textContent: name });
  const code = el(card, "a", { href: link, className: "qr-code aspect-square w-full max-w-44 rounded-md p-2", ariaLabel: `Directions to ${name}` });
  QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then((svg) => (code.innerHTML = svg));
  el(card, "div", { className: "muted text-xs text-muted-foreground", textContent: "Scan for walking or driving directions" });
  el(card, "div", { className: "muted font-mono text-xs", textContent: `DIGIPIN ${encodeDigipin(centroid)}` });
  const brand = el(card, "div", { className: "brand flex items-center gap-1.5 text-xs font-semibold tracking-wide" });
  el(brand, "img", { src: LOGO, alt: "IIT Bombay logo", className: "h-[1.6em] w-auto rounded-sm bg-white p-px" });
  brand.append("iitbmaps");
  const print = el(card, "button", { type: "button", className: "no-print mt-1 min-h-11 w-full rounded-md border text-sm font-medium hover:bg-accent", textContent: "Print", ariaLabel: `Print the QR code for ${name}` });
  print.onclick = () => {
    document.body.classList.add("print-one");
    card.classList.add("printing");
    window.print();
  };
}

for (const group of groups) {
  const section = el(root, "section", { className: "qr-group flex flex-col gap-3" });
  el(section, "h2", { className: "font-[family-name:var(--font-display)] text-xl font-semibold", textContent: group.label });
  const grid = el(section, "div", { className: "qr-grid grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" });
  for (const name of group.names) {
    const slug = buildingSlug(name);
    // one card per share page; first name wins, as in share-pages.ts
    if (document.getElementById(slug)) continue;
    const centroid = findPlaceCentroid(name);
    if (centroid) addCard(grid, name, slug, centroid);
  }
}

// print in the light theme; scanners need dark modules on light
let wasDark = false;
addEventListener("beforeprint", () => {
  wasDark = document.documentElement.classList.contains("dark");
  document.documentElement.classList.remove("dark");
});
addEventListener("afterprint", () => {
  document.documentElement.classList.toggle("dark", wasDark);
  document.body.classList.remove("print-one");
  document.querySelector(".printing")?.classList.remove("printing");
});
document.getElementById("print-all")!.onclick = () => window.print();

const filter = document.getElementById("filter") as HTMLInputElement;
const count = document.getElementById("count")!;
const cards = root.querySelectorAll<HTMLElement>(".qr-card");
const names = Array.from(cards, (card) => card.dataset.name!);
// the app's search: aliases, initialisms and typos
const applyFilter = () => {
  const hits = filter.value.trim() ? new Set(searchMatches(filter.value, names, BUILDING_ALIASES).map((m) => m.name)) : null;
  cards.forEach((card) => (card.hidden = !!hits && !hits.has(card.dataset.name!)));
  root.querySelectorAll<HTMLElement>(".qr-group").forEach((section) => (section.hidden = !section.querySelector(".qr-card:not([hidden])")));
  const shown = root.querySelectorAll(".qr-card:not([hidden])").length;
  count.textContent = hits ? `${shown} of ${cards.length} places` : `${cards.length} places`;
};
filter.oninput = applyFilter;
applyFilter();

// cards render after the browser's own jump to the hash
if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ block: "center" });
