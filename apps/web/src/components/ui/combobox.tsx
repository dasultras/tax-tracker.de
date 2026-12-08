"use client";

import { cn } from "cn";
import { type ComponentProps, type KeyboardEvent, type ReactNode, useEffect, useId, useState } from "react";
import { Input } from "@/components/ui/input";

export function Combobox<T>({
  options,
  getKey,
  renderOption,
  onSelect,
  message,
  className,
  onChange,
  onFocus,
  onBlur,
  onKeyDown,
  ...props
}: Omit<ComponentProps<typeof Input>, "onSelect"> & {
  options: readonly T[];
  getKey: (option: T) => string;
  renderOption: (option: T) => ReactNode;
  onSelect: (option: T) => void;
  message?: string;
}) {
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const current = Math.min(active, options.length - 1);
  const expanded = open && options.length > 0;
  const optionId = (index: number) => `${listboxId}-${index}`;

  useEffect(() => {
    if (expanded) document.getElementById(`${listboxId}-${current}`)?.scrollIntoView({ block: "nearest" });
  }, [expanded, current, listboxId]);

  function select(option: T) {
    setOpen(false);
    onSelect(option);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    onKeyDown?.(event);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!expanded) return setOpen(true);
      setActive(Math.max(0, Math.min(options.length - 1, current + (event.key === "ArrowDown" ? 1 : -1))));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (expanded) select(options[current]!);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <Input
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listboxId}
        aria-activedescendant={expanded ? optionId(current) : undefined}
        autoComplete="off"
        className={cn("h-10", className)}
        onChange={(event) => {
          setOpen(true);
          setActive(0);
          onChange?.(event);
        }}
        onFocus={(event) => {
          setOpen(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setOpen(false);
          onBlur?.(event);
        }}
        onKeyDown={handleKeyDown}
        {...props}
      />
      <ul
        id={listboxId}
        role="listbox"
        hidden={!expanded}
        className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto overscroll-contain rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10"
      >
        {options.map((option, index) => (
          <li
            key={getKey(option)}
            id={optionId(index)}
            role="option"
            aria-selected={index === current}
            className="cursor-default rounded-md px-2 py-1.5 text-sm aria-selected:bg-accent-subtle aria-selected:text-accent-subtle-foreground"
            onMouseDown={(event) => event.preventDefault()}
            onMouseMove={() => setActive(index)}
            onClick={() => select(option)}
          >
            {renderOption(option)}
          </li>
        ))}
      </ul>
      <p role="status" className="sr-only">
        {!open ? "" : expanded ? `${options.length} Vorschläge` : message}
      </p>
      {open && !expanded && message ? (
        <p
          aria-hidden="true"
          className="absolute inset-x-0 top-full z-30 mt-1 rounded-lg bg-popover px-3 py-2 text-sm text-muted-foreground shadow-md ring-1 ring-foreground/10"
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
