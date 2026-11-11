import { parseEnv } from "@tax-tracker/shared/env";
import { app } from "./app";

const env = parseEnv(process.env);

app.listen({ hostname: env.HOST, port: env.API_PORT });
console.log(`API listening on ${app.server?.url}`);
