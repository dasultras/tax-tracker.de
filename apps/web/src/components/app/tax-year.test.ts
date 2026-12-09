import { expect, test } from "bun:test";
import { selectedTaxYear } from "./tax-year";

test("prefers a valid ?jahr= deep link over the remembered cookie", () => {
  expect(selectedTaxYear("2023", "2024")).toBe(2023);
});

test("falls back to the cookie when ?jahr= is missing or unsupported", () => {
  expect(selectedTaxYear(undefined, "2024")).toBe(2024);
  expect(selectedTaxYear("2019", "2024")).toBe(2024);
  expect(selectedTaxYear(["2022", "2023"], "2024")).toBe(2024);
});

test("defaults to 2025 without a supported query or cookie", () => {
  expect(selectedTaxYear(undefined, undefined)).toBe(2025);
  expect(selectedTaxYear("abc", "2030")).toBe(2025);
});
