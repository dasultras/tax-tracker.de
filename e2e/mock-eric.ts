const LANDNUMMERN = [{ landNr: "51", name: "Nordrhein-Westfalen (51)" }];
const FINANZAEMTER: Record<string, Array<{ bufaNr: string; name: string }>> = {
  "51": [{ bufaNr: "5101", name: "Finanzamt Dinslaken" }],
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

const CHECKS: Record<string, (value: string) => boolean> = {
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

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.ERIC_PORT ?? 3002),
  routes: {
    "/health": () => Response.json({ status: "ok", native: "not_initialized" }),
    "/finanzaemter": (request) => {
      const land = new URL(request.url).searchParams.get("land");
      if (land === null) return Response.json({ landnummern: LANDNUMMERN });
      const finanzaemter = FINANZAEMTER[land];
      return finanzaemter
        ? Response.json({ finanzaemter })
        : Response.json({ error: "Unknown Finanzamt land number" }, { status: 404 });
    },
    "/checks": {
      POST: async (request) => {
        const body: unknown = await request.json();
        if (typeof body !== "object" || body === null || !("kind" in body) || typeof body.kind !== "string") {
          return Response.json({ error: "Invalid request" }, { status: 422 });
        }
        if (body.kind === "steuernummer") {
          const { steuernummerBescheid, landesNr, bufaNr } = body as Record<string, unknown>;
          if (typeof steuernummerBescheid !== "string" || typeof landesNr !== "string" || typeof bufaNr !== "string") {
            return Response.json({ error: "Invalid request" }, { status: 422 });
          }
          const stnr13 = toStnr13(steuernummerBescheid, landesNr, bufaNr);
          return Response.json(stnr13 ? { ok: true, stnr13 } : { ok: false });
        }
        const check = CHECKS[body.kind];
        const value = "value" in body ? body.value : undefined;
        if (!check || typeof value !== "string") return Response.json({ error: "Invalid request" }, { status: 422 });
        return Response.json({ ok: check(value) });
      },
    },
  },
  fetch: () => Response.json({ error: "Not found" }, { status: 404 }),
});

console.log(`Mock ERiC service listening on ${server.url}`);
