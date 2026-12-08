"use client";

import { CircleHelp } from "lucide-react";
import { Popover } from "radix-ui";

export function InfoHint({ label, children }: { label: string; children: string }) {
  return (
    <Popover.Root>
      <Popover.Trigger
        type="button"
        aria-label={`Hinweis zu „${label}“`}
        className="relative grid size-6 shrink-0 touch-manipulation place-items-center rounded-full text-muted-foreground transition-colors outline-none after:absolute after:-inset-2 hover:text-accent focus-visible:ring-3 focus-visible:ring-ring/50 data-[state=open]:text-accent"
      >
        <CircleHelp aria-hidden="true" className="size-4" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={`Hinweis zu „${label}“`}
          side="top"
          align="start"
          sideOffset={6}
          collisionPadding={16}
          className="z-50 max-w-[min(20rem,calc(100vw-2rem))] origin-(--radix-popover-content-transform-origin) rounded-lg bg-popover px-3 py-2 text-xs leading-relaxed text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:animate-none"
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
