import { expect, test } from "bun:test";
import { toCString } from "../src/cstring";

test.each(["", "München", "😀"])("encodes a null-terminated UTF-8 string: %s", (value) => {
  expect(toCString(value)).toEqual(Buffer.concat([Buffer.from(value, "utf8"), Buffer.from([0])]));
});

test.each(["\0", "valid\0", "valid\0garbage"])("rejects embedded null characters: %j", (value) => {
  expect(() => toCString(value)).toThrow(TypeError);
});
