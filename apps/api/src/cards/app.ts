import "./cards.css";
import {
  calendarCard,
  documentsCard,
  entryMetaSchema,
  listedEntries,
  savedEntry,
  taskCard,
  yearCard,
  yearsCard,
} from "@tax-tracker/shared/contracts/cards";
import { renderCalendar } from "./calendar";
import { showDocuments } from "./documents";
import { renderEntry } from "./entry";
import { showTask } from "./tasks";
import { app, el, main, message, row, success } from "./ui";

const statusLabels = { entwurf: "Entwurf", geprueft: "Geprüft", uebermittelt: "Übermittelt" };

let taskController: AbortController | undefined;
app.ontoolresult = async (result) => {
  taskController?.abort();
  const { structuredContent: data, _meta } = result;
  if (result.isError) return message("Der Aufruf ist fehlgeschlagen. Prüfe die Angaben im Chat.");
  const documents = documentsCard.safeParse(result);
  if (documents.success) {
    taskController = new AbortController();
    return showDocuments(documents.data, taskController.signal);
  }
  const task = taskCard.safeParse(data);
  if (task.success) {
    taskController = new AbortController();
    return showTask(task.data, taskController.signal);
  }
  const tools = app.getHostCapabilities()?.serverTools;
  const calendar = calendarCard.safeParse(result);
  if (calendar.success) {
    const { jahr } = calendar.data.structuredContent;
    const { monat } = calendar.data["_meta"];
    const current =
      tools && (await app.callServerTool({ name: "get_kalender", arguments: { jahr, monat } }).catch(() => null));
    const fresh = calendarCard.safeParse(current);
    return fresh.success ? renderCalendar(fresh.data, true) : renderCalendar(calendar.data, false);
  }
  const entry = savedEntry.safeParse(data);
  const meta = entryMetaSchema.safeParse(_meta);
  if (entry.success && meta.success) {
    const { jahr } = meta.data;
    const current =
      tools && (await app.callServerTool({ name: "list_entries", arguments: { jahr } }).catch(() => null));
    const fresh = listedEntries.safeParse(current);
    if (!fresh.success) return renderEntry(entry.data, meta.data, false);
    const found = fresh.data.structuredContent.entries.find(({ id }) => id === entry.data.id);
    if (!found) return message("Eintrag gelöscht.");
    return renderEntry(found, { jahr, amountCent: found.amountCent, canWrite: fresh.data["_meta"].canWrite }, true);
  }
  if (data && typeof data === "object" && "id" in data && "updatedAt" in data) return message("Eintrag gespeichert.");
  const card = el("article");
  main.replaceChildren(card);
  const list = yearsCard.safeParse(data);
  if (list.success) {
    card.append(el("h2", "", "Steuerjahre"));
    const years = list.data.years;
    if (!years.length) card.append(el("p", "line sub", "Noch keine Steuerjahre angelegt."));
    else card.append(el("dl", "line", ...years.map((year) => row(String(year.jahr), statusLabels[year.status]))));
    return;
  }
  const year = yearCard.safeParse(data);
  if (!year.success) return message("Die Karte konnte nicht geladen werden.");
  const { jahr, summary, vorschau, submission, status } = year.data;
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
    if (vorschau.ueberPauschbetragCent > 0) sums.append(row("Über dem Pauschbetrag", vorschau.ueberPauschbetragCent));
    card.append(sums);
  }
  const check = !submission
    ? "Noch nicht geprüft"
    : submission.stale
      ? "Nicht mehr aktuell"
      : typeof _meta?.valid !== "boolean"
        ? "Ergebnis nicht verfügbar"
        : _meta.valid
          ? success("Keine Fehler")
          : "Fehler gefunden";
  card.append(el("div", "row line", el("h3", "", "ELSTER-Prüfung"), el("span", "", check)));
};
app.ontoolcancelled = () => {
  taskController?.abort();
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
