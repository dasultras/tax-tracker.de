"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { missingProfileBlocks, ProfileSchema, type ProfileDraft } from "@tax-tracker/shared/contracts/profile";
import { formatGermanDate, parseGermanDate } from "@tax-tracker/shared/german-date";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { cn } from "cn";
import { Pencil, Plus, RotateCcw, Trash2, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ComponentProps, createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  Controller,
  type FieldPath,
  type FieldPathByValue,
  FormProvider,
  get,
  useFieldArray,
  useController,
  useForm,
  useFormContext,
  useFormState,
  useWatch,
} from "react-hook-form";
import { toast } from "sonner";
import { InfoHint } from "@/components/app/info-hint";
import {
  noReligion,
  normalizeValues,
  ProfileValuesSchema,
  toProfileDraft,
  toProfileValues,
  type ProfileValues,
} from "@/components/app/profile-values";
import { Surface, SurfaceTitle } from "@/components/app/screen";
import { recheckElster } from "@/components/app/elster-recheck";
import type { ElsterError } from "@/components/app/tax-year-data";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getBrowserApi } from "@/lib/api-client";

const grid = "grid gap-x-5 gap-y-4 sm:grid-cols-2";
const mono = "font-mono tabular-nums";
const confirmNoNumber = "Ich habe noch keine Steuernummer";
const mismatchedOffice = "Finanzamtsnummer und Steuernummer müssen zusammenpassen.";
const conversionUnavailable = "Die Umrechnung ist gerade nicht verfügbar. Versuch es erneut.";
const saveFailed = "Dein Profil konnte nicht gespeichert werden. Versuch es erneut.";
const unknownPostcode = "Für diese Adresse kennt die Suche keine Postleitzahl. Ergänze sie hier.";
const normalizeIban = (value: string) => value.replace(/\s/g, "").toUpperCase();
const trim = (value: string) => value.trim();
const resolveProfile = zodResolver(ProfileValuesSchema);
const emptyProfile: ProfileDraft = { person: {}, adresse: {}, bank: { keine: false }, religion: [], staetten: [] };
const officeHint = "Dein aktuelles Wohnsitz-Finanzamt. Nach einem Umzug gilt das neue Finanzamt.";
const blockLabels: Record<string, string> = {
  person: "Persönliche Daten",
  adresse: "Anschrift",
  bufa: "Finanzamt",
  bank: "Bankverbindung",
};
const religionOptions = [
  [noReligion, "Keine (nicht kirchensteuerpflichtig)"],
  ["02", "Evangelisch"],
  ["03", "Römisch-katholisch"],
  ["04", "Altkatholisch"],
  ["10", "Sonstige"],
] as const;

type Office = { bufaNr: string; name: string; land: string };
type Adresse = ProfileDraft["adresse"];
type ProfileField = FieldPath<ProfileValues>;
const ElsterErrors = createContext<Record<string, ElsterError>>({});
// WHY: react-hook-form compares list rows by index, so undo after removing a row would restore another row's value
const listRow = /^(religion|staetten)\./;

const pickedAddressKeys = [
  "strasse",
  "hausnr",
  "hausnr_zusatz",
  "ergaenzung",
  "plz",
  "plz_ausland",
  "ort",
  "staat",
] as const;
const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

function matchOffices(offices: Office[], query: string): Office[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  return offices
    .filter(({ bufaNr, name, land }) => {
      const haystack = fold(`${name} ${bufaNr} ${land}`);
      return terms.every((term) => haystack.includes(term));
    })
    .slice(0, 50);
}

function addressLines({ strasse, hausnr, hausnr_zusatz, ergaenzung, plz, plz_ausland, ort, staat }: Adresse) {
  return [
    [strasse, `${hausnr ?? ""}${hausnr_zusatz ?? ""}`].filter(Boolean).join(" "),
    ergaenzung,
    [plz ?? plz_ausland, ort].filter(Boolean).join(" "),
    staat,
  ].filter((line): line is string => Boolean(line));
}

// WHY: Bescheid formats differ per Land; the first BuFa digits identify it
function bescheidExample(bufa: string): string {
  const land = bufa.slice(0, 2);
  if (bufa.startsWith("5")) return "123/4567/8901";
  if (land === "26") return "012/345/67890";
  if (["11", "21", "22", "23", "24", "27", "28"].includes(land)) return "12/345/67890";
  return "123/456/78901";
}

function missingBlocks(profile: ProfileDraft): string[] {
  return [...missingProfileBlocks(profile)].map((block) => blockLabels[block] ?? block);
}

// WHY: a complete profile without stnr13 can only have been saved after the explicit confirmation
function confirmedNoNumber(profile: ProfileDraft | undefined | null): boolean {
  return Boolean(profile && !profile.stnr13 && missingProfileBlocks(profile).size === 0);
}

function UndoField({ name, label }: { name: ProfileField; label: string }) {
  const { control, getFieldState, resetField, setFocus } = useFormContext<ProfileValues>();
  const state = useFormState({ control, name, exact: true });
  if (!getFieldState(name, state).isDirty) return null;

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      className="-my-1 text-muted-foreground hover:text-accent"
      title="Änderung verwerfen"
      aria-label={`Änderung an „${label}“ verwerfen`}
      onClick={() => {
        resetField(name);
        setFocus(name);
      }}
    >
      <Undo2 aria-hidden="true" />
    </Button>
  );
}

function FieldHeader({
  htmlFor,
  label,
  optional,
  name,
  hint,
}: {
  htmlFor: string;
  label: string;
  optional?: boolean;
  name?: ProfileField;
  hint?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-1">
        <FieldLabel htmlFor={htmlFor}>
          {label}
          {optional ? <span className="text-xs font-normal text-muted-foreground"> optional</span> : null}
        </FieldLabel>
        {hint ? <InfoHint label={label}>{hint}</InfoHint> : null}
      </div>
      {name && !listRow.test(name) ? <UndoField name={name} label={label} /> : null}
    </div>
  );
}

function ProfileInput({
  name,
  label,
  optional,
  description,
  hint,
  invalidMessage = "Prüfe deine Eingabe.",
  normalize = trim,
  className,
  onChange,
  ...props
}: Omit<ComponentProps<typeof Input>, "name"> & {
  name: FieldPathByValue<ProfileValues, string | undefined>;
  label: string;
  optional?: boolean;
  description?: string;
  hint?: string;
  invalidMessage?: string;
  normalize?: (value: string) => string;
}) {
  const id = useId();
  const { control, register, getFieldState, getValues } = useFormContext<ProfileValues>();
  const state = useFormState({ control, name, exact: true });
  const { error, isDirty } = getFieldState(name, state);
  const elsterError = useContext(ElsterErrors)[name]?.text;
  const message = error
    ? error.type === "server"
      ? error.message
      : error.type === "custom" && name === "bufa"
        ? mismatchedOffice
        : invalidMessage
    : isDirty
      ? undefined
      : elsterError;

  return (
    <Field data-invalid={Boolean(message)}>
      <FieldHeader htmlFor={id} label={label} optional={optional} name={name} hint={hint} />
      <Input
        {...register(name, {
          setValueAs: (value: string | undefined) => (value === undefined ? undefined : normalize(value) || undefined),
          onChange,
        })}
        {...props}
        defaultValue={getValues(name) ?? ""}
        id={id}
        className={cn("h-10", className)}
        aria-invalid={Boolean(message)}
        aria-required={!optional}
        aria-describedby={message ? `${id}-error` : description ? `${id}-description` : undefined}
      />
      {description ? <FieldDescription id={`${id}-description`}>{description}</FieldDescription> : null}
      {message ? <FieldError id={`${id}-error`}>{message}</FieldError> : null}
    </Field>
  );
}

function ProfileDateInput({
  name,
  label,
  autoComplete,
  hint,
}: {
  name: FieldPathByValue<ProfileValues, string | null | undefined>;
  label: string;
  autoComplete?: string;
  hint?: string;
}) {
  const id = useId();
  const { control } = useFormContext<ProfileValues>();
  const {
    field: { value, onChange, ...field },
    fieldState: { error, isDirty },
  } = useController({ control, name });
  const elsterError = useContext(ElsterErrors)[name]?.text;
  const message = error
    ? error.type === "server" || error.type === "custom"
      ? error.message
      : "Gib ein gültiges Datum als TT.MM.JJJJ ein."
    : isDirty
      ? undefined
      : elsterError;

  return (
    <Field data-invalid={Boolean(message)}>
      <FieldHeader htmlFor={id} label={label} name={name} hint={hint} />
      <Input
        {...field}
        id={id}
        value={value ? (formatGermanDate(value) ?? value) : ""}
        onChange={(event) => onChange(parseGermanDate(event.target.value) ?? event.target.value)}
        inputMode="numeric"
        autoComplete={autoComplete}
        maxLength={10}
        className="h-10"
        aria-invalid={Boolean(message)}
        aria-required
        aria-describedby={message ? `${id}-error` : `${id}-description`}
      />
      <FieldDescription id={`${id}-description`}>TT.MM.JJJJ</FieldDescription>
      {message ? <FieldError id={`${id}-error`}>{message}</FieldError> : null}
    </Field>
  );
}

function ProfileSelect({
  name,
  label,
  options,
  value,
  onValueChange,
  fieldRef,
  onBlur,
  disabled,
  error,
}: {
  name?: ProfileField;
  label: string;
  options: ReadonlyArray<readonly [string, string]>;
  value: string;
  onValueChange: (value: string) => void;
  fieldRef?: (element: HTMLButtonElement | null) => void;
  onBlur?: () => void;
  disabled?: boolean;
  error?: string;
}) {
  const id = useId();
  return (
    <Field data-invalid={Boolean(error)}>
      <FieldHeader htmlFor={id} label={label} name={name} />
      <Select value={value} onValueChange={onValueChange} disabled={disabled}>
        <SelectTrigger
          ref={fieldRef}
          id={id}
          onBlur={onBlur}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className="w-full min-w-0 data-[size=default]:h-10"
        >
          <SelectValue placeholder="Bitte wählen" />
        </SelectTrigger>
        <SelectContent position="popper" align="start" className="max-w-[calc(100vw-2rem)]">
          {value && !options.some(([key]) => key === value) ? <SelectItem value={value}>{value}</SelectItem> : null}
          {options.map(([key, optionLabel]) => (
            <SelectItem key={key} value={key}>
              {optionLabel}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </Field>
  );
}

function OfficeCombobox({ offices, onPick }: { offices: Office[]; onPick: () => void }) {
  const id = useId();
  const { control } = useFormContext<ProfileValues>();
  const {
    field: { value, onChange, onBlur, ref, disabled },
    fieldState: { error, isDirty },
  } = useController({ control, name: "bufa" });
  const elsterError = useContext(ElsterErrors).bufa?.text;
  const [query, setQuery] = useState<string | null>(null);
  const selected = offices.find(({ bufaNr }) => bufaNr === value);
  const errorText =
    error?.type === "custom"
      ? mismatchedOffice
      : error?.type === "server"
        ? error.message
        : error
          ? "Wähl dein Finanzamt aus."
          : isDirty
            ? undefined
            : elsterError;

  return (
    <Field data-invalid={Boolean(errorText)}>
      <FieldHeader htmlFor={id} label="Finanzamt" name="bufa" hint={officeHint} />
      <Combobox
        id={id}
        ref={ref}
        disabled={disabled}
        value={query ?? selected?.name ?? value ?? ""}
        placeholder="z. B. Dinslaken oder 5101"
        options={query?.trim() ? matchOffices(offices, query) : []}
        getKey={({ bufaNr }) => bufaNr}
        message={query?.trim() ? "Kein Finanzamt gefunden. Prüf die Schreibweise oder die Nummer." : undefined}
        renderOption={(office) => (
          <>
            <span className="block font-medium">{office.name}</span>
            <span className="block text-xs text-muted-foreground">
              <span className={mono}>{office.bufaNr}</span> · {office.land}
            </span>
          </>
        )}
        onChange={(event) => setQuery(event.target.value)}
        onSelect={(office) => {
          onChange(office.bufaNr);
          setQuery(null);
          onPick();
        }}
        onBlur={() => {
          if (query?.trim() === "") onChange("");
          setQuery(null);
          onBlur();
        }}
        aria-invalid={Boolean(errorText)}
        aria-required
        aria-describedby={errorText ? `${id}-error` : `${id}-description`}
      />
      <FieldDescription id={`${id}-description`}>
        {selected ? (
          <>
            Finanzamtsnummer <span className={mono}>{selected.bufaNr}</span> · {selected.land}
          </>
        ) : value ? (
          <>
            Finanzamtsnummer <span className={mono}>{value}</span>
          </>
        ) : (
          "Tippe den Ort oder die vierstellige Finanzamtsnummer."
        )}
      </FieldDescription>
      <FieldError id={`${id}-error`}>{errorText}</FieldError>
    </Field>
  );
}

type SearchState = { status: "idle" | "loading" | "empty" | "failed"; results: Adresse[] };
const searchMessages: Record<SearchState["status"], string | undefined> = {
  idle: undefined,
  loading: "Adressen werden gesucht …",
  empty: "Keine Adresse gefunden. Gib sie unten einzeln ein.",
  failed: "Die Adresssuche ist gerade nicht verfügbar. Gib die Adresse unten einzeln ein.",
};

function AddressSearch({
  label,
  onPick,
  onUnavailable,
}: {
  label: string;
  onPick: (suggestion: Adresse) => void;
  onUnavailable: () => void;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<SearchState>({ status: "idle", results: [] });
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(0);

  useEffect(() => () => clearTimeout(pending.current), []);

  function changeQuery(next: string) {
    setQuery(next);
    clearTimeout(pending.current);
    const request = ++latest.current;
    const q = next.trim();
    if (q.length < 3) return setSearch({ status: "idle", results: [] });
    setSearch({ status: "loading", results: [] });
    pending.current = setTimeout(async () => {
      let results: Adresse[] | null = null;
      try {
        const { data } = await getBrowserApi().api.v1.profile.adressen.post({ q });
        results = data?.adressen ?? null;
      } catch {}
      if (request !== latest.current) return;
      setSearch({ status: results === null ? "failed" : results.length ? "idle" : "empty", results: results ?? [] });
      if (!results?.length) onUnavailable();
    }, 300);
  }

  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Combobox
        id={id}
        value={query}
        placeholder="Straße, Hausnummer, Ort"
        options={search.results}
        getKey={(suggestion) => JSON.stringify(suggestion)}
        message={searchMessages[search.status]}
        renderOption={(suggestion) => {
          const [street, ...rest] = addressLines(suggestion);
          return (
            <>
              <span className="block font-medium">{street}</span>
              <span className="block text-xs text-muted-foreground">{rest.join(", ")}</span>
            </>
          );
        }}
        onChange={(event) => changeQuery(event.target.value)}
        onSelect={(suggestion) => {
          onPick(suggestion);
          changeQuery("");
        }}
        aria-describedby={`${id}-description`}
      />
      <FieldDescription id={`${id}-description`}>
        Die Suche läuft über diesen Server zu Photon. Deine IP-Adresse wird nicht weitergegeben. Adressdaten ©{" "}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 hover:text-accent"
        >
          OpenStreetMap-Mitwirkende
        </a>
      </FieldDescription>
    </Field>
  );
}

function EditAddressButton({ filled, controls, onClick }: { filled: boolean; controls: string; onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="link"
      className="h-auto px-0 py-1 text-accent"
      aria-expanded={false}
      aria-controls={controls}
      onClick={onClick}
    >
      <Pencil aria-hidden="true" />
      {filled ? "Adresse einzeln bearbeiten" : "Adresse manuell eingeben"}
    </Button>
  );
}

function AddressSection({ open }: { open: boolean }) {
  const fieldsId = useId();
  const { control, setValue, setError, clearErrors, setFocus } = useFormContext<ProfileValues>();
  const adresse = useWatch({ control, name: "adresse" });
  const { errors } = useFormState({ control, name: "adresse" });
  const lines = addressLines(adresse);
  const [manual, setManual] = useState(lines.length > 0 && !ProfileSchema.shape.adresse.safeParse(adresse).success);
  const [abroad, setAbroad] = useState(adresse.staat !== undefined || adresse.plz_ausland !== undefined);
  const showFields = manual || open || Boolean(errors.adresse);

  function pick(suggestion: Adresse) {
    for (const key of pickedAddressKeys) setValue(`adresse.${key}`, suggestion[key], { shouldDirty: true });
    clearErrors("adresse");
    setAbroad(suggestion.staat !== undefined);
    setManual(!ProfileSchema.shape.adresse.safeParse(suggestion).success);
    if (suggestion.plz || suggestion.staat) return;
    flushSync(() => setError("adresse.plz", { type: "server", message: unknownPostcode }));
    setFocus("adresse.plz");
  }

  function chooseAbroad(next: boolean) {
    setAbroad(next);
    clearErrors("adresse.plz");
    for (const key of next ? (["plz"] as const) : (["plz_ausland", "staat"] as const))
      setValue(`adresse.${key}`, undefined, { shouldDirty: true });
  }

  function editFields() {
    flushSync(() => setManual(true));
    setFocus("adresse.strasse");
  }

  return (
    <Surface className="grid gap-4">
      <SurfaceTitle>Anschrift</SurfaceTitle>
      <AddressSearch label="Adresse suchen" onPick={pick} onUnavailable={() => setManual(true)} />
      {showFields ? (
        <div id={fieldsId} className="grid gap-4 border-t pt-4">
          <FieldSet className="gap-1">
            <FieldLegend className="mb-1 text-sm font-medium">Wohnsitz</FieldLegend>
            <div className="flex flex-wrap gap-x-5">
              <FieldLabel className="w-fit gap-2 py-1">
                <input
                  type="radio"
                  name={`${fieldsId}-wohnsitz`}
                  className="size-4 accent-accent"
                  checked={!abroad}
                  onChange={() => chooseAbroad(false)}
                />
                In Deutschland
              </FieldLabel>
              <FieldLabel className="w-fit gap-2 py-1">
                <input
                  type="radio"
                  name={`${fieldsId}-wohnsitz`}
                  className="size-4 accent-accent"
                  checked={abroad}
                  onChange={() => chooseAbroad(true)}
                />
                Im Ausland
              </FieldLabel>
            </div>
          </FieldSet>
          <div className={grid}>
            <ProfileInput name="adresse.strasse" label="Straße" />
            <ProfileInput
              name="adresse.hausnr"
              label="Hausnummer"
              inputMode="numeric"
              invalidMessage="Gib 1 bis 4 Ziffern ein. Buchstaben gehören in den Zusatz."
            />
            <ProfileInput name="adresse.hausnr_zusatz" label="Hausnummernzusatz" optional />
            <ProfileInput name="adresse.ergaenzung" label="Adresszusatz" optional />
            {abroad ? (
              <ProfileInput key="plz_ausland" name="adresse.plz_ausland" label="Postleitzahl" optional />
            ) : (
              <ProfileInput
                key="plz"
                name="adresse.plz"
                label="Postleitzahl"
                inputMode="numeric"
                invalidMessage="Gib eine deutsche Postleitzahl mit 5 Ziffern ein."
              />
            )}
            <ProfileInput name="adresse.ort" label="Ort" autoComplete="address-level2" />
            {abroad ? <ProfileInput name="adresse.staat" label="Staat" autoComplete="country-name" /> : null}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-t pt-4">
          {lines.length ? (
            <address aria-label="Anschrift im Profil" className="text-sm leading-relaxed not-italic">
              {lines.map((line) => (
                <span key={line} className="block first:font-medium">
                  {line}
                </span>
              ))}
            </address>
          ) : (
            <p className="text-sm text-muted-foreground">Noch keine Anschrift hinterlegt.</p>
          )}
          <EditAddressButton filled={lines.length > 0} controls={fieldsId} onClick={editFields} />
        </div>
      )}
    </Surface>
  );
}

// WHY: a Tätigkeitsstätte stores street and house number in one xmlText(25) field
function workplaceStreet({ strasse, hausnr, hausnr_zusatz }: Adresse): string {
  const street = [strasse, `${hausnr ?? ""}${hausnr_zusatz ?? ""}`].filter(Boolean).join(" ");
  return street.length > 25 ? street.replace(/([sS])traße(?!\p{L})/u, "$1tr.") : street;
}

function WorkplaceEntry({ index, onRemove }: { index: number; onRemove: () => void }) {
  const fieldsId = useId();
  const { control, setValue, clearErrors, setFocus } = useFormContext<ProfileValues>();
  const [strasse, plz, ort] = useWatch({
    control,
    name: [`staetten.${index}.strasse`, `staetten.${index}.plz`, `staetten.${index}.ort`],
  });
  const { errors } = useFormState({ control, name: `staetten.${index}` });
  const entryErrors = errors.staetten?.[index];
  const [manual, setManual] = useState(false);
  const lines = [strasse, [plz, ort].filter(Boolean).join(" ")].filter(Boolean);
  const showFields = manual || Boolean(entryErrors?.strasse || entryErrors?.plz || entryErrors?.ort);

  function pick(suggestion: Adresse) {
    const street = workplaceStreet(suggestion);
    setValue(`staetten.${index}.strasse`, street, { shouldDirty: true });
    setValue(`staetten.${index}.plz`, suggestion.plz ?? "", { shouldDirty: true });
    setValue(`staetten.${index}.ort`, suggestion.ort ?? "", { shouldDirty: true });
    for (const key of ["strasse", "plz", "ort"] as const) clearErrors(`staetten.${index}.${key}`);
    setManual(!suggestion.hausnr || !suggestion.plz || street.length > 25);
  }

  function editFields() {
    flushSync(() => setManual(true));
    setFocus(`staetten.${index}.strasse`);
  }

  return (
    <fieldset className="grid min-w-0 gap-4 border-t pt-4">
      <legend className="sr-only">Tätigkeitsstätte {index + 1}</legend>
      <ProfileInput
        name={`staetten.${index}.label`}
        label="Bezeichnung"
        hint="Freier Kurzname für den KI-Chat (z. B. ‚Arbeitgeber GmbH‘ oder ‚Uni Münster‘). Die KI sieht nur diese Bezeichnung, nie die Adresse."
      />
      <AddressSearch label="Adresse der Tätigkeitsstätte suchen" onPick={pick} onUnavailable={() => setManual(true)} />
      {showFields ? (
        <div id={fieldsId} className={grid}>
          <ProfileInput name={`staetten.${index}.strasse`} label="Straße der Tätigkeitsstätte" />
          <ProfileInput
            name={`staetten.${index}.plz`}
            label="Postleitzahl der Tätigkeitsstätte"
            inputMode="numeric"
            invalidMessage="Gib eine deutsche Postleitzahl mit 5 Ziffern ein."
          />
          <ProfileInput name={`staetten.${index}.ort`} label="Ort der Tätigkeitsstätte" />
        </div>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          {lines.length ? (
            <address aria-label="Adresse der Tätigkeitsstätte" className="text-sm leading-relaxed not-italic">
              {lines.map((line) => (
                <span key={line} className="block first:font-medium">
                  {line}
                </span>
              ))}
            </address>
          ) : (
            <p className="text-sm text-muted-foreground">Noch keine Adresse hinterlegt.</p>
          )}
          <EditAddressButton filled={lines.length > 0} controls={fieldsId} onClick={editFields} />
        </div>
      )}
      <Button type="button" variant="ghost" className="h-auto w-fit whitespace-normal" onClick={onRemove}>
        <Trash2 aria-hidden="true" /> Tätigkeitsstätte entfernen
      </Button>
    </fieldset>
  );
}

function ReligionEntry({ index, onRemove }: { index: number; onRemove: () => void }) {
  const { control, setValue, setFocus, formState } = useFormContext<ProfileValues>();
  const [code, austritt] = useWatch({
    control,
    name: [`religion.${index}.code`, `religion.${index}.austritt`],
  });
  const member = Boolean(code) && code !== noReligion;

  function addExit() {
    flushSync(() => setValue(`religion.${index}.austritt`, "", { shouldDirty: true }));
    setFocus(`religion.${index}.austritt`);
  }

  return (
    <fieldset className="grid min-w-0 gap-4 border-t pt-4">
      <legend className="sr-only">Religionszugehörigkeit {index + 1}</legend>
      <div className={grid}>
        <ProfileDateInput name={`religion.${index}.ab`} label="Gültig ab" />
        <Controller
          control={control}
          name={`religion.${index}.code`}
          render={({ field, fieldState: { error } }) => (
            <ProfileSelect
              name={`religion.${index}.code`}
              label="Religion"
              value={field.value}
              options={religionOptions}
              onValueChange={(next) => {
                field.onChange(next);
                if (next === noReligion) setValue(`religion.${index}.austritt`, null, { shouldDirty: true });
              }}
              fieldRef={field.ref}
              onBlur={field.onBlur}
              disabled={formState.isSubmitting}
              error={
                error?.type === "server" ? error.message : error ? "Wähl eine Religionszugehörigkeit aus." : undefined
              }
            />
          )}
        />
        {member && austritt !== null ? (
          <div className="grid gap-1">
            <ProfileDateInput
              name={`religion.${index}.austritt`}
              label="Ausgetreten am"
              hint="In NRW endet die Kirchensteuerpflicht mit Ablauf des Austrittsmonats (wirkt ab dem Folgemonat)."
            />
            <Button
              type="button"
              variant="link"
              className="h-auto w-fit px-0 py-1 text-muted-foreground"
              onClick={() => setValue(`religion.${index}.austritt`, null, { shouldDirty: true })}
            >
              Austritt entfernen
            </Button>
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {member && austritt === null ? (
          <Button type="button" variant="link" className="h-auto px-0 py-1 text-accent" onClick={addExit}>
            <Plus aria-hidden="true" /> Kirchenaustritt erfassen
          </Button>
        ) : null}
        <Button type="button" variant="ghost" className="h-auto w-fit whitespace-normal" onClick={onRemove}>
          <Trash2 aria-hidden="true" /> Religionszugehörigkeit entfernen
        </Button>
      </div>
    </fieldset>
  );
}

function SavePill({
  saved,
  saving,
  busy,
  onDiscard,
}: {
  saved: ProfileValues;
  saving: boolean;
  busy: boolean;
  onDiscard: () => void;
}) {
  const labelId = useId();
  const { control, getValues } = useFormContext<ProfileValues>();
  useWatch({ control });
  const dirty = JSON.stringify(normalizeValues(getValues())) !== JSON.stringify(normalizeValues(saved));

  return (
    <>
      <p role="status" className="sr-only">
        {dirty ? "Du hast ungespeicherte Änderungen." : ""}
      </p>
      {dirty ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+4.75rem)] z-40 flex justify-center px-3 md:bottom-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div
            role="group"
            aria-labelledby={labelId}
            className="pointer-events-auto flex max-w-full animate-in items-center gap-1 rounded-full bg-card/85 p-1.5 shadow-[0_10px_30px_-12px_rgb(34_11_30/0.4)] backdrop-blur-md duration-200 fade-in-0 slide-in-from-bottom-3 motion-reduce:animate-none"
          >
            <p id={labelId} className="pr-2 pl-3 text-sm font-medium text-muted-foreground max-sm:sr-only">
              Ungespeicherte Änderungen
            </p>
            <Button
              type="button"
              variant="ghost"
              className="h-10 rounded-full px-3 sm:px-4"
              disabled={busy}
              onClick={onDiscard}
            >
              <RotateCcw aria-hidden="true" /> Alle verwerfen
            </Button>
            <Button type="submit" variant="accent" className="h-10 rounded-full px-4 sm:px-5" disabled={busy}>
              {saving ? "Wird gespeichert …" : "Speichern"}
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}

function ElsterSummary() {
  const elsterErrors = useContext(ElsterErrors);
  const { dirtyFields } = useFormState<ProfileValues>();
  const summaries = [
    ...new Set(
      Object.entries(elsterErrors).flatMap(([name, { summary }]) => (get(dirtyFields, name) ? [] : [summary])),
    ),
  ];
  if (!summaries.length) return null;
  return (
    <Surface
      id="elster-profilfehler"
      tabIndex={-1}
      aria-labelledby="elster-profilfehler-titel"
      className="grid gap-1 border-[hsl(359_100%_94%)] bg-[hsl(359_100%_97%)] py-3 sm:py-3"
    >
      <h2 id="elster-profilfehler-titel" className="text-sm font-semibold text-[hsl(360_100%_45%)]">
        Fehler aus der letzten Prüfung
      </h2>
      <ul className="grid list-disc gap-0.5 pl-5 text-sm">
        {summaries.map((summary) => (
          <li key={summary}>{summary}</li>
        ))}
      </ul>
    </Surface>
  );
}

type ProfileFormProps = { profile: ProfileDraft | null; offices: Office[]; jahr: SupportedTaxYear; focus?: string };

export function ProfileForm({
  elsterErrors,
  ...props
}: ProfileFormProps & { elsterErrors: Record<string, ElsterError> }) {
  return (
    <ElsterErrors value={elsterErrors}>
      <ProfileEditor {...props} />
    </ElsterErrors>
  );
}

function ProfileEditor({ profile, offices, jahr, focus }: ProfileFormProps) {
  const router = useRouter();
  const [bescheid, setBescheid] = useState("");
  const [converting, setConverting] = useState(false);
  const [conversionError, setConversionError] = useState("");
  const [saved, setSaved] = useState(profile);
  const [noNumber, setNoNumber] = useState(confirmedNoNumber(profile));
  const [discards, setDiscards] = useState(0);
  const bescheidId = useId();
  const bankKeineId = useId();
  const elsterErrors = useContext(ElsterErrors);
  const form = useForm<ProfileValues>({
    resolver: (values, context, options) => resolveProfile(normalizeValues(values), context, options),
    defaultValues: toProfileValues(profile ?? emptyProfile),
  });
  const { control, register, handleSubmit, setValue, setError, clearErrors, getValues, reset, formState } = form;
  const { isSubmitting } = formState;
  const bankKeineError = get(formState.dirtyFields, "bank.keine") ? undefined : elsterErrors["bank.keine"]?.text;
  const addressTarget = /^adresse(\.|$)/;
  const noBank = useWatch({ control, name: "bank.keine" });
  const bufa = useWatch({ control, name: "bufa" }) ?? "";
  const religion = useFieldArray({ control, name: "religion" });
  const staetten = useFieldArray({ control, name: "staetten" });
  const canConvert = /^\d{4}$/.test(bufa) && bescheid.trim() !== "";
  const busy = isSubmitting || converting;

  useEffect(() => {
    if (!focus) return;
    form.setFocus(focus as ProfileField);
    // WHY: group refs like religion have no single input, so setFocus leaves the focus unchanged
    if (document.activeElement === document.body) document.getElementById("elster-profilfehler")?.focus();
  }, [focus, form]);

  function discardChanges() {
    reset();
    setDiscards((count) => count + 1);
    setNoNumber(confirmedNoNumber(saved));
    setBescheid("");
    setConversionError("");
  }

  async function convertNumber() {
    const steuernummerBescheid = bescheid.trim();
    const bufaNr = getValues("bufa") ?? "";
    setConversionError("");
    setConverting(true);
    try {
      const { data, error } = await getBrowserApi().api.v1.profile.steuernummer.post({
        steuernummerBescheid,
        landesNr: bufaNr.slice(0, 2),
        bufaNr,
      });
      if (data?.ok) {
        setValue("stnr13", data.stnr13, { shouldDirty: true });
        clearErrors("stnr13");
        setNoNumber(false);
        return;
      }
      setConversionError(
        !error || error.status === 422
          ? "Prüf die Nummer auf deinem Bescheid und das gewählte Finanzamt."
          : conversionUnavailable,
      );
    } catch {
      setConversionError(conversionUnavailable);
    } finally {
      setConverting(false);
    }
  }

  const submit = handleSubmit(
    async (values) => {
      if (converting) return;
      const payload = toProfileDraft(values);
      const missing = missingBlocks(payload);
      if (!payload.stnr13 && !noNumber && missing.length === 0) {
        setError(
          "stnr13",
          { type: "server", message: "Gib deine Steuernummer ein oder bestätige, dass du noch keine hast." },
          { shouldFocus: true },
        );
        toast.error("Prüf die markierten Felder.");
        return;
      }
      try {
        const { data, error } = await getBrowserApi().api.v1.profile.put(payload);
        if (error?.status === 422 && error.value && "errors" in error.value) {
          for (const { path, message } of error.value.errors)
            setError(path as ProfileField, { type: "server", message });
          toast.error("Prüf die markierten Felder.");
          return;
        }
        if (data) {
          reset(toProfileValues(payload));
          setSaved(payload);
          toast.success(
            missing.length
              ? `Profil gespeichert. Für ELSTER fehlen noch: ${missing.join(", ")}.`
              : "Profil gespeichert.",
          );
          if (Object.values(elsterErrors).some(({ eric }) => eric)) await recheckElster(jahr);
          router.refresh();
          return;
        }
      } catch {
        toast.error(saveFailed);
        return;
      }
      toast.error(saveFailed);
    },
    () => toast.error("Prüf die markierten Felder."),
  );

  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={submit} className="pb-24">
        <fieldset disabled={isSubmitting} className="grid min-w-0 gap-5">
          <ElsterSummary />
          <Surface className="grid gap-4">
            <SurfaceTitle>Persönliche Daten</SurfaceTitle>
            <div className={grid}>
              <ProfileInput name="person.vorname" label="Vorname" autoComplete="given-name" />
              <ProfileInput name="person.name" label="Nachname" autoComplete="family-name" />
              <ProfileInput name="person.titel" label="Titel" autoComplete="honorific-prefix" optional />
              <ProfileDateInput name="person.geburtsdatum" label="Geburtsdatum" autoComplete="bday" />
              <ProfileInput
                name="person.idnr"
                label="Steuer-ID"
                optional
                inputMode="numeric"
                className={mono}
                description="11 Ziffern"
                hint="11-stellige persönliche Identifikationsnummer (lebenslang gleich, steht auf der Lohnsteuerbescheinigung oder dem Schreiben vom BZSt)."
                invalidMessage="Gib eine Steuer-ID mit 11 Ziffern ein."
              />
              <ProfileInput name="telefon" label="Telefon" optional type="tel" autoComplete="tel" />
            </div>
          </Surface>

          <AddressSection
            key={discards}
            open={addressTarget.test(focus ?? "") || Object.keys(elsterErrors).some((name) => addressTarget.test(name))}
          />

          <Surface className="grid gap-4">
            <SurfaceTitle>Finanzamt &amp; Steuernummer</SurfaceTitle>
            <fieldset disabled={converting} className="grid min-w-0 gap-4">
              {offices.length > 0 ? (
                <OfficeCombobox
                  offices={offices}
                  onPick={() => {
                    clearErrors("bufa");
                    setConversionError("");
                  }}
                />
              ) : (
                <ProfileInput
                  name="bufa"
                  label="Finanzamtsnummer"
                  hint={officeHint}
                  description="Die Liste ist gerade nicht verfügbar. Du kannst die vierstellige Nummer direkt eingeben."
                  className={mono}
                  inputMode="numeric"
                  invalidMessage="Gib eine Finanzamtsnummer mit 4 Ziffern ein."
                />
              )}

              <div className="grid gap-2">
                <ProfileInput
                  name="stnr13"
                  label="13-stellige ELSTER-Steuernummer"
                  optional
                  hint="Wird vom Finanzamt vergeben. Wenn du nur die kürzere Nummer vom Bescheid kennst, nutz das Umrechnen-Feld darunter."
                  className={mono}
                  inputMode="numeric"
                  onChange={() => setNoNumber(false)}
                  invalidMessage="Gib die 13-stellige ELSTER-Steuernummer ein oder rechne die Nummer aus deinem Bescheid um."
                />
                {noNumber ? (
                  <FieldDescription role="status">
                    Du hast bestätigt, dass du noch keine Steuernummer hast.
                  </FieldDescription>
                ) : null}
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto w-fit justify-start px-0 py-1 text-left text-accent"
                    >
                      {confirmNoNumber}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent className="w-[calc(100%-2rem)]">
                    <AlertDialogHeader>
                      <AlertDialogTitle>{confirmNoNumber}</AlertDialogTitle>
                      <AlertDialogDescription>
                        Wenn du bereits eine Steuernummer hast, gib sie immer an. Lässt du sie leer, behandelt ELSTER
                        deine Erklärung als Neuaufnahme.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel type="button">Abbrechen</AlertDialogCancel>
                      <AlertDialogAction
                        type="button"
                        onClick={() => {
                          setValue("stnr13", undefined, { shouldDirty: true });
                          clearErrors("stnr13");
                          setNoNumber(true);
                        }}
                      >
                        Ohne Steuernummer fortfahren
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>

              <Field className="border-t pt-4" data-invalid={Boolean(conversionError)}>
                <FieldLabel htmlFor={bescheidId}>Steuernummer aus dem Bescheid</FieldLabel>
                <div className="flex flex-wrap gap-2">
                  <Input
                    id={bescheidId}
                    className={cn("h-10 flex-1 basis-44", mono)}
                    placeholder={`z. B. ${bescheidExample(bufa)}`}
                    value={bescheid}
                    onChange={(event) => {
                      setBescheid(event.target.value);
                      setConversionError("");
                    }}
                    aria-invalid={Boolean(conversionError)}
                    aria-describedby={conversionError ? `${bescheidId}-error` : `${bescheidId}-info`}
                  />
                  <Button
                    type="button"
                    className="h-10"
                    variant="outline"
                    disabled={!canConvert || converting}
                    onClick={convertNumber}
                  >
                    {converting ? "Wird umgerechnet …" : "Aus Bescheid umrechnen"}
                  </Button>
                </div>
                <FieldDescription id={`${bescheidId}-info`}>
                  Steht im Kopf deines Steuerbescheids.{" "}
                  {/^\d{4}$/.test(bufa)
                    ? "Mit dem gewählten Finanzamt rechnen wir sie in die 13-stellige ELSTER-Steuernummer um."
                    : "Wähl zuerst oben dein Finanzamt, dann rechnen wir sie in die 13-stellige ELSTER-Steuernummer um."}
                </FieldDescription>
                <FieldError id={`${bescheidId}-error`}>{conversionError}</FieldError>
              </Field>
            </fieldset>
          </Surface>

          <Surface className="grid gap-4">
            <SurfaceTitle>Bankverbindung</SurfaceTitle>
            <FieldLabel className="w-fit gap-2 py-1">
              <input
                type="checkbox"
                className="size-4 accent-accent"
                aria-invalid={Boolean(bankKeineError)}
                aria-describedby={bankKeineError ? `${bankKeineId}-error` : undefined}
                {...register("bank.keine")}
              />
              Keine Bankverbindung
            </FieldLabel>
            <FieldError id={`${bankKeineId}-error`}>{bankKeineError}</FieldError>
            {!noBank ? (
              <div className={grid}>
                <ProfileInput
                  name="bank.iban"
                  label="IBAN"
                  optional
                  className={mono}
                  normalize={normalizeIban}
                  invalidMessage="Prüf die Länderkennung und Ziffern deiner IBAN."
                />
                <ProfileInput
                  name="bank.bic"
                  label="BIC"
                  optional
                  className={mono}
                  normalize={(value) => value.trim().toUpperCase()}
                  invalidMessage="Gib eine BIC mit 8 oder 11 Zeichen ein."
                />
                <ProfileInput
                  name="bank.iban_ausland"
                  label="Ausländische IBAN"
                  optional
                  className={mono}
                  normalize={normalizeIban}
                  invalidMessage="Prüf die Länderkennung und Ziffern deiner IBAN."
                />
                <ProfileInput
                  name="bank.inhaber"
                  label="Kontoinhaber"
                  optional
                  hint="Nur ausfüllen, wenn das Konto nicht auf deinen eigenen Namen läuft."
                />
              </div>
            ) : null}
          </Surface>

          <Surface className="grid gap-4">
            <SurfaceTitle>Religionszugehörigkeit</SurfaceTitle>
            <p className="text-sm text-muted-foreground">
              Freiwillige Angabe für die Kirchensteuer-Berechnung. Durch Entfernen widerrufst du sie jederzeit.
            </p>
            {religion.fields.map(({ id }, index) => (
              <ReligionEntry key={id} index={index} onRemove={() => religion.remove(index)} />
            ))}
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-8 w-fit max-w-full text-left whitespace-normal"
              onClick={() => religion.append({ ab: "", code: "", austritt: null })}
            >
              <Plus aria-hidden="true" /> Religionszugehörigkeit hinzufügen
            </Button>
          </Surface>

          <Surface className="grid gap-4">
            <div className="grid gap-1">
              <SurfaceTitle>Erste Tätigkeitsstätten</SurfaceTitle>
              <FieldDescription>
                Im KI-Chat ist nur die Bezeichnung sichtbar. Die Adresse bleibt im Web-Profil.
              </FieldDescription>
            </div>
            {staetten.fields.map(({ id }, index) => (
              <WorkplaceEntry key={id} index={index} onRemove={() => staetten.remove(index)} />
            ))}
            <Button
              type="button"
              variant="outline"
              className="w-fit"
              onClick={() => staetten.append({ id: crypto.randomUUID(), label: "", strasse: "", plz: "", ort: "" })}
            >
              <Plus aria-hidden="true" /> Tätigkeitsstätte hinzufügen
            </Button>
          </Surface>

          <SavePill
            saved={toProfileValues(saved ?? emptyProfile)}
            saving={isSubmitting}
            busy={busy}
            onDiscard={discardChanges}
          />
        </fieldset>
      </form>
    </FormProvider>
  );
}
