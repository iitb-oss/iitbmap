import type maplibregl from "maplibre-gl";
import { BUILDINGS_SOURCE_ID, FOOD_SOURCE_ID, LANDMARKS_SOURCE_ID, PINS_SOURCE_ID, storeysByName } from "../../../src/index";
import { placeLink } from "@/lib/building-url";
import { encodeDigipin } from "@/lib/digipin";
import { el } from "@/lib/utils";

/** ?review: a map tap opens a correct/wrong form that posts to a Google Sheet. */
export const REVIEW_ENABLED = new URLSearchParams(window.location.search).has("review");

// Apps Script web app, demo/feedback-sheet.gs
const FEEDBACK_URL = import.meta.env.VITE_FEEDBACK_URL;
const NAME_KEY = "iitbmap-reviewer";
const APP = new URL(import.meta.env.BASE_URL, location.origin);

interface Target {
  place: string;
  kind: string;
  shown: string; // what the map says
  hours?: string;
}

const BUILDING_SOURCES = new Set([BUILDINGS_SOURCE_ID, LANDMARKS_SOURCE_ID, PINS_SOURCE_ID]);

function describe(f: maplibregl.MapGeoJSONFeature | undefined): Target {
  const p = f?.properties ?? {};
  if (!f || !p.name) return { place: "", kind: "spot", shown: "" };
  const place = p.name;
  if (f.source === FOOD_SOURCE_ID) return { place, kind: "food place", shown: [p.floor, p.hours, p.app && `on ${p.app}`].filter(Boolean).join(", "), hours: p.hours };
  // by name: landmark parts and pins carry no storeys of their own
  if (BUILDING_SOURCES.has(f.source)) return { place, kind: "building", shown: storeysByName().get(place) ?? "" };
  const layer = f.sourceLayer ?? f.source;
  return { place, kind: layer === "streets" ? "road" : layer, shown: "" };
}

const FIELD = "rounded-md border border-input bg-background px-2 min-h-11";
const field = (parent: HTMLElement, text: string, props: Record<string, unknown>) =>
  el(el(parent, "label", { className: "grid gap-1 text-muted-foreground", textContent: text }), "input", { className: FIELD, ...props });

const BUTTON = "rounded-md border border-border px-3 min-h-11 text-sm font-medium aria-pressed:bg-primary aria-pressed:text-primary-foreground";

function form(t: Target, at: [number, number], close: () => void): HTMLElement {
  const digipin = encodeDigipin(at);
  const root = document.createElement("div");
  root.className = "grid gap-2 text-[13px] w-64";
  el(root, "div", { className: "font-medium", textContent: t.place || `This spot (${digipin})` });
  if (t.place) el(root, "div", { className: "text-muted-foreground", textContent: [t.kind, t.shown].filter(Boolean).join(": ") });

  let verdict = "";
  const row = el(root, "div", { className: "flex gap-2" });
  const choices = (t.place ? ["Correct", "Wrong"] : ["Missing building here", "Other"]).map((label) => {
    const b = el(row, "button", { type: "button", className: BUTTON, textContent: label, ariaPressed: "false" });
    b.onclick = () => {
      verdict = label;
      for (const c of choices) c.ariaPressed = String(c === b);
      fix.hidden = label === "Correct";
      send.disabled = false;
      resetConfirm(); // a new verdict asks for confirming again
    };
    return b;
  });
  // revealed by Wrong
  const fix = el(root, "div", { className: "grid gap-2", hidden: true });
  const isFood = t.kind === "food place";
  const fixName = field(fix, t.place ? "Correct name" : "Building name", { placeholder: t.place || "e.g. Hostel 21" });
  let fixFloors: HTMLInputElement | undefined, hoursIn: HTMLInputElement[] | undefined;
  if (isFood) {
    // prefill a single span only; split shifts go in the comment
    const [, open = "", shut = ""] = t.hours?.match(/^(\d\d:\d\d)-(\d\d:\d\d)$/) ?? [];
    const row = el(fix, "div", { className: "grid grid-cols-2 gap-2" });
    hoursIn = [field(row, "Opens", { type: "time", value: open }), field(row, "Closes", { type: "time", value: shut })];
  } else if (t.kind !== "road") {
    // Indian count: G+3 is 3
    fixFloors = field(fix, "Floors above ground (G+?)", { type: "number", min: "0", max: "40", inputMode: "numeric",
      placeholder: t.shown ? `Map says ${t.shown}` : "0 for ground floor only" });
  }
  const comment = el(root, "textarea", { rows: 3, placeholder: "Anything else? Position, entrance, days closed...", ariaLabel: "Comment", className: "rounded-md border border-input bg-background p-2" });
  const name = el(root, "input", { value: localStorage.getItem(NAME_KEY) ?? "", placeholder: "Your name (optional)", ariaLabel: "Your name", autocomplete: "name", className: FIELD });
  const send = el(root, "button", { type: "button", disabled: true, className: `${BUTTON} bg-primary text-primary-foreground disabled:opacity-50`, textContent: "Send" });
  const status = el(root, "div", { className: "text-muted-foreground", role: "status" });

  // a second press sends, so a stray tap can't post (WCAG 3.3.6); any edit asks again
  let confirming = false;
  function resetConfirm() {
    confirming = false;
    send.textContent = "Send";
  }
  root.addEventListener("input", resetConfirm);
  send.onclick = async () => {
    if (!confirming) {
      confirming = true;
      send.textContent = "Confirm and send";
      status.textContent = "Check your answers, then press Confirm and send.";
      return;
    }
    const reviewer = name.value.trim();
    localStorage.setItem(NAME_KEY, reviewer);
    send.disabled = true;
    status.textContent = "Sending...";
    const hours = hoursIn?.some((i) => i.value) ? hoursIn.map((i) => i.value || "?").join("-") : "";
    const body = {
      reviewer, place: t.place, kind: t.kind, shown: t.shown, verdict, comment: comment.value.trim(),
      ...(!fix.hidden && {
        suggested_name: fixName.value.trim(),
        suggested_floors: fixFloors?.value ? `G+${fixFloors.value}` : "",
        // skip the untouched prefill
        suggested_hours: hours !== t.hours ? hours : "",
      }),
      lat: at[1], lng: at[0], digipin,
      // buildings and food places have share pages; anything else opens at its DIGIPIN
      url: String(t.kind === "building" || t.kind === "food place" ? placeLink(APP, t.place) : new URL(`?to=${digipin}`, APP)),
    };
    try {
      // text/plain skips the CORS preflight Apps Script can't answer
      const res = await fetch(FEEDBACK_URL!, { method: "POST", body: JSON.stringify(body) });
      if (!res.ok) throw new Error(String(res.status));
      status.textContent = "Thanks, saved.";
      setTimeout(close, 1200);
    } catch {
      send.disabled = false;
      status.textContent = "Couldn't send. Check your connection and press Confirm and send again.";
    }
  };
  return root;
}

export function installReview(map: maplibregl.Map, Popup: typeof maplibregl.Popup): void {
  const banner = document.createElement("div");
  banner.className = "maplibregl-ctrl maplibregl-ctrl-group max-w-64 p-2 text-[13px]";
  banner.textContent = FEEDBACK_URL
    ? "Review mode: tap a building, road or food place to mark it correct or wrong. Tap an empty spot to report a missing building."
    : "Review mode isn't set up: this build has no feedback sheet (VITE_FEEDBACK_URL).";
  map.addControl({ onAdd: () => banner, onRemove: () => banner.remove() }, "bottom-left");
  if (!FEEDBACK_URL) return;

  map.on("click", (e) => {
    // topmost named feature wins: food over buildings over roads
    const hits = map.queryRenderedFeatures(e.point);
    const t = describe(hits.find((f) => f.properties?.name) ?? hits[0]);
    const at = e.lngLat.toArray();
    // the form grows on Wrong: put the point low and open above it
    map.easeTo({ center: e.lngLat, offset: [0, map.getContainer().clientHeight * 0.35] });
    const popup = new Popup({ maxWidth: "300px", focusAfterOpen: true, anchor: "bottom" }).setLngLat(e.lngLat);
    popup.setDOMContent(form(t, at, () => popup.remove())).addTo(map);
    // focus was in the form; hand it back to the map rather than <body>
    popup.on("close", () => map.getCanvas().focus());
  });
}
