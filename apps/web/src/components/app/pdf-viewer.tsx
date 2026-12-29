"use client";

import type { LayoutData, ViewerConfig } from "@embedpdf/viewer-react";
import dynamic from "next/dynamic";
import { useState } from "react";

const PDFViewer = dynamic(() => import("@embedpdf/viewer-react").then((module) => module.PDFViewer), {
  ssr: false,
  loading: () => (
    <p role="status" className="p-4">
      PDF wird geladen …
    </p>
  ),
});

const config: ViewerConfig = {
  readOnly: true,
  touch: true,
  locale: "de",
  features: { documents: false },
  plugins: {
    actions: { javascript: { enabled: false } },
    stamp: { standard: false },
    stage: { zoom: { mode: "fit-width" }, padding: 8 },
  },
  theme: {
    preference: "light",
    light: {
      accent: "var(--accent)",
      background: "var(--background)",
      surface: "var(--card)",
      text: "var(--foreground)",
      "text-muted": "var(--muted-foreground)",
      border: "var(--border)",
      hover: "var(--accent-subtle)",
      canvas: "var(--muted)",
    },
  },
  layout: (_, { width }): LayoutData => {
    const pages = [["page:previous", { custom: "page-number" }, "page:next"]];
    const zoom = [["zoom:out", "zoom:in", "zoom:fit-width", "view:fullscreen"]];
    return {
      tabs: "never",
      bars:
        width < 420
          ? { main: { place: "top", center: zoom }, pager: { place: "bottom", center: pages } }
          : { main: { place: "top", start: pages, end: zoom } },
    };
  },
};

export function PdfViewer({ src, label, className }: { src: string; label: string; className: string }) {
  const [error, setError] = useState<string>();
  return (
    <section aria-label={label} className={className} onKeyDown={(event) => event.stopPropagation()}>
      {error ? (
        <p role="alert" className="p-4 text-sm">
          {error} Du kannst die Datei herunterladen und in einem PDF-Programm öffnen.
        </p>
      ) : (
        <PDFViewer
          {...config}
          src={src}
          style={{ height: "100%" }}
          onReady={({ documents }) => {
            documents.onLocked(() => setError("Dieses PDF ist passwortgeschützt."));
            documents.onOpenFailed(() => setError("Die PDF-Vorschau konnte nicht geladen werden."));
          }}
        />
      )}
    </section>
  );
}
