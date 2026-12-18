import { describe, expect, test } from "bun:test";
import { EntrySchema } from "@tax-tracker/shared/contracts/entry";
import { amountTone, asEquipment, dashboardState, deadlineTone, openEntries, type OpenEntry } from "./dashboard-state";

const receipt: OpenEntry = {
  id: "receipt-1",
  kind: "offen",
  titel: "Monitor",
  datum: "2025-01-02",
  herkunft: "beleg",
  via: "mcp",
  documentId: "pdf",
  idempotencyKey: "request",
  payload: { betrag_cent: 95_200 },
};

describe("receipt triage", () => {
  test("keeps the original fields for undo without sending database or computed fields", () => {
    const row = { ...receipt, taxYearId: "year", createdAt: "yesterday", updatedAt: "today", amountCent: 95_200 };
    const entries = openEntries([row, { ...row, kind: "n.fortbildung", payload: { betrag_cent: 123 } }]);
    expect(entries).toEqual([receipt]);
    const { id, ...snapshot } = entries[0]!;
    expect(id).toBe(receipt.id);
    expect(EntrySchema.parse(snapshot)).toEqual(snapshot);
  });

  test("accepts exactly the net GWG limit and preserves the document and provenance", () => {
    const result = asEquipment(2025, receipt);
    expect(result).toEqual({
      kind: "n.arbeitsmittel",
      titel: "Monitor",
      datum: "2025-01-02",
      herkunft: "beleg",
      via: "mcp",
      documentId: "pdf",
      payload: { betrag_cent: 95_200, ust_pct: 19, beruflicher_anteil_pct: 100 },
    });
    expect(EntrySchema.safeParse(result).success).toBe(true);
  });

  test("requires a date, an amount and a net price within the limit", () => {
    expect(asEquipment(2025, { ...receipt, datum: undefined })).toBeNull();
    expect(asEquipment(2025, { ...receipt, payload: {} })).toBeNull();
    expect(asEquipment(2025, { ...receipt, payload: { betrag_cent: 95_201 } })).toBeNull();
  });

  test("accepts zero and omits an absent document", () => {
    const result = asEquipment(2025, { ...receipt, documentId: undefined, payload: { betrag_cent: 0 } });
    expect(result?.payload.betrag_cent).toBe(0);
    expect(result).not.toHaveProperty("documentId");
  });
});

const summary = {
  entryCount: 1,
  offenCount: 0,
  lstbCount: 0,
  kap: { eintraege: 0 },
  so: { eintraege: 0 },
  lohnersatzCent: 0,
};

describe("tax year progress", () => {
  test("an empty year has no completed steps or open filter", () => {
    const { steps, empty, next } = dashboardState(2022, "entwurf", undefined, false, false);
    expect(empty).toBe(true);
    expect(next.href).toBe("/app/profil?jahr=2022");
    expect(dashboardState(2022, "entwurf", undefined, true, false).next.href).toBe("/app/belege?jahr=2022");
    expect(steps.every(({ done }) => !done)).toBe(true);
    expect(steps.map(({ href }) => href)).toEqual([
      "/app/profil?jahr=2022",
      "/app/belege?jahr=2022",
      "/app/belege?jahr=2022",
      "/app/erklaerung?jahr=2022",
      "/app/erklaerung?jahr=2022",
    ]);
  });

  test("checks each income source independently of a missing profile or open receipts", () => {
    for (const income of [
      { lstbCount: 1 },
      { kap: { eintraege: 1 } },
      { so: { eintraege: 1 } },
      { lohnersatzCent: 1 },
    ]) {
      const { steps } = dashboardState(
        2024,
        "entwurf",
        { ...summary, ...income, entryCount: 2, offenCount: 1 },
        false,
        false,
      );
      expect(steps.map(({ done }) => done)).toEqual([false, true, false, false, false]);
      expect(steps[2]?.href).toBe("/app/belege?jahr=2024&filter=offen");
    }
  });

  test("sorting alone does not count as income, validation or submission", () => {
    const { steps, next } = dashboardState(2025, "entwurf", summary, true, false);
    expect(steps.map(({ done }) => done)).toEqual([true, false, true, false, false]);
    expect(next.validate).toBe(true);
  });

  test("prioritizes missing profile and errors before validation", () => {
    const missing = dashboardState(2025, "entwurf", summary, false, true);
    expect(missing.next.href).toBe("/app/profil?jahr=2025");
    expect(missing.next.validate).toBeFalsy();
    const errors = dashboardState(2025, "entwurf", summary, true, true);
    expect(errors.next.href).toBe("/app/erklaerung?jahr=2025");
    expect(errors.next.validate).toBeFalsy();
  });

  test("only transmission locks the workbench", () => {
    const checked = dashboardState(2023, "geprueft", summary, true, false);
    expect(checked.steps.map(({ done }) => done)).toEqual([true, false, true, true, false]);
    expect(checked.locked).toBe(false);
    expect(checked.active).toBe(4);
    expect(checked.next.action).toBe("Vorschau & Abgabe");
    const sent = dashboardState(2023, "uebermittelt", { ...summary, lstbCount: 1 }, true, false);
    expect(sent.steps.every(({ done }) => done)).toBe(true);
    expect(sent.locked).toBe(true);
    expect(sent.active).toBe(-1);
    expect(sent.next.action).toBe("Übermittlungsbeleg ansehen");
  });
});

test("distinguishes gains and taxable amounts from losses and zero", () => {
  expect(amountTone(1)).toBe("text-success");
  expect(amountTone(1, 1)).toBe("text-warning");
  expect(amountTone(-1)).toBe("text-muted-foreground");
  expect(amountTone(0)).toBe("text-foreground");
});

test("marks the last 30 days and only escalates overdue mandatory filings", () => {
  expect(deadlineTone(31, true)).toBe("text-muted-foreground");
  expect(deadlineTone(30, false)).toBe("text-warning");
  expect(deadlineTone(0, true)).toBe("text-warning");
  expect(deadlineTone(-1, false)).toBe("text-muted-foreground");
  expect(deadlineTone(-1, true)).toBe("text-destructive-strong");
});
