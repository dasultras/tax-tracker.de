import { closeEric } from "@tax-tracker/eric";
import { parseEnv } from "@tax-tracker/shared/env";
import { createApp } from "./app";
import { enqueue } from "./queue";

const env = parseEnv(process.env);
const app = createApp({ certKey: env.CERT_KEY });

app.listen({ hostname: env.HOST, port: env.ERIC_PORT });
console.log(`ERiC service listening on ${app.server?.url}`);

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  try {
    await app.stop(true);
  } finally {
    await enqueue(closeEric);
  }
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    // WHY: bun --watch keeps the process alive after a handled signal
    void shutdown().then(
      () => process.exit(),
      () => process.exit(1),
    );
  });
}
