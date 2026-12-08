import { expect, test } from "bun:test";
import { formatGermanDate, parseGermanDate } from "./german-date";

test.each([
  ["12.04.1990", "1990-04-12"],
  ["12041990", "1990-04-12"],
  ["29.02.2024", "2024-02-29"],
  ["31.12.2025", "2025-12-31"],
])("parses %s", (input, iso) => {
  expect(parseGermanDate(input)).toBe(iso);
});

test.each([
  "31.02.2000",
  "29.02.2023",
  "00.01.2000",
  "12.13.2000",
  "1.4.1990",
  "12.04.90",
  "1990-04-12",
  " 12.04.1990",
  "",
])("rejects %p", (input) => {
  expect(parseGermanDate(input)).toBeUndefined();
});

test("formats only valid ISO dates", () => {
  expect(formatGermanDate("1990-04-12")).toBe("12.04.1990");
  expect(formatGermanDate("2024-02-29")).toBe("29.02.2024");
  expect(formatGermanDate("2000-02-31")).toBeUndefined();
  expect(formatGermanDate("2000")).toBeUndefined();
  expect(formatGermanDate("12.04.1990")).toBeUndefined();
});
