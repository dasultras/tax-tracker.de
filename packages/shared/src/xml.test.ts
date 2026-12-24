import { describe, expect, test } from "bun:test";
import { findNodes, findText, parseXml } from "./xml";

describe("parseXml", () => {
  test("keeps equally named elements apart by path", () => {
    const root = parseXml(
      "<Beleg><Person><IdNr>1</IdNr></Person><Weitere><Person><IdNr>2</IdNr></Person></Weitere></Beleg>",
    );
    expect(root.name).toBe("Beleg");
    expect(findText(root, "Person/IdNr")).toBe("1");
    expect(findText(root, "Weitere/Person/IdNr")).toBe("2");
    expect(findText(root, "Fehlt/IdNr")).toBeUndefined();
  });

  test("returns every repetition along a path", () => {
    const root = parseXml("<a><b><c>1</c><c>2</c></b><b><c>3</c></b></a>");
    expect(findNodes(root, "b/c").map(({ text }) => text)).toEqual(["1", "2", "3"]);
  });

  test("reads attributes, ignores namespaces, comments and the declaration", () => {
    const root = parseXml(
      `<?xml version="1.0"?>\n<!-- <x> --><v:a xmlns:v="urn:x"><v:Id id="7" art='A &amp; B'/>\n</v:a>`,
    );
    expect(findNodes(root, "Id")).toEqual([
      { name: "Id", attributes: { id: "7", art: "A & B" }, children: [], text: "" },
    ]);
  });

  test("decodes character references once", () => {
    expect(parseXml("<a>M&#252;ller &amp;amp; S&#xF6;hne &#0;</a>").text).toBe("Müller &amp; Söhne &#0;");
  });

  test.each(["", "text", "<a>", "<a></b>", "<a/><b/>", "<a><b></a></b>", "<!DOCTYPE a><a/>", "<a>1 < 2</a>"])(
    "rejects malformed input %p",
    (xml) => {
      expect(() => parseXml(xml)).toThrow("Malformed XML");
    },
  );
});
