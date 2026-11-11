import type { Metadata } from "next";
import { BelegeView, type BelegFilter } from "@/components/app/belege-view";
import { BELEGE } from "@/lib/mock/tax-year";

export const metadata: Metadata = { title: "Belege" };

const FILTER: readonly BelegFilter[] = ["alle", "offen", "N", "KAP", "SO"];

export default async function BelegePage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const { filter } = await searchParams;
  const initialFilter = FILTER.find((value) => value === filter) ?? "alle";

  return <BelegeView belege={BELEGE} initialFilter={initialFilter} />;
}
