import QRCode from "qrcode";
import { BUILDING_ALIASES } from "../src/lib/aliases";
import { encodeDigipin } from "../src/lib/digipin";
import { searchMatches } from "../src/lib/fuzzy";
import { qrCardGroups } from "../src/lib/qr-cards";
import { imagePdf } from "../src/lib/pdf";
import { directionsLink } from "../src/lib/route-url";
import { downloadBlob, el } from "../src/lib/utils";

// canonical site: printed codes outlive any one deployment
const SITE = new URL("../", document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href);
const root = document.getElementById("groups")!;
// copies are said here; the button's own new name often isn't read
const said = el(document.body, "p", { role: "status", className: "sr-only" });
const LOGO = `${import.meta.env.BASE_URL}iitb-logo.svg`;

const NOTE = "Scan for walking or driving directions";
const BRAND = "iitbmaps";
type Row = [height: number, draw: (y: number) => void];
const SANS = '"IBM Plex Sans", system-ui, sans-serif';
const FONTS = { name: `600 60px ${SANS}`, note: `400 30px ${SANS}`, pin: '400 30px "IBM Plex Mono", ui-monospace, monospace', brand: `600 36px ${SANS}` };

/** The card as a 1000px-wide image, black on white in either theme. */
async function cardCanvas(name: string, link: string, digipin: string): Promise<HTMLCanvasElement> {
  const W = 1000, PAD = 70, QR = 720, LINE = 72, LOGO_H = 56;
  const logo = Object.assign(new Image(), { src: LOGO });
  const [qr] = await Promise.all([QRCode.toCanvas(link, { width: QR, margin: 0, errorCorrectionLevel: "M" }), logo.decode(), ...Object.values(FONTS).map((font) => document.fonts.load(font))]);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  ctx.font = FONTS.name;
  const lines = [""];
  for (const word of name.split(" ")) {
    const joined = `${lines.at(-1)} ${word}`.trim();
    if (lines.at(-1) && ctx.measureText(joined).width > W - 2 * PAD) lines.push(word);
    else lines[lines.length - 1] = joined;
  }
  const text = (line: string, font: string, height: number): Row => [height, (y) => ((ctx.font = font), ctx.fillText(line, W / 2, y + height / 2))];
  const rows: Row[] = [
    ...lines.map((line) => text(line, FONTS.name, LINE)),
    [30 + QR + 40, (y) => ctx.drawImage(qr, (W - QR) / 2, y + 30, QR, QR)],
    text(NOTE, FONTS.note, 46),
    text(digipin, FONTS.pin, 46),
    [24 + LOGO_H, (y) => {
      ctx.font = FONTS.brand;
      const logoW = (LOGO_H * logo.naturalWidth) / logo.naturalHeight, gap = 16;
      const x = (W - logoW - gap - ctx.measureText(BRAND).width) / 2;
      ctx.drawImage(logo, x, y + 24, logoW, LOGO_H);
      ctx.textAlign = "left";
      ctx.fillText(BRAND, x + logoW + gap, y + 24 + LOGO_H / 2);
    }],
  ];
  canvas.width = W;
  // sizing the canvas resets the context
  canvas.height = 2 * PAD + rows.reduce((sum, [height]) => sum + height, 0);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, canvas.height);
  ctx.fillStyle = "#000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let y = PAD;
  for (const [height, draw] of rows) draw(y), (y += height);
  return canvas;
}

const pngBlob = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!)));

function addCard(grid: HTMLElement, name: string, slug: string, centroid: [number, number]) {
  const link = directionsLink(SITE, name).href;
  const card = el(grid, "article", { id: slug, className: "qr-card flex flex-col items-center gap-2 rounded-lg border bg-card p-3 text-center" });
  card.dataset.name = name;
  el(card, "h3", { className: "name font-semibold leading-tight", textContent: name });
  const code = el(card, "a", { href: link, className: "qr-code aspect-square w-full max-w-44 rounded-md p-2", ariaLabel: `Directions to ${name}` });
  // the link's label says where it goes; the squares say nothing
  QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then((svg) => (code.innerHTML = svg.replace("<svg", '<svg aria-hidden="true"')));
  el(card, "div", { className: "muted text-xs text-muted-foreground", textContent: NOTE });
  const digipin = `DIGIPIN ${encodeDigipin(centroid)}`;
  el(card, "div", { className: "muted font-mono text-xs", textContent: digipin });
  const brand = el(card, "div", { className: "brand flex items-center gap-1.5 text-xs font-semibold tracking-wide" });
  el(brand, "img", { src: LOGO, alt: "", className: "h-[1.6em] w-auto rounded-sm bg-white p-px" });
  brand.append(BRAND);
  // two per row fit a phone's card
  const actions = el(card, "div", { className: "no-print mt-1 grid w-full grid-cols-2 gap-1.5" });
  const action = (label: string, verb: string, run: (button: HTMLButtonElement) => void) => {
    const button = el(actions, "button", { type: "button", className: "min-h-11 rounded-md border text-sm font-medium hover:bg-accent", textContent: label, ariaLabel: `${verb} the QR code for ${name}` });
    button.onclick = () => run(button);
  };
  const image = () => cardCanvas(name, link, digipin);
  action("Copy", "Copy", async (button) => {
    // the clipboard takes the promise: the write must start inside the click
    const done = await navigator.clipboard.write([new ClipboardItem({ "image/png": image().then(pngBlob) })]).then(() => "Copied", () => "Copy failed");
    const label = button.ariaLabel;
    button.textContent = button.ariaLabel = done;
    said.textContent = done === "Copied" ? `QR code for ${name} copied` : `Couldn't copy the QR code for ${name}`;
    setTimeout(() => ((button.textContent = "Copy"), (button.ariaLabel = label)), 1500);
  });
  action("PNG", "Download a PNG of", async () => downloadBlob(await pngBlob(await image()), `${slug}-qr.png`));
  action("PDF", "Download a PDF of", async () => {
    const canvas = await image();
    downloadBlob(await imagePdf(canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height)), `${slug}-qr.pdf`);
  });
  action("Print", "Print", () => {
    document.body.classList.add("print-one");
    card.classList.add("printing");
    window.print();
  });
}

for (const group of qrCardGroups()) {
  const section = el(root, "section", { className: "qr-group flex flex-col gap-3" });
  el(section, "h2", { className: "font-[family-name:var(--font-display)] text-xl font-semibold", textContent: group.label });
  const grid = el(section, "div", { className: "qr-grid grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" });
  for (const card of group.cards) addCard(grid, card.name, card.slug, card.centroid);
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
  // the count is a status: said after typing settles, not per key
  clearTimeout(countTimer);
  countTimer = setTimeout(() => (count.textContent = hits ? `${shown} of ${cards.length} places` : `${cards.length} places`), hits ? 700 : 0);
};
let countTimer: ReturnType<typeof setTimeout> | undefined;
filter.oninput = applyFilter;
applyFilter();

// cards render after the browser's own jump to the hash
if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ block: "center" });
