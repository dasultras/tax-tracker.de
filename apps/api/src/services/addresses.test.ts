import { afterEach, mock, spyOn, describe, expect, test } from "bun:test";
import {
  calculateDistances,
  routingAddress,
  setAddressFetcher,
  parseOpenPlz,
  parseOpenPlzQuery,
  parsePhoton,
  splitHouseNumber,
} from "./addresses";

const feature = (properties: Record<string, string>) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [6.73, 51.56] },
  properties,
});

describe("splitHouseNumber", () => {
  test.each([
    ["14", { hausnr: "14" }],
    ["14a", { hausnr: "14", hausnr_zusatz: "a" }],
    [" 14 A ", { hausnr: "14", hausnr_zusatz: "A" }],
    ["12-14", { hausnr: "12", hausnr_zusatz: "-14" }],
    ["12/1", { hausnr: "12", hausnr_zusatz: "/1" }],
    ["12345", {}],
    ["3 Hinterhaus", {}],
    ["A3", {}],
  ])("%p", (input, expected) => {
    expect(splitHouseNumber(input)).toEqual(expected);
  });
});

describe("parseOpenPlzQuery", () => {
  test.each([
    ["Gartenweg 14a 46535", { searchTerm: "Gartenweg 46535", houseNumber: "14a" }],
    ["Gartenweg 14 Dinslaken", { searchTerm: "Gartenweg Dinslaken", houseNumber: "14" }],
    ["Gartenweg 14 a, 46535 Dinslaken", { searchTerm: "Gartenweg 46535 Dinslaken", houseNumber: "14a" }],
    ["Hauptstraße 12-14 Dinslaken", { searchTerm: "Hauptstr. Dinslaken", houseNumber: "12-14" }],
    ["Straße des 17. Juni 5 Berlin", { searchTerm: "Str. des 17. Juni Berlin", houseNumber: "5" }],
    ["Straße des 17 Juni 5 Berlin", { searchTerm: "Str. des 17 Juni Berlin", houseNumber: "5" }],
    ["Straße 101 12 Berlin", { searchTerm: "Str. 101 Berlin", houseNumber: "12" }],
    ["14 Gartenweg 46535 Dinslaken", { searchTerm: "Gartenweg 46535 Dinslaken", houseNumber: "14" }],
    ["Bahnhofstrasse 46535", { searchTerm: "Bahnhofstr. 46535" }],
    ["Alexanderplatz Berlin", { searchTerm: "Alexanderplatz Berlin" }],
    ["46535 Dinslaken", { searchTerm: "46535 Dinslaken" }],
  ])("%p", (input, expected) => {
    expect(parseOpenPlzQuery(input)).toEqual(expected);
  });
});

describe("parseOpenPlz", () => {
  const gartenweg = {
    name: "Gartenweg",
    postalCode: "46535",
    locality: "Dinslaken",
    municipality: { key: "05170008", name: "Dinslaken, Stadt", type: "Stadt" },
  };

  test("attaches the typed house number and skips incomplete streets", () => {
    expect(parseOpenPlz([gartenweg, gartenweg, { name: "Markt", locality: "Dinslaken" }, null], "14a")).toEqual([
      { strasse: "Gartenweg", hausnr: "14", hausnr_zusatz: "a", plz: "46535", ort: "Dinslaken" },
    ]);
    expect(parseOpenPlz([gartenweg])).toEqual([{ strasse: "Gartenweg", plz: "46535", ort: "Dinslaken" }]);
  });

  test("rejects a response that is not a street list", () => {
    expect(parseOpenPlz({ title: "Not Found", status: 404 })).toBeNull();
  });
});

describe("parsePhoton", () => {
  test("maps German and foreign addresses and skips results without street or city", () => {
    const dinslaken = feature({
      type: "house",
      street: "Hauptstraße",
      housenumber: "14a",
      postcode: "46535",
      city: "Dinslaken",
      country: "Deutschland",
      countrycode: "DE",
    });
    expect(
      parsePhoton({
        type: "FeatureCollection",
        features: [
          dinslaken,
          dinslaken,
          feature({
            type: "street",
            name: "Kapellenweg",
            postcode: "6291 AB",
            city: "Vaals",
            country: "Niederlande",
            countrycode: "NL",
          }),
          feature({ type: "city", name: "Dinslaken", city: "Dinslaken", countrycode: "DE" }),
          feature({ type: "house", street: "Marktplatz", housenumber: "1", countrycode: "DE" }),
          null,
        ],
      }),
    ).toEqual([
      { strasse: "Hauptstraße", hausnr: "14", hausnr_zusatz: "a", plz: "46535", ort: "Dinslaken" },
      { strasse: "Kapellenweg", plz_ausland: "6291 AB", ort: "Vaals", staat: "Niederlande" },
    ]);
  });

  test("rejects a response that is not a feature collection", () => {
    expect(parsePhoton({ message: "rate limited" })).toBeNull();
    expect(parsePhoton(null)).toBeNull();
  });
});

function point(req: Request) {
  const q = new URL(req.url).searchParams.get("q")!;
  const [street, housenumber] = q.split(",")[0]!.split(" ");
  return {
    properties: { street, housenumber, postcode: "46535", city: "Dinslaken", countrycode: "DE" },
    geometry: { type: "Point", coordinates: street === "hauptstraße" ? [6.73, 51.56] : [6.74, 51.57] },
  };
}

describe("routing", () => {
  afterEach(() => {
    setAddressFetcher(fetch);
    mock.restore();
  });
  const home = routingAddress({
    strasse: "Hauptstraße",
    hausnr: "12",
    hausnr_zusatz: "A",
    plz: "46535",
    ort: "Dinslaken",
  })!;
  const work = routingAddress({ strasse: "Werkweg 8", plz: "46535", ort: "Dinslaken" })!;
  const jobs = new Map([["route", [home, work] as const]]);

  test("matches OpenPLZ abbreviations and house suffixes to the same German routing address", () => {
    const residence = {
      id: "old",
      von: "2022-01-01",
      bis: "2023-02-28",
      strasse: "Hauptstraße",
      hausnr: "12",
      hausnr_zusatz: "A",
      plz: "46535",
      ort: "Dinslaken",
    };
    expect(routingAddress(residence)).toEqual(home);
    expect(routingAddress({ strasse: "Hauptstr. 12 A", plz: "46535", ort: "Dinslaken" })).toEqual(home);
    expect(routingAddress({ strasse: "HAUPTSTRASSE 12a", plz: "46535", ort: "Dinslaken" })).toEqual(home);
    expect(routingAddress({ strasse: "Hauptstraße 12b", plz: "46535", ort: "Dinslaken" })).not.toEqual(home);
    expect(routingAddress({ strasse: "Hauptstraße", ort: "Dinslaken" })).toBeUndefined();
  });

  test("rejects a foreign match without a country or postcode", async () => {
    const abroad = routingAddress({ strasse: "Werkweg 8", ort: "Dinslaken", staat: "Belgien" })!;
    const methods: string[] = [];
    setAddressFetcher(async (req) => {
      methods.push(req.method);
      const first = point(req);
      return Response.json({
        features: [
          {
            ...first,
            properties: {
              street: first.properties.street,
              housenumber: first.properties.housenumber,
              city: "Dinslaken",
            },
          },
        ],
      });
    });
    await calculateDistances(new Map([["abroad", [abroad, abroad]]]));
    expect(methods).toEqual(["GET"]);
  });

  test.each([
    [12.99, 12],
    [0.61, 0],
    [-1, undefined],
    [1e20, undefined],
  ] as const)("validates and floors %p km", async (length, km) => {
    const calls: Request[] = [];
    setAddressFetcher(async (req) => {
      calls.push(req);
      return Response.json(req.method === "GET" ? { features: [point(req)] } : { trip: { summary: { length } } });
    });
    expect((await calculateDistances(jobs)).get("route")).toBe(km);
    expect(calls).toHaveLength(3);
    for (const req of calls) {
      expect(req.redirect).toBe("error");
      expect(req.headers.get("user-agent")).toBe("tax-tracker");
    }
    expect(new URL(calls[0]!.url).searchParams.get("q")).toBe("hauptstraße 12a, 46535 dinslaken, deutschland");
    expect(calls[2]!.headers.get("x-client-id")).toBe("tax-tracker");
    expect(await calls[2]!.json()).toEqual({
      locations: [
        { lat: 51.56, lon: 6.73 },
        { lat: 51.57, lon: 6.74 },
      ],
      costing: "auto",
      costing_options: { auto: { shortest: true } },
      units: "kilometers",
    });
  });
  test.each([
    { postcode: "46537" },
    { street: "Falsch" },
    { housenumber: "12b" },
    { city: "Bonn" },
    { countrycode: "US" },
  ])("rejects mismatched properties %p", async (properties) => {
    const methods: string[] = [];
    setAddressFetcher(async (req) => {
      methods.push(req.method);
      const first = point(req);
      return Response.json({ features: [{ ...first, properties: { ...first.properties, ...properties } }] });
    });
    expect((await calculateDistances(jobs)).size).toBe(0);
    expect(methods).toEqual(["GET", "GET"]);
  });
  test.each([{ coordinates: ["6", 51] }, { coordinates: [6, 91] }, { coordinates: [181, 51] }, { type: "LineString" }])(
    "rejects invalid geometry %p",
    async (geometry) => {
      const methods: string[] = [];
      setAddressFetcher(async (req) => {
        methods.push(req.method);
        const first = point(req);
        return Response.json({ features: [{ ...first, geometry: { ...first.geometry, ...geometry } }] });
      });
      await calculateDistances(jobs);
      expect(methods).toEqual(["GET", "GET"]);
    },
  );
  const many = new Map(
    Array.from({ length: 10 }, (_, i) => [String(i), [home, { ...work, number: String(i) }] as const]),
  );
  test("caps a save at eight unique jobs and four simultaneous geocodes", async () => {
    let peak = 0,
      active = 0,
      count = 0;
    setAddressFetcher(async () => {
      count++;
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      return Response.json({ features: [] });
    });
    await calculateDistances(many);
    expect(count).toBe(9);
    expect(peak).toBeLessThanOrEqual(4);
  });

  test("keeps a successful pair when another response is malformed", async () => {
    setAddressFetcher(async (req) => {
      if (req.method === "POST") return Response.json({ trip: { summary: { length: 12 } } });
      if (point(req).properties.housenumber === "1") return new Response("{");
      return Response.json({ features: [point(req)] });
    });
    expect(await calculateDistances(new Map([...many].slice(0, 2)))).toEqual(new Map([["0", 12]]));
  });

  test("stops queued geocodes on 429", async () => {
    let count = 0;
    setAddressFetcher(async () => {
      count++;
      return new Response(null, { status: 429 });
    });
    expect((await calculateDistances(many)).size).toBe(0);
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThanOrEqual(4);
  });

  test("stops routing on 429 without logging provider data", async () => {
    const log = spyOn(console, "log").mockImplementation(() => {});
    let posts = 0;
    setAddressFetcher(async (req) => {
      if (req.method === "GET") return Response.json({ features: [point(req)] });
      posts++;
      return new Response(await req.text(), { status: 429 });
    });
    expect((await calculateDistances(many)).size).toBe(0);
    expect(posts).toBeGreaterThan(0);
    expect(posts).toBeLessThanOrEqual(2);
    setAddressFetcher(async (req) => {
      throw new Error(req.url);
    });
    await calculateDistances(jobs);
    for (const [line, ...args] of log.mock.calls) {
      const entry = JSON.parse(line);
      delete entry.time;
      expect(JSON.stringify([entry, ...args])).not.toMatch(/hauptstra|werkweg|6\.73|51\.56|https|locations|46535/i);
    }
  });

  test("rotates failed routes so later valid routes are not starved across saves", async () => {
    const nine = new Map([...many].slice(0, 9));
    setAddressFetcher(async (req) => {
      if (req.method === "POST") return Response.json({ trip: { summary: { length: 12.4 } } });
      const p = point(req);
      if (p.properties.street === "werkweg" && p.properties.housenumber !== "8") return Response.json({ features: [] });
      return Response.json({ features: [p] });
    });
    expect(await calculateDistances(nine)).toEqual(new Map());
    expect(await calculateDistances(nine)).toEqual(new Map([["8", 12]]));
  });

  test("bounds a stalled provider body", async () => {
    setAddressFetcher(async () => new Response(new ReadableStream()));
    expect((await calculateDistances(jobs)).size).toBe(0);
  }, 2000);
  test("aborts stalled geocoding", async () => {
    let aborted = 0;
    setAddressFetcher(
      (req) =>
        new Promise((_, reject) =>
          req.signal.addEventListener("abort", () => {
            aborted++;
            reject(req.signal.reason);
          }),
        ),
    );
    expect((await calculateDistances(jobs)).size).toBe(0);
    expect(aborted).toBe(2);
  }, 2000);

  test("shares geocodes and limits public starts across saves", async () => {
    const intervalMs = 1000;
    // WHY: a previous route can reserve the next interval and exhaust the three-second budget
    let now = Math.ceil(performance.now()) + intervalMs;
    spyOn(performance, "now").mockImplementation(() => now);
    const sleep = Bun.sleep;
    spyOn(Bun, "sleep").mockImplementation(async (ms) => {
      await sleep(ms);
      now += Number(ms);
    });
    const starts: number[] = [];
    let active = 0,
      peak = 0,
      routes = 0,
      gets = 0;
    setAddressFetcher(async (req) => {
      if (req.method === "GET") {
        gets++;
        peak = Math.max(peak, ++active);
        await Promise.resolve();
        active--;
        return Response.json({ features: [point(req)] });
      }
      starts.push(now);
      routes++;
      await Promise.resolve();
      const length = routes === 1 ? 10 : 20;
      routes--;
      return Response.json({ trip: { summary: { length } } });
    });
    const [first, second] = await Promise.all([
      calculateDistances(new Map([...many].slice(0, 2))),
      calculateDistances(jobs),
    ]);
    expect([...first.values(), ...second.values()]).toEqual([10, 10, 10]);
    expect(gets).toBe(5);
    expect(peak).toBeLessThanOrEqual(5);
    expect(starts[1]! - starts[0]!).toBeGreaterThanOrEqual(intervalMs);
    expect(starts[2]! - starts[1]!).toBeGreaterThanOrEqual(intervalMs);
  });
});
