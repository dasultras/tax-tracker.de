"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  BERUF_PLACEHOLDER,
  confirmedNoAfter,
  factAnswer,
  mergeYearAnswers,
  yearProgress,
  yearQuestions,
  YearAngabenSchema,
  type YearAngaben,
  type YearFact,
} from "@tax-tracker/shared/contracts/tax-year";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import {
  kapHelp,
  kapReviewLabel,
  progressLabel,
  progressTitle,
  requestHelp,
  requestLabels,
  skipLabel,
  waiverHelp,
  yearAnswers,
  yearLabels,
} from "@tax-tracker/shared/year-help";
import { BriefcaseBusiness, Check, FileText, History, Landmark, ListChecks, X } from "lucide-react";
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

const capital = [
  ["kap.guenstiger", requestLabels.guenstiger, kapHelp.guenstiger],
  ["kap.ueberpruefung", kapReviewLabel, kapHelp.ueberpruefung],
] as const;
const requests = [
  ["antraege.spar_zulage", requestLabels.spar_zulage, requestHelp.spar_zulage],
  ["antraege.kist_kap", requestLabels.kist_kap, requestHelp.kist_kap],
] as const;
const losses = [
  ["antraege.verlustfeststellung", requestLabels.verlustfeststellung, requestHelp.verlustfeststellung],
  ["verlust.verzicht_ruecktrag_gesamt", "Kein Rücktrag (allgemein)", waiverHelp.verzicht_ruecktrag_gesamt],
  ["verlust.verzicht_ruecktrag_so22", "Kein Rücktrag (Leistungen)", waiverHelp.verzicht_ruecktrag_so22],
  ["verlust.verzicht_ruecktrag_so23", "Kein Rücktrag (Verkäufe)", waiverHelp.verzicht_ruecktrag_so23],
] as const;
const decisions = [...capital, ...requests, ...losses];
type RequestHint = { text: string; optional: boolean };

function sectionFor(field: string) {
  if (field.startsWith("verlust.") || field === "antraege.verlustfeststellung") return "verlust.vortrag_festgestellt";
  return field.split(".")[0]!;
}

function AngabeCheckbox({
  control,
  name,
  error,
  help,
  hint,
  onAnswer,
  declined,
  children,
}: {
  control: Control<YearAngaben>;
  name: (typeof decisions)[number][0] | "belege_nachgereicht";
  error?: string;
  help?: string;
  hint?: RequestHint;
  onAnswer?: (checked: boolean) => void;
  declined?: boolean;
  children: string;
}) {
  const id = useId();
  const {
    field: { value, ...field },
  } = useController({ control, name });
  return (
    <div className="grid gap-1">
      <div className="flex items-start justify-between gap-3 pr-2">
        <label className="flex items-start gap-2 text-sm">
          <span className="relative mt-0.5 size-4 shrink-0" title={declined ? "Nein" : undefined}>
            <input
              id={id}
              type="checkbox"
              checked={value ?? false}
              className="block size-4 accent-accent"
              aria-description={declined ? "Nein" : undefined}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
              {...field}
              onChange={(event) => {
                field.onChange(event);
                onAnswer?.(event.target.checked);
              }}
            />
            {declined && (
              <X aria-hidden className="pointer-events-none absolute inset-0.5 size-3 text-muted-foreground" />
            )}
          </span>
          {children}
        </label>
        {help && <InfoHint label={children}>{help}</InfoHint>}
      </div>
      {hint && (
        <div className="grid gap-1 text-sm text-muted-foreground">
          <p id={`${id}-hint`}>{hint.text}</p>
          {hint.optional && (
            <Button
              type="button"
              size="sm"
              variant="link"
              className="justify-self-start px-0 text-accent"
              aria-label={`Kein Antrag für ${children}`}
              onClick={() => {
                field.onChange(false);
                document.getElementById(id)?.focus();
              }}
            >
              Kein Antrag
            </Button>
          )}
        </div>
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

function YearAmount({
  control,
  name,
  label,
  error,
  clearExclusion,
  children,
}: {
  control: Control<YearAngaben>;
  name: "kap.sparer_pb_nicht_erklaert_cent" | "krypto_ausserhalb_frist_cent";
  label: string;
  clearExclusion?: () => void;
  error?: string;
  children: string;
}) {
  const id = useId();
  const {
    field: { ref, value, onBlur, onChange },
    fieldState,
  } = useController({ control, name });
  const [text, setText] = useState<string>();
  const message = fieldState.error ? "Gib einen Betrag ab 0 € ein." : error;
  return (
    <Field data-invalid={Boolean(message)} className="mt-1">
      <div className="flex items-start justify-between gap-3 pr-2">
        <FieldLabel className="text-balance" htmlFor={id}>
          {label}
        </FieldLabel>
        <InfoHint label={label}>{children}</InfoHint>
      </div>
      <Input
        id={id}
        ref={ref}
        inputMode="decimal"
        placeholder={
          clearExclusion ? "Trifft nicht zu" : name === "kap.sparer_pb_nicht_erklaert_cent" ? "0,00" : undefined
        }
        value={text ?? (value === undefined ? "" : formatAmount(value / 100))}
        aria-invalid={Boolean(message)}
        aria-describedby={message ? `${id}-error` : undefined}
        onBlur={() => {
          onBlur();
          if (value === undefined || value >= 0) setText(undefined);
        }}
        onChange={(event) => {
          const raw = event.target.value;
          clearExclusion?.();
          setText(raw);
          changeEuro(raw, onChange, -1);
        }}
      />
      <FieldError id={`${id}-error`}>{message}</FieldError>
    </Field>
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
  const elsterError = (name: string): string | undefined =>
    get(dirtyFields, name) ? undefined : elsterErrors[name]?.text;
  const berufError = errors.beruf
    ? "Gib deinen Beruf in einer Zeile ein."
    : focus === "beruf" || elsterErrors.beruf?.eric
      ? elsterError("beruf")
      : undefined;
  const ergaenzendTextError = errors.ergaenzend_text
    ? "Gib eine Erläuterung in einer Zeile ein."
    : elsterError("ergaenzend_text");

  useWatch({ control });
  const current = getValues();
  const { ergaenzend } = current;
  const relevant = check?.relevant ?? [];
  const { abschnitte, offen, skip } = yearProgress(current, relevant);
  const confirmedNo = current.confirmedNo ?? [];
  const changes = decisions.filter(([name]) => Boolean(get(current, name)) !== Boolean(get(defaultValues, name)));
  const occupation = current.beruf === BERUF_PLACEHOLDER ? "" : current.beruf;
  const suggestion = !occupation && !locked ? check?.beruf : undefined;
  const disabled = locked || isSubmitting;
  const hints: Partial<Record<(typeof decisions)[number][0], RequestHint>> = {};
  const { spar_zulage, kist_kap } = current.antraege;
  if (spar_zulage === undefined && check?.sparzulageHinweis)
    hints["antraege.spar_zulage"] = { text: check.sparzulageHinweis, optional: true };
  const { antragKonflikt, bankKonflikt, ohneAbzug } = check?.kirchensteuer ?? {};
  const conflict = kist_kap ? antragKonflikt : bankKonflikt;
  if (conflict) hints["antraege.kist_kap"] = { text: conflict, optional: false };
  else if (kist_kap === undefined && ohneAbzug) hints["antraege.kist_kap"] = { text: ohneAbzug, optional: true };
  const hintCount = Object.keys(hints).length;

  useEffect(() => {
    if (!focus) return;
    if (focus === "elstam_freibetrag" || focus === "verlust.vortrag_festgestellt")
      document.getElementById(focus)?.focus();
    else setFocus((focus === "kap" ? "kap.guenstiger" : focus) as Parameters<typeof setFocus>[0]);
  }, [focus, setFocus]);

  const submit = handleSubmit(
    async (values) => {
      if (disabled) return;
      if (changes.length && !reviewing) {
        setReviewing(true);
        return;
      }
      setReviewing(false);
      const { data, error } = await getBrowserApi().api.v1.years({ jahr }).put(values);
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

  function choice([name, label, help]: (typeof decisions)[number]) {
    return (
      <AngabeCheckbox
        key={name}
        control={control}
        name={name}
        error={elsterError(name)}
        help={help}
        hint={hints[name]}
        declined={
          name.startsWith("antraege.") ? get(current, name) === false : current.confirmedNo?.some((key) => key === name)
        }
        onAnswer={(checked) =>
          setValue("confirmedNo", confirmedNoAfter(current, { [name]: checked }), { shouldDirty: true })
        }
      >
        {label}
      </AngabeCheckbox>
    );
  }

  function fact(name: YearFact, question: string, help?: string) {
    const answer = factAnswer(current, name);
    return (
      <fieldset className="grid gap-2">
        <legend className="mb-2 w-full font-medium">
          <span className="flex items-start justify-between gap-3 pr-2">
            {question}
            {help && <InfoHint label={question}>{help}</InfoHint>}
          </span>
        </legend>
        <div className="grid grid-cols-3 gap-1">
          {yearAnswers.map(([value, label]) => (
            <label
              key={label}
              className="flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border has-checked:border-accent has-checked:bg-accent-subtle has-checked:text-accent-subtle-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring"
            >
              <input
                type="radio"
                name={name}
                id={answer === value ? name : undefined}
                checked={answer === value}
                className="size-3.5 accent-accent"
                onChange={() => {
                  setValue(name, value === true, { shouldDirty: true });
                  setValue("confirmedNo", confirmedNoAfter(current, { [name]: value }), { shouldDirty: true });
                }}
              />
              {label}
            </label>
          ))}
        </div>
        <FieldError>{elsterError(name)}</FieldError>
      </fieldset>
    );
  }

  function section(name: keyof typeof yearLabels, Icon: typeof Check, detail: string, children: ReactNode) {
    const { beantwortet, gesamt } = abschnitte[name];
    const done = beantwortet === gesamt;
    const patch = skip[name];
    const declined = (Object.keys(current.antraege) as (keyof YearAngaben["antraege"])[]).filter(
      (key) => current.antraege[key] === false && sectionFor(`antraege.${key}`) === name,
    );
    const canReopen =
      done && gesamt > 1 && (declined.length > 0 || confirmedNo.some((field) => sectionFor(field) === name));
    return (
      <AccordionItem value={name}>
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
            {!locked && (patch || canReopen) && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (!patch) {
                    for (const key of declined) setValue(`antraege.${key}`, undefined, { shouldDirty: true });
                    const rest = confirmedNo.filter((field) => sectionFor(field) !== name);
                    setValue("confirmedNo", rest.length ? rest : undefined, { shouldDirty: true });
                    return;
                  }
                  const next = mergeYearAnswers(current, patch);
                  setValue("confirmedNo", next.confirmedNo, { shouldDirty: true });
                  if (patch.antraege) setValue("antraege", next.antraege, { shouldDirty: true });
                  if (patch.verlust) setValue("verlust", next.verlust, { shouldDirty: true });
                }}
              >
                {patch ? skipLabel(beantwortet) : "Wieder öffnen"}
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
    <form id={formId} onSubmit={submit} noValidate>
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
            {capital.map(choice)}
            <YearAmount
              control={control}
              name="kap.sparer_pb_nicht_erklaert_cent"
              label="Pauschbetrag für übrige Erträge (€)"
              clearExclusion={
                confirmedNo.includes("kap.sparer_pb_nicht_erklaert_cent")
                  ? () => {
                      const rest = confirmedNo.filter((field) => field !== "kap.sparer_pb_nicht_erklaert_cent");
                      setValue("confirmedNo", rest.length ? rest : undefined, { shouldDirty: true });
                    }
                  : undefined
              }
              error={elsterError("kap.sparer_pb_nicht_erklaert_cent")}
            >
              Nur den genutzten Sparer-Pauschbetrag für hier nicht erklärte Erträge angeben. Bei Günstigerprüfung 0 €.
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
            {fact("elstam_freibetrag", "Freibetrag eingetragen?", check?.hilfen.elstam_freibetrag)}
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
            {fact("verlust.vortrag_festgestellt", "Verlustvortrag laut Bescheid?", check?.hilfen.vortrag_festgestellt)}
            <p className="border-t pt-3 font-semibold">Anträge {jahr}</p>
            {losses.map(choice)}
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
          requests.map(choice),
        )}
      </Accordion>
      <fieldset disabled={disabled} className="grid min-w-0 gap-4 border-t pt-4">
        <AngabeCheckbox control={control} name="belege_nachgereicht" error={elsterError("belege_nachgereicht")}>
          Belege nachreichen
        </AngabeCheckbox>
        {jahr >= 2026 ? (
          <div className="grid gap-2 border-t pt-4">
            <p className="text-sm font-semibold">Anlage SO · Kryptowerte</p>
            <YearAmount
              control={control}
              name="krypto_ausserhalb_frist_cent"
              label="Verkäufe nach über 1 Jahr (€)"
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
                  if (event.target.value === "keine") unregister("ergaenzend_text");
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
          disabled={disabled || !Object.keys(dirtyFields).length}
          className="justify-self-start"
        >
          {isSubmitting ? "Wird gespeichert …" : changes.length ? "Änderungen prüfen" : "Jahresangaben speichern"}
        </Button>
      </fieldset>
      <AlertDialog open={reviewing} onOpenChange={setReviewing}>
        <AlertDialogContent size="sm" className="max-h-[90svh] overflow-y-auto">
          <AlertDialogTitle>Anträge {jahr}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <ul className="grid gap-3 text-foreground">
              {changes.map(([name, label]) => (
                <li key={name}>
                  {!get(current, name) && <strong>Entfällt · </strong>}
                  {label}
                </li>
              ))}
            </ul>
          </AlertDialogDescription>
          <AlertDialogFooter>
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
