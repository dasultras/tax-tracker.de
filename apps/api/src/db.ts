import { createDatabase } from "@tax-tracker/shared/db";
import { databasePath } from "@tax-tracker/shared/db/paths";
import {
  authAccessMode,
  jwks,
  oauthAccessToken,
  oauthConsent,
  oauthRefreshToken,
  session,
  verification,
} from "@tax-tracker/shared/db/schema";
import type { Environment } from "@tax-tracker/shared/env";

export const database = createDatabase(databasePath);

export function setAuthAccessMode(mode: Environment["AUTH_ACCESS_MODE"]) {
  database.transaction((tx) => {
    if (tx.select().from(authAccessMode).get()?.mode === mode) return;
    tx.delete(session).run();
    tx.delete(verification).run();
    tx.delete(oauthConsent).run();
    tx.delete(oauthAccessToken).run();
    tx.delete(oauthRefreshToken).run();
    // WHY: Signed MCP access tokens remain valid without a database record.
    tx.delete(jwks).run();
    tx.delete(authAccessMode).run();
    tx.insert(authAccessMode).values({ mode }).run();
  });
}
