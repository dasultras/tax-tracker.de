import type { Entry } from "@tax-tracker/shared/contracts/entry";
import { ENTRY_LABELS, type EntryFieldSpec } from "@tax-tracker/shared/entry-fields";
import type { Profile } from "@tax-tracker/shared/contracts/profile";
import { parseEuro } from "@tax-tracker/shared/euro";
import { useId, useState } from "react";
import { type Control, type FieldPath, useController } from "react-hook-form";
import { InfoHint } from "@/components/app/info-hint";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatAmount } from "@/lib/format";

export { ENTRY_LABELS, ENTRY_FIELDS, TRAVEL_FIELDS, type EntryFieldSpec } from "@tax-tracker/shared/entry-fields";

export const kindGroups = {
  "Arbeit & Lohn": [
    "lstb",
    "est1a.lohnersatz",
    "n.wege",
    "n.homeoffice",
    "n.arbeitsmittel",
    "n.berufsverband",
    "n.fortbildung",
    "n.sonstige",
  ],
  Reisen: ["n.reise", "n.verpflegung"],
  Kapitalerträge: ["kap.bescheinigung", "kap.ohne_abzug"],
  Krypto: ["so.veraeusserung", "so.leistung"],
  "Sonderausgaben & Vorsorge": ["sa.kirchensteuer", "sa.spende", "vor.kv_meldung", "vor.versicherung"],
  Sonstiges: ["offen"],
} satisfies Record<string, Entry["kind"][]>;

export type StaettenOptions = readonly Pick<Profile["staetten"][number], "id" | "label">[];

export function wohnortField(wohnorte: StaettenOptions, previous?: string): EntryFieldSpec {
  const options = wohnorte.map(({ id, label }) => [id, label] as const);
  if (previous && !wohnorte.some(({ id }) => id === previous)) options.push([previous, "Wohnort fehlt im Profil"]);
  return { name: "payload.wohnort_id", label: "Wohnort", type: "select", options };
}

const CUSTOM_ERRORS: Partial<Record<FieldPath<Entry>, string>> = {
  "payload.ohne_krankengeld_cent": "Der Anteil ohne Krankengeld darf den Basis-KV-Beitrag nicht übersteigen.",
  "payload.erstattet_mit_krankengeld_cent":
    "Der Anteil mit Krankengeld darf die erstatteten Basisbeiträge nicht übersteigen.",
  "payload.km": "Die Teilstrecken müssen zusammen die einfache Entfernung ergeben.",
  "payload.nutzungsdauer_jahre": "Über 800 € netto braucht dieses Arbeitsmittel eine Nutzungsdauer in Jahren.",
  "payload.veraeussert_am": "Der Verkauf darf nicht vor der Anschaffung liegen.",
  "payload.angeschafft_am": "Nach mehr als einem Jahr ist der Verkauf steuerfrei und gehört nicht in die Anlage SO.",
  "payload.aktien_gewinn_cent": "Aktiengewinne sind in den Kapitalerträgen enthalten und dürfen sie nicht übersteigen.",
  "payload.plattform": "Gib nur den Namen der Börse oder des Anbieters an – keine Wallet-Adresse oder Kontokennung.",
  "payload.institut_label": "Gib nur den Namen der Bank oder des Brokers an – keine IBAN oder Kontonummer.",
  "payload.quelle_label":
    "Gib nur den Namen der Bank, des Brokers oder der Plattform an – keine IBAN oder Kontonummer.",
};

export const SELECT_CLASS =
  "h-9 w-full min-w-0 rounded-lg border border-input bg-card px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm";

export function changeEuro(raw: string, onChange: (value: number | undefined) => void, invalid: number): void {
  try {
    onChange(raw.trim() ? parseEuro(raw) : undefined);
  } catch {
    onChange(invalid);
  }
}

export function EntryField({
  control,
  spec: fieldSpec,
  onUserChange,
  staetten,
}: {
  control: Control<Entry>;
  spec: EntryFieldSpec;
  onUserChange?: () => void;
  staetten?: StaettenOptions;
}) {
  const id = useId();
  const spec: EntryFieldSpec = staetten?.length
    ? {
        name: fieldSpec.name,
        label: "Tätigkeitsstätte",
        type: "select",
        options: staetten.map((staette) => [staette.id, staette.label]),
        defaultValue: "",
      }
    : fieldSpec;
  const {
    field,
    fieldState: { error },
  } = useController({
    name: spec.name,
    control,
    defaultValue: spec.defaultValue ?? (spec.type === "checkbox" ? false : undefined),
  });
  const [euroInput, setEuroInput] = useState(() =>
    typeof field.value === "number" ? formatAmount(field.value / 100) : "",
  );
  const [previousStaette] = useState(() => (staetten?.length && typeof field.value === "string" ? field.value : ""));
  const { value, onChange, ...input } = field;
  const accessibility = {
    id,
    "aria-invalid": Boolean(error),
    "aria-describedby": [spec.hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined,
  };
  const hint = spec.hint ? <FieldDescription id={`${id}-hint`}>{spec.hint}</FieldDescription> : null;

  if (spec.type === "checkbox") {
    return (
      <div className="flex flex-col justify-center gap-1.5">
        <label className="flex items-center gap-2 text-sm">
          <input
            {...input}
            id={id}
            type="checkbox"
            checked={value === true}
            onChange={(event) => onChange(event.target.checked)}
            aria-describedby={hint ? `${id}-hint` : undefined}
            className="size-4 accent-accent"
          />
          {spec.label}
        </label>
        {hint}
      </div>
    );
  }

  return (
    <Field data-invalid={Boolean(error)}>
      <div className="flex items-center gap-2">
        {spec.nr ? (
          <span
            aria-hidden="true"
            className="inline-flex h-5 min-w-8 shrink-0 items-center justify-center rounded-md bg-accent-subtle px-1 font-mono text-[11px] font-semibold text-accent-subtle-foreground"
          >
            {spec.nr}
          </span>
        ) : null}
        <FieldLabel htmlFor={id}>
          {spec.label}
          {spec.type === "euro" ? " (€)" : ""}
          {spec.optional ? (
            <span className="text-xs font-normal text-muted-foreground group-disabled/locked:hidden">optional</span>
          ) : null}
        </FieldLabel>
        {spec.help && (
          <span className="ml-auto flex group-disabled/locked:hidden">
            <InfoHint label={spec.label}>{spec.help}</InfoHint>
          </span>
        )}
      </div>
      {spec.type === "select" || spec.type === "kind" ? (
        <select
          {...input}
          {...accessibility}
          aria-required={!spec.optional}
          className={SELECT_CLASS}
          value={String(value ?? "")}
          onChange={(event) => {
            onUserChange?.();
            if (spec.type === "kind") return onChange(event.target.value);
            const option = spec.options.find(([key]) => String(key) === event.target.value);
            onChange(option?.[0] ?? (staetten?.length ? event.target.value : undefined));
          }}
        >
          <option value="">
            {spec.name === "payload.wohnort_id" ? "Wohnort wählen" : spec.optional ? "Keine Angabe" : "Bitte wählen"}
          </option>
          {previousStaette && !staetten?.some((item) => item.id === previousStaette) ? (
            <option value={previousStaette}>Bisherige Auswahl ({previousStaette})</option>
          ) : null}
          {spec.type === "kind"
            ? Object.entries(kindGroups).map(([label, kinds]) => (
                <optgroup key={label} label={label}>
                  {kinds.map((kind) => (
                    <option key={kind} value={kind}>
                      {ENTRY_LABELS[kind]}
                    </option>
                  ))}
                </optgroup>
              ))
            : spec.options.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
        </select>
      ) : spec.type === "euro" ? (
        <Input
          {...input}
          {...accessibility}
          aria-required={!spec.optional}
          inputMode="decimal"
          className="h-9 text-right font-mono tabular-nums"
          value={euroInput}
          placeholder="0,00"
          onChange={(event) => {
            const raw = event.target.value;
            setEuroInput(raw);
            changeEuro(raw, onChange, Number.NaN);
          }}
          onBlur={() => {
            field.onBlur();
            if (typeof value === "number" && Number.isFinite(value)) setEuroInput(formatAmount(value / 100));
          }}
        />
      ) : (
        <Input
          {...input}
          {...accessibility}
          aria-required={!spec.optional}
          className="h-9"
          type={spec.type}
          value={typeof value === "number" || typeof value === "string" ? value : ""}
          onChange={(event) => {
            onUserChange?.();
            const next = event.target.value;
            onChange(next === "" ? undefined : spec.type === "number" ? event.target.valueAsNumber : next);
          }}
        />
      )}
      {hint}
      {error ? (
        <FieldError id={`${id}-error`}>
          {(error.type === "required" && error.message) ||
            (spec.name === "payload.beruflicher_anteil_pct" && "Gib eine ganze Zahl von 1 bis 100 ein.") ||
            (error.type === "custom" && CUSTOM_ERRORS[spec.name]) ||
            (spec.type === "euro" ? "Gib einen gültigen Eurobetrag ab 0 € ein." : "Prüfe deine Eingabe.")}
        </FieldError>
      ) : null}
    </Field>
  );
}
