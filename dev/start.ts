import { resolve } from "node:path";

const repoRoot = resolve(import.meta.dir, "..");

function parseEnvFile(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const sep = line.indexOf("=");
    if (sep > 0) result[line.slice(0, sep).trim()] = line.slice(sep + 1).trim();
  }
  return result;
}

const credentials = parseEnvFile(await Bun.file(resolve(import.meta.dir, "garage/credentials")).text());
const oidcPort = process.env.DEV_OIDC_PORT || "9090";
const garagePort = process.env.DEV_GARAGE_PORT || "3900";
const env: Record<string, string | undefined> = {
  ...process.env,
  ...credentials,
  DEV_OIDC_PORT: oidcPort,
  DEV_GARAGE_PORT: garagePort,
  OIDC_ISSUER: process.env.OIDC_ISSUER || `http://127.0.0.1:${oidcPort}/dev-oidc`,
  AUTH_ALLOWED_EMAILS: process.env.AUTH_ALLOWED_EMAILS || "alice@tax-tracker.local",
  DATA_KEY: process.env.DATA_KEY || "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  S3_ENDPOINT: process.env.S3_ENDPOINT || `http://127.0.0.1:${garagePort}`,
  PUBLIC_HOMEPAGE: process.env.PUBLIC_HOMEPAGE || "true",
};

for (const args of [
  ["docker", "compose", "-f", "compose.dev.yml", "up", "-d", "--wait", "oidc", "garage"],
  ["docker", "compose", "-f", "compose.dev.yml", "up", "--no-deps", "--exit-code-from", "garage-init", "garage-init"],
]) {
  const step = Bun.spawnSync(args, { cwd: repoRoot, env, stdin: "inherit", stdout: "inherit", stderr: "inherit" });
  if (step.exitCode !== 0) process.exit(step.exitCode);
}

const dev = Bun.spawn([process.execPath, "run", "dev:apps"], {
  cwd: repoRoot,
  env,
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => dev.kill(signal));
}
process.exit(await dev.exited);
