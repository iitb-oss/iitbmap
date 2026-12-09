/** What #announcer says; a changed key is read, so the same words twice are read twice. */
export interface Announcement {
  key: string;
  text: string;
}

export interface StatusInput {
  /** following a route live */
  guiding: boolean;
  /** the latest guidance cue; turns go to the screen reader only if the phone's voice isn't saying them */
  cue: { n: number; text: string } | null;
  announceTurns: boolean;
  voice: boolean;
  offCampus: boolean;
  gate: string;
  /** finding the user's location, with no error shown */
  locating: boolean;
  geoDenied: boolean;
  /** the routes found, when the route is on show: "1 route from X to Y. Route 1: ..." */
  routeSummary: string | null;
  /** a place picked from a list, a chip or the map, when it is on show */
  placeSpoken: string | null;
}

export const GEO_DENIED = "Location access is off. Allow it for this site, or type where you are in From.";
export const gateNoteText = (gate: string) => `Your location isn't available, so directions start from ${gate}.`;

const SILENT: Announcement = { key: "", text: "" };
const said = (text: string): Announcement => ({ key: text, text });

/** The one status line, most urgent first: live turns, then off campus, locating, routes found, a picked place. */
export function spokenStatus(s: StatusInput): Announcement {
  if (s.guiding) return s.announceTurns && !s.voice && s.cue ? { key: `cue${s.cue.n}`, text: s.cue.text } : SILENT;
  if (s.offCampus) return { key: "off", text: `You're outside IIT Bombay, so directions can't start from where you are. Use the button Start from ${s.gate}.` };
  if (s.locating) return { key: "locating", text: s.geoDenied ? GEO_DENIED : "Finding your location" };
  if (s.routeSummary) return said(s.routeSummary);
  if (s.placeSpoken) return said(s.placeSpoken);
  return SILENT;
}
