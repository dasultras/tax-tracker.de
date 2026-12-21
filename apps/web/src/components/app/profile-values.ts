import { ProfileDraftSchema, type CommuteDistance, type ProfileDraft } from "@tax-tracker/shared/contracts/profile";
import { formatGermanDate } from "@tax-tracker/shared/german-date";
import { aktuelleAdresse, wohnortAm, wohnortZeitraeume } from "@tax-tracker/shared/steuer/kalender";

export function profileSection(path: string) {
  const block = path.split(".")[0];
  if (block === "telefon") return "person";
  if (block === "adresse") return "adressen";
  if (block === "stnr13" || block === "fa_bisher_by_year") return "bufa";
  return block;
}

export function commuteKm(distances: readonly CommuteDistance[], staetteId?: string, wohnortId?: string) {
  return distances.find((row) => row.staette_id === staetteId && row.wohnort_id === wohnortId)?.km;
}

export function wohnortOptionen(rows: ProfileDraft["adressen"]) {
  const periods = wohnortZeitraeume(rows.filter((row) => !row.bis || formatGermanDate(row.bis)));
  const towns = new Map(rows.map(({ id, ort }) => [id, ort]));
  return periods.map((period, i) => {
    const ort = towns.get(period.id);
    const duplicate = ort && periods.some((other) => other.id !== period.id && towns.get(other.id) === ort);
    const name = ort || (period.bis ? `Wohnort ${i + 1}` : "Aktueller Wohnort");
    const label = duplicate ? `${ort} (${period.bis ? "bis " + formatGermanDate(period.bis) : "aktuell"})` : name;
    return { ...period, name, label };
  });
}

export type WohnortOption = ReturnType<typeof wohnortOptionen>[number];

export function wohnortAmDatum(wohnorte: readonly WohnortOption[], datum: string | undefined) {
  return datum ? wohnortAm(datum, wohnorte) : aktuelleAdresse(wohnorte)?.id;
}

type Religion = ProfileDraft["religion"];
type ReligionRow = Religion[number] & { austritt: string | null };
export type ProfileValues = Omit<ProfileDraft, "religion"> & { religion: ReligionRow[] };

export const noReligion = "11";
const religionChange = ProfileDraftSchema.shape.religion.element;

export const ProfileValuesSchema = ProfileDraftSchema.safeExtend({
  religion: religionChange
    .extend({ austritt: religionChange.shape.ab.nullable() })
    .array()
    .superRefine((rows, context) => {
      const events = religionEvents(rows);
      events.forEach(({ ab, index, exit }, position) => {
        if (exit && events[position - 1]?.index !== index)
          context.addIssue({
            code: "custom",
            message:
              ab < rows[index]!.ab
                ? "Der Austritt darf nicht vor „Gültig ab“ liegen."
                : "Der Austritt muss vor der nächsten Änderung der Religionszugehörigkeit liegen.",
            path: [index, "austritt"],
          });
      });
    }),
});

const byDate = (a: { ab: string }, b: { ab: string }) => a.ab.localeCompare(b.ab);

// INVARIANT: an exit is a "11" change directly after a membership in the order berechne.ts sorts by
export function toReligionRows(religion: Religion): ReligionRow[] {
  const rows: ReligionRow[] = [];
  for (const { ab, code } of religion.toSorted(byDate)) {
    const previous = rows.at(-1);
    if (code === noReligion && previous && previous.code !== noReligion && previous.austritt === null)
      previous.austritt = ab;
    else rows.push({ ab, code, austritt: null });
  }
  return rows;
}

function religionEvents(rows: ReligionRow[]) {
  return rows
    .flatMap(({ ab, code, austritt }, index) => [
      { ab, code, index, exit: false },
      ...(austritt ? [{ ab: austritt, code: noReligion, index, exit: true }] : []),
    ])
    .toSorted(byDate);
}

export function fromReligionRows(rows: ReligionRow[]): Religion {
  return religionEvents(rows).map(({ ab, code }) => ({ ab, code }));
}

// WHY: controlled fields need "" for unset values, because react-hook-form shows the initial value for undefined
export function toProfileValues(profile: ProfileDraft): ProfileValues {
  return {
    ...profile,
    person: { ...profile.person, geburtsdatum: profile.person.geburtsdatum ?? "" },
    bufa: profile.bufa ?? "",
    religion: toReligionRows(profile.religion),
  };
}

export function toProfileDraft(values: ProfileValues): ProfileDraft {
  return { ...values, religion: fromReligionRows(values.religion) };
}

export function normalizeValues(values: ProfileValues): ProfileValues {
  return {
    ...values,
    person: { ...values.person, geburtsdatum: values.person.geburtsdatum || undefined },
    bufa: values.bufa || undefined,
    adressen: values.adressen.map(({ von, bis, ...address }) => ({
      ...address,
      von: von || undefined,
      bis: bis || undefined,
    })),
    bank: values.bank.keine ? { keine: true } : values.bank,
    staetten: values.staetten.map(({ von, bis, ki_name, ...staette }) => ({
      ...staette,
      von: von || undefined,
      bis: bis || undefined,
      ki_name: ki_name || undefined,
    })),
  };
}
