import type { Metadata } from "next";
import { ErklaerungView } from "@/components/app/erklaerung-view";
import { ERKLAERUNG, PRUEFMELDUNGEN, STAMMFELDER, STEUERJAHR } from "@/lib/mock/tax-year";

export const metadata: Metadata = { title: "Erklärung" };

export default function ErklaerungPage() {
  return <ErklaerungView jahr={STEUERJAHR} zeilen={ERKLAERUNG} stammfelder={STAMMFELDER} meldungen={PRUEFMELDUNGEN} />;
}
