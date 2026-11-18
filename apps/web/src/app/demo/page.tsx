import type { Metadata } from "next";
import { TaxWorkbenchMock } from "@/components/demo/TaxWorkbenchMock";

export const metadata: Metadata = {
  title: "Tax-Tracker — Web-App Mock",
  description: "Interaktiver Frontend-Mock der Tax-Tracker Kontrolloberfläche mit Beispieldaten.",
};

export default function DemoPage() {
  return <TaxWorkbenchMock />;
}
