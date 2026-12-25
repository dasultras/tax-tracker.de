import { entryMetaSchema, savedEntry, type SavedEntry } from "@tax-tracker/shared/contracts/cards";
import { ENTRY_FIELDS, ENTRY_LABELS, type EntryFieldSpec } from "@tax-tracker/shared/entry-fields";
import { formatAmount, formatEuro, parseEuro } from "@tax-tracker/shared/euro";
import { formatGermanDate } from "@tax-tracker/shared/german-date";
import { entryUpdate } from "./changes";
import { app, button, el, main, message, reportChange, row, success } from "./ui";

export function renderEntry(entry: SavedEntry, meta: ReturnType<typeof entryMetaSchema.parse>, write: boolean) {
  const { jahr, amountCent, canWrite } = meta;
  const equipment = entry.kind === "n.arbeitsmittel";
  const specs: readonly EntryFieldSpec[] = ENTRY_FIELDS[entry.kind];
  const fields = specs
    .filter(
      (spec) =>
        spec.name !== "payload.betrag_cent" &&
        spec.name !== "payload.staette_id" &&
        entry.payload[spec.name.slice("payload.".length)] !== undefined &&
        (!equipment || spec.name === "payload.ust_pct"),
    )
    .slice(0, entry.datum ? 2 : 3);
  const amount = entry.payload.betrag_cent;
  const card = el("article");
  const header = el(
    "div",
    "row",
    el("span", "sub", ENTRY_LABELS[entry.kind]),
    write ? success("Gespeichert") : el("span", "sub", "Stand im Chat"),
  );
  const title = el("div", "row entry-head", el("h2", "", entry.titel));
  const displayedAmount = typeof amount === "number" ? amount : amountCent;
  if (displayedAmount !== null) title.append(el("span", "money", formatEuro(displayedAmount / 100)));
  const details = el("dl", "line");
  const form = el("form", "line");
  const inputs = new Map<string, () => unknown>();

  function input(label: string, key: string, value: string | boolean | number, spec?: EntryFieldSpec) {
    const control = el("input");
    const isEuro = spec?.type === "euro" || key === "betrag_cent";
    let field: HTMLInputElement | HTMLSelectElement = control;
    if (spec?.type === "select" || typeof value === "boolean") {
      const select = el("select");
      const options =
        spec?.type === "select"
          ? spec.options
          : ([
              ["true", "Ja"],
              ["false", "Nein"],
            ] as const);
      for (const [id, text] of options) select.add(new Option(text, String(id)));
      field = select;
    } else if (spec?.type === "date" || key === "datum") control.type = "date";
    else if (typeof value === "number") control.inputMode = isEuro ? "decimal" : "numeric";
    field.value = isEuro ? formatAmount(Number(value) / 100) : String(value);
    field.required = true;
    inputs.set(key, () => {
      if (isEuro) return parseEuro(field.value);
      if (typeof value === "boolean") return field.value === "true";
      if (typeof value === "number") {
        if (!/^\d+$/.test(field.value)) throw new Error();
        return Number(field.value);
      }
      return field.value;
    });
    form.append(el("label", "", label, field));
  }

  input("Titel", "titel", entry.titel);
  if (typeof amount === "number") input(equipment ? "Kaufpreis (€)" : "Betrag (€)", "betrag_cent", amount);
  if (entry.datum) {
    const label = equipment ? "Kaufdatum" : "Datum";
    details.append(row(label, formatGermanDate(entry.datum) ?? entry.datum));
    input(label, "datum", entry.datum);
  }
  for (const spec of fields) {
    const key = spec.name.slice("payload.".length);
    const value = entry.payload[key]!;
    const label = equipment ? "Umsatzsteuer" : spec.label;
    const display = spec.type === "select" ? spec.options.find(([id]) => id === value)?.[1] : undefined;
    details.append(
      row(
        label,
        display ??
          (typeof value === "boolean" ? (value ? "Ja" : "Nein") : spec.type === "euro" ? Number(value) : String(value)),
      ),
    );
    input(label, key, value, spec);
  }
  if (equipment) details.append(row("Beruflicher Anteil", `${entry.payload.beruflicher_anteil_pct} %`));
  const actions = el("div", "actions");
  const notice = el("p", "notice");
  notice.role = "status";
  const back = () => {
    renderEntry(entry, meta, write);
    main.querySelector<HTMLButtonElement>("button.primary")?.focus();
  };
  async function save(remove: boolean) {
    const changes: Record<string, unknown> = {};
    const edited = { ...entry };
    if (!remove) {
      try {
        for (const [key, read] of inputs) {
          const value = read();
          if (key === "titel" || key === "datum") edited[key] = String(value);
          else changes[key] = value;
        }
      } catch {
        notice.textContent = "Prüfe die Zahlen und Beträge.";
        return;
      }
    }
    card.inert = true;
    notice.textContent = remove ? "Wird gelöscht …" : "Wird gespeichert …";
    try {
      const args = entryUpdate(jahr, edited, changes);
      const { id, expected_updated_at } = args;
      const result = await app.callServerTool(
        remove
          ? { name: "delete_entry", arguments: { jahr, id, expected_updated_at } }
          : { name: "update_entry", arguments: args },
      );
      const data = result.structuredContent;
      if (result.isError) {
        const status = data && typeof data === "object" && "status" in data ? data.status : null;
        if (status === 404) return message("Der Eintrag wurde bereits gelöscht.");
        if (status === 409)
          return message("Der Eintrag wurde geändert oder das Jahr ist gesperrt. Lade den Stand im Chat neu.");
        notice.textContent = "Nicht gespeichert. Prüfe deine Angaben im Chat.";
        return;
      }
      if (!data || typeof data !== "object") throw new Error();
      if (remove) {
        if (!("deleted" in data) || data.deleted !== true) throw new Error();
        message("Eintrag gelöscht.");
      } else {
        if (!("id" in data) || data.id !== entry.id || !("updatedAt" in data)) throw new Error();
        const updated = savedEntry.safeParse(data);
        if (updated.success) renderEntry(updated.data, entryMetaSchema.parse(result["_meta"]), write);
        else message("Eintrag gespeichert.");
      }
      reportChange(
        `Eintrag ${id} für ${jahr} wurde ${remove ? "gelöscht" : "geändert"}, lies vor weiteren Änderungen list_entries neu.`,
      );
    } catch {
      message("Keine Bestätigung erhalten. Prüfe den Eintrag im Chat.");
    } finally {
      card.inert = false;
    }
  }
  card.append(header, title);
  if (details.childElementCount) card.append(details);
  if (write && canWrite) {
    const confirm = () => {
      const cancel = button("Abbrechen", "", back);
      actions.replaceWith(
        el(
          "div",
          "line",
          el("h3", "", "Eintrag endgültig löschen?"),
          el(
            "div",
            "actions",
            cancel,
            button("Ja, löschen", "confirm", () => save(true), "remove"),
          ),
        ),
      );
      cancel.focus();
    };
    const edit = () => {
      const submit = el("button", "primary", "Speichern");
      submit.type = "submit";
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        void save(false);
      });
      form.append(el("div", "actions", button("Abbrechen", "", back), submit));
      card.replaceChildren(el("h2", "", "Eintrag bearbeiten"), form, notice);
      form.querySelector("input")?.focus();
    };
    actions.append(button("Löschen", "remove", confirm, "remove"), button("Bearbeiten", "primary", edit, "edit"));
    card.append(actions, notice);
  }
  main.replaceChildren(card);
}
