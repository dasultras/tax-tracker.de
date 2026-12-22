"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  missingProfileBlocks,
  staetteKiName,
  AddressSchema,
  type AddressDraft,
  type CommuteDistance,
  type ProfileDraft,
} from "@tax-tracker/shared/contracts/profile";
import { formatGermanDate, parseGermanDate } from "@tax-tracker/shared/german-date";
import {
  bufaPlzHinweis,
  bundeslandAusBufa,
  bundeslandAusPlz,
  type Bundesland,
} from "@tax-tracker/shared/steuer/bundesland";
import type { SupportedTaxYear } from "@tax-tracker/shared/steuer/jahreswerte";
import { aktuelleAdresse, byEnd, previousDay, wohnortZeitraeume } from "@tax-tracker/shared/steuer/kalender";
import { cn } from "cn";
import { ChevronDown, ChevronUp, CircleAlert, EyeOff, Pencil, Plus, RotateCcw, Trash2, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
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
import { SELECT_CLASS } from "@/components/app/entry-fields";
import { InfoHint } from "@/components/app/info-hint";
import {
  commuteKm,
  wohnortOptionen,
  noReligion,
  normalizeValues,
  ProfileValuesSchema,
  profileSection,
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
import { StaettenTimeline } from "@/components/app/staetten-timeline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getBrowserApi } from "@/lib/api-client";
import { plural } from "@/lib/format";
import { randomId } from "@/lib/utils";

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
const officeHint = "Dein aktuelles Wohnsitz-Finanzamt. Nach einem Umzug gilt das neue Finanzamt.";
const blockLabels: Record<string, string> = {
  person: "Persönliche Daten",
  adressen: "Anschrift",
  bufa: "Finanzamt",
  bank: "Bankverbindung",
  staetten: "Tätigkeitsstätten",
};
const religionOptions = [
  [noReligion, "Keine (nicht kirchensteuerpflichtig)"],
  ["02", "Evangelisch"],
  ["03", "Römisch-katholisch"],
  ["04", "Altkatholisch"],
  ["10", "Sonstige"],
] as const;

type Office = { bufaNr: string; name: string; land: string };
type Adresse = AddressDraft;
type ProfileField = FieldPath<ProfileValues>;
const ElsterErrors = createContext<Record<string, ElsterError>>({});
// WHY: react-hook-form compares list rows by index, so undo after removing a row would restore another row's value
const listRow = /^(religion|staetten|adressen)\./;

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
const addressFields = new Set<string>([...pickedAddressKeys, "von", "bis"]);
const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

function matchOffices(
  offices: Office[],
  query: string | null,
  town: string | undefined,
  plzLand: Bundesland | undefined,
): Office[] {
  const search = (query ?? town)?.trim();
  if (!search) return [];
  const rank = ({ bufaNr }: Office) => {
    if (bufaNr === search) return 0;
    return plzLand && bundeslandAusBufa(bufaNr) === plzLand ? 1 : 2;
  };
  const folded = fold(search);
  const terms = folded.split(/\s+/);
  return offices
    .filter(({ bufaNr, name, land }) => {
      if (query === null) return fold(name).includes(folded);
      const haystack = fold(`${name} ${bufaNr} ${land}`);
      return terms.every((term) => haystack.includes(term));
    })
    .toSorted((a, b) => rank(a) - rank(b))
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
  const land = bundeslandAusBufa(bufa);
  if (land === "NW") return "123/4567/8901";
  if (land === "HE") return "012/345/67890";
  if (land && ["BE", "SH", "HH", "NI", "HB", "RP", "BW"].includes(land)) return "12/345/67890";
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
  marker,
}: {
  htmlFor: string;
  label: string;
  optional?: boolean;
  name?: ProfileField;
  hint?: string;
  marker?: ReactNode;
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
      {marker}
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
  marker,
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
  marker?: ReactNode;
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
      <FieldHeader htmlFor={id} label={label} optional={optional} name={name} hint={hint} marker={marker} />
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
  optional,
  customMessage,
  description,
}: {
  name: FieldPathByValue<ProfileValues, string | null | undefined>;
  label: string;
  autoComplete?: string;
  hint?: string;
  optional?: boolean;
  customMessage?: string;
  description?: string;
}) {
  const id = useId();
  const { control } = useFormContext<ProfileValues>();
  const {
    field: { value, onChange, ...field },
    fieldState: { error, isDirty },
  } = useController({ control, name });
  const elsterError = useContext(ElsterErrors)[name]?.text;
  const message = error
    ? error.type === "custom" && customMessage
      ? customMessage
      : error.type === "server" || error.type === "custom"
        ? error.message
        : "Gib ein gültiges Datum als TT.MM.JJJJ ein."
    : isDirty
      ? undefined
      : elsterError;

  return (
    <Field data-invalid={Boolean(message)}>
      <FieldHeader htmlFor={id} label={label} optional={optional} name={name} hint={hint} />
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
        aria-required={!optional}
        aria-describedby={message ? `${id}-error` : `${id}-description`}
      />
      <FieldDescription id={`${id}-description`}>{description ?? "TT.MM.JJJJ"}</FieldDescription>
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
  const { ort, plz, staat } = aktuelleAdresse(useWatch({ control, name: "adressen" })) ?? {};
  const plzLand = staat ? undefined : bundeslandAusPlz(plz);
  const bufaLand = bundeslandAusBufa(value);
  const town = !value && !staat ? ort : undefined;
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
  const showOfficeWarning = !errorText && Boolean(plzLand && bufaLand && plzLand !== bufaLand);

  return (
    <Field data-invalid={Boolean(errorText)}>
      <FieldHeader htmlFor={id} label="Finanzamt" name="bufa" hint={officeHint} />
      <Combobox
        id={id}
        ref={ref}
        disabled={disabled}
        value={query ?? selected?.name ?? value ?? ""}
        placeholder="z. B. Dinslaken oder 5101"
        options={matchOffices(offices, query, town, plzLand)}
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
        aria-describedby={
          errorText ? `${id}-error` : showOfficeWarning ? `${id}-description ${id}-warning` : `${id}-description`
        }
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
      {showOfficeWarning ? (
        <p
          id={`${id}-warning`}
          role="status"
          className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning-subtle px-3 py-2 text-xs leading-relaxed text-warning"
        >
          <CircleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          <span>{bufaPlzHinweis}</span>
        </p>
      ) : null}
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
  display,
  fieldsId,
  fieldsOpen,
  onToggle,
  onPick,
  onUnavailable,
}: {
  label: string;
  display: string;
  fieldsId: string;
  fieldsOpen: boolean;
  onToggle?: () => void;
  onPick: (suggestion: Adresse) => void;
  onUnavailable: () => void;
}) {
  const id = useId();
  const [query, setQuery] = useState<string | null>(null);
  const [search, setSearch] = useState<SearchState>({ status: "idle", results: [] });
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(0);
  const toggleText = fieldsOpen ? "Felder schließen" : display ? "Einzeln bearbeiten" : "Manuell eingeben";

  useEffect(() => () => clearTimeout(pending.current), []);

  function changeQuery(next: string | null) {
    setQuery(next);
    clearTimeout(pending.current);
    const request = ++latest.current;
    const q = next?.trim() ?? "";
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
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {onToggle ? (
          <Button
            type="button"
            variant="link"
            className="h-auto px-0 py-1 text-accent"
            aria-label={`${label}: ${toggleText}`}
            aria-expanded={fieldsOpen}
            aria-controls={fieldsId}
            onClick={onToggle}
          >
            {fieldsOpen ? <ChevronUp aria-hidden="true" /> : <Pencil aria-hidden="true" />}
            {toggleText}
          </Button>
        ) : null}
      </div>
      <Combobox
        id={id}
        value={query ?? display}
        placeholder="Straße, Hausnummer, Ort"
        options={query === null ? [] : search.results}
        getKey={(suggestion) => JSON.stringify(suggestion)}
        message={query === null ? undefined : searchMessages[search.status]}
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
          changeQuery(null);
        }}
        onBlur={() => setQuery(null)}
      />
    </Field>
  );
}

function AddressSource() {
  return (
    <p className="text-xs text-muted-foreground">
      Adress- und Routendaten ©{" "}
      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2 hover:text-accent"
      >
        OpenStreetMap-Mitwirkende
      </a>
    </p>
  );
}

function AddressFields({ name, target }: { name: `adressen.${number}`; target?: string }) {
  const fieldsId = useId();
  const { control, setValue, setError, clearErrors, setFocus } = useFormContext<ProfileValues>();
  const adresse = useWatch({ control, name }) ?? {};
  const { errors } = useFormState({ control, name });
  const lines = addressLines(adresse);
  const [manual, setManual] = useState(lines.length > 0 && !AddressSchema.strip().safeParse(adresse).success);
  const [abroad, setAbroad] = useState(
    adresse.staat !== undefined ||
      adresse.plz_ausland !== undefined ||
      (adresse.plz === undefined && (target === "plz_ausland" || target === "staat")),
  );
  const [modeChanged, setModeChanged] = useState(false);
  const showDomesticPlz = !abroad || adresse.plz !== undefined || (!modeChanged && target === "plz");
  const showForeignPlz = abroad || adresse.plz_ausland !== undefined || (!modeChanged && target === "plz_ausland");
  const showCountry = abroad || adresse.staat !== undefined || (!modeChanged && target === "staat");
  const forced =
    Boolean(target && target !== "von" && target !== "bis") ||
    pickedAddressKeys.some((key) => get(errors, `${name}.${key}`));
  const showFields = manual || forced;

  function pick(suggestion: Adresse) {
    for (const key of pickedAddressKeys) setValue(`${name}.${key}`, suggestion[key], { shouldDirty: true });
    clearErrors(name);
    setModeChanged(true);
    setAbroad(suggestion.staat !== undefined);
    setManual(!AddressSchema.safeParse(suggestion).success);
    if (suggestion.plz || suggestion.staat) return;
    flushSync(() => setError(`${name}.plz`, { type: "server", message: unknownPostcode }));
    setFocus(`${name}.plz`);
  }

  function chooseAbroad(next: boolean) {
    setModeChanged(true);
    setAbroad(next);
    clearErrors(`${name}.plz`);
    for (const key of next ? (["plz"] as const) : (["plz_ausland", "staat"] as const))
      setValue(`${name}.${key}`, undefined, { shouldDirty: true });
  }

  function toggleFields() {
    if (showFields) return setManual(false);
    flushSync(() => setManual(true));
    setFocus(`${name}.strasse`);
  }

  return (
    <>
      <AddressSearch
        label="Adresse"
        display={lines.join(", ")}
        fieldsId={fieldsId}
        fieldsOpen={showFields}
        onToggle={forced ? undefined : toggleFields}
        onPick={pick}
        onUnavailable={() => setManual(true)}
      />
      <div id={fieldsId} hidden={!showFields} className="grid gap-4 border-t pt-4">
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
          <ProfileInput name={`${name}.strasse`} label="Straße" />
          <ProfileInput
            name={`${name}.hausnr`}
            label="Hausnummer"
            inputMode="numeric"
            invalidMessage="Gib 1 bis 4 Ziffern ein. Buchstaben gehören in den Zusatz."
          />
          <ProfileInput name={`${name}.hausnr_zusatz`} label="Hausnummernzusatz" optional />
          <ProfileInput name={`${name}.ergaenzung`} label="Adresszusatz" optional />
          {showForeignPlz ? (
            <ProfileInput
              key="plz_ausland"
              name={`${name}.plz_ausland`}
              label={showDomesticPlz ? "Ausländische Postleitzahl" : "Postleitzahl"}
              optional
            />
          ) : null}
          {showDomesticPlz ? (
            <ProfileInput
              key="plz"
              name={`${name}.plz`}
              label={showForeignPlz ? "Deutsche Postleitzahl" : "Postleitzahl"}
              optional={abroad}
              inputMode="numeric"
              invalidMessage="Gib eine deutsche Postleitzahl mit 5 Ziffern ein."
            />
          ) : null}
          <ProfileInput name={`${name}.ort`} label="Ort" autoComplete="address-level2" />
          {showCountry ? <ProfileInput name={`${name}.staat`} label="Staat" autoComplete="country-name" /> : null}
        </div>
      </div>
    </>
  );
}

function ProfileSection({
  title,
  status,
  initiallyOpen,
  invalid,
  children,
}: {
  title: string;
  status: string;
  initiallyOpen: boolean;
  invalid: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(initiallyOpen || invalid);
  const { submitCount } = useFormState<ProfileValues>();
  const invalidAttempt = invalid ? submitCount : null;
  const [lastInvalidAttempt, setLastInvalidAttempt] = useState(invalidAttempt);
  if (invalidAttempt !== lastInvalidAttempt) {
    setLastInvalidAttempt(invalidAttempt);
    if (invalid) setExpanded(true);
  }
  return (
    <Surface className="min-w-0 p-0 sm:p-0">
      <SurfaceTitle>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded(!expanded)}
          className="flex w-full items-center gap-3 rounded-lg p-4 text-left sm:px-5"
        >
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            {title}
            <span
              className={cn(
                "text-sm font-normal tracking-normal text-muted-foreground",
                invalid && "text-destructive-strong",
              )}
            >
              {invalid ? "Angaben prüfen" : status}
            </span>
          </span>
          <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0", expanded && "rotate-180")} />
        </button>
      </SurfaceTitle>
      <div id={id} hidden={!expanded} className="grid gap-4 px-4 pb-4 sm:px-5 sm:pb-5">
        {children}
      </div>
    </Surface>
  );
}

function AddressSection({ focus }: { focus?: string }) {
  const { control, setValue, setFocus, trigger } = useFormContext<ProfileValues>();
  const { fields, append, remove } = useFieldArray({ control, name: "adressen", keyName: "key" });
  const addresses = useWatch({ control, name: "adressen" });
  const { errors, isSubmitted } = useFormState({ control, name: "adressen" });
  const elster = useContext(ElsterErrors);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const add = useRef<HTMLButtonElement>(null);
  const single = fields.length === 1;
  const current = aktuelleAdresse(addresses);
  const periods = wohnortZeitraeume(addresses.filter((row) => !row.bis || formatGermanDate(row.bis)));
  const listError = errors.adressen?.root?.message ?? errors.adressen?.message ?? elster.adressen?.text;
  const rows = fields.map((field, index) => ({ field, index })).toSorted((a, b) => byEnd(b.field, a.field));
  const [addedId, setAddedId] = useState<string>();
  const others = addresses.filter((row) => row.id !== addedId);
  const previous = addedId && aktuelleAdresse(others);
  const previousIndex = previous ? addresses.indexOf(previous) : -1;
  const previousPeriod =
    previous &&
    wohnortZeitraeume(others.filter((row) => !row.bis || formatGermanDate(row.bis))).find(
      (row) => row.id === previous.id,
    );

  return (
    <section
      id="adressen"
      aria-label="Anschrift"
      tabIndex={-1}
      aria-describedby={listError ? "adressen-error" : undefined}
      className="grid min-w-0 gap-4"
    >
      {listError && <FieldError id="adressen-error">{listError}</FieldError>}
      {rows.map(({ field, index }) => {
        const row = addresses[index] ?? field;
        const name = `adressen.${index}` as const;
        const target = [focus, ...Object.keys(elster)]
          .find((path) => path?.startsWith(name + ".") && addressFields.has(path.slice(name.length + 1)))
          ?.slice(name.length + 1);
        const error = errors.adressen?.[index];
        const open = single || Boolean(error || target) || !(collapsed[field.key] ?? Boolean(field.bis));
        const bodyId = `address-${index}`;
        const period = periods.find((item) => item.id === row.id);
        const start = period?.von && formatGermanDate(period.von);
        const end = row.bis && formatGermanDate(row.bis);
        const before = row.von && formatGermanDate(row.von) && previousDay(row.von);
        const move =
          row.id === addedId &&
          before &&
          formatGermanDate(before) &&
          previousPeriod &&
          !row.bis &&
          (!previousPeriod.von || before >= previousPeriod.von);
        const showDates =
          !single || field.von || field.bis || error?.von || error?.bis || target === "von" || target === "bis";
        return (
          <div key={field.key} className={cn("min-w-0", !single && "rounded-lg border")}>
            {!single && (
              <button
                type="button"
                className="flex w-full min-w-0 items-center gap-2 rounded-lg px-4 py-3 text-left"
                aria-expanded={open}
                aria-controls={bodyId}
                onClick={() => setCollapsed({ ...collapsed, [field.key]: open })}
              >
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <span className="min-w-0 font-semibold break-words">{addressLines(row).join(", ") || "Adresse"}</span>
                  {current === row && (
                    <Badge variant="secondary" className="bg-accent-subtle text-accent-subtle-foreground">
                      Aktuell
                    </Badge>
                  )}
                  {!open && (end || start) && (
                    <span className="text-sm text-muted-foreground tabular-nums">
                      {end ? (start ? `${start}–${end}` : `bis ${end}`) : `seit ${start}`}
                    </span>
                  )}
                </span>
                {open ? (
                  <ChevronUp aria-hidden="true" className="size-4 shrink-0" />
                ) : (
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
                )}
              </button>
            )}
            <div id={bodyId} hidden={!open} className={cn("grid min-w-0 gap-4", !single && "border-t p-4")}>
              <AddressFields key={target} name={name} target={target} />
              {showDates && (
                <div className={grid}>
                  <ProfileDateInput
                    name={`${name}.von`}
                    label="Gewohnt seit"
                    optional
                    description={!row.von && period ? (start ? `Ab ${start}` : "Beginn offen") : undefined}
                  />
                  <ProfileDateInput
                    name={`${name}.bis`}
                    label="Gewohnt bis"
                    optional
                    customMessage={
                      error?.bis?.message === "bis must not be before von"
                        ? "Das Ende darf nicht vor dem Beginn liegen."
                        : undefined
                    }
                  />
                </div>
              )}
              {move && (
                <Button
                  type="button"
                  variant="link"
                  className="h-auto w-fit max-w-full justify-start px-0 text-left whitespace-normal"
                  onClick={() => {
                    flushSync(() => {
                      setValue(`adressen.${previousIndex}.bis`, before, { shouldDirty: true });
                      setCollapsed({ ...collapsed, [fields[previousIndex]!.key]: false });
                    });
                    setFocus(`adressen.${previousIndex}.bis`);
                    void trigger("adressen");
                  }}
                >
                  Bisherige Adresse am Vortag beenden
                </Button>
              )}
              {!single && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="w-fit text-muted-foreground"
                  onClick={() => {
                    remove(index);
                    add.current?.focus();
                    if (isSubmitted) void trigger("adressen");
                  }}
                >
                  <Trash2 aria-hidden="true" /> Adresse entfernen
                </Button>
              )}
            </div>
          </div>
        );
      })}
      <Button
        ref={add}
        type="button"
        variant="ghost"
        size="sm"
        className="w-fit text-muted-foreground"
        onClick={() => {
          const id = randomId();
          setAddedId(id);
          flushSync(() => append({ id }, { shouldFocus: false }));
          document.querySelector<HTMLInputElement>(`#address-${fields.length} [role="combobox"]`)?.focus();
        }}
      >
        <Plus aria-hidden="true" /> Adresse hinzufügen
      </Button>
      <AddressSource />
    </section>
  );
}

function workplaceStreet({ strasse, hausnr, hausnr_zusatz }: Adresse): string {
  const street = [strasse, `${hausnr ?? ""}${hausnr_zusatz ?? ""}`].filter(Boolean).join(" ");
  return street.length > 25 ? street.replace(/([sS])traße(?!\p{L})/u, "$1tr.") : street;
}

function validPeriod(von: string | undefined, bis: string | undefined): { von: string; bis?: string } | undefined {
  if (!von || !formatGermanDate(von)) return undefined;
  if (!bis) return { von };
  return formatGermanDate(bis) && bis >= von ? { von, bis } : undefined;
}

function periodText(von: string | undefined, bis: string | undefined): string {
  if (!von) return "Zeitraum fehlt";
  const period = validPeriod(von, bis);
  if (!period) return "Zeitraum unvollständig";
  return period.bis
    ? `${formatGermanDate(period.von)} – ${formatGermanDate(period.bis)}`
    : `seit ${formatGermanDate(period.von)}`;
}

function WorkplaceEntry({
  index,
  ended,
  target,
  multiple,
  onRemove,
  km,
}: {
  index: number;
  ended: boolean;
  target?: string;
  multiple: boolean;
  onRemove: () => void;
  km?: number;
}) {
  const fieldsId = useId();
  const bodyId = useId();
  const { control, getValues, setValue, clearErrors, setFocus } = useFormContext<ProfileValues>();
  const [label, strasse, plz, ort, von, bis] = useWatch({
    control,
    name: [
      `staetten.${index}.label`,
      `staetten.${index}.strasse`,
      `staetten.${index}.plz`,
      `staetten.${index}.ort`,
      `staetten.${index}.von`,
      `staetten.${index}.bis`,
    ],
  });
  const { errors } = useFormState({ control, name: `staetten.${index}` });
  const entryErrors = errors.staetten?.[index];
  const [kiOpen, setKiOpen] = useState(
    () => multiple || Boolean(getValues(`staetten.${index}.ki_name`) || target === "ki_name"),
  );
  const [expanded, setExpanded] = useState(() => Boolean(target) || !getValues(`staetten.${index}.label`));
  const [manual, setManual] = useState(false);
  const forced = Boolean(
    (target && ["strasse", "plz", "ort"].includes(target)) ||
    entryErrors?.strasse ||
    entryErrors?.plz ||
    entryErrors?.ort,
  );
  const showFields = manual || forced;
  const open = expanded || Boolean(entryErrors);
  const address = [strasse, [plz, ort].filter(Boolean).join(" ")].filter(Boolean).join(", ");

  function pick(suggestion: Adresse) {
    const street = workplaceStreet(suggestion);
    setValue(`staetten.${index}.strasse`, street, { shouldDirty: true });
    setValue(`staetten.${index}.plz`, suggestion.plz ?? "", { shouldDirty: true });
    setValue(`staetten.${index}.ort`, suggestion.ort ?? "", { shouldDirty: true });
    for (const key of ["strasse", "plz", "ort"] as const) clearErrors(`staetten.${index}.${key}`);
    setManual(!suggestion.hausnr || !suggestion.plz || street.length > 25);
  }

  function toggleFields() {
    if (showFields) return setManual(false);
    flushSync(() => setManual(true));
    setFocus(`staetten.${index}.strasse`);
  }

  return (
    <article className={cn("min-w-0 rounded-lg border", ended && "bg-background")}>
      <button
        type="button"
        className="flex w-full min-w-0 items-center gap-3 rounded-lg px-4 py-3 text-left"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setExpanded(!open)}
      >
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span
            className={cn(
              "flex flex-wrap items-center gap-2 font-semibold break-words",
              ended && "text-muted-foreground",
            )}
          >
            {label || `Tätigkeitsstätte ${index + 1}`}
            <Badge
              variant="secondary"
              className={cn(
                ended ? "bg-background ring-1 ring-border" : "bg-accent-subtle text-accent-subtle-foreground",
              )}
            >
              {periodText(von, bis)}
            </Badge>
          </span>
          {address ? <span className="text-sm break-words text-muted-foreground">{address}</span> : null}
        </span>
        {km !== undefined && (
          <span className="shrink-0 font-mono text-sm text-muted-foreground tabular-nums">{km} km</span>
        )}
        {open ? (
          <ChevronUp aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        )}
      </button>
      <fieldset id={bodyId} hidden={!open} className="grid min-w-0 gap-4 border-t p-4">
        <legend className="sr-only">{label || `Tätigkeitsstätte ${index + 1}`}</legend>
        <ProfileInput
          name={`staetten.${index}.label`}
          label="Name"
          marker={
            <span className="inline-flex items-center gap-1 text-xs whitespace-nowrap text-muted-foreground">
              <EyeOff aria-hidden="true" className="size-3.5" /> nur für dich
            </span>
          }
        />
        <AddressSearch
          label="Adresse der Tätigkeitsstätte"
          display={address}
          fieldsId={fieldsId}
          fieldsOpen={showFields}
          onToggle={forced ? undefined : toggleFields}
          onPick={pick}
          onUnavailable={() => setManual(true)}
        />
        <div id={fieldsId} hidden={!showFields} className={grid}>
          <ProfileInput name={`staetten.${index}.strasse`} label="Straße der Tätigkeitsstätte" />
          <ProfileInput
            name={`staetten.${index}.plz`}
            label="Postleitzahl der Tätigkeitsstätte"
            inputMode="numeric"
            invalidMessage="Gib eine deutsche Postleitzahl mit 5 Ziffern ein."
          />
          <ProfileInput name={`staetten.${index}.ort`} label="Ort der Tätigkeitsstätte" />
        </div>
        <div className={grid}>
          <ProfileDateInput name={`staetten.${index}.von`} label="Beschäftigt seit" />
          <ProfileDateInput
            name={`staetten.${index}.bis`}
            label="bis"
            optional
            customMessage="Das Ende darf nicht vor dem Beginn liegen."
          />
        </div>
        <details
          open={kiOpen || Boolean(entryErrors?.ki_name)}
          onToggle={(event) => setKiOpen(event.currentTarget.open)}
        >
          <summary className="cursor-pointer text-sm font-medium">KI-Name anpassen</summary>
          <ProfileInput
            name={`staetten.${index}.ki_name`}
            label="Name für die KI"
            optional
            placeholder={staetteKiName({}, index)}
          />
        </details>
        <Button type="button" variant="ghost" className="h-auto w-fit whitespace-normal" onClick={onRemove}>
          <Trash2 aria-hidden="true" /> Tätigkeitsstätte entfernen
        </Button>
      </fieldset>
    </article>
  );
}

function WorkplacesSection({
  focus,
  jahr,
  commuteDistances,
}: {
  jahr: SupportedTaxYear;
  commuteDistances: CommuteDistance[];
  focus?: string;
}) {
  const targets = [focus, ...Object.keys(useContext(ElsterErrors))];
  const endedId = useId();
  const { control } = useFormContext<ProfileValues>();
  const staetten = useFieldArray({ control, name: "staetten" });
  const values = useWatch({ control, name: "staetten" });
  const addresses = useWatch({ control, name: "adressen" });
  const { errors, defaultValues, dirtyFields } = useFormState({
    control,
    name: ["staetten", "adressen"],
  });
  const unsaved = Boolean(dirtyFields.adressen || dirtyFields.staetten);
  const wohnorte = wohnortOptionen(addresses);
  const [today] = useState(() => new Date().toLocaleDateString("sv-SE"));
  const [showEnded, setShowEnded] = useState(false);
  const rows = staetten.fields.map(({ id: key }, index) => {
    const saved = defaultValues?.staetten?.find((staette) => staette?.id === values[index]?.id);
    const target = targets.find((path) => path?.startsWith(`staetten.${index}.`))?.split(".")[2];
    return { key, index, target, ended: Boolean(saved?.bis && saved.bis < today) };
  });
  const ended = rows.filter((row) => row.ended);
  const endedOpen = showEnded || ended.some(({ index, target }) => Boolean(target || errors.staetten?.[index]));
  const entry = ({ key, index, target, ended: isEnded }: (typeof rows)[number]) => (
    <WorkplaceEntry
      key={key}
      index={index}
      ended={isEnded}
      target={target}
      multiple={rows.length > 1}
      onRemove={() => staetten.remove(index)}
      km={
        unsaved || wohnorte.length !== 1 ? undefined : commuteKm(commuteDistances, values[index]?.id, wohnorte[0]?.id)
      }
    />
  );

  return (
    <>
      <FieldDescription>Eine Stätte je Arbeitsverhältnis, mit Beschäftigungszeitraum.</FieldDescription>
      {(addresses.length > 1 || values.length > 1) && (
        <StaettenTimeline
          wohnorte={wohnorte.length > 1 ? wohnorte : []}
          commuteDistances={unsaved ? [] : commuteDistances}
          jahr={jahr}
          today={today}
          lanes={values.flatMap(({ id, label, von, bis }) => {
            const period = validPeriod(von, bis);
            return period ? [{ id, label, ...period }] : [];
          })}
        />
      )}
      <div className="grid gap-2">{rows.filter((row) => !row.ended).map(entry)}</div>
      {ended.length ? (
        <>
          <button
            type="button"
            className="flex items-center gap-3 border-t pt-3 text-left text-sm font-semibold text-muted-foreground"
            aria-expanded={endedOpen}
            aria-controls={endedId}
            onClick={() => setShowEnded(!endedOpen)}
          >
            <span className="flex-1">Beendet · {ended.length}</span>
            {endedOpen ? (
              <ChevronUp aria-hidden="true" className="size-4" />
            ) : (
              <ChevronDown aria-hidden="true" className="size-4" />
            )}
          </button>
          <div id={endedId} hidden={!endedOpen} className="grid gap-2">
            {ended.map(entry)}
          </div>
        </>
      ) : null}
      <Button
        type="button"
        variant="outline"
        className="w-fit"
        onClick={() => staetten.append({ id: randomId(), label: "", strasse: "", plz: "", ort: "", von: "" })}
      >
        <Plus aria-hidden="true" /> Tätigkeitsstätte hinzufügen
      </Button>
      {staetten.fields.length > 0 && <AddressSource />}
    </>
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
              hint="Die Kirchensteuerpflicht endet mit Ablauf des Austrittsmonats (wirkt ab dem Folgemonat)."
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

type ProfileFormProps = {
  commuteDistances: CommuteDistance[];
  profile: ProfileDraft | null;
  offices: Office[];
  jahr: SupportedTaxYear;
  focus?: string;
};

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

function ProfileEditor({ profile, commuteDistances: initialDistances, offices, jahr, focus }: ProfileFormProps) {
  const router = useRouter();
  const [bescheid, setBescheid] = useState("");
  const [converting, setConverting] = useState(false);
  const [conversionError, setConversionError] = useState("");
  const [commuteDistances, setCommuteDistances] = useState(initialDistances);
  const [emptyProfile] = useState<ProfileDraft>(() => ({
    person: {},
    adressen: [{ id: randomId() }],
    bank: { keine: false },
    religion: [],
    staetten: [],
  }));
  const [saved, setSaved] = useState(profile);
  const [noNumber, setNoNumber] = useState(confirmedNoNumber(profile));
  const [discards, setDiscards] = useState(0);
  const bescheidId = useId();
  const bankKeineId = useId();
  const elsterErrors = useContext(ElsterErrors);
  const form = useForm<ProfileValues>({
    shouldFocusError: false,
    resolver: (values, context, options) => resolveProfile(normalizeValues(values), context, options),
    defaultValues: toProfileValues(profile ?? emptyProfile),
  });
  const { control, register, handleSubmit, setValue, setError, clearErrors, getValues, reset, formState } = form;
  const { isSubmitting, submitCount, isSubmitSuccessful } = formState;
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!submitCount || isSubmitSuccessful) return;
    const addresses = form.formState.errors.adressen;
    if (addresses?.root || addresses?.message) document.getElementById("adressen")?.focus();
    else formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]:enabled')?.focus();
  }, [form, submitCount, isSubmitSuccessful]);

  const bankKeineError = get(formState.dirtyFields, "bank.keine") ? undefined : elsterErrors["bank.keine"]?.text;

  const bank = useWatch({ control, name: "bank" });
  const [otherHolder, setOtherHolder] = useState(
    Boolean(profile?.bank.inhaber || focus === "bank.inhaber" || elsterErrors["bank.inhaber"]),
  );
  const [foreignAccount, setForeignAccount] = useState(
    focus === "bank.iban_ausland" || Boolean(elsterErrors["bank.iban_ausland"]),
  );
  const bothAccounts = Boolean(saved?.bank.iban && saved.bank.iban_ausland);
  const ibanField = (bothAccounts ? foreignAccount : saved?.bank.iban_ausland) ? "bank.iban_ausland" : "bank.iban";
  const iban = getValues(ibanField) ?? "";
  const showBic = Boolean(
    bank.bic ||
    (/^[A-Z]{2}/.test(iban) && !iban.startsWith("DE")) ||
    focus === "bank.bic" ||
    elsterErrors["bank.bic"] ||
    formState.errors.bank?.bic,
  );
  const [firstMissing] = useState(() => {
    const required = missingProfileBlocks(profile ?? emptyProfile);
    return ["person", "adressen", "bufa", "bank"].find((key) => required.has(key));
  });
  const incompleteSections = useWatch({
    control,
    compute: (values) => [...missingProfileBlocks(toProfileDraft(normalizeValues(values)))].map(profileSection),
  });
  const workplaceCount = useWatch({ control, name: "staetten", compute: (rows) => rows.length });
  const invalidSections = new Set(
    [
      ...Object.keys(formState.errors),
      ...Object.keys(elsterErrors).filter((path) => !get(formState.dirtyFields, path)),
    ].map(profileSection),
  );
  function section(key: string, count?: number) {
    return {
      initiallyOpen: key === firstMissing || profileSection(focus ?? "") === key,
      invalid: invalidSections.has(key),
      status:
        count !== undefined
          ? plural(count, "Eintrag", "Einträge")
          : incompleteSections.includes(key)
            ? "Angabe fehlt"
            : "Vollständig",
    };
  }
  const bufa = useWatch({ control, name: "bufa" }) ?? "";
  const religion = useFieldArray({ control, name: "religion" });
  const canConvert = /^\d{4}$/.test(bufa) && bescheid.trim() !== "";
  const busy = isSubmitting || converting;

  useEffect(() => {
    if (!focus) return;
    if (/^adresse(n)?(\.|$)/.test(focus)) {
      const match = /^adressen\.(0|[1-9]\d*)\.(\w+)$/.exec(focus);
      if (!match || !form.getValues("adressen")[Number(match[1])] || !addressFields.has(match[2]!)) {
        document.getElementById("adressen")?.focus();
        return;
      }
    }
    form.setFocus(focus === "bank.iban" || focus === "bank.iban_ausland" ? ibanField : (focus as ProfileField));
    // WHY: group refs like religion have no single input, so setFocus leaves the focus unchanged
    if (document.activeElement === document.body) document.getElementById("elster-profilfehler")?.focus();
  }, [focus, form, ibanField]);

  function discardChanges() {
    reset();
    setDiscards((count) => count + 1);
    setNoNumber(confirmedNoNumber(saved));
    setOtherHolder(Boolean(saved?.bank.inhaber));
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
        if (error?.status === 409) {
          toast.error(error.value.message);
          return;
        }
        if (error?.status === 422 && error.value && "errors" in error.value) {
          const accountError = error.value.errors.find(
            ({ path }) => path === "bank.iban" || path === "bank.iban_ausland",
          );
          if (accountError) setForeignAccount(accountError.path === "bank.iban_ausland");
          for (const { path, message } of error.value.errors)
            setError(path as ProfileField, { type: "server", message });
          toast.error("Prüf die markierten Felder.");
          return;
        }
        if (data) {
          reset(toProfileValues(data.profile));
          setSaved(data.profile);
          setOtherHolder(Boolean(data.profile.bank.inhaber));
          setCommuteDistances(data.commuteDistances);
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
    (errors) => {
      if (errors.bank?.iban || errors.bank?.iban_ausland) setForeignAccount(!errors.bank.iban);
      toast.error("Prüf die markierten Felder.");
    },
  );

  return (
    <FormProvider {...form}>
      <form ref={formRef} noValidate onSubmit={submit} className="pb-24">
        <fieldset disabled={isSubmitting} className="grid min-w-0 gap-5">
          <ElsterSummary />
          <ProfileSection title="Persönliche Daten" {...section("person")}>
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
          </ProfileSection>

          <ProfileSection title="Anschrift" {...section("adressen")}>
            <AddressSection key={discards} focus={focus} />
          </ProfileSection>

          <ProfileSection title="Finanzamt &amp; Steuernummer" {...section("bufa")}>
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
          </ProfileSection>

          <ProfileSection title="Bankverbindung" {...section("bank")}>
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
            {!bank.keine ? (
              <div className={grid}>
                {bothAccounts && (
                  <FieldLabel className="sm:col-span-2">
                    Konto
                    <select
                      className={SELECT_CLASS}
                      value={ibanField}
                      onChange={(event) => setForeignAccount(event.target.value === "bank.iban_ausland")}
                    >
                      <option value="bank.iban">Inland</option>
                      <option value="bank.iban_ausland">Ausland</option>
                    </select>
                  </FieldLabel>
                )}
                <ProfileInput
                  key={ibanField}
                  name={ibanField}
                  label="IBAN"
                  optional
                  className={mono}
                  normalize={normalizeIban}
                  invalidMessage="Prüf die Länderkennung und Ziffern deiner IBAN."
                />
                {showBic && (
                  <ProfileInput
                    name="bank.bic"
                    label="BIC"
                    optional
                    className={mono}
                    normalize={(value) => value.trim().toUpperCase()}
                    invalidMessage="Gib eine BIC mit 8 oder 11 Zeichen ein."
                  />
                )}
                <FieldLabel className="w-fit gap-2 py-1 sm:col-span-2">
                  <input
                    type="checkbox"
                    className="size-4 accent-accent"
                    checked={otherHolder}
                    onChange={(event) => {
                      setOtherHolder(event.target.checked);
                      if (!event.target.checked) {
                        setValue("bank.inhaber", undefined, { shouldDirty: true });
                        clearErrors("bank.inhaber");
                      }
                    }}
                  />
                  Abweichender Kontoinhaber
                </FieldLabel>
                {otherHolder && <ProfileInput name="bank.inhaber" label="Kontoinhaber" optional />}
              </div>
            ) : null}
          </ProfileSection>

          <h2 className="mt-2 text-sm font-semibold text-muted-foreground">Weitere Angaben</h2>
          <ProfileSection title="Religionszugehörigkeit" {...section("religion", religion.fields.length)}>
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
          </ProfileSection>

          <ProfileSection title="Erste Tätigkeitsstätten" {...section("staetten", workplaceCount)}>
            <WorkplacesSection jahr={jahr} focus={focus} commuteDistances={commuteDistances} />
          </ProfileSection>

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
