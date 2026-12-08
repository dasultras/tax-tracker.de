import { describe, expect, test } from "bun:test";
import { parseOpenPlz, parseOpenPlzQuery, parsePhoton, splitHouseNumber } from "./addresses";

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

describe("parseOpenPlzQuery", () => {
  test.each([
    ["Dingekamp 20a 46325", { searchTerm: "Dingekamp 46325", houseNumber: "20a" }],
    ["Dingekamp 20 Borken", { searchTerm: "Dingekamp Borken", houseNumber: "20" }],
    ["Dingekamp 20 a, 46325 Borken", { searchTerm: "Dingekamp 46325 Borken", houseNumber: "20a" }],
    ["Hauptstraße 12-14 Dinslaken", { searchTerm: "Hauptstr. Dinslaken", houseNumber: "12-14" }],
    ["Straße des 17. Juni 5 Berlin", { searchTerm: "Str. des 17. Juni Berlin", houseNumber: "5" }],
    ["Straße des 17 Juni 5 Berlin", { searchTerm: "Str. des 17 Juni Berlin", houseNumber: "5" }],
    ["Straße 101 12 Berlin", { searchTerm: "Str. 101 Berlin", houseNumber: "12" }],
    ["20 Dingekamp 46325 Borken", { searchTerm: "Dingekamp 46325 Borken", houseNumber: "20" }],
    ["Bahnhofstrasse 46535", { searchTerm: "Bahnhofstr. 46535" }],
    ["Alexanderplatz Berlin", { searchTerm: "Alexanderplatz Berlin" }],
    ["46325 Borken", { searchTerm: "46325 Borken" }],
  ])("%p", (input, expected) => {
    expect(parseOpenPlzQuery(input)).toEqual(expected);
  });
});

describe("parseOpenPlz", () => {
  const dingekamp = {
    name: "Dingekamp",
    postalCode: "46325",
    locality: "Borken",
    municipality: { key: "05554012", name: "Borken, Stadt", type: "Stadt" },
  };

  test("attaches the typed house number and skips incomplete streets", () => {
    expect(parseOpenPlz([dingekamp, dingekamp, { name: "Markt", locality: "Borken" }, null], "20a")).toEqual([
      { strasse: "Dingekamp", hausnr: "20", hausnr_zusatz: "a", plz: "46325", ort: "Borken" },
    ]);
    expect(parseOpenPlz([dingekamp])).toEqual([{ strasse: "Dingekamp", plz: "46325", ort: "Borken" }]);
  });

  test("rejects a response that is not a street list", () => {
    expect(parseOpenPlz({ title: "Not Found", status: 404 })).toBeNull();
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
