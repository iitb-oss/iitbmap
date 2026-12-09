import * as React from "react";

/** Browser pieces of live guidance: the compass, keeping the screen on and the optional voice. */

type OrientationEventIOS = DeviceOrientationEvent & { webkitCompassHeading?: number };
type OrientationPermission = { requestPermission?: () => Promise<"granted" | "denied"> };

/** iOS shows the compass only after a tap asks; call from a click handler. Elsewhere it needs no asking. */
export function askForCompass(): void {
  if (typeof DeviceOrientationEvent === "undefined") return;
  (DeviceOrientationEvent as unknown as OrientationPermission).requestPermission?.().catch(() => {});
}

/** The way the phone's top points, degrees from north, to the nearest 15°; null with no compass. */
export function useHeading(active: boolean): number | null {
  const [heading, setHeading] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (!active) return;
    const onTurn = (e: Event) => {
      const o = e as OrientationEventIOS;
      // only a phone held up faces where the user does; otherwise fall back to compass points
      if (o.beta === null || Math.abs(o.beta) > 65 || Math.abs(o.gamma ?? 0) > 35) {
        setHeading(null);
        return;
      }
      // iOS gives the compass directly; Android's absolute event gives alpha counter-clockwise from north
      const h = o.webkitCompassHeading ?? (o.absolute && o.alpha !== null ? 360 - o.alpha : null);
      // rounded, so a shaking hand doesn't render per event
      if (h !== null) setHeading(Math.round(h / 15) * 15 % 360);
    };
    const type = "ondeviceorientationabsolute" in window ? "deviceorientationabsolute" : "deviceorientation";
    window.addEventListener(type, onTurn);
    return () => {
      window.removeEventListener(type, onTurn);
      setHeading(null); // the next walk must not start from where this one faced
    };
  }, [active]);
  return active ? heading : null;
}

/** Keeps the screen on while active: a locked phone stops the page, and with it the directions. */
export function useWakeLock(active: boolean): void {
  React.useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    // the lock lapses whenever the page is hidden; take it again on return
    const take = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then(
        (l) => {
          if (done) l.release().catch(() => {});
          else lock = l;
        },
        () => {}, // low battery or a denied policy: the directions still work while the screen is on
      );
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      done = true;
      lock?.release().catch(() => {});
      document.removeEventListener("visibilitychange", take);
    };
  }, [active]);
}

/** Says the text in the phone's own voice, cutting off whatever it was saying. */
export function speak(text: string): void {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}
