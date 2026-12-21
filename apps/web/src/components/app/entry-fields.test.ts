import { EntrySchema } from "@tax-tracker/shared/contracts/entry";
import { expect, test } from "bun:test";
import { kindGroups } from "./entry-fields";

test("each entry kind belongs to exactly one group", () => {
  const kinds = EntrySchema.options.map(({ shape }) => shape.kind.value);
  expect(Object.values(kindGroups).flat().toSorted()).toEqual(kinds.toSorted());
});
