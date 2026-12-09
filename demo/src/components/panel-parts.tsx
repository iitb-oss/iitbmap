import * as React from "react";
import { ArrowUp, ChevronDown, CornerUpLeft, CornerUpRight, MapPin, Undo2 } from "lucide-react";

import type { FoodProps } from "../../../src/index";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { encodeDigipin } from "@/lib/digipin";
import { MESS_MENU, https } from "@/lib/food-popup";
import { cn } from "@/lib/utils";

export function LabeledInput({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function DigipinHint({ label, place }: { label: string; place: [number, number] | null | undefined }) {
  if (!place) return null;
  return (
    <details className="-mt-1 px-1 text-xs text-muted-foreground">
      <summary className="cursor-pointer py-3.5">
        {label} · DIGIPIN <span className="font-mono select-all">{encodeDigipin(place)}</span>
      </summary>
      <p className="pb-1">India Post's code for this exact spot. Paste it into From or To, here or in any DIGIPIN app.</p>
    </details>
  );
}

export const NEW_TAB = <span className="sr-only"> (opens in a new tab)</span>;
export const LINK = "rounded-sm underline underline-offset-4 outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

/** A food place's floor, hours and order links, in the panel: the map popup with them is out of reach without sight. */
export function FoodDetails({ p }: { p: FoodProps }) {
  const web = https(p.web);
  const stores = [["Android", https(p.android)], ["iPhone", https(p.ios)]].filter((l): l is [string, string] => !!l[1]);
  return (
    <div className="-mt-1 flex flex-col gap-1 px-1 text-sm">
      {/* "09:00 to 23:00": a hyphen between times is read as minus */}
      {(p.floor || p.hours) && <p className="text-muted-foreground">{[p.floor, p.hours?.replace(/(\w)-(\w)/g, "$1 to $2")].filter(Boolean).join(" · ")}</p>}
      {p.amenity === "mess" && (
        <a href={MESS_MENU} target="_blank" rel="noopener" className={cn(LINK, "self-start py-3")}>
          Mess menu on InstiApp{NEW_TAB}
        </a>
      )}
      {p.app && (
        <p>
          Order on {p.app}
          {stores.map(([label, href]) => (
            <React.Fragment key={label}>
              {" · "}
              <a href={href} target="_blank" rel="noopener" aria-label={`${p.app} for ${label} (opens in a new tab)`} className={cn(LINK, "inline-flex min-h-11 min-w-11 items-center")}>
                {label}
              </a>
            </React.Fragment>
          ))}
        </p>
      )}
      {web && (
        <a href={web} target="_blank" rel="noopener" className={cn(LINK, "self-start py-3")}>
          Order online{NEW_TAB}
        </a>
      )}
    </div>
  );
}

/** The arrow for a step's text, so the banner reads at a glance. */
export function TurnIcon({ text }: { text: string }) {
  const Icon = text.startsWith("Arrive") ? MapPin : text.includes("U-turn") ? Undo2 : / left/.test(text) ? CornerUpLeft : / right/.test(text) ? CornerUpRight : ArrowUp;
  return <Icon className="size-5 shrink-0" aria-hidden />;
}

/** The folded panel's one line; a tap unfolds it. */
export function FoldedLine({ title, subtitle, label, className, onClick }: { title: React.ReactNode; subtitle?: string; label: string; className?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      id="foldedLine"
      className={cn("flex min-h-11 items-center gap-2 rounded-md border px-3 py-1.5 text-left outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring", className)}
      aria-expanded={false}
      onClick={onClick}
    >
      <span className="min-w-0 flex-1">
        {/* wraps, so large text keeps the place and the distance */}
        <span className="block text-sm font-medium break-words">{title}</span>
        {subtitle && <span className="block text-xs break-words text-muted-foreground">{subtitle}</span>}
      </span>
      <ChevronDown className="size-4 shrink-0" aria-hidden />
      <span className="sr-only">{label}</span>
    </button>
  );
}
