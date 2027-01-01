"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  answerPatch,
  answerSections,
  BERUF_PLACEHOLDER,
  factAnswer,
  isYearQuestionOpen,
  mergeYearAnswers,
  SPARER_PB,
  yearFields,
  yearProgress,
  yearQuestions,
  YearAngabenSchema,
  type YearAngaben,
  type YearAnswer,
  type YearChoice,
  type YearField,
} from "@tax-tracker/shared/contracts/tax-year";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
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
import { BriefcaseBusiness, Check, CircleAlert, FileText, History, Landmark, ListChecks, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useId, useState } from "react";
import { get, type Control, useController, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { getBrowserApi } from "@/lib/api-client";
import { formatAmount, formatEuro, plural } from "@/lib/format";
import { errorMessage } from "./certificate-upload";
import { changeEuro, SELECT_CLASS } from "./entry-fields";
import { recheckElster } from "./elster-recheck";
import { InfoHint } from "./info-hint";
import { SurfaceTitle } from "./screen";
import type { ElsterError, loadFieldValidation } from "./tax-year-data";

const ergaenzendOptions = {
  keine: "Keine",
  nicht_erklaerbar: "Kein passendes Feld",
  abweichend: "Andere Rechtsauffassung",
  vertieft: "Vertiefte Prüfung",
  mehrere: "Mehrere Gründe",
} satisfies Record<YearAngaben["ergaenzend"], string>;

const cryptoLabel = "Verkäufe nach über 1 Jahr (€)";

function describe(values: YearAngaben): [label: string, value: string][] {
  const { krypto_ausserhalb_frist_cent: crypto } = values;
  return [
    [yearLabels.beruf, isYearQuestionOpen(values, "beruf") ? "Offen" : values.beruf],
    ...yearFields.map((field): [string, string] => [answerLabels[field], answerText(field, factAnswer(values, field))]),
    ["Belege nachreichen", values.belege_nachgereicht ? "Ja" : "Nein"],
    [cryptoLabel, crypto === undefined ? "Leer" : formatEuro(crypto / 100)],
    ["Ergänzende Angaben", ergaenzendOptions[values.ergaenzend]],
    ["Erläuterung", values.ergaenzend_text ?? "Leer"],
  ];
}

function sectionFor(field: string) {
  if (field.startsWith("verlust.") || field === "antraege.verlustfeststellung") return "verlust.vortrag_festgestellt";
  return field.split(".")[0]!;
}

function Question({
  id,
  label,
  help,
  hint,
  error,
  htmlFor,
  children,
}: {
  id: string;
  label: string;
  help?: string;
  hint?: string;
  error?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  const Label = htmlFor ? "label" : "span";
  return (
    <div className="grid gap-1 text-sm @min-[480px]:grid-cols-[minmax(0,1fr)_248px] @min-[480px]:items-center @min-[480px]:gap-x-4">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <Label id={`${id}-label`} htmlFor={htmlFor} className="min-w-0 text-pretty wrap-anywhere">
          {label}
        </Label>
        {help && (
          <span className="mr-2.5 flex @min-[480px]:mr-1">
            <InfoHint label={label}>{help}</InfoHint>
          </span>
        )}
      </div>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="col-span-full text-muted-foreground">
          {hint}
        </p>
      )}
      <FieldError id={`${id}-error`} className="col-span-full">
        {error}
      </FieldError>
    </div>
  );
}

function YearAmount({
  control,
  name,
  label,
  error,
  answer,
  onAnswer,
  children,
}: {
  control: Control<YearAngaben>;
  name: typeof SPARER_PB | "krypto_ausserhalb_frist_cent";
  label: string;
  error?: string;
  answer: YearAnswer | undefined;
  onAnswer?: (answer: YearAnswer) => void;
  children: string;
}) {
  const id = useId();
  const {
    field: { ref, onBlur, onChange },
    fieldState,
  } = useController({ control, name });
  const [text, setText] = useState<string>();
  const message = fieldState.error ? amountError : error;
  const declined = answer === false;
  const value = typeof answer === "number" ? answer : undefined;
  return (
    <Question id={id} label={label} help={children} error={message} htmlFor={id}>
      <div className="flex gap-1">
        <Input
          id={id}
          ref={ref}
          className="h-11 flex-1"
          inputMode="decimal"
          placeholder={onAnswer && (declined ? "–" : answerText(SPARER_PB, null))}
          value={text ?? (value === undefined ? "" : formatAmount(value / 100))}
          aria-invalid={Boolean(message)}
          aria-describedby={message ? `${id}-error` : undefined}
          onBlur={() => {
            onBlur();
            if (value === undefined || value >= 0) setText(undefined);
          }}
          onChange={(event) => {
            const raw = event.target.value;
            setText(raw);
            changeEuro(
              raw,
              (cent) => {
                if (onAnswer) onAnswer(cent ?? null);
                else onChange(cent);
              },
              -1,
            );
          }}
        />
        {onAnswer && (
          <Button
            type="button"
            variant="outline"
            className="h-11 aria-pressed:border-accent aria-pressed:bg-accent-subtle aria-pressed:text-accent-subtle-foreground"
            aria-label={`${label} · ${answerText(SPARER_PB, false)}`}
            aria-pressed={declined}
            onClick={() => {
              setText(undefined);
              onAnswer(declined ? null : false);
            }}
          >
            {answerText(SPARER_PB, false)}
          </Button>
        )}
      </div>
    </Question>
  );
}

export function YearAngabenForm({
  jahr,
  angaben,
  check,
  locked,
  elsterErrors,
  focus,
}: {
  jahr: SupportedTaxYear;
  angaben: YearAngaben;
  check: Awaited<ReturnType<typeof loadFieldValidation>>["jahrescheck"];
  locked: boolean;
  elsterErrors: Record<string, ElsterError>;
  focus?: string;
}) {
  const berufId = useId();
  const formId = useId();
  const ergaenzendId = useId();
  const ergaenzendTextId = useId();
  const router = useRouter();
  const priority = check?.relevant.find((key) => !check.abschnitte[key].beantwortet);
  const [expanded, setExpanded] = useState([focus ? sectionFor(focus) : (priority ?? check?.offen[0] ?? "beruf")]);
  const [reviewing, setReviewing] = useState(false);
  const {
    control,
    register,
    handleSubmit,
    reset,
    unregister,
    setFocus,
    setValue,
    getValues,
    formState: { errors, dirtyFields, defaultValues, isSubmitting },
  } = useForm({ defaultValues: angaben, resolver: zodResolver(YearAngabenSchema) });
  useWatch({ control });
  const current = getValues();
  const { ergaenzend } = current;
  const relevant = check?.relevant ?? [];
  const { abschnitte, offen, skip, kapProblem, kapErrors, kapHint } = yearProgress(current, relevant, check);
  function elsterError(name: string): string | undefined {
    const live = kapErrors.find(({ ref }) => ref.angabe === name);
    if (live) return live.text;
    if (dirtyFields.kap && (name === "kap" || name.startsWith("kap."))) return;
    return get(dirtyFields, name) ? undefined : elsterErrors[name]?.text;
  }
  const berufError = errors.beruf
    ? "Gib deinen Beruf in einer Zeile ein."
    : focus === "beruf" || elsterErrors.beruf?.eric
      ? elsterError("beruf")
      : undefined;
  const ergaenzendTextError = errors.ergaenzend_text
    ? "Gib eine Erläuterung in einer Zeile ein."
    : elsterError("ergaenzend_text");

  const expected = defaultValues as YearAngaben;
  const saved = describe(expected);
  const changes = describe(current).flatMap(([label, value], index) => {
    const before = saved[index]![1];
    return value === before ? [] : [{ label, change: `${before} → ${value}` }];
  });
  const occupation = current.beruf === BERUF_PLACEHOLDER ? "" : current.beruf;
  const suggestion = !occupation && !locked ? check?.beruf : undefined;
  const disabled = locked || isSubmitting;
  const helps: Partial<Record<YearField, string>> = {
    ...answerHelp,
    elstam_freibetrag: check?.hilfen.elstam_freibetrag,
    "verlust.vortrag_festgestellt": check?.hilfen.vortrag_festgestellt,
  };
  const hints: Partial<Record<YearField, string>> = {};
  const { spar_zulage, kist_kap } = current.antraege;
  if (spar_zulage === undefined && check?.sparzulageHinweis) hints["antraege.spar_zulage"] = check.sparzulageHinweis;
  const { antragKonflikt, bankKonflikt, ohneAbzug } = check?.kirchensteuer ?? {};
  const churchTaxHint = (kist_kap ? antragKonflikt : bankKonflikt) ?? (kist_kap === undefined ? ohneAbzug : undefined);
  if (churchTaxHint) hints["antraege.kist_kap"] = churchTaxHint;
  if (kapHint) hints["kap.guenstiger"] = kapHint;
  const hintCount = answerSections.antraege.filter((field) => hints[field]).length;

  useEffect(() => {
    if (!focus) return;
    const field = focus === "kap" ? answerSections.kap[0] : focus;
    const radio = document.getElementById(field);
    if (radio) radio.focus();
    else setFocus(field as Parameters<typeof setFocus>[0]);
  }, [focus, setFocus]);

  const submit = handleSubmit(
    async (values) => {
      if (disabled || !changes.length) return;
      if (!reviewing) {
        setReviewing(true);
        return;
      }
      setReviewing(false);
      const { data, error } = await getBrowserApi()
        .api.v1.years({ jahr })
        .put({ ...values, expected });
      if (error || !data) {
        toast.error(errorMessage(error?.value, "Speichern fehlgeschlagen."));
        router.refresh();
        return;
      }
      reset(values);
      toast.success("Jahresangaben gespeichert.");
      if (Object.values(elsterErrors).some(({ eric }) => eric)) await recheckElster(jahr);
      router.refresh();
    },
    (invalid) => {
      setExpanded((sections) => [...sections, ...Object.keys(invalid).map(sectionFor)]);
    },
  );

  function answer(answers: [YearField, YearAnswer][]) {
    const next = mergeYearAnswers(getValues(), answerPatch(answers));
    for (const [field] of answers)
      setValue(field, get(next, field), { shouldDirty: true, shouldValidate: Boolean(get(errors, field)) });
    setValue("confirmedNo", next.confirmedNo, { shouldDirty: true });
  }

  function question(field: YearChoice) {
    const selected = factAnswer(current, field);
    const error = elsterError(field);
    return (
      <Question
        key={field}
        id={`frage-${field}`}
        label={answerLabels[field]}
        help={helps[field]}
        hint={hints[field]}
        error={error}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_2.75rem] items-center gap-2">
          <div
            role="radiogroup"
            aria-labelledby={`frage-${field}-label`}
            aria-describedby={error ? `frage-${field}-error` : hints[field] ? `frage-${field}-hint` : undefined}
            aria-invalid={Boolean(error)}
            className="grid grid-cols-2 gap-1"
          >
            {yearAnswers.map(([value, label]) => (
              <label
                key={label}
                className="flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border has-checked:border-accent has-checked:bg-accent-subtle has-checked:font-semibold has-checked:text-accent-subtle-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-default"
              >
                <input
                  type="radio"
                  name={field}
                  id={(selected ?? true) === value ? field : undefined}
                  checked={selected === value}
                  className="size-3.5 accent-accent outline-none"
                  onChange={() => answer([[field, value]])}
                />
                {label}
              </label>
            ))}
          </div>
          {!locked && selected !== null && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11 text-muted-foreground hover:text-accent"
              aria-label={undoAnswerLabel(field)}
              onClick={() => {
                document.getElementById(field)?.focus();
                answer([[field, null]]);
              }}
            >
              <Undo2 aria-hidden="true" className="size-4.5" />
            </Button>
          )}
        </div>
      </Question>
    );
  }

  function section(name: keyof typeof yearLabels, Icon: typeof Check, detail: string, children: ReactNode) {
    const { beantwortet, gesamt } = abschnitte[name];
    const failed = name === "kap" && !!kapProblem;
    const done = !failed && beantwortet === gesamt;
    const pending = skip[name];
    return (
      <AccordionItem
        value={name}
        className="**:data-[slot=accordion-content]:-mx-1 **:data-[slot=accordion-content]:px-1"
      >
        <AccordionTrigger className="items-center gap-1 py-3 hover:no-underline min-[22rem]:gap-2 sm:gap-3">
          <Icon className="size-5 shrink-0 text-muted-foreground" />
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="font-semibold">{yearLabels[name]}</span>
            {detail && (
              <span className="text-xs leading-relaxed font-normal wrap-anywhere text-muted-foreground">{detail}</span>
            )}
          </span>
          {(done || !locked) && (
            <span className="flex w-10 shrink-0 justify-center text-xs whitespace-nowrap text-accent tabular-nums">
              {done ? (
                <Check role="img" aria-label="Erledigt" className="size-5" />
              ) : failed ? (
                <CircleAlert role="img" aria-label="Angaben prüfen" className="size-5 text-destructive-strong" />
              ) : beantwortet ? (
                `${beantwortet} von ${gesamt}`
              ) : (
                "Offen"
              )}
            </span>
          )}
        </AccordionTrigger>
        <AccordionContent forceMount hidden={!expanded.includes(name)} className="pb-4 [&_p:not(:last-child)]:mb-0">
          <fieldset className="grid min-w-0 gap-4" disabled={disabled}>
            {children}
            {!locked && pending && (
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={(event) => {
                  event.currentTarget.closest('[data-slot="accordion-item"]')?.querySelector("button")?.focus();
                  answer(pending.map((field) => [field, false]));
                }}
              >
                {skipLabel(beantwortet)}
              </Button>
            )}
          </fieldset>
        </AccordionContent>
      </AccordionItem>
    );
  }

  const allowance = factAnswer(current, "elstam_freibetrag");
  const carryForward = factAnswer(current, "verlust.vortrag_festgestellt");

  return (
    <form id={formId} onSubmit={submit} noValidate className="@container">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <SurfaceTitle id="jahresangaben-titel">Jahresangaben</SurfaceTitle>
        {!locked && check && (
          <span
            role="status"
            aria-label={progressTitle}
            className="text-xs font-medium text-muted-foreground tabular-nums"
          >
            {progressLabel(offen)}
          </span>
        )}
      </div>
      {!locked && check && (
        <div className="mt-3 mb-1 flex gap-1" aria-hidden="true">
          {yearQuestions.map((field) => (
            <span
              key={field}
              className={`h-1 flex-1 rounded-full ${offen.includes(field) ? "bg-border" : "bg-accent"}`}
            />
          ))}
        </div>
      )}
      {!check && <FieldDescription>Jahrescheck nicht verfügbar.</FieldDescription>}
      <Accordion type="multiple" value={expanded} onValueChange={setExpanded}>
        {section(
          "beruf",
          BriefcaseBusiness,
          occupation || (suggestion ? `Vorschlag aus ${jahr - 1}` : ""),
          <Field data-invalid={Boolean(berufError)}>
            {suggestion && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-accent-subtle p-2.5 text-accent-subtle-foreground">
                <strong className="min-w-0 wrap-anywhere">{suggestion}</strong>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  onClick={() => {
                    setValue("beruf", suggestion, { shouldDirty: true, shouldValidate: true });
                    setFocus("beruf");
                  }}
                >
                  Übernehmen
                </Button>
              </div>
            )}
            <FieldLabel className="sr-only" htmlFor={berufId}>
              Beruf
            </FieldLabel>
            <Input
              id={berufId}
              className="h-11"
              value={occupation}
              placeholder="Beruf eintragen"
              maxLength={25}
              aria-invalid={Boolean(berufError)}
              aria-describedby={berufError ? `${berufId}-error` : undefined}
              {...register("beruf", { setValueAs: (value: string) => (value.trim() ? value : BERUF_PLACEHOLDER) })}
            />
            <FieldError id={`${berufId}-error`}>{berufError}</FieldError>
          </Field>,
        )}
        {section(
          "kap",
          Landmark,
          check?.bescheinigtCent ? `${formatEuro(check.bescheinigtCent / 100)} laut Bank` : "Kapitalerträge",
          <>
            <FieldError>{elsterError("kap")}</FieldError>
            {question("kap.guenstiger")}
            {question("kap.ueberpruefung")}
            <YearAmount
              control={control}
              name={SPARER_PB}
              label={answerLabels[SPARER_PB]}
              error={elsterError(SPARER_PB)}
              answer={factAnswer(current, SPARER_PB)}
              onAnswer={(value) => answer([[SPARER_PB, value]])}
            >
              {answerHelp[SPARER_PB]}
            </YearAmount>
            <a
              className="text-xs text-muted-foreground"
              href="https://www.gesetze-im-internet.de/estg/__32d.html"
              target="_blank"
              rel="noreferrer"
            >
              § 32d Abs. 4 und 6 EStG
            </a>
          </>,
        )}
        {section(
          "elstam_freibetrag",
          FileText,
          allowance === null
            ? relevant.includes("elstam_freibetrag")
              ? "Lohn erfasst"
              : ""
            : allowance
              ? "Eingetragen"
              : "Kein Freibetrag",
          <>
            {question("elstam_freibetrag")}
            <a
              className="text-xs text-muted-foreground"
              href="https://www.elster.de/elsterweb/infoseite/elstam_%28privatpersonen%29"
              target="_blank"
              rel="noreferrer"
            >
              ELStAM-Hilfe
            </a>
          </>,
        )}
        {section(
          "verlust.vortrag_festgestellt",
          History,
          carryForward === null
            ? relevant.includes("verlust.vortrag_festgestellt")
              ? `Antrag für ${jahr - 1} erfasst`
              : "Vor- und Rücktrag"
            : carryForward
              ? "Mit Verlustvortrag"
              : "Kein Verlustvortrag",
          <>
            {question("verlust.vortrag_festgestellt")}
            <p className="border-t pt-4 font-semibold">Anträge {jahr}</p>
            {answerSections["verlust.vortrag_festgestellt"].slice(1).map(question)}
            <a
              className="text-xs text-muted-foreground"
              href="https://www.gesetze-im-internet.de/estg/__10d.html"
              target="_blank"
              rel="noreferrer"
            >
              § 10d EStG
            </a>
          </>,
        )}
        {section(
          "antraege",
          ListChecks,
          hintCount ? plural(hintCount, "Hinweis", "Hinweise") : "Sparzulage, Kirchensteuer",
          answerSections.antraege.map(question),
        )}
      </Accordion>
      <fieldset disabled={disabled} className="grid min-w-0 gap-4 border-t pt-4">
        <div className="grid gap-1">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-accent"
              aria-invalid={Boolean(elsterError("belege_nachgereicht"))}
              aria-describedby={elsterError("belege_nachgereicht") ? `${formId}-belege-error` : undefined}
              {...register("belege_nachgereicht")}
            />
            Belege nachreichen
          </label>
          <FieldError id={`${formId}-belege-error`}>{elsterError("belege_nachgereicht")}</FieldError>
        </div>
        {jahr >= 2026 ? (
          <div className="grid gap-2 border-t pt-4">
            <p className="text-sm font-semibold">Anlage SO · Kryptowerte</p>
            <YearAmount
              control={control}
              name="krypto_ausserhalb_frist_cent"
              label={cryptoLabel}
              answer={current.krypto_ausserhalb_frist_cent}
              error={elsterError("krypto_ausserhalb_frist_cent")}
            >
              Addiere die Verkaufspreise. Nur innerhalb der Jahresfrist verkauft? 0 €. Ohne Verkäufe leer lassen.
            </YearAmount>
          </div>
        ) : null}
        <div className="grid gap-2 border-t pt-4">
          <Field>
            <FieldLabel htmlFor={ergaenzendId}>Ergänzende Angaben</FieldLabel>
            <select
              id={ergaenzendId}
              className={SELECT_CLASS}
              aria-invalid={Boolean(elsterError("ergaenzend"))}
              aria-describedby={elsterError("ergaenzend") ? `${ergaenzendId}-error` : undefined}
              {...register("ergaenzend", {
                onChange: (event) => {
                  if (event.target.value === "keine") unregister("ergaenzend_text", { keepDefaultValue: true });
                },
              })}
            >
              {Object.entries(ergaenzendOptions).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <FieldError id={`${ergaenzendId}-error`}>{elsterError("ergaenzend")}</FieldError>
          </Field>
          {ergaenzend !== "keine" ? (
            <Field data-invalid={Boolean(ergaenzendTextError)}>
              <FieldLabel htmlFor={ergaenzendTextId}>Erläuterung</FieldLabel>
              <Input
                id={ergaenzendTextId}
                maxLength={999}
                required
                aria-invalid={Boolean(ergaenzendTextError)}
                aria-describedby={ergaenzendTextError ? `${ergaenzendTextId}-error` : undefined}
                {...register("ergaenzend_text", {
                  setValueAs: (value: unknown) => (typeof value === "string" ? value.trim() || undefined : undefined),
                })}
              />
              <FieldError id={`${ergaenzendTextId}-error`}>{ergaenzendTextError}</FieldError>
            </Field>
          ) : null}
        </div>
        <Button
          type="submit"
          variant="outline"
          disabled={disabled || !changes.length}
          className="h-11 justify-self-start"
        >
          {isSubmitting ? "Wird gespeichert …" : "Änderungen prüfen"}
        </Button>
      </fieldset>
      <AlertDialog open={reviewing} onOpenChange={setReviewing}>
        <AlertDialogContent size="sm" className="max-h-[90svh] overflow-y-auto">
          <AlertDialogTitle>Änderungen {jahr}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <ul className="grid gap-3 text-foreground">
              {changes.map(({ label, change }) => (
                <li key={label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span>{label}</span>
                  <strong className="ml-auto min-w-0 text-right font-semibold wrap-anywhere">{change}</strong>
                </li>
              ))}
            </ul>
          </AlertDialogDescription>
          <AlertDialogFooter className="*:h-11">
            <AlertDialogCancel>Zurück</AlertDialogCancel>
            <Button type="submit" form={formId} variant="accent" disabled={disabled}>
              Entwurf speichern
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
