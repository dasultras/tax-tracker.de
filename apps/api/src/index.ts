import { migrateDatabase } from "@tax-tracker/shared/db";
import { parseEnv } from "@tax-tracker/shared/env";
import { app } from "./app";
import { database, setAuthAccessMode } from "./db";

const env = parseEnv(process.env);

migrateDatabase(database);
setAuthAccessMode(env.AUTH_ACCESS_MODE);
app.listen({ hostname: env.HOST, port: env.API_PORT });
console.log(`API listening on ${app.server?.url}`);
