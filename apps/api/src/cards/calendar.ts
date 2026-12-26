import { calendarCard } from "@tax-tracker/shared/contracts/cards";
import { formatGermanDate } from "@tax-tracker/shared/german-date";
import { ART_LABELS, MONATE, WOCHENTAGE, type Tagesart } from "@tax-tracker/shared/steuer/kalender";
import { dayRanges } from "./changes";
import { app, button, el, icon, main, message, reportChange } from "./ui";

type Calendar = ReturnType<typeof calendarCard.parse>;
const period = ({ ab, bis }: { ab: string; bis: string }) =>
  ab === bis ? formatGermanDate(ab) : `${formatGermanDate(ab)} – ${formatGermanDate(bis)}`;
const describe = (ranges: ReturnType<typeof dayRanges>) => ranges.map(period).join(", ");
const weekday = (date: string) => new Date(date).getUTCDay() || 7;
const weekdays = (dates: string[]) => [...new Set(dates.map(weekday))].toSorted();
const weekdayNames = (dates: string[]) =>
  weekdays(dates)
    .map((index) => WOCHENTAGE[index - 1])
    .join(", ");
const weeklyPeriod = (dates: string[]) => `(${weekdayNames(dates)}) ab ${formatGermanDate(dates[0]!)} bis Jahresende`;
const mark = (art: Tagesart) =>
  art === "fahrt" ? "drive" : art === "homeoffice" ? "home" : art === "frei" ? "" : "other";
const symbol = (art: Tagesart) => icon(art === "fahrt" || art === "homeoffice" ? art : "other");

export function renderCalendar(data: Calendar, write: boolean, feedback = "") {
  const { jahr, ausnahmen } = data.structuredContent;
  const { canWrite, staetten, tage } = data["_meta"];
  const editable = canWrite && write;
  let month = data["_meta"].monat;
  const selected = new Set<string>();
  const card = el("article", "calendar");
  const heading = el("h2");
  const grid = el("div", "grid");
  const legend = el("div", "legend");
  const selection = el("div");
  const notice = el("p", "notice", feedback);
  notice.role = "status";
  const type = el("select");
  type.ariaLabel = "Tagesart";
  for (const art of ["homeoffice", "dienstreise", "urlaub", "krank"] as const)
    type.add(new Option(ART_LABELS[art], art));
  for (const workplace of staetten) type.add(new Option(`Fahrt · ${workplace.name}`, `fahrt:${workplace.id}`));
  const weekly = el("input");
  weekly.type = "checkbox";
  type.addEventListener("change", () => {
    weekly.checked = false;
    showSelection();
    type.focus();
  });
  weekly.addEventListener("change", () => {
    showSelection();
    weekly.focus();
  });
  const previous = button("", "", () => showMonth(month - 1), "previous");
  previous.ariaLabel = "Vorheriger Monat";
  const next = button("", "", () => showMonth(month + 1), "next");
  next.ariaLabel = "Nächster Monat";
  card.append(
    el("div", "row", heading, el("div", "nav", previous, next)),
    grid,
    legend,
    el("p", "sub hint", "Regionale Feiertage sind hier nicht markiert, in der Jahressumme aber berücksichtigt."),
    selection,
    notice,
  );
  main.replaceChildren(card);
  showMonth(month);

  function showMonth(value: number) {
    month = value;
    if (month !== data["_meta"].monat) notice.textContent = "";
    selected.clear();
    showSelection();
    previous.disabled = month === 1;
    next.disabled = month === 12;
    heading.textContent = `${MONATE[month - 1]} ${jahr}`;
    grid.replaceChildren(...WOCHENTAGE.map((day) => el("b", "", day)));
    const kinds = new Set<Tagesart>();
    for (const { datum, art } of tage) {
      if (Number(datum.slice(5, 7)) !== month) continue;
      const number = Number(datum.slice(8));
      const day = button("", "day", () => {
        if (!selected.delete(datum)) selected.add(datum);
        notice.textContent = "";
        paint();
        showSelection();
      });
      day.ariaLabel = `${number}. ${MONATE[month - 1]}, ${ART_LABELS[art]}`;
      day.disabled = !editable;
      if (number === 1) day.style.gridColumnStart = String(weekday(datum));
      if (art !== "frei") kinds.add(art);
      function paint() {
        const active = selected.has(datum);
        const box = el("span", active ? "chosen" : mark(art), String(number));
        if (active) box.append(icon("selected"));
        else if (art !== "frei") box.append(symbol(art));
        day.ariaPressed = String(active);
        day.replaceChildren(box);
      }
      paint();
      grid.append(day);
    }
    legend.replaceChildren();
    for (const art of ["fahrt", "homeoffice"] as const) {
      legend.append(el("span", "inline", el("span", `key ${mark(art)}`, symbol(art)), ART_LABELS[art]));
    }
    const others = [...kinds].filter((art) => mark(art) === "other");
    if (others.length)
      legend.append(
        el("span", "inline", el("span", "key other", icon("other")), others.map((art) => ART_LABELS[art]).join(" / ")),
      );
  }

  function showSelection() {
    selection.replaceChildren();
    if (!selected.size) {
      weekly.checked = false;
      return;
    }
    const dates = [...selected].toSorted();
    const first = dates[0]!;
    const title =
      dates.length <= 3
        ? new Intl.ListFormat("de-DE").format(dates.map((date) => Number(date.slice(8)) + ".")) +
          " " +
          MONATE[month - 1]
        : `${dates.length} Tage`;
    const controls = el(
      "div",
      "line selection",
      el("h3", "", title),
      el(
        "div",
        "actions",
        type,
        button("Speichern", "primary", () => save(dates)),
      ),
    );
    selection.append(controls);
    if (type.value === "homeoffice" || type.value.startsWith("fahrt:")) {
      controls.append(el("label", "weekly", weekly, `Wöchentlich ${weeklyPeriod(dates)}`));
    }
    const id = tage.find((day) => day.datum === first)?.ausnahme_id;
    const exception = ausnahmen.find((item) => item.id === id);
    if (dates.length !== 1 || !exception || weekly.checked) return;
    controls.append(
      button("Ausnahme entfernen", "remove", () => {
        const cancel = button("Abbrechen", "", () => {
          showSelection();
          type.focus();
        });
        controls.replaceChildren(
          el("h3", "", `Ausnahme für ${period(exception)} entfernen?`),
          el(
            "div",
            "actions",
            cancel,
            button("Ja, entfernen", "confirm", () => save(dates, exception)),
          ),
        );
        cancel.focus();
      }),
    );
  }

  async function save(dates: string[], remove?: Calendar["structuredContent"]["ausnahmen"][number]) {
    const first = dates[0]!;
    const choice = type.value.startsWith("fahrt:")
      ? { art: "fahrt", staette_id: type.value.slice(6) }
      : { art: type.value };
    const recurring = weekly.checked;
    const change = remove ? `Ausnahme für ${period(remove)}` : recurring ? `Wochenregel ${weeklyPeriod(dates)}` : "";
    const ranges = dayRanges(dates);
    const requests = remove
      ? [{ name: "delete_ausnahme", arguments: { id: remove.id } }]
      : recurring
        ? [
            {
              name: "add_tagesregel",
              arguments: {
                ...choice,
                ab: first,
                bis: `${jahr}-12-31`,
                wochentage: weekdays(dates),
                alle_n_wochen: 1,
              },
            },
          ]
        : ranges.map((range) => ({ name: "add_ausnahme", arguments: { ...choice, ...range } }));
    card.inert = true;
    notice.textContent = "Wird gespeichert …";
    let confirmed = 0;
    let summary = "";
    async function saveNext(): Promise<void> {
      const request = requests[confirmed];
      if (!request) return;
      let failed = false;
      try {
        const result = await app.callServerTool(request);
        failed = Boolean(result.isError);
        const value = result.structuredContent;
        if (
          !failed &&
          value &&
          typeof value === "object" &&
          (remove ? "deleted" in value && value.deleted === true : "id" in value && typeof value.id === "string")
        ) {
          confirmed++;
          return saveNext();
        }
      } catch {
        // WHY: a missing response does not imply the server rolled back the change.
      }

      const outcome = failed ? "Nicht gespeichert" : "Nicht bestätigt";
      if (change) {
        summary = `${outcome}: ${change}${remove ? " entfernen" : ""}.`;
        return;
      }
      const saved = describe(ranges.slice(0, confirmed));
      const pending = describe(ranges.slice(confirmed));
      summary = (saved ? `Gespeichert: ${saved}. ` : "") + `${outcome}: ${pending}.`;
    }
    await saveNext();
    if (confirmed) {
      const saved = change
        ? `${change} ${remove ? "entfernt" : "gespeichert"}.`
        : summary || `Ausnahmen für ${describe(ranges)} gespeichert.`;
      reportChange(`${saved} Lies vor weiteren Änderungen get_kalender für ${jahr} neu.`);
      summary ||= remove
        ? "Die Ausnahme wurde entfernt."
        : recurring
          ? "Die Wochenregel wurde gespeichert."
          : "Die Kalendertage wurden gespeichert.";
    }
    try {
      const result = await app.callServerTool({ name: "get_kalender", arguments: { jahr, monat: month } });
      renderCalendar(calendarCard.parse(result), write, summary);
    } catch {
      message(summary + " Lade den Kalender im Chat neu.");
    }
  }
}
