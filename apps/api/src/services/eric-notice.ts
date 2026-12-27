import { ERIC_NOTICE_VERSION } from "@tax-tracker/shared/contracts/me";
import { ericNoticeAcknowledgements } from "@tax-tracker/shared/db/schema";
import { database } from "../db";
import { TaxYearError } from "./tax-years";

export function acknowledgeEricNotice(userId: string) {
  const acknowledgement = { version: ERIC_NOTICE_VERSION, acknowledgedAt: new Date() };
  database
    .insert(ericNoticeAcknowledgements)
    .values({ userId, ...acknowledgement })
    .onConflictDoUpdate({ target: ericNoticeAcknowledgements.userId, set: acknowledgement })
    .run();
}

export function hasAcknowledgedEricNotice(userId: string): boolean {
  return Boolean(
    database.query.ericNoticeAcknowledgements
      .findFirst({
        columns: { userId: true },
        where: (acknowledgement, { and, eq }) =>
          and(eq(acknowledgement.userId, userId), eq(acknowledgement.version, ERIC_NOTICE_VERSION)),
      })
      .sync(),
  );
}

export function requireEricNotice(userId: string) {
  if (!hasAcknowledgedEricNotice(userId)) {
    throw new TaxYearError(403, "Bestätige die ELSTER-Datenschutzhinweise in der Web-App unter Profil.", "notice");
  }
}
