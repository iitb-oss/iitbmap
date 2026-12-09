import * as React from "react";

/** Choices kept on the device, and what install looks like here. */
/** Chromium's beforeinstallprompt event; not in the DOM typings. */
export interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}
// iOS installs only via Safari's Share menu
const STANDALONE =
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const UA = navigator.userAgent;
// Safari has no install prompt
export const INSTALL_HINT = STANDALONE
  ? null
  : /iPhone|iPad|iPod/.test(UA)
    ? "Tap Share, then Add to Home Screen."
    : /Macintosh/.test(UA) && /Safari/.test(UA) && !/Chrome|Chromium|Edg|Firefox/.test(UA)
      ? "In Safari, choose File, then Add to Dock."
      : null;

export type ThemePref = "system" | "light" | "dark";
// key shared with the inline scripts in index.html and reach/index.html
const THEME_KEY = "iitbmap-theme";
export const DARK_QUERY = window.matchMedia("(prefers-color-scheme: dark)");

export function readThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === "light" || v === "dark") return v;
  } catch {
    // storage blocked: fall back to the system theme
  }
  return "system";
}

export function writeThemePref(pref: ThemePref): void {
  try {
    if (pref === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, pref);
  } catch {
    // storage blocked: the choice lasts for this visit only
  }
}

/** An on/off setting kept in localStorage. */
export function useStoredFlag(key: string, initial: boolean): [boolean, (on: boolean) => void] {
  const [on, setOn] = React.useState(() => {
    try {
      const v = localStorage.getItem(key);
      return v === null ? initial : v === "1";
    } catch {
      return initial;
    }
  });
  const set = (next: boolean) => {
    setOn(next);
    try {
      localStorage.setItem(key, next ? "1" : "0");
    } catch {
      // private mode: the choice lasts this visit
    }
  };
  return [on, set];
}
