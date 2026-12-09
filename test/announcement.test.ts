import { describe, expect, it } from "vitest";
import { spokenStatus, type StatusInput } from "../demo/src/lib/announcement";

const base: StatusInput = {
  guiding: false,
  cue: null,
  announceTurns: true,
  voice: false,
  offCampus: false,
  gate: "Main Gate (Gate 2)",
  locating: false,
  geoDenied: false,
  routeSummary: null,
  placeSpoken: null,
};

describe("spokenStatus", () => {
  it("says nothing by default", () => expect(spokenStatus(base)).toEqual({ key: "", text: "" }));

  it("reads each cue under its own key, so repeated words are read again", () => {
    const a = spokenStatus({ ...base, guiding: true, cue: { n: 1, text: "Turn left" } });
    const b = spokenStatus({ ...base, guiding: true, cue: { n: 2, text: "Turn left" } });
    expect(a.text).toBe("Turn left");
    expect(a.key).not.toBe(b.key);
  });

  it("leaves turns to the phone's voice, or to nobody when turns are off", () => {
    const cue = { n: 1, text: "Turn left" };
    expect(spokenStatus({ ...base, guiding: true, cue, voice: true }).text).toBe("");
    expect(spokenStatus({ ...base, guiding: true, cue, announceTurns: false }).text).toBe("");
  });

  it("while guiding, says only turns, never the route summary again", () => {
    expect(spokenStatus({ ...base, guiding: true, routeSummary: "1 route" }).text).toBe("");
  });

  it("puts off campus before locating, locating before routes, routes before a place", () => {
    const all = { ...base, offCampus: true, locating: true, routeSummary: "1 route", placeSpoken: "Hostel 1" };
    expect(spokenStatus(all).key).toBe("off");
    expect(spokenStatus({ ...all, offCampus: false }).text).toBe("Finding your location");
    expect(spokenStatus({ ...all, offCampus: false, locating: false }).text).toBe("1 route");
    expect(spokenStatus({ ...all, offCampus: false, locating: false, routeSummary: null }).text).toBe("Hostel 1");
  });

  it("says how to turn location back on when it's denied", () => {
    expect(spokenStatus({ ...base, locating: true, geoDenied: true }).text).toMatch(/Location access is off/);
  });
});
