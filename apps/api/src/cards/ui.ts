import { App } from "@modelcontextprotocol/ext-apps";
import { formatEuro } from "@tax-tracker/shared/euro";

export const app = new App({ name: "Tax-Tracker", version: "1" });
export const main = document.querySelector("main")!;
export const refreshFailed = "Aktualisierung fehlgeschlagen. Du siehst den letzten Stand.";

export function refreshOnVisible(signal: AbortSignal, refresh: () => Promise<void>) {
  document.addEventListener(
    "visibilitychange",
    () => {
      if (!document.hidden) void refresh();
    },
    { signal },
  );
  return refresh();
}

export function el<T extends keyof HTMLElementTagNameMap>(tag: T, className = "", ...children: (Node | string)[]) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}

const paths = {
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 11v5 M12 8h.01",
  alert: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 7v6 M12 16h.01",
  file: "M5 2h9l5 5v15H5z M14 2v6h5 M9 13h6 M9 17h4",
  upload: "M12 16V3 M5 10l7-7 7 7 M3 16v5h18v-5",
  external: "M15 3h6v6 M21 3 10 14 M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
  open: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
  ok: "M22 11.1V12a10 10 0 1 1-5.93-9.14 M22 4 12 14.01l-3-3",
  remove: "M3 6h18 M9 6V3h6v3 M5 6l1 14q0 1 1 1h10q1 0 1-1l1-14 M10 10v7 M14 10v7",
  edit: "M15 5l4 4 M3 21l5-1L21 7a2.83 2.83 0 0 0-4-4L4 16z",
  homeoffice: "M3 10l9-8 9 8v10q0 1-1 1h-5V13H9v8H4q-1 0-1-1z",
  fahrt: "M3 16v-4l2-2 2-5h10l2 5 2 2v5H3z M5 10h14 M5 17v2 M19 17v2 M7 14h.1 M17 14h.1",
  selected: "M5 12l4 4L19 6",
  undo: "M9 14 4 9l5-5 M4 9h10.5a5.5 5.5 0 0 1 0 11H11",
  previous: "m15 6-6 6 6 6",
  next: "m9 6 6 6-6 6",
  other: "M5 12h14",
};

export function icon(name: keyof typeof paths) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  return svg;
}

export function button(text: string, className: string, action: () => void, symbol?: keyof typeof paths) {
  const node = el("button", className, text);
  if (symbol) node.prepend(icon(symbol));
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}

export function externalLink(label: string, url: string, className = "") {
  const address = el("span", "address", url);
  if (!app.getHostCapabilities()?.openLinks) return address;
  const open = button(label, className, async () => {
    const result = await app.openLink({ url }).catch(() => null);
    if (!result || result.isError) open.replaceWith(address);
  });
  open.append(icon("external"));
  return open;
}

export function row(label: string, value: string | number) {
  return el(
    "div",
    "",
    el("dt", "", label),
    typeof value === "number" ? el("dd", "money", formatEuro(value / 100)) : el("dd", "", value),
  );
}

export function success(text: string) {
  return el("span", "inline ok", icon("ok"), text);
}

export function message(text: string) {
  main.replaceChildren(el("article", "", text));
}

export function reportChange(text: string) {
  if (app.getHostCapabilities()?.updateModelContext?.text)
    void app.updateModelContext({ content: [{ type: "text", text }] }).catch(() => {});
}
