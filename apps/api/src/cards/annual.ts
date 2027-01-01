import { savedRequests, type taskCard, type yearEditor } from "@tax-tracker/shared/contracts/cards";
import type { TaxYearAngabenPatch } from "@tax-tracker/shared/contracts/mcp";
import {
  answerPatch,
  answerSections,
  BERUF_PLACEHOLDER,
  defaultAngaben,
  factAnswer,
  mergeYearAnswers,
  requestFields,
  SPARER_PB,
  yearFields,
  yearProgress,
  yearQuestions,
  type YearAnswer,
  type YearChoice,
  type YearField,
  type YearQuestion,
} from "@tax-tracker/shared/contracts/tax-year";
import { formatAmount, parseEuro } from "@tax-tracker/shared/euro";
import {
  amountError,
  answerHelp,
  answerLabels,
  answerText,
  progressLabel,
  progressTitle,
  skipLabel,
  undoAnswerLabel,
  yearAnswers,
  yearLabels,
} from "@tax-tracker/shared/year-help";
import { app, button, el, icon, reportChange, row } from "./ui";

type Requests = Extract<ReturnType<typeof taskCard.parse>, { antraege: object }>;
type Editor = ReturnType<typeof yearEditor.parse>;
type Control = { nodes: HTMLElement[]; show: (answer: YearAnswer) => void; focus: () => void };
type Answer = (answer: YearAnswer) => void;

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

function occupation({ jahr, angaben, jahrescheck }: Editor, changed: () => void) {
  const job = el("input");
  job.maxLength = 25;
  job.value = jahrescheck.offen.includes("beruf") ? "" : angaben.beruf;
  const saved = job.value;
  const node = el("div", "annual", el("label", "", yearLabels.beruf, job));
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
    node.append(previous);
    job.addEventListener("input", () => {
      previous.hidden = !!job.value.trim();
    });
  }
  job.addEventListener("input", changed);
  return {
    node,
    change(patch: TaxYearAngabenPatch) {
      const beruf = job.value.trim();
      if (beruf === saved) return [];
      patch.beruf = beruf || BERUF_PLACEHOLDER;
      return [row(yearLabels.beruf, `${saved || "Offen"} → ${beruf || "Offen"}`)];
    },
  };
}

function choices(field: YearChoice, editable: boolean, allowYes: boolean, answer: Answer): Control {
  const group = el("div", "answers");
  group.role = "radiogroup";
  group.setAttribute("aria-labelledby", `${field}-label`);
  group.setAttribute("aria-describedby", `${field}-help`);
  const radios = new Map<boolean, HTMLInputElement>();
  const focus = () => group.querySelector<HTMLInputElement>(":checked")?.focus();
  const undo = button(
    "",
    "sub",
    () => {
      focus();
      show(null);
      answer(null);
    },
    "undo",
  );
  undo.ariaLabel = undoAnswerLabel(field);
  for (const [value, text] of yearAnswers) {
    const radio = el("input");
    radio.type = "radio";
    radio.name = field;
    radio.disabled = !editable || (value === true && !allowYes);
    radio.addEventListener("change", () => {
      undo.hidden = false;
      answer(value);
    });
    radios.set(value, radio);
    group.append(el("label", "", radio, text));
  }
  function show(value: YearAnswer) {
    for (const [choice, radio] of radios) radio.checked = value === choice;
    undo.hidden = !editable || value === null;
  }
  return { nodes: [el("div", "answer-row", group, undo)], show, focus };
}

function amount(answer: Answer): Control {
  const input = el("input");
  const error = el("p", "error");
  const none = button(answerText(SPARER_PB, false), "", () => {
    const next = none.ariaPressed === "true" ? null : false;
    show(next);
    answer(next);
  });
  input.inputMode = "decimal";
  input.setAttribute("aria-labelledby", `${SPARER_PB}-label`);
  input.setAttribute("aria-describedby", `${SPARER_PB}-help ${SPARER_PB}-error`);
  none.ariaLabel = `${answerLabels[SPARER_PB]} · ${none.textContent}`;
  error.id = `${SPARER_PB}-error`;
  error.role = "alert";
  function mark(value: YearAnswer) {
    const invalid = typeof value === "number" && value < 0;
    none.ariaPressed = String(value === false);
    input.placeholder = value === false ? "–" : answerText(SPARER_PB, null);
    input.ariaInvalid = String(invalid);
    error.textContent = invalid ? amountError : "";
  }
  function show(value: YearAnswer) {
    input.value = typeof value === "number" ? formatAmount(value / 100) : "";
    mark(value);
  }
  input.addEventListener("input", () => {
    let value: YearAnswer = null;
    try {
      if (input.value.trim()) value = parseEuro(input.value);
    } catch {
      value = -1;
    }
    mark(value);
    answer(value);
  });
  return { nodes: [el("div", "amount", input, none), error], show, focus: () => none.focus() };
}

export function annualForm(
  card: HTMLElement,
  data: Requests | Editor,
  editable: boolean,
  signal: AbortSignal,
  finish: (text: string) => void,
  feedback = "",
) {
  const { jahr } = data;
  const editor = "angaben" in data ? data : undefined;
  const { sparzulageHinweis } = "angaben" in data ? data.jahrescheck : data;
  function saved(field: YearField): YearAnswer {
    if ("angaben" in data) return factAnswer(data.angaben, field);
    const offen: readonly YearField[] = data.offen ?? requestFields;
    return factAnswer(data, field) || (offen.includes(field) ? null : false);
  }
  const helps: Partial<Record<YearField, string>> = {
    ...answerHelp,
    elstam_freibetrag: editor?.jahrescheck.hilfen.elstam_freibetrag,
    "verlust.vortrag_festgestellt": editor?.jahrescheck.hilfen.vortrag_festgestellt,
  };
  const notice = el("p", "notice");
  notice.role = "status";
  const save = button("Entwurf speichern", "primary", submit);
  const next = button("Änderungen prüfen", "primary", review);
  next.disabled = true;
  const draft = new Map<YearField, YearAnswer>();
  const controls = new Map<YearField, Control>();
  const job = editor && occupation(editor, changed);
  const title = el("h2", "", `${editor ? "Jahresangaben" : "Anträge"} ${jahr}`);
  const progress = el("span", "sub annual-progress");
  progress.role = "status";
  progress.ariaLabel = progressTitle;
  const savingsHint = el("p", "sub", sparzulageHinweis ?? "");
  savingsHint.id = "savings-hint";
  const kapError = el("p", "error");
  kapError.role = "alert";
  const kapHint = el("p", "sub");
  kapHint.role = "status";
  const groups = new Map<YearQuestion, { state: HTMLElement; action: HTMLButtonElement }>();
  const form = el("div", "annual-form");
  if (editor && job) {
    form.append(el("div", "row", title, progress), job.node);
    for (const key of yearQuestions) {
      if (key === "beruf") continue;
      const state = el("span", "inline sub annual-status");
      const action = button("", "dismiss", () => {
        const fields = pending(key);
        for (const field of fields) {
          controls.get(field)!.show(false);
          store(field, false);
        }
        changed();
        controls.get(fields[0]!)!.focus();
      });
      groups.set(key, { state, action });
      form.append(
        el("div", "row line", el("h3", "", yearLabels[key]), state),
        el("div", "questions", ...answerSections[key].map(question)),
      );
      if (key === "kap") form.append(kapError);
      form.append(action);
    }
  } else form.append(title, el("div", "questions", ...requestFields.map(question)));
  if (editable) {
    const actions = el("div", "actions", next);
    if (editor) actions.prepend(button("Abbrechen", "", () => finish("")));
    form.append(actions);
  }
  card.replaceChildren(form, notice);
  let patch: TaxYearAngabenPatch = {};
  let rows: HTMLElement[] = [];
  changed();
  notice.textContent = feedback;
  return () => !next.disabled;

  function question(field: YearField) {
    const label = answerLabels[field];
    const needsCertificate = field === "kap.ueberpruefung" && !editor?.jahrescheck.hasKapCertificate;
    const text = `${helps[field] ?? ""}${needsCertificate ? " Dafür brauchst du eine Jahressteuerbescheinigung." : ""}`;
    const { info, help } = hint(field, label, text);
    const name = el("span", "", label);
    name.id = `${field}-label`;
    const answer = (value: YearAnswer) => {
      store(field, value);
      changed();
    };
    const control =
      field === SPARER_PB
        ? amount(answer)
        : choices(field, editable, !needsCertificate || saved(field) === true, answer);
    control.show(saved(field));
    controls.set(field, control);
    const node = el("div", "question", el("div", "row", name, info), ...control.nodes, help);
    if (field === "kap.guenstiger") node.append(kapHint);
    if (field === "antraege.spar_zulage" && sparzulageHinweis) {
      node.querySelector('[role="radiogroup"]')!.setAttribute("aria-describedby", `${savingsHint.id} ${help.id}`);
      node.append(savingsHint);
    }
    return node;
  }

  function store(field: YearField, answer: YearAnswer) {
    if (answer === saved(field)) draft.delete(field);
    else draft.set(field, answer);
  }

  function current(field: YearField) {
    const answer = draft.get(field);
    return answer === undefined ? saved(field) : answer;
  }

  function yearDraft({ angaben, jahrescheck }: Editor) {
    return yearProgress(mergeYearAnswers({ ...defaultAngaben, ...angaben }, patch), jahrescheck.relevant, jahrescheck);
  }

  function pending(key: YearQuestion) {
    return (editor && yearDraft(editor).skip[key]) ?? [];
  }

  function changed() {
    patch = answerPatch(draft);
    rows = job ? job.change(patch) : [];
    for (const field of yearFields) {
      const answer = draft.get(field);
      if (answer !== undefined)
        rows.push(row(answerLabels[field], `${answerText(field, saved(field))} → ${answerText(field, answer)}`));
    }
    savingsHint.hidden = current("antraege.spar_zulage") !== null;
    let hintText = "";
    if (editor) {
      const { abschnitte, skip, kapProblem, kapErrors, kapHint: entryHint, offen } = yearDraft(editor);
      for (const [key, { action, state }] of groups) {
        const { beantwortet, gesamt } = abschnitte[key];
        const failed = key === "kap" && !!kapProblem;
        const done = !failed && beantwortet === gesamt;
        action.hidden = !skip[key];
        action.textContent = skipLabel(beantwortet);
        action.ariaLabel = `${yearLabels[key]} · ${action.textContent}`;
        state.classList.toggle("ok", done);
        state.classList.toggle("error", failed);
        state.role = done || failed ? "img" : null;
        state.ariaLabel = done ? "Erledigt" : failed ? "Angaben prüfen" : null;
        state.replaceChildren(
          done || failed ? icon(done ? "selected" : "alert") : beantwortet ? `${beantwortet} von ${gesamt}` : "Offen",
        );
      }
      const missing = kapErrors.map(({ text }) => text).join(" ");
      if (kapError.textContent !== missing) kapError.textContent = missing;
      hintText = entryHint ?? "";
      progress.textContent = progressLabel(offen);
    } else if ("guenstigerHinweis" in data && current("kap.guenstiger")) {
      hintText = data.guenstigerHinweis ?? "";
    }
    if (kapHint.textContent !== hintText) kapHint.textContent = hintText;
    kapHint.hidden = !hintText;
    const allowance = draft.get(SPARER_PB);
    next.disabled = !rows.length || (typeof allowance === "number" && allowance < 0);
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
      el("dl", "line changes", ...rows),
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
    const updated = savedRequests.safeParse(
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
    const summary = Array.from(draft, ([field, answer]) => `${answerLabels[field]}: ${answerText(field, answer)}`);
    reportChange(`Anträge für ${jahr} gespeichert (${summary.join(", ")}).`);
    finish("Anträge gespeichert.");
  }
}
