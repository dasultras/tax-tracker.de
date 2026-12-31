import { requestValues, type taskCard, type yearEditor } from "@tax-tracker/shared/contracts/cards";
import type { TaxYearAngabenPatch } from "@tax-tracker/shared/contracts/mcp";
import { BERUF_PLACEHOLDER, factAnswer } from "@tax-tracker/shared/contracts/tax-year";
import {
  kapHelp,
  kapReviewLabel,
  requestHelp,
  requestLabels,
  yearAnswers,
  yearLabels,
} from "@tax-tracker/shared/year-help";
import { app, button, el, reportChange, row } from "./ui";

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
    options.role = "group";
    options.ariaLabel = label;
    options.setAttribute("aria-describedby", help.id);
    for (const [value, text] of answers) {
      const radio = el("input");
      radio.type = "radio";
      radio.name = key;
      radio.checked = value === answer;
      radio.addEventListener("change", () => {
        answer = value;
        changed();
      });
      options.append(el("label", "", radio, text));
    }
    fields.append(el("div", "row", el("span", "", label), info), help, options);
    return () => (answer === initial ? undefined : answer);
  }
  const allowance = fact("elstam_freibetrag", `${yearLabels.elstam_freibetrag} eingetragen?`);
  const loss = fact("vortrag_festgestellt", lossLabel);
  function changes(patch: TaxYearAngabenPatch, rows: HTMLElement[]) {
    const beruf = job.value.trim();
    if (beruf !== saved) {
      patch.beruf = beruf || BERUF_PLACEHOLDER;
      rows.push(row(yearLabels.beruf, beruf || "Offen"));
    }
    const elstam = allowance();
    if (elstam !== undefined) {
      patch.elstam_freibetrag = elstam;
      rows.push(row(yearLabels.elstam_freibetrag, answers.get(elstam)!));
    }
    const carry = loss();
    if (carry !== undefined) {
      patch.verlust = { vortrag_festgestellt: carry };
      rows.push(row(`Verlustvortrag ${jahr - 1}`, answers.get(carry)!));
    }
  }
  return { fields, changes };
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
  const switches = new Map<keyof typeof labels, boolean>();
  for (const key of Object.keys(labels) as (keyof typeof labels)[]) {
    const saved = values[key] ?? false;
    if (key === "ueberpruefung" && !saved && !editor?.hasKapCertificate) continue;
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
      if (!prompt && input.checked === saved) switches.delete(key);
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
    list.append(request);
  }
  const form = el("div", "", el("h2", "", `${editor ? "Jahresangaben" : "Anträge"} ${jahr}`));
  if (extra) form.append(extra.fields, el("h3", "line", "Anträge"));
  form.append(list);
  if (editable) {
    const actions = el("div", "actions", next);
    if (editor) actions.prepend(button("Abbrechen", "", () => finish("")));
    form.append(actions);
  }
  card.replaceChildren(form, notice);
  let patch: TaxYearAngabenPatch = {};
  let rows: HTMLElement[] = [];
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
