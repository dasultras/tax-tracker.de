import { requestValues, type taskCard, type yearEditor } from "@tax-tracker/shared/contracts/cards";
import type { TaxYearAngabenPatch } from "@tax-tracker/shared/contracts/mcp";
import {
  BERUF_PLACEHOLDER,
  defaultAngaben,
  factAnswer,
  mergeYearAnswers,
  yearProgress,
  type YearQuestion,
} from "@tax-tracker/shared/contracts/tax-year";
import {
  kapHelp,
  kapReviewLabel,
  progressLabel,
  progressTitle,
  requestHelp,
  requestLabels,
  skipLabel,
  yearAnswers,
  yearLabels,
} from "@tax-tracker/shared/year-help";
import { app, button, el, externalLink, icon, reportChange, row } from "./ui";

type Requests = Extract<ReturnType<typeof taskCard.parse>, { antraege: object }>;
type Editor = ReturnType<typeof yearEditor.parse> & { hasKapCertificate: boolean };
const labels = { ...requestLabels, ueberpruefung: kapReviewLabel };
const answers = new Map(yearAnswers);

function hint(key: string, label: string, text: string) {
  const help = el("small", "sub", text);
  help.hidden = true;
  help.id = `${key}-help`;
  const info = button(
    "",
    "sub",
    () => {
      help.hidden = !help.hidden;
      info.ariaExpanded = String(!help.hidden);
    },
    "info",
  );
  info.ariaLabel = `Hinweis zu „${label}“`;
  info.ariaExpanded = "false";
  info.setAttribute("aria-controls", help.id);
  return { info, help };
}

function yearFields(editor: Editor, changed: () => void) {
  const { jahr, angaben, jahrescheck } = editor;
  const job = el("input");
  job.maxLength = 25;
  job.value = jahrescheck.offen.includes("beruf") ? "" : angaben.beruf;
  const saved = job.value;
  const fields = el("div", "annual", el("label", "", yearLabels.beruf, job));
  const suggestion = jahrescheck.beruf;
  if (suggestion) {
    const previous = el(
      "div",
      "row sub",
      el("span", "", `${jahr - 1} · ${suggestion}`),
      button("Übernehmen", "", () => {
        job.value = suggestion;
        job.dispatchEvent(new Event("input"));
        job.focus();
      }),
    );
    fields.append(previous);
    job.addEventListener("input", () => {
      previous.hidden = !!job.value.trim();
    });
  }
  job.addEventListener("input", changed);
  const lossLabel = `Verlustvortrag laut Bescheid ${jahr - 1}?`;
  function fact(key: "elstam_freibetrag" | "vortrag_festgestellt", label: string) {
    const initial = factAnswer(angaben, key === "elstam_freibetrag" ? key : "verlust.vortrag_festgestellt");
    let answer = initial;
    const { info, help } = hint(key, label, jahrescheck.hilfen[key]);
    const options = el("div", "answers");
    const radios = new Map<boolean | null, HTMLInputElement>();
    options.role = "group";
    options.ariaLabel = label;
    options.setAttribute("aria-describedby", help.id);
    for (const [value, text] of answers) {
      const radio = el("input");
      radios.set(value, radio);
      radio.type = "radio";
      radio.name = key;
      radio.checked = value === answer;
      radio.addEventListener("change", () => {
        answer = value;
        changed();
      });
      options.append(el("label", "", radio, text));
    }
    const field = el("div", "annual", el("div", "row", el("span", "", label), info), help, options);
    return {
      field,
      change: () => (answer === initial ? undefined : answer),
      showDeclined: (declined: boolean) => {
        if (answer === null) radios.get(declined ? false : null)!.checked = true;
      },
    };
  }
  const allowance = fact("elstam_freibetrag", `${yearLabels.elstam_freibetrag} eingetragen?`);
  const loss = fact("vortrag_festgestellt", lossLabel);
  function changes(patch: TaxYearAngabenPatch, rows: HTMLElement[]) {
    const beruf = job.value.trim();
    if (beruf !== saved) {
      patch.beruf = beruf || BERUF_PLACEHOLDER;
      rows.push(row(yearLabels.beruf, beruf || "Offen"));
    }
    const elstam = allowance.change();
    if (elstam !== undefined) {
      patch.elstam_freibetrag = elstam;
      rows.push(row(yearLabels.elstam_freibetrag, answers.get(elstam)!));
    }
    const carry = loss.change();
    if (carry !== undefined) patch.verlust = { vortrag_festgestellt: carry };
  }
  fields.append(allowance.field);
  return { fields, loss, changes };
}

export function annualForm(
  card: HTMLElement,
  data: Requests | Editor,
  editable: boolean,
  signal: AbortSignal,
  finish: (text: string, saved?: Requests) => void,
  feedback = "",
) {
  const { jahr } = data;
  const editor = "angaben" in data ? data : undefined;
  const { kap, antraege, sparzulageHinweis } =
    "angaben" in data ? { ...data.angaben, sparzulageHinweis: data.jahrescheck.sparzulageHinweis } : data;
  const values: Partial<Record<keyof typeof labels, boolean>> = { ...antraege, ...kap };
  const notice = el("p", "notice", feedback);
  notice.role = "status";
  const list = el("div", "steps");
  const save = button(editor ? "Entwurf speichern" : "Speichern", "primary", submit);
  const next = editor ? button("Änderungen prüfen", "primary", review) : save;
  next.disabled = true;
  const extra = editor && yearFields(editor, changed);
  const form = el("div");
  const title = el("h2", "", `${editor ? "Jahresangaben" : "Anträge"} ${jahr}`);
  const progress = el("span", "sub");
  progress.role = "status";
  progress.ariaLabel = progressTitle;
  const groups = new Map<YearQuestion, { fields: HTMLElement; state: HTMLElement; action: HTMLButtonElement }>();
  const declined = new Set<YearQuestion>();
  if (editor && extra) {
    const { info, help } = hint(
      "progress",
      "Fortschritt",
      "Auch der Sparer-Pauschbetrag und die drei Optionen zum Verlustrücktrag zählen. „Trifft nicht zu“ gilt nur für offene Felder.",
    );
    help.append(" ", externalLink("Alle Felder anzeigen", `${editor.yearUrl}#jahresangaben-titel`, "inline-link"));
    form.append(el("div", "row", title, el("div", "inline annual-progress", progress, info)), help, extra.fields);
    const loss = "verlust.vortrag_festgestellt";
    for (const key of [loss, "antraege", "kap"] as const) {
      const state = el("span", "inline sub annual-status");
      const fields = el("div", "steps");
      const action = button("", "dismiss", () => {
        if (declined.has(key)) declined.delete(key);
        else declined.add(key);
        changed();
      });
      form.append(el("div", "row line", el("h3", "", yearLabels[key]), state));
      if (key === loss) {
        form.append(extra.loss.field);
        extra.loss.field.addEventListener("change", () => declined.delete(key), { capture: true });
      }
      form.append(fields, action);
      groups.set(key, { fields, state, action });
    }
  } else form.append(title, list);
  const switches = new Map<keyof typeof labels, boolean>();
  for (const key of Object.keys(labels) as (keyof typeof labels)[]) {
    const saved = values[key] ?? false;
    if (key === "ueberpruefung" && !saved && !editor?.hasKapCertificate) continue;
    const capital = key === "guenstiger" || key === "ueberpruefung";
    const answered =
      !editor || (capital ? saved || editor.angaben.confirmedNo?.includes(`kap.${key}`) : values[key] !== undefined);
    const label = el("label", "", labels[key]);
    const input = el("input");
    input.id = key;
    label.htmlFor = key;
    input.type = "checkbox";
    input.role = "switch";
    input.disabled = !editable;
    input.checked = saved;
    const { info, help } = hint(key, labels[key], key === "ueberpruefung" ? kapHelp[key] : requestHelp[key]);
    const prompt = key === "spar_zulage" && sparzulageHinweis ? el("p", "sub", sparzulageHinweis) : null;
    function change() {
      if (prompt) {
        prompt.remove();
        input.setAttribute("aria-describedby", help.id);
      }
      if (!prompt && answered && input.checked === saved) switches.delete(key);
      else switches.set(key, input.checked);
      changed();
    }
    input.addEventListener("change", change);
    if (prompt) {
      prompt.id = `${key}-hint`;
      if (editable)
        prompt.append(
          button("Kein Antrag", "", () => {
            change();
            input.focus();
          }),
        );
    }
    input.setAttribute("aria-describedby", prompt ? `${prompt.id} ${help.id}` : help.id);
    const request = el("div", "request", label, info, input, help);
    if (prompt) request.append(prompt);
    const section = capital ? "kap" : key === "verlustfeststellung" ? "verlust.vortrag_festgestellt" : "antraege";
    (groups.get(section)?.fields ?? list).append(request);
  }
  if (editable) {
    const actions = el("div", "actions", next);
    if (editor) actions.prepend(button("Abbrechen", "", () => finish("")));
    form.append(actions);
  }
  card.replaceChildren(form, notice);
  let patch: TaxYearAngabenPatch = {};
  let rows: HTMLElement[] = [];
  if (editor) changed();
  return () => !next.disabled;

  function changed() {
    patch = {};
    rows = [];
    extra?.changes(patch, rows);
    for (const [key, value] of switches) {
      if (key === "guenstiger" || key === "ueberpruefung") (patch.kap ??= {})[key] = value;
      else (patch.antraege ??= {})[key] = value;
      rows.push(row(labels[key], value ? "Ja" : "Nein"));
    }
    if (editor && extra) {
      const original = { ...defaultAngaben, ...editor.angaben };
      const draft = yearProgress(mergeYearAnswers(original, patch), editor.jahrescheck.relevant);
      for (const [key, { action, state }] of groups) {
        const remaining = draft.skip[key];
        const { beantwortet, gesamt } = draft.abschnitte[key];
        if (!remaining) declined.delete(key);
        const skipped = declined.has(key);
        if (key === "verlust.vortrag_festgestellt") extra.loss.showDeclined(skipped);
        if (skipped && remaining) {
          if (remaining.kap) patch.kap = { ...patch.kap, ...remaining.kap };
          if (remaining.verlust) patch.verlust = { ...patch.verlust, ...remaining.verlust };
          if (remaining.antraege) patch.antraege = { ...patch.antraege, ...remaining.antraege };
          rows.push(row(yearLabels[key], skipLabel(beantwortet)));
        }
        action.hidden = !remaining;
        action.textContent = skipped ? "Wieder öffnen" : skipLabel(beantwortet);
        action.ariaLabel = `${yearLabels[key]} · ${action.textContent}`;
        const done = skipped || beantwortet === gesamt;
        state.classList.toggle("ok", done);
        state.role = done ? "img" : null;
        state.ariaLabel = done ? "Erledigt" : null;
        state.replaceChildren(done ? icon("selected") : beantwortet ? `${beantwortet} von ${gesamt}` : "Offen");
      }
      const carry = patch.verlust?.vortrag_festgestellt;
      if (carry !== undefined && carry !== factAnswer(original, "verlust.vortrag_festgestellt"))
        rows.push(row(`Verlustvortrag ${jahr - 1}`, answers.get(carry)!));
      progress.textContent = progressLabel(draft.offen.filter((key) => !declined.has(key)));
    }
    next.disabled = !rows.length;
    notice.textContent = "";
  }

  function review() {
    const back = button("Zurück", "", () => {
      notice.textContent = "";
      card.replaceChildren(form, notice);
      next.focus();
    });
    card.replaceChildren(
      el("h2", "", `Änderungen ${jahr}`),
      el("dl", "line", ...rows),
      el("div", "actions", back, save),
      notice,
    );
    back.focus();
  }

  async function submit() {
    card.inert = true;
    notice.textContent = "Wird gespeichert …";
    const result = await app
      .callServerTool({ name: "update_year_angaben", arguments: { jahr, ...patch } })
      .catch(() => null);
    if (signal.aborted) return;
    card.inert = false;
    const value = result?.structuredContent;
    if (
      result?.isError &&
      value &&
      typeof value === "object" &&
      "message" in value &&
      typeof value.message === "string"
    ) {
      notice.textContent = value.message;
      if ("status" in value && value.status === 409) {
        next.disabled = true;
        finish(value.message);
      }
      return;
    }
    const updated = requestValues.safeParse(
      value && typeof value === "object" && "angaben" in value ? value.angaben : null,
    );
    if (!updated.success || result?.isError) {
      notice.textContent = "Keine Bestätigung erhalten. Prüfe die Angaben im Chat.";
      return;
    }
    next.disabled = true;
    if (editor) {
      reportChange(`Jahresangaben für ${jahr} gespeichert. Aktuellen Stand mit get_year_status abrufen.`);
      finish("Jahresangaben gespeichert.");
      return;
    }
    finish("Anträge gespeichert.", {
      jahr,
      ...updated.data,
      sparzulageHinweis: updated.data.antraege.spar_zulage === undefined ? sparzulageHinweis : undefined,
    });
    const summary = Array.from(switches, ([field, checked]) => `${field} ${checked ? "an" : "aus"}`);
    reportChange(`Anträge für ${jahr} gespeichert (${summary.join(", ")}).`);
  }
}
