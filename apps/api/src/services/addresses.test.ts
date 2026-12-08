import { describe, expect, test } from "bun:test";
import { parseOpenPlz, parseOpenPlzQuery, parsePhoton, splitHouseNumber } from "./addresses";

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
