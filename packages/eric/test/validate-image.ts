import type { Profile } from "@tax-tracker/shared/contracts/profile";
import type { YearAngaben } from "@tax-tracker/shared/contracts/tax-year";
import { berechne } from "@tax-tracker/shared/steuer/berechne";
import { buildEst } from "@tax-tracker/shared/steuer/build-est";
import { DATENART } from "@tax-tracker/shared/steuer/jahreswerte";
import assert from "node:assert/strict";

const profile: Profile = {
  person: { name: "Muster", vorname: "Alex", geburtsdatum: "1990-01-01" },
  adressen: [{ id: "home", strasse: "Musterstraße", hausnr: "1", plz: "46535", ort: "Dinslaken" }],
  bufa: "5101",
  bank: { keine: true },
  religion: [{ ab: "1990-01-01", code: "11" }],
  staetten: [],
};
const angaben: YearAngaben = {
  beruf: "Nicht angegeben",
  antraege: {},
  elstam_freibetrag: false,
  ergaenzend: "keine",
  belege_nachgereicht: false,
  kap: { guenstiger: false, ueberpruefung: false },
  verlust: {
    vortrag_festgestellt: false,
    verzicht_ruecktrag_gesamt: false,
    verzicht_ruecktrag_so22: false,
    verzicht_ruecktrag_so23: false,
  },
};

const serviceUrl = process.argv[2];
assert.ok(serviceUrl, "An ERiC service URL is required");
const year = 2025;
const { eingaben } = berechne(year, profile, { angaben }, [], [], { fahrten: {}, strecken: [], homeofficeTage: 0 });
const { xml } = buildEst(year, eingaben, "00000000000000000000000000000001", "validiere");
const response = await fetch(new URL("/validate", serviceUrl), {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ xml, datenartVersion: DATENART[year], pruefeHinweise: false }),
  signal: AbortSignal.timeout(10_000),
});
assert.ok(response.ok, `ERiC validation returned HTTP ${response.status}`);
const result: unknown = await response.json();
assert.ok(result && typeof result === "object" && "codeName" in result, "ERiC returned no result code");
assert.equal(result.codeName, "ERIC_OK", "ERiC rejected the synthetic return");
