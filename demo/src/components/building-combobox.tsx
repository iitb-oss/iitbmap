import * as React from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { decodeDigipin } from "@/lib/digipin";
import { searchMatches } from "@/lib/fuzzy";
import { isMyLocation } from "@/lib/places";
import { BUILDING_ALIASES } from "@/lib/aliases";
import { officeHit, roomDetail } from "@/lib/rooms";

function highlightMatch(name: string, query: string): React.ReactNode {
  const i = name.toLowerCase().indexOf(query.toLowerCase());
  if (!query || i === -1) return name;
  return (
    // one element; the row's flex gap would split the name around the match
    <span>
      {name.slice(0, i)}
      <mark className="bg-transparent font-semibold text-primary">{name.slice(i, i + query.length)}</mark>
      {name.slice(i + query.length)}
    </span>
  );
}

function twoLine(label: string, detail: string): React.ReactNode {
  return (
    <span className="flex flex-col">
      <span className="font-medium">{label}</span>
      <span className="text-xs text-muted-foreground">{detail}</span>
    </span>
  );
}

/** A suggestion listed after the name matches, such as a room. */
export interface ExtraSuggestion {
  key: string;
  label: string;
  detail: string;
  onSelect: () => void;
}

interface BuildingComboboxProps {
  id?: string;
  value: string;
  onValueChange: (value: string) => void;
  /** after onValueChange, when the pick matched by an alias */
  onAliasPick?: (alias: string) => void;
  buildingNames: string[];
  extra?: ExtraSuggestion[];
  placeholder?: string;
  /** the field's name; the placeholder vanishes once there is text */
  label: string;
  className?: string;
}

const NO_EXTRA: ExtraSuggestion[] = [];

const officeDetail = (alias: string) => {
  const hit = officeHit(alias);
  return hit && roomDetail(hit);
};

export function BuildingCombobox({ id, value, onValueChange, onAliasPick, buildingNames, extra = NO_EXTRA, placeholder, label, className }: BuildingComboboxProps) {
  const [open, setOpen] = React.useState(false);
  // none until an arrow key picks one; Enter alone takes the first
  const [highlightedIndex, setHighlightedIndex] = React.useState(-1);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const listRef = React.useRef<HTMLUListElement>(null);

  // the list lags the field, which shows each key at once
  const query = React.useDeferredValue(value);
  const items = React.useMemo(
    () => [
      // places first: people mostly search for a building
      ...searchMatches(query, buildingNames, BUILDING_ALIASES).map(({ name, alias }) => ({
        key: name,
        name,
        current: name === value,
        onSelect: () => {
          onValueChange(name);
          if (alias) onAliasPick?.(alias);
        },
        content: alias ? twoLine(alias, `in ${officeDetail(alias) ?? name}`) : highlightMatch(name, query),
      })),
      ...extra.map((s) => ({
        key: s.key,
        name: s.label,
        current: false,
        onSelect: s.onSelect,
        content: twoLine(s.label, s.detail),
      })),
    ],
    [extra, query, value, buildingNames, onValueChange, onAliasPick],
  );
  // a DIGIPIN and my location are places with no match
  const noMatch = !items.length && query === value && !!value.trim() && !decodeDigipin(value) && !isMyLocation(value);
  const showList = open && items.length > 0;

  React.useEffect(() => setHighlightedIndex(-1), [items]);
  React.useEffect(() => {
    if (showList && highlightedIndex >= 0) document.getElementById(optionId(highlightedIndex))?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showList, highlightedIndex]);
  // on click, not pointerdown: the list is in the flow and would move the tapped control mid-tap
  React.useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      const t = e.target as Node;
      if (t !== inputRef.current && !listRef.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [open]);
  // the count after typing settles, not per key
  const [spoken, setSpoken] = React.useState("");
  const count = !open || !value.trim() ? "" : noMatch ? "No place matches." : items.length ? `${items.length} suggestion${items.length === 1 ? "" : "s"}` : "";
  React.useEffect(() => {
    const timer = setTimeout(() => setSpoken(count), 700);
    return () => clearTimeout(timer);
  }, [count]);

  const listboxId = `${id}-listbox`;
  const optionId = (i: number) => `${id}-option-${i}`;

  function selectMatch(i: number) {
    if (!items[i]) return;
    items[i].onSelect();
    setOpen(false);
    // focus often stays in the field (a phone screen reader's double tap), which says nothing of the pick
    setSpoken(`${items[i].name} selected`);
  }

  return (
    <>
      <Input
        ref={inputRef}
        id={id}
        value={value}
        placeholder={placeholder}
        aria-label={label}
        autoComplete="off"
        maxLength={120}
        role="combobox"
        aria-expanded={showList}
        aria-autocomplete="list"
        aria-controls={showList ? listboxId : undefined}
        aria-activedescendant={showList && highlightedIndex >= 0 ? optionId(highlightedIndex) : undefined}
        className={className}
        onChange={(e) => {
          onValueChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        // Tab to another control closes it; focus going nowhere (a screen reader's swipe) doesn't
        onBlur={(e) => {
          if (e.relatedTarget && !listRef.current?.contains(e.relatedTarget)) setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setOpen(false);
            return;
          }
          if (!showList) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHighlightedIndex((i) => Math.min(i + 1, items.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlightedIndex((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            // list lags the field; match the typed text afresh
            const typed = highlightedIndex < 0 && query !== value ? searchMatches(value, buildingNames, BUILDING_ALIASES)[0] : undefined;
            if (!typed) return selectMatch(Math.max(highlightedIndex, 0));
            onValueChange(typed.name);
            if (typed.alias) onAliasPick?.(typed.alias);
            setOpen(false);
            setSpoken(`${typed.name} selected`);
          }
        }}
      />
      {/* not portaled (a screen reader swipes from the field into it), not cmdk (breaks aria-activedescendant) */}
      {showList && (
        <ul
          ref={listRef}
          id={listboxId}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="order-last max-h-64 basis-full overflow-x-hidden overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground"
        >
          {items.map((item, i) => (
            <li
              key={item.key}
              id={optionId(i)}
              role="option"
              aria-selected={i === highlightedIndex}
              // keep focus in the field
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => selectMatch(i)}
              onMouseEnter={() => setHighlightedIndex(i)}
              className={cn(
                "relative flex min-h-11 cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm select-none",
                (i === highlightedIndex || item.current) && "bg-accent text-accent-foreground",
              )}
            >
              {item.content}
            </li>
          ))}
        </ul>
      )}
      {open && noMatch && (
        <p className="order-last basis-full px-1 text-sm text-muted-foreground">
          No place matches. Try a short name like CSE, type a DIGIPIN, or <span className="pointer-coarse:hidden">right-click</span>
          <span className="hidden pointer-coarse:inline">press and hold</span> the map to drop a pin.
        </p>
      )}
      <p role="status" className="sr-only">
        {spoken}
      </p>
    </>
  );
}
