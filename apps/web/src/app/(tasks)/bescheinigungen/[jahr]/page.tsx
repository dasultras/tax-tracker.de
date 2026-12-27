import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { parseTaxYear } from "@/components/app/tax-year";
import { Task } from "../../task";

export const metadata: Metadata = { title: "Bescheinigungen abrufen" };

export default async function ReceiptsPage({ params }: { params: Promise<{ jahr: string }> }) {
  const { jahr } = await params;
  const year = parseTaxYear(jahr);
  if (!year || String(year) !== jahr) notFound();
  return <Task jahr={year} />;
}
