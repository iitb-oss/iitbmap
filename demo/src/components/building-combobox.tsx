import * as React from "react";

import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Command, CommandList, CommandEmpty, CommandItem } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { decodeDigipin } from "@/lib/digipin";
import { searchMatches } from "@/lib/fuzzy";
import { MY_LOCATION_LABEL } from "@/lib/places";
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
  className?: string;
}

const NO_EXTRA: ExtraSuggestion[] = [];

const officeDetail = (alias: string) => {
  const hit = officeHit(alias);
  return hit && roomDetail(hit);
};

export function BuildingCombobox({ id, value, onValueChange, onAliasPick, buildingNames, extra = NO_EXTRA, placeholder, className }: BuildingComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [highlightedIndex, setHighlightedIndex] = React.useState(0);

  // the list lags the field, which shows each key at once
  const query = React.useDeferredValue(value);
  const items = React.useMemo(
    () => [
      // places first: people mostly search for a building
      ...searchMatches(query, buildingNames, BUILDING_ALIASES).map(({ name, alias }) => ({
        key: name,
        current: name === value,
        onSelect: () => {
          onValueChange(name);
          if (alias) onAliasPick?.(alias);
        },
        content: alias ? twoLine(alias, `in ${officeDetail(alias) ?? name}`) : highlightMatch(name, query),
      })),
      ...extra.map((s) => ({
        key: s.key,
        current: false,
        onSelect: s.onSelect,
        content: twoLine(s.label, s.detail),
      })),
    ],
    [extra, query, value, buildingNames, onValueChange, onAliasPick],
  );
  // a DIGIPIN and my location are places with no match
  const noMatch = !items.length && query === value && !!value.trim() && !decodeDigipin(value) && value.trim() !== MY_LOCATION_LABEL;
  const showPopover = open && (items.length > 0 || noMatch);

  React.useEffect(() => setHighlightedIndex(0), [items]);

  const listboxId = `${id}-listbox`;
  const optionId = (i: number) => `${id}-option-${i}`;

  function selectMatch(i: number) {
    if (!items[i]) return;
    items[i].onSelect();
    setOpen(false);
  }

  return (
    <Popover open={showPopover} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <Input
          id={id}
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          maxLength={120}
          role="combobox"
          aria-expanded={showPopover}
          aria-autocomplete="list"
          aria-controls={listboxId}
          aria-activedescendant={showPopover ? optionId(highlightedIndex) : undefined}
          className={className}
          onChange={(e) => {
            onValueChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              return;
            }
            if (!showPopover) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setHighlightedIndex((i) => Math.min(i + 1, items.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHighlightedIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              selectMatch(highlightedIndex);
            }
          }}
        />
      </PopoverAnchor>
      <PopoverContent
        className="w-auto max-w-[calc(100vw-24px)] min-w-(--radix-popover-trigger-width) p-0"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => {
          if (e.target instanceof HTMLElement && e.target.id === id) e.preventDefault();
        }}
      >
        <Command shouldFilter={false}>
          <CommandList id={listboxId}>
            <CommandEmpty className="px-3 py-3 text-left text-sm text-muted-foreground">
              No place matches. Try a short name like CSE, or <span className="pointer-coarse:hidden">right-click</span>
              <span className="hidden pointer-coarse:inline">press and hold</span> the map to drop a pin.
            </CommandEmpty>
            {items.map((item, i) => (
              <CommandItem
                key={item.key}
                id={optionId(i)}
                value={item.key}
                onSelect={() => selectMatch(i)}
                onMouseEnter={() => setHighlightedIndex(i)}
                className={cn((i === highlightedIndex || item.current) && "bg-accent text-accent-foreground")}
              >
                {item.content}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
