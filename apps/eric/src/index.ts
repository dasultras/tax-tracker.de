import { parseEnv } from "@tax-tracker/shared/env";
import { app } from "./app";

const env = parseEnv(process.env);

app.listen({ hostname: env.HOST, port: env.ERIC_PORT });
console.log(`ERiC service listening on ${app.server?.url}`);
