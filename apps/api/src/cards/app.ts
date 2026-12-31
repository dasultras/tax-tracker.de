import "./cards.css";
import {
  calendarCard,
  documentsCard,
  entryMetaSchema,
  listedEntries,
  savedEntry,
  taskCard,
  yearCard,
  yearEditor,
  yearsCard,
} from "@tax-tracker/shared/contracts/cards";
import { progressLabel, yearLabels } from "@tax-tracker/shared/year-help";
import { annualForm } from "./annual";
import { renderCalendar } from "./calendar";
import { showDocuments } from "./documents";
import { renderEntry } from "./entry";
import { showTask } from "./tasks";
import { app, button, el, main, message, refreshFailed, refreshOnVisible, row, success } from "./ui";

type YearOverview = ReturnType<typeof yearsCard.parse> | ReturnType<typeof yearCard.parse>;
const statusLabels = { entwurf: "Entwurf", geprueft: "Geprüft", uebermittelt: "Übermittelt" };

let controller: AbortController | undefined;
app.ontoolresult = async (result) => {
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  const { structuredContent: data, _meta } = result;
  if (result.isError) return message("Der Aufruf ist fehlgeschlagen. Prüfe die Angaben im Chat.");
  const documents = documentsCard.safeParse(result);
  if (documents.success) return showDocuments(documents.data, signal);
  const task = taskCard.safeParse(data);
  if (task.success) return showTask(task.data, signal);
  const tools = app.getHostCapabilities()?.serverTools;
  const calendar = calendarCard.safeParse(result);
  if (calendar.success) {
    const { jahr } = calendar.data.structuredContent;
    const { monat } = calendar.data["_meta"];
    const current =
      tools && (await app.callServerTool({ name: "get_kalender", arguments: { jahr, monat } }).catch(() => null));
    if (signal.aborted) return;
    const fresh = calendarCard.safeParse(current);
    return fresh.success ? renderCalendar(fresh.data, true) : renderCalendar(calendar.data, false);
  }
  const entry = savedEntry.safeParse(data);
  const meta = entryMetaSchema.safeParse(_meta);
  if (entry.success && meta.success) {
    const { jahr } = meta.data;
    const current =
      tools && (await app.callServerTool({ name: "list_entries", arguments: { jahr } }).catch(() => null));
    if (signal.aborted) return;
    const fresh = listedEntries.safeParse(current);
    if (!fresh.success) return renderEntry(entry.data, meta.data, false);
    const found = fresh.data.structuredContent.entries.find(({ id }) => id === entry.data.id);
    if (!found) return message("Eintrag gelöscht.");
    return renderEntry(found, { jahr, amountCent: found.amountCent, canWrite: fresh.data["_meta"].canWrite }, true);
  }
  if (data && typeof data === "object" && "id" in data && "updatedAt" in data) return message("Eintrag gespeichert.");
  const initial = yearsCard.safeParse(data).data ?? yearCard.safeParse(data).data;
  if (!initial) return message("Die Karte konnte nicht geladen werden.");
  let card = renderYear(initial, _meta?.valid);
  if (!tools) return;
  const jahr = "jahr" in initial ? initial.jahr : undefined;
  const schema = jahr === undefined ? yearsCard : yearCard;
  let current = initial;
  let valid = _meta?.valid;
  let busy = false;
  await refreshOnVisible(signal, refresh);

  async function refresh(feedback = "") {
    if (busy) return;
    busy = true;
    if (card) card.inert = true;
    const response = await app
      .callServerTool({ name: "get_year_status", arguments: jahr === undefined ? {} : { jahr } })
      .catch(() => null);
    busy = false;
    if (signal.aborted) return;
    const fresh = schema.safeParse(response?.isError ? null : response?.structuredContent);
    const updated = fresh.success && (!("jahr" in fresh.data) || fresh.data.jahr === jahr);
    if (updated) {
      current = fresh.data;
      valid = response?.["_meta"]?.valid;
    }
    card = renderYear(current, valid, !updated);
    if (!card) return;
    if (feedback) {
      const notice = el("p", "notice", feedback);
      notice.role = "status";
      card.append(notice);
    }
    if (!updated || response?.["_meta"]?.canWrite !== true) return;
    const editor = yearEditor.safeParse(response.structuredContent);
    if (!editor.success) return;
    const formData = { ...editor.data, hasKapCertificate: response["_meta"]?.hasKapCertificate === true };
    const label = editor.data.jahrescheck.offen.length ? "Offene Angaben klären" : "Jahresangaben bearbeiten";
    const edit = button(label, "primary", () => {
      if (busy || !card) return;
      busy = true;
      annualForm(card, formData, true, signal, (text) => {
        busy = false;
        void refresh(text);
      });
    });
    card.append(el("div", "actions", edit));
  }
};

function renderYear(data: YearOverview, valid: unknown, failed = false) {
  const card = el("article");
  main.replaceChildren(card);
  if (failed) card.append(el("p", "hint sub", refreshFailed));
  if ("years" in data) {
    card.append(el("h2", "", "Steuerjahre"));
    const { years } = data;
    if (!years.length) card.append(el("p", "line sub", "Noch keine Steuerjahre angelegt."));
    else card.append(el("dl", "line", ...years.map((year) => row(String(year.jahr), statusLabels[year.status]))));
    return;
  }
  const { jahr, summary, vorschau, submission, status } = data;
  card.append(el("h2", "", `Steuerjahr ${jahr}`));
  if (status === "uebermittelt") card.append(success("Übermittelt"));
  const { entryCount, offenCount, bruttoCent, werbungskostenCent } = summary;
  if (!entryCount) card.append(el("p", "progress sub", "Noch keine Einträge."));
  else {
    const assigned = entryCount - offenCount;
    const track = el("div", "track");
    track.ariaHidden = "true";
    const segments = Math.min(30, entryCount);
    for (let i = 0; i < segments; i++) {
      const part = el("i");
      const share = ((assigned / entryCount) * segments - i) * 100;
      if (share <= 0) part.className = "open";
      else if (share < 100)
        part.style.background = `linear-gradient(to right,var(--berry) ${share}%,var(--line) ${share}%)`;
      track.append(part);
    }
    const progress = el(
      "div",
      "progress",
      el("div", "row", el("h3", "", "Einträge zugeordnet"), el("span", "digits", `${assigned} von ${entryCount}`)),
      track,
    );
    if (offenCount)
      progress.append(el("p", "", `${offenCount} ${offenCount === 1 ? "Eintrag" : "Einträge"} ohne Zuordnung`));
    card.append(progress);
  }
  if (entryCount || werbungskostenCent) {
    const sums = el(
      "dl",
      "line",
      row("Bruttoarbeitslohn", bruttoCent),
      row("Werbungskosten", werbungskostenCent),
      row("Pauschbetrag", vorschau.pauschbetragCent),
    );
    if (vorschau.ueberPauschbetragCent > 0)
      sums.append(
        row(jahr >= 2026 ? "Zusätzlich zum Pauschbetrag" : "Über dem Pauschbetrag", vorschau.ueberPauschbetragCent),
      );
    card.append(sums);
  }
  if (data.jahrescheck && status !== "uebermittelt") {
    const { offen, abschnitte } = data.jahrescheck;
    if (abschnitte)
      card.append(el("div", "row line", el("h3", "", "Jahresangaben"), el("span", "sub", progressLabel(offen))));
    if (offen.length) {
      const names = offen.map((key) => {
        const section = abschnitte?.[key];
        if (!section?.beantwortet) return yearLabels[key];
        const { beantwortet, gesamt } = section;
        return `${yearLabels[key]} (${beantwortet === gesamt ? "Prüfung wählen" : `${beantwortet}/${gesamt}`})`;
      });
      card.append(el("p", "hint sub", "Noch offen · ", names.join(", ")));
    }
  }
  const check = !submission
    ? "Noch nicht geprüft"
    : submission.stale
      ? "Nicht mehr aktuell"
      : typeof valid !== "boolean"
        ? "Ergebnis nicht verfügbar"
        : valid
          ? success("Keine Fehler")
          : "Fehler gefunden";
  card.append(el("div", "row line", el("h3", "", "ELSTER-Prüfung"), el("span", "", check)));
  return card;
}

app.ontoolcancelled = () => {
  controller?.abort();
  message("Aufruf abgebrochen.");
};
app.onhostcontextchanged = ({ theme }) => {
  if (theme) document.documentElement.dataset.theme = theme;
};
app
  .connect()
  .then(() => {
    document.documentElement.dataset.theme = app.getHostContext()?.theme ?? "light";
  })
  .catch(() => message("Keine Verbindung zum Chat."));
