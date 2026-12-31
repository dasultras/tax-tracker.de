import {
  BelegAbrufRequestSchema,
  BelegFreischaltungRequestSchema,
  CheckRequestSchema,
  FinanzaemterQuerySchema,
  SealRequestSchema,
  SubmitRequestSchema,
  ValidateRequestSchema,
  type BelegAbrufRequest,
  type BelegAbrufResponse,
  type BelegFreischaltungResponse,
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

function mockPdfBase64(datenartVersion: string, ticket?: string): string {
  const year = datenartVersion.match(/\d{4}$/)?.[0] ?? "";
  const stream = `BT /F1 36 Tf 54 754 Td (Testvorschau) Tj 0 -48 Td /F1 24 Tf (Steuerjahr ${year}) Tj ET`;
  const pdfObjects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = pdfObjects.map((content, index) => {
    const offset = Buffer.byteLength(pdf);
    pdf += `${index + 1} 0 obj\n${content}\nendobj\n`;
    return `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  const size = pdfObjects.length + 1;
  pdf += `xref\n0 ${size}\n0000000000 65535 f \n${offsets.join("")}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${Buffer.byteLength(pdf)}\n`;
  if (ticket) pdf += `% ${ticket}\n`;
  return Buffer.from(`${pdf}%%EOF\n`).toString("base64");
}

const PIN = "123456";

const isSealedFixture = ({ pfxEncBase64, pin }: { pfxEncBase64: string; pin: string }) =>
  pin === PIN && atob(pfxEncBase64).startsWith("sealed:fixture-");

const freigeschaltet = new Set<string>();

const beitrag = (art: string, betrag: string) =>
  `<Beitragsdaten><BetragArt>${art}</BetragArt><MerkmalBeitragArt>1</MerkmalBeitragArt><MerkmalBeiTrag>3</MerkmalBeiTrag>` +
  `<Waehrung>EUR</Waehrung><Betrag>${betrag}</Betrag></Beitragsdaten>`;

const belege = ({ idnr, jahr }: BelegAbrufRequest) => [
  {
    id: `lstb-${jahr}`,
    belegart: "VaSt_LStB",
    xml:
      `<VaSt_LStB><ArbGName>Beispielwerk GmbH</ArbGName><Allgemein><IdNr>${idnr}</IdNr></Allgemein>` +
      "<Besteuerungsmerkmal><ELStAM><Steuerklasse><Klasse>1</Klasse></Steuerklasse></ELStAM></Besteuerungsmerkmal>" +
      "<Besteuerungsgrund><BruttoArbLohn>48600.75</BruttoArbLohn><LSteuer>7214.00</LSteuer>" +
      "<ArbgAnteilRenVers>4519.87</ArbgAnteilRenVers><ArbnAnteilRenVers>4519.87</ArbnAnteilRenVers>" +
      "<ArbnAnteilKrankVers>4155.36</ArbnAnteilKrankVers><ArbnAnteilPflegVers>1166.42</ArbnAnteilPflegVers>" +
      "<ArbnAnteilArblVers>631.81</ArbnAnteilArblVers><LeistungenProgVorbeh>812.50</LeistungenProgVorbeh></Besteuerungsgrund></VaSt_LStB>",
  },
  {
    id: `side-${jahr}`,
    belegart: "VaSt_LStB",
    xml:
      `<VaSt_LStB><ArbGName>Hafenkontor Services GmbH</ArbGName><Allgemein><IdNr>${idnr}</IdNr></Allgemein>` +
      "<Besteuerungsmerkmal><ELStAM><Steuerklasse><Klasse>6</Klasse></Steuerklasse></ELStAM></Besteuerungsmerkmal>" +
      "<Besteuerungsgrund><BruttoArbLohn>6240.00</BruttoArbLohn><LSteuer>690.00</LSteuer>" +
      "<ArbgAnteilRenVers>580.32</ArbgAnteilRenVers><ArbnAnteilRenVers>580.32</ArbnAnteilRenVers>" +
      "<ArbnAnteilKrankVers>530.40</ArbnAnteilKrankVers><ArbnAnteilPflegVers>149.76</ArbnAnteilPflegVers>" +
      "<ArbnAnteilArblVers>81.12</ArbnAnteilArblVers></Besteuerungsgrund></VaSt_LStB>",
  },
  {
    id: `krv-${jahr}`,
    belegart: "VaSt_KRV",
    xml:
      `<VaSt_KRV><BetroffenerFall><BetroffenePerson><NatPerson><IdNr>${idnr}</IdNr></NatPerson>` +
      `<WeiterePerson><NatPerson><IdNr>${idnr}</IdNr></NatPerson></WeiterePerson></BetroffenePerson></BetroffenerFall>` +
      `<Vertragsdaten>${beitrag("02", "312.40")}${beitrag("05", "68.20")}</Vertragsdaten></VaSt_KRV>`,
  },
  {
    id: `lersl-${jahr}`,
    belegart: "VaSt_LErsL",
    xml: `<VaSt_LErsL><LeistungsEmpfaenger><IdNr>${idnr}</IdNr></LeistungsEmpfaenger><Leistung><Betrag>1500.00</Betrag></Leistung></VaSt_LErsL>`,
  },
  {
    id: `vl-${jahr}`,
    belegart: "VaSt_VWL",
    xml: `<VaSt_VWL><Meldejahr>${jahr}</Meldejahr><BetroffenePerson><IdNr>${idnr}</IdNr></BetroffenePerson></VaSt_VWL>`,
  },
  { id: `rbm-${jahr}`, belegart: "VaSt_RBM", xml: "<VaSt_RBM/>" },
  { id: `pers-${jahr}`, belegart: "VaSt_Pers1", xml: "<VaSt_Pers1/>" },
];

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
          ...(valid && preview ? { pdfBase64: mockPdfBase64(body.data.datenartVersion) } : {}),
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
        if (!isSealedFixture(body.data)) return invalidCertificate();
        // WHY: ERIC_TRANSFER_COM_ERROR, the connection broke and nobody knows whether ELSTER has the declaration
        if (body.data.xml.includes("<E0100403>Mockabbruch</E0100403>")) {
          return Response.json({
            code: 610101200,
            codeName: "ERIC_TRANSFER_COM_ERROR",
            valid: false,
            fehler: [],
            hinweise: [],
          } satisfies SubmissionReport);
        }
        const ticket = body.data.xml.includes("<Testmerker>") ? "ettest" : "etsende";
        return Response.json({
          code: 0,
          codeName: "ERIC_OK",
          valid: true,
          fehler: [],
          hinweise: [],
          telenummer: "T-4711",
          transferticket: `${ticket}${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`,
          pdfBase64: mockPdfBase64(body.data.datenartVersion, ticket),
        } satisfies SubmissionReport);
      },
    },
    "/belege/freischalten": {
      POST: async (request) => {
        const body = BelegFreischaltungRequestSchema.safeParse(await request.json().catch(() => null));
        if (!body.success) return invalidRequest();
        if (!isSealedFixture(body.data)) return invalidCertificate();
        freigeschaltet.add(body.data.pfxEncBase64);
        return Response.json({ status: "ok" } satisfies BelegFreischaltungResponse);
      },
    },
    "/belege/abrufen": {
      POST: async (request) => {
        const body = BelegAbrufRequestSchema.safeParse(await request.json().catch(() => null));
        if (!body.success) return invalidRequest();
        if (!isSealedFixture(body.data)) return invalidCertificate();
        return Response.json(
          (freigeschaltet.has(body.data.pfxEncBase64)
            ? { status: "ok", belege: belege(body.data) }
            : { status: "fehler", code: 610101292, returncodes: ["080070316"] }) satisfies BelegAbrufResponse,
        );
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
