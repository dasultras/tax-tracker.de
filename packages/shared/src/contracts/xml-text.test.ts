import { expect, test } from "bun:test";
import { xmlText } from "./xml-text";

const titel = xmlText(10);

test.each(["Größe äÖü", "Preis 5 €", "Œuvre Šž Ÿ", "  getrimmt "])("accepts ISO-8859-15 text: %s", (value) => {
  expect(titel.parse(value)).toBe(value.trim());
});

test.each(["", "   ", "Laptop 💻", "zwei\nZeilen", "C\rR", "Tab\there", "\u0085", "¤ alt", "½", "abcdefghijk"])(
  "rejects %j",
  (value) => {
    expect(titel.safeParse(value).success).toBe(false);
  },
);
