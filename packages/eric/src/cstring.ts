export function toCString(value: string): Buffer {
  if (value.includes("\0")) throw new TypeError("C strings must not contain null characters");
  return Buffer.from(`${value}\0`, "utf8");
}
