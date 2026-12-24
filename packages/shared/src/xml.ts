export type XmlNode = { name: string; attributes: Record<string, string>; children: XmlNode[]; text: string };

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);/g, (entity) => {
    const named = ENTITIES[entity];
    if (named !== undefined) return named;
    const codePoint = entity.startsWith("&#x")
      ? Number.parseInt(entity.slice(3, -1), 16)
      : Number.parseInt(entity.slice(2, -1), 10);
    if (
      codePoint === 9 ||
      codePoint === 10 ||
      codePoint === 13 ||
      (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
      (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
      (codePoint >= 0x10000 && codePoint <= 0x10ffff)
    )
      return String.fromCodePoint(codePoint);
    return entity;
  });
}

const TOKEN =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)(?:[\w.-]+:)?([\w.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/gy;
const ATTRIBUTE = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

const malformed = () => new Error("Malformed XML");

export function parseXml(xml: string): XmlNode {
  const document: XmlNode = { name: "", attributes: {}, children: [], text: "" };
  const open = [document];
  let consumed = 0;
  for (const [token, closing, name, attributes, selfClosing, text] of xml.matchAll(TOKEN)) {
    consumed += token.length;
    const parent = open.at(-1)!;
    if (text !== undefined) {
      parent.text += text;
    } else if (closing) {
      if (parent === document || parent.name !== name) throw malformed();
      open.pop();
      parent.text = decodeEntities(parent.text).trim();
    } else if (name !== undefined) {
      const node: XmlNode = { name, attributes: {}, children: [], text: "" };
      for (const [, key, double, single] of attributes!.matchAll(ATTRIBUTE))
        node.attributes[key!] = decodeEntities(double ?? single ?? "");
      parent.children.push(node);
      if (!selfClosing) open.push(node);
    }
  }
  const [root, ...others] = document.children;
  if (consumed !== xml.length || open.length > 1 || !root || others.length || document.text.trim()) throw malformed();
  return root;
}

export function findNodes(node: XmlNode, path: string): XmlNode[] {
  return path
    .split("/")
    .reduce((nodes, name) => nodes.flatMap(({ children }) => children.filter((child) => child.name === name)), [node]);
}

export function findText(node: XmlNode, path: string): string | undefined {
  return findNodes(node, path)[0]?.text || undefined;
}
