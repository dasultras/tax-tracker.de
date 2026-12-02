import { resolve } from "node:path";

const repoRoot = resolve(import.meta.dir, "..");

const oidcHost = process.env.DEV_OIDC_HOST || "127.0.0.1";
const oidcPort = process.env.DEV_OIDC_PORT || "9090";
const env: Record<string, string | undefined> = {
  ...process.env,
  DEV_OIDC_HOST: oidcHost,
  DEV_OIDC_PORT: oidcPort,
  OIDC_ISSUER: process.env.OIDC_ISSUER || `http://${oidcHost}:${oidcPort}/dev-oidc`,
  AUTH_ALLOWED_EMAILS: process.env.AUTH_ALLOWED_EMAILS || "alice@tax-tracker.local",
  DATA_KEY: process.env.DATA_KEY || "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  PUBLIC_HOMEPAGE: process.env.PUBLIC_HOMEPAGE || "true",
};

const compose = ["docker", "compose", "-f", "compose.dev.yml"];
const runCompose = (...args: string[]) =>
  Bun.spawnSync([...compose, ...args], { cwd: repoRoot, env, stdin: "inherit", stdout: "inherit", stderr: "inherit" })
    .exitCode;

let dev: Bun.Subprocess | undefined;
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.on(signal, () => {
    stopping = true;
    dev?.kill(signal);
  });
}

let exitCode = runCompose("up", "-d", "--wait", "oidc");
if (exitCode === 0 && !stopping) {
  dev = Bun.spawn([process.execPath, "run", "dev:apps"], {
    cwd: repoRoot,
    env,
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  });
  exitCode = await dev.exited;
}
runCompose("down");
process.exit(exitCode);
