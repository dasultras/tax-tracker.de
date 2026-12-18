import { expect, test } from "bun:test";
import { bundeslandAusBufa, bundeslandAusPlz, kirchensteuersatzPct } from "./bundesland";

test("maps only the 21 KONSENS prefixes and their church tax rates", () => {
  const states = {
    SL: [10],
    BE: [11],
    SH: [21],
    HH: [22],
    NI: [23],
    HB: [24],
    HE: [26],
    RP: [27],
    BW: [28],
    BB: [30],
    ST: [31],
    SN: [32],
    MV: [40],
    TH: [41],
    NW: [50, 51, 52, 53],
    BY: [90, 91, 92],
  };
  for (let prefix = 0; prefix < 100; prefix++) {
    const bufa = String(prefix).padStart(2, "0") + "01";
    const land = Object.entries(states).find(([, prefixes]) => prefixes.includes(prefix))?.[0];
    expect(land).toBe(bundeslandAusBufa(bufa));
    expect(kirchensteuersatzPct(bufa)).toBe(!land ? undefined : land === "BY" || land === "BW" ? 8 : 9);
  }
  for (const bufa of [undefined, "", "510", "91010", "28ab", " 5101"]) {
    expect(bundeslandAusBufa(bufa)).toBeUndefined();
    expect(kirchensteuersatzPct(bufa)).toBeUndefined();
  }
});

test("infers a state only for five digits and an unambiguous postcode prefix", () => {
  const states = {
    BW: [72, 73, 77, 79],
    BY: [80, 81, 82, 83, 84, 85, 91, 92, 93, 94, 95],
    BB: [16],
    HE: [61],
    MV: [18],
    NW: [32, 40, 41, 44, 45, 46, 52, 58],
    RP: [54, 67],
    SN: [2, 8, 9],
    ST: [39],
    SH: [24, 25],
    TH: [98, 99],
  };
  for (let prefix = 0; prefix < 100; prefix++) {
    const plz = String(prefix).padStart(2, "0") + "123";
    const land = Object.entries(states).find(([, prefixes]) => prefixes.includes(prefix))?.[0];
    expect(land).toBe(bundeslandAusPlz(plz));
  }
  for (const plz of [undefined, "", "4653", "465350", "46ABC", " 46535"]) expect(bundeslandAusPlz(plz)).toBeUndefined();
});
