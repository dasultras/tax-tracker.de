import { expect, test } from "bun:test";
import { resolveMatches, type Answer } from "./elster-matches";

const first = { id: "1" };
const second = { id: "2" };
const a = { id: "a", status: "unklar", vorhanden: [first, second] } as const;
const b = { id: "b", status: "unklar", vorhanden: [first] } as const;

test("asks about the next candidate until all have been rejected", () => {
  const answers = new Map<string, Answer>();
  answers.set(a.id, { rejected: [first.id] });
  expect(resolveMatches([a], answers)[0]).toMatchObject({ status: "unklar", own: second });
  answers.set(a.id, { rejected: [first.id, second.id] });
  expect(resolveMatches([a], answers)[0]).toMatchObject({ status: "neu", own: undefined });
  answers.delete(a.id);
  expect(resolveMatches([a], answers)[0]).toMatchObject({ status: "unklar", own: first });
});

test("reserves confirmed entries even for earlier questions and releases them on edit", () => {
  const answers = new Map([[b.id, { confirmed: first.id, rejected: [] }]]);
  expect(resolveMatches([a, b], answers)).toMatchObject([
    { status: "unklar", own: second },
    { status: "abweichend", own: first },
  ]);
  expect(resolveMatches([b, { ...b, id: "c" }], answers)).toMatchObject([
    { own: first },
    { status: "neu", own: undefined },
  ]);
  answers.clear();
  expect(resolveMatches([b], answers)[0]).toMatchObject({ status: "unklar", own: first });
});

test("keeps an answered question in its place", () => {
  const changed = { id: "changed", status: "abweichend", vorhanden: [second] } as const;
  const order = (answers: Map<string, Answer>) =>
    resolveMatches([changed, b], answers).map(({ proposal }) => proposal.id);
  expect(order(new Map())).toEqual(["b", "changed"]);
  expect(order(new Map([[b.id, { confirmed: first.id, rejected: [] }]]))).toEqual(["b", "changed"]);
  expect(order(new Map([[b.id, { rejected: [first.id] }]]))).toEqual(["b", "changed"]);
});
