"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ProfileSchema, type Profile } from "@tax-tracker/shared/contracts/profile";
import { cn } from "cn";
import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ComponentProps, useId, useState } from "react";
import {
  Controller,
  type FieldPath,
  type FieldPathByValue,
  FormProvider,
  useFieldArray,
  useForm,
  useFormContext,
  useFormState,
  useWatch,
} from "react-hook-form";
import { toast } from "sonner";
import { Surface, SurfaceTitle } from "@/components/app/screen";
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
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getBrowserApi } from "@/lib/api-client";

const grid = "grid gap-x-5 gap-y-4 sm:grid-cols-2";
const mono = "font-mono tabular-nums";
const confirmNoNumber = "Ich habe noch keine Steuernummer";
const mismatchedOffice = "Finanzamtsnummer und Steuernummer müssen zusammenpassen.";
const conversionUnavailable = "Die Umrechnung ist gerade nicht verfügbar. Versuch es erneut.";
const saveFailed = "Dein Profil konnte nicht gespeichert werden. Versuch es erneut.";
const normalizeIban = (value: string) => value.replace(/\s/g, "").toUpperCase();
const trim = (value: string) => value.trim();
const resolveProfile = zodResolver(ProfileSchema);
const religionOptions = [
  ["11", "Keine (nicht kirchensteuerpflichtig)"],
  ["02", "Evangelisch"],
  ["03", "Römisch-katholisch"],
  ["04", "Altkatholisch"],
  ["10", "Sonstige"],
] as const;

type Office = { bufaNr: string; name: string };

function ProfileInput({
  name,
  label,
  optional,
  description,
  invalidMessage = "Prüfe deine Eingabe.",
  normalize = trim,
  className,
  onChange,
  ...props
}: Omit<ComponentProps<typeof Input>, "name"> & {
  name: FieldPathByValue<Profile, string | undefined>;
  label: string;
  optional?: boolean;
  description?: string;
  invalidMessage?: string;
  normalize?: (value: string) => string;
}) {
  const id = useId();
  const { control, register, getFieldState, getValues } = useFormContext<Profile>();
  const state = useFormState({ control, name, exact: true });
  const { error } = getFieldState(name, state);

  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>
        {label}
        {optional ? <span className="text-xs font-normal text-muted-foreground"> optional</span> : null}
      </FieldLabel>
      <Input
        {...register(name, {
          setValueAs: (value: string | undefined) =>
            value === undefined ? undefined : normalize(value) || (optional ? undefined : ""),
          onChange,
        })}
        {...props}
        defaultValue={getValues(name) ?? ""}
        id={id}
        className={cn("h-10", className)}
        aria-invalid={Boolean(error)}
        aria-required={!optional}
        aria-describedby={error ? `${id}-error` : description ? `${id}-description` : undefined}
      />
      {description ? <FieldDescription id={`${id}-description`}>{description}</FieldDescription> : null}
      {error ? (
        <FieldError id={`${id}-error`}>
          {error.type === "server"
            ? error.message
            : error.type === "custom" && name === "bufa"
              ? mismatchedOffice
              : invalidMessage}
        </FieldError>
      ) : null}
    </Field>
  );
}

function ProfileSelect({
  label,
  options,
  value,
  onValueChange,
  fieldRef,
  onBlur,
  disabled,
  error,
}: {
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
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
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
          {options.map(([key, name]) => (
            <SelectItem key={key} value={key}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </Field>
  );
}

export function ProfileForm({
  profile,
  lands,
  initialOffices,
}: {
  profile: Profile | null;
  lands: { landNr: string; name: string }[];
  initialOffices: Office[];
}) {
  const router = useRouter();
  const [land, setLand] = useState(profile?.bufa.slice(0, 2) ?? "");
  const [offices, setOffices] = useState(initialOffices);
  const [loadingOffices, setLoadingOffices] = useState(false);
  const [bescheid, setBescheid] = useState("");
  const [converting, setConverting] = useState(false);
  const [conversionError, setConversionError] = useState("");
  const [noNumber, setNoNumber] = useState(profile !== null && !profile.stnr13);
  const bescheidId = useId();
  const form = useForm<Profile>({
    resolver: (values, context, options) =>
      resolveProfile(values.bank.keine ? { ...values, bank: { keine: true } } : values, context, options),
    defaultValues: profile ?? {
      person: { vorname: "", name: "", geburtsdatum: "" },
      adresse: { strasse: "", hausnr: "", ort: "" },
      bufa: "",
      bank: { keine: false },
      religion: [],
      staetten: [],
    },
  });
  const { control, register, handleSubmit, setValue, setError, clearErrors, getValues, reset, formState } = form;
  const { isSubmitting } = formState;
  const noBank = useWatch({ control, name: "bank.keine" });
  const bufa = useWatch({ control, name: "bufa" });
  const religion = useFieldArray({ control, name: "religion" });
  const staetten = useFieldArray({ control, name: "staetten" });
  const canConvert = /^\d{4}$/.test(bufa) && bescheid.trim() !== "";

  async function changeLand(next: string) {
    setLand(next);
    setValue("bufa", "", { shouldDirty: true });
    clearErrors("bufa");
    setConversionError("");
    setOffices([]);
    setLoadingOffices(true);
    try {
      const { data } = await getBrowserApi().api.v1.profile.finanzaemter.get({ query: { land: next } });
      setOffices(data?.finanzaemter ?? []);
    } catch {
      setOffices([]);
    } finally {
      setLoadingOffices(false);
    }
  }

  async function convertNumber() {
    const steuernummerBescheid = bescheid.trim();
    const bufaNr = getValues("bufa");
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
    async (payload) => {
      if (loadingOffices || converting) return;
      if (!payload.stnr13 && !noNumber) {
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
            setError(path as FieldPath<Profile>, { type: "server", message });
          toast.error("Prüf die markierten Felder.");
          return;
        }
        if (data) {
          reset(payload);
          toast.success("Profil gespeichert.");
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
      <form noValidate onSubmit={submit}>
        <fieldset disabled={isSubmitting} className="grid min-w-0 gap-5">
          <Surface className="grid gap-4">
            <SurfaceTitle>Persönliche Daten</SurfaceTitle>
            <div className={grid}>
              <ProfileInput name="person.vorname" label="Vorname" autoComplete="given-name" />
              <ProfileInput name="person.name" label="Nachname" autoComplete="family-name" />
              <ProfileInput name="person.titel" label="Titel" autoComplete="honorific-prefix" optional />
              <ProfileInput name="person.geburtsdatum" label="Geburtsdatum" type="date" autoComplete="bday" />
              <ProfileInput
                name="person.idnr"
                label="Steuer-ID"
                optional
                inputMode="numeric"
                className={mono}
                description="11 Ziffern"
                invalidMessage="Gib eine Steuer-ID mit 11 Ziffern ein."
              />
              <ProfileInput name="telefon" label="Telefon" optional type="tel" autoComplete="tel" />
            </div>
          </Surface>

          <Surface className="grid gap-4">
            <SurfaceTitle>Anschrift</SurfaceTitle>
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
              <ProfileInput
                name="adresse.plz"
                label="Postleitzahl (Deutschland)"
                optional
                inputMode="numeric"
                invalidMessage="Gib eine deutsche Postleitzahl mit 5 Ziffern ein."
              />
              <ProfileInput name="adresse.ort" label="Ort" autoComplete="address-level2" />
            </div>
            <fieldset className="grid min-w-0 gap-3 border-t pt-4">
              <legend className="sr-only">Auslandsanschrift</legend>
              <p aria-hidden="true" className="text-sm font-semibold">
                Auslandsanschrift
              </p>
              <div className={grid}>
                <ProfileInput name="adresse.plz_ausland" label="Ausländische Postleitzahl" optional />
                <ProfileInput name="adresse.staat" label="Staat" autoComplete="country-name" optional />
              </div>
            </fieldset>
          </Surface>

          <Surface className="grid gap-4">
            <SurfaceTitle>Finanzamt &amp; Steuernummer</SurfaceTitle>
            <fieldset disabled={converting} className="grid min-w-0 gap-4">
              <div className={grid}>
                {lands.length > 0 ? (
                  <ProfileSelect
                    label="Bundesland / Landnummer"
                    value={land}
                    options={lands.map(({ landNr, name }) => [landNr, name])}
                    onValueChange={changeLand}
                    disabled={loadingOffices || converting || isSubmitting}
                  />
                ) : null}
                {loadingOffices ? (
                  <p role="status" className="self-end py-2 text-sm text-muted-foreground">
                    Finanzämter werden geladen …
                  </p>
                ) : offices.length > 0 ? (
                  <Controller
                    control={control}
                    name="bufa"
                    render={({ field, fieldState: { error } }) => (
                      <ProfileSelect
                        label="Finanzamt"
                        value={field.value}
                        options={offices.map(({ bufaNr, name }) => [bufaNr, name])}
                        onValueChange={field.onChange}
                        fieldRef={field.ref}
                        onBlur={field.onBlur}
                        disabled={converting || isSubmitting}
                        error={
                          error?.type === "custom"
                            ? mismatchedOffice
                            : error?.type === "server"
                              ? error.message
                              : error
                                ? "Wähl dein Finanzamt aus."
                                : undefined
                        }
                      />
                    )}
                  />
                ) : (
                  <ProfileInput
                    name="bufa"
                    label="Finanzamtsnummer"
                    description={
                      !land && lands.length > 0
                        ? "Wähl ein Bundesland oder gib die vierstellige Nummer direkt ein."
                        : "Die Liste ist gerade nicht verfügbar. Du kannst die vierstellige Nummer direkt eingeben."
                    }
                    className={mono}
                    inputMode="numeric"
                    invalidMessage="Gib eine Finanzamtsnummer mit 4 Ziffern ein."
                  />
                )}
              </div>

              <div className="grid gap-2">
                <ProfileInput
                  name="stnr13"
                  label="13-stellige ELSTER-Steuernummer"
                  optional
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
                          setValue("stnr13", "", { shouldDirty: true });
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
                    disabled={!canConvert || loadingOffices || converting}
                    onClick={convertNumber}
                  >
                    {converting ? "Wird umgerechnet …" : "Aus Bescheid umrechnen"}
                  </Button>
                </div>
                <FieldDescription id={`${bescheidId}-info`}>
                  Wähl zuerst dein Finanzamt oder gib seine Nummer ein.
                </FieldDescription>
                <FieldError id={`${bescheidId}-error`}>{conversionError}</FieldError>
              </Field>
            </fieldset>
          </Surface>

          <Surface className="grid gap-4">
            <SurfaceTitle>Bankverbindung</SurfaceTitle>
            <FieldLabel className="w-fit gap-2 py-1">
              <input type="checkbox" className="size-4 accent-accent" {...register("bank.keine")} />
              Keine Bankverbindung
            </FieldLabel>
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
                <ProfileInput name="bank.inhaber" label="Kontoinhaber" optional />
              </div>
            ) : null}
          </Surface>

          <Surface className="grid gap-4">
            <SurfaceTitle>Religionszugehörigkeit</SurfaceTitle>
            <p className="text-sm text-muted-foreground">
              Freiwillige Angabe für die Kirchensteuer-Berechnung. Durch Entfernen widerrufst du sie jederzeit.
            </p>
            {religion.fields.map(({ id }, index) => (
              <fieldset key={id} className="min-w-0 border-t pt-4">
                <legend className="sr-only">Religionszugehörigkeit {index + 1}</legend>
                <div className={grid}>
                  <ProfileInput name={`religion.${index}.ab`} label="Gültig ab" type="date" />
                  <Controller
                    control={control}
                    name={`religion.${index}.code`}
                    render={({ field, fieldState: { error } }) => (
                      <ProfileSelect
                        label="Religion"
                        value={field.value}
                        options={religionOptions}
                        onValueChange={field.onChange}
                        fieldRef={field.ref}
                        onBlur={field.onBlur}
                        disabled={isSubmitting}
                        error={
                          error?.type === "server"
                            ? error.message
                            : error
                              ? "Wähl eine Religionszugehörigkeit aus."
                              : undefined
                        }
                      />
                    )}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  className="mt-2 h-auto whitespace-normal"
                  onClick={() => religion.remove(index)}
                >
                  <Trash2 aria-hidden="true" /> Religionszugehörigkeit entfernen
                </Button>
              </fieldset>
            ))}
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-8 w-fit max-w-full text-left whitespace-normal"
              onClick={() => religion.append({ ab: "", code: "" })}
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
              <fieldset key={id} className="min-w-0 border-t pt-4">
                <legend className="sr-only">Tätigkeitsstätte {index + 1}</legend>
                <div className={grid}>
                  <ProfileInput name={`staetten.${index}.label`} label="Bezeichnung" />
                  <ProfileInput name={`staetten.${index}.strasse`} label="Straße der Tätigkeitsstätte" />
                  <ProfileInput
                    name={`staetten.${index}.plz`}
                    label="Postleitzahl der Tätigkeitsstätte"
                    inputMode="numeric"
                    invalidMessage="Gib eine deutsche Postleitzahl mit 5 Ziffern ein."
                  />
                  <ProfileInput name={`staetten.${index}.ort`} label="Ort der Tätigkeitsstätte" />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  className="mt-2 h-auto whitespace-normal"
                  onClick={() => staetten.remove(index)}
                >
                  <Trash2 aria-hidden="true" /> Tätigkeitsstätte entfernen
                </Button>
              </fieldset>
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

          <div className="flex justify-end">
            <Button
              type="submit"
              variant="accent"
              size="xl"
              className="w-full sm:w-auto"
              disabled={isSubmitting || loadingOffices || converting}
            >
              {isSubmitting ? "Wird gespeichert …" : "Profil speichern"}
            </Button>
          </div>
        </fieldset>
      </form>
    </FormProvider>
  );
}
