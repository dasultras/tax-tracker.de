import { describe, expect, test } from "bun:test";
import { parsePhoton, splitHouseNumber } from "./addresses";

const feature = (properties: Record<string, string>) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [6.85, 51.84] },
  properties,
});

describe("splitHouseNumber", () => {
  test.each([
    ["20", { hausnr: "20" }],
    ["20a", { hausnr: "20", hausnr_zusatz: "a" }],
    [" 20 A ", { hausnr: "20", hausnr_zusatz: "A" }],
    ["12-14", { hausnr: "12", hausnr_zusatz: "-14" }],
    ["12/1", { hausnr: "12", hausnr_zusatz: "/1" }],
    ["12345", {}],
    ["3 Hinterhaus", {}],
    ["A3", {}],
  ])("%p", (input, expected) => {
    expect(splitHouseNumber(input)).toEqual(expected);
  });
});

describe("parsePhoton", () => {
  test("maps German and foreign addresses and skips results without street or city", () => {
    const borken = feature({
      type: "house",
      street: "Hauptstraße",
      housenumber: "20a",
      postcode: "46325",
      city: "Borken",
      country: "Deutschland",
      countrycode: "DE",
    });
    expect(
      parsePhoton({
        type: "FeatureCollection",
        features: [
          borken,
          borken,
          feature({
            type: "street",
            name: "Kapellenweg",
            postcode: "6291 AB",
            city: "Vaals",
            country: "Niederlande",
            countrycode: "NL",
          }),
          feature({ type: "city", name: "Borken", city: "Borken", countrycode: "DE" }),
          feature({ type: "house", street: "Marktplatz", housenumber: "1", countrycode: "DE" }),
          null,
        ],
      }),
    ).toEqual([
      { strasse: "Hauptstraße", hausnr: "20", hausnr_zusatz: "a", plz: "46325", ort: "Borken" },
      { strasse: "Kapellenweg", plz_ausland: "6291 AB", ort: "Vaals", staat: "Niederlande" },
    ]);
  });

  test("rejects a response that is not a feature collection", () => {
    expect(parsePhoton({ message: "rate limited" })).toBeNull();
    expect(parsePhoton(null)).toBeNull();
  });
});
