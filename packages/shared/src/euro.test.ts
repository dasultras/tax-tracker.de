import { expect, test } from "bun:test";
import { parseEuro } from "./euro";

test.each([
  ["1.234,56", 123_456],
  ["1234,56", 123_456],
  ["12,5", 1_250],
  ["100", 10_000],
  ["-5,00", -500],
  ["-0,00", 0],
  ["0,01", 1],
  ["1.234", 123_400],
  ["1.234.567,89", 123_456_789],
  ["1234.56", 123_456],
  ["0.1", 10],
  [" 19,99 ", 1_999],
  ["0,29", 29],
  ["1,15", 115],
])("parses %j as %p cents", (input, cents) => {
  expect(parseEuro(input)).toBe(cents);
});

test.each([
  "",
  "abc",
  "1,234",
  "1.2345",
  "1.23.4",
  "1,234.56",
  "12,",
  ",5",
  "1 234",
  "NaN",
  "Infinity",
  "1e3",
  "+5",
  "--5",
  "9".repeat(20),
])("rejects %j", (input) => {
  expect(() => parseEuro(input)).toThrow();
});
