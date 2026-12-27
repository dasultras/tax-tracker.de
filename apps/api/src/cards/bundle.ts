export async function buildCards(): Promise<string> {
  const { outputs } = await Bun.build({
    entrypoints: [import.meta.dir + "/app.ts"],
    target: "browser",
    format: "iife",
    minify: true,
    loader: { ".woff2": "dataurl" },
  });
  const script = await outputs.find((item) => item.type.startsWith("text/javascript"))!.text();
  const css = await outputs.find((item) => item.type.startsWith("text/css"))!.text();
  const source = script.replaceAll(/<\/script/gi, "<\\/script");
  const hash = Bun.CryptoHasher.hash("sha256", source, "base64");
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src __UPLOAD_ENDPOINT__; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'"><style>${css}</style></head><body><main aria-live="polite">Wird geladen …</main><script>${source}</script></body></html>`;
}
