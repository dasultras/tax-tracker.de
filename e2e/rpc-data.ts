export function rpcData(body: string): string {
  const prefix = "data: ";
  const data = body.split("\n").find((line) => line.startsWith(prefix));
  return data?.slice(prefix.length) ?? body;
}
