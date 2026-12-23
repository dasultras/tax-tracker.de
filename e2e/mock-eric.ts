import {
  CheckRequestSchema,
  FinanzaemterQuerySchema,
  SealRequestSchema,
  SubmitRequestSchema,
  ValidateRequestSchema,
  type CertificateError,
  type CheckResponse,
  type EricCheckKind,
  type EricMeldung,
  type Finanzamt,
  type FinanzaemterResponse,
  type LandnummernResponse,
  type SealResponse,
  type SteuernummerResponse,
  type SubmissionReport,
  type ValidationReport,
} from "../packages/shared/src/contracts/eric";

const LANDNUMMERN = [
  { landNr: "51", name: "Nordrhein-Westfalen (51)" },
  { landNr: "52", name: "Nordrhein-Westfalen (52)" },
];
const FINANZAEMTER: Record<string, Finanzamt[]> = {
  "51": [{ bufaNr: "5101", name: "Finanzamt Dinslaken" }],
  "52": [{ bufaNr: "5201", name: "Finanzamt der Vorschau-Fixture" }],
};
const BUFAS = new Set(Object.values(FINANZAEMTER).flatMap((aemter) => aemter.map(({ bufaNr }) => bufaNr)));

function isIban(iban: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const digits = [...`${iban.slice(4)}${iban.slice(0, 4)}`].map((char) => parseInt(char, 36)).join("");
  return BigInt(digits) % 97n === 1n;
}

// WHY: ISO 7064 MOD 11,10 check digit, the same rule ERiC applies to the Steuer-ID
function isIdNr(idnr: string): boolean {
  if (!/^[1-9]\d{10}$/.test(idnr)) return false;
  let product = 10;
  for (const digit of idnr.slice(0, 10)) {
    const sum = (Number(digit) + product) % 10 || 10;
    product = (sum * 2) % 11;
  }
  return (11 - product) % 10 === Number(idnr[10]);
}

const CHECKS: Record<EricCheckKind, (value: string) => boolean> = {
  idnr: isIdNr,
  iban: isIban,
  bic: (bic) => /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic),
  bufa: (bufa) => BUFAS.has(bufa),
};

// WHY: NRW Bescheid format FFF/BBBB/UUUP maps to 5FFF0BBBBUUUP
function toStnr13(bescheid: string, landesNr: string, bufaNr: string): string | null {
  const match = /^(\d{3})\/(\d{4})\/(\d{4})$/.exec(bescheid);
  if (!match || !BUFAS.has(bufaNr) || bufaNr !== `5${match[1]}` || landesNr !== bufaNr.slice(0, 2)) return null;
  return `${bufaNr}0${match[2]}${match[3]}`;
}

const pdfObjects = [
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>",
];
let pdf = "%PDF-1.4\n";
const offsets = pdfObjects.map((content, index) => {
  const offset = pdf.length;
  pdf += `${index + 1} 0 obj\n${content}\nendobj\n`;
  return `${String(offset).padStart(10, "0")} 00000 n \n`;
});
pdf += `xref\n0 4\n0000000000 65535 f \n${offsets.join("")}trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`;
const pdfBase64 = Buffer.from(pdf).toString("base64");
const PIN = "123456";

const invalidRequest = () => Response.json({ error: "Invalid request" } satisfies CertificateError, { status: 422 });
const invalidCertificate = () =>
  Response.json({ error: "Invalid certificate or PIN" } satisfies CertificateError, { status: 422 });

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.ERIC_PORT ?? 3002),
  routes: {
    "/health": () => Response.json({ status: "ok", native: "not_initialized" }),
    "/finanzaemter": (request) => {
      const query = FinanzaemterQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
      if (!query.success) return invalidRequest();
      const { land } = query.data;
      if (land === undefined) return Response.json({ landnummern: LANDNUMMERN } satisfies LandnummernResponse);
      const finanzaemter = FINANZAEMTER[land];
      return finanzaemter
        ? Response.json({ finanzaemter } satisfies FinanzaemterResponse)
        : Response.json({ error: "Unknown Finanzamt land number" }, { status: 404 });
    },
    "/validate": {
      POST: async (request) => {
        const body = ValidateRequestSchema.safeParse(await request.json().catch(() => null));
        if (!body.success) return invalidRequest();
        const { xml, preview } = body.data;
        const fehler: EricMeldung[] = [
          { kennung: "E0101004", fehlerId: "mockTitel", vordruckZeilennummer: "5" },
          { kennung: "E0101104", fehlerId: "mockStrasse", vordruckZeilennummer: "6" },
          { kennung: "E0100403", fehlerId: "mockBeruf", vordruckZeilennummer: "11" },
        ]
          .filter(({ kennung }) => xml.includes(`<${kennung}>Mockfehler</${kennung}>`))
          .map(({ kennung, ...meldung }) => ({
            ...meldung,
            art: "fehler",
            feldidentifikator: `/ESt1A[1]/Allg[1]/A[1]/${kennung}[1]`,
            text: "Rohtext mit Mockfehler",
          }));
        const valid = fehler.length === 0;
        return Response.json({
          code: valid ? 0 : 610001002,
          codeName: valid ? "ERIC_OK" : "ERIC_GLOBAL_PRUEF_FEHLER",
          valid,
          fehler,
          hinweise: [],
          ...(valid && preview ? { pdfBase64 } : {}),
        } satisfies ValidationReport);
      },
    },
    "/certificates/seal": {
      POST: async (request) => {
        const body = SealRequestSchema.safeParse(await request.json().catch(() => null));
        if (!body.success) return invalidRequest();
        const { pfxBase64, pin } = body.data;
        const certificate = atob(pfxBase64);
        if (pin !== PIN || !certificate.startsWith("fixture-")) return invalidCertificate();
        if (certificate === "fixture-organisation") {
          return Response.json({ error: "Unsupported certificate" } satisfies CertificateError, { status: 422 });
        }
        return Response.json({
          pfxEncBase64: btoa(`sealed:${certificate}`),
          test: certificate === "fixture-test",
          validUntil: "20990101000000Z",
        } satisfies SealResponse);
      },
    },
    "/submit": {
      POST: async (request) => {
        const body = SubmitRequestSchema.safeParse(await request.json().catch(() => null));
        if (!body.success) return invalidRequest();
        const { pfxEncBase64, pin, xml } = body.data;
        if (pin !== PIN || !atob(pfxEncBase64).startsWith("sealed:fixture-")) return invalidCertificate();
        const ticket = xml.includes("<Testmerker>") ? "ettest" : "etsende";
        return Response.json({
          code: 0,
          codeName: "ERIC_OK",
          valid: true,
          fehler: [],
          hinweise: [],
          telenummer: "T-4711",
          transferticket: `${ticket}${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`,
          pdfBase64: Buffer.from(pdf.replace("%%EOF", `% ${ticket}\n%%EOF`)).toString("base64"),
        } satisfies SubmissionReport);
      },
    },
    "/checks": {
      POST: async (request) => {
        const body = CheckRequestSchema.safeParse(await request.json().catch(() => null));
        if (!body.success) return invalidRequest();
        const { data } = body;
        if (data.kind === "steuernummer") {
          const stnr13 = toStnr13(data.steuernummerBescheid, data.landesNr, data.bufaNr);
          return Response.json((stnr13 ? { ok: true, stnr13 } : { ok: false }) satisfies SteuernummerResponse);
        }
        return Response.json({ ok: CHECKS[data.kind](data.value) } satisfies CheckResponse);
      },
    },
  },
  fetch: () => Response.json({ error: "Not found" }, { status: 404 }),
});

console.log(`Mock ERiC service listening on ${server.url}`);
