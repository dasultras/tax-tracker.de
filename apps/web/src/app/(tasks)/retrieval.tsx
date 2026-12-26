"use client";

import type { Certificate } from "@tax-tracker/shared/contracts/certificate";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { useState } from "react";
import { ElsterImportFlow } from "@/components/app/elster-import";
import { Button } from "@/components/ui/button";
import { TaskDone } from "./task-done";

export function Retrieval({ jahr, certificates }: { jahr: SupportedTaxYear; certificates: Certificate[] }) {
  const [result, setResult] = useState<"done" | "cancelled">();
  if (result)
    return (
      <>
        {result === "done" ? <TaskDone /> : <p role="status">Abruf abgebrochen.</p>}
        <Button variant="outline" className="self-end" onClick={() => setResult(undefined)}>
          Erneut abrufen
        </Button>
      </>
    );
  return (
    <div className="@container rounded-lg border bg-card [&_button]:min-h-11! [&_label:has(input)]:min-h-11 [&_label:has(input)]:min-w-11">
      <ElsterImportFlow
        jahr={jahr}
        certificates={certificates}
        onClose={() => setResult("done")}
        onCancel={() => setResult("cancelled")}
      />
    </div>
  );
}
