import assert from "node:assert/strict";
import { join } from "node:path";
import { resolveLibDir } from "../src/ffi";
import { Eric, EricError } from "../src/index";

const DATENPAKET =
  "MIIC6AYJKoZIhvcNAQcDoIIC2TCCAtUCAQAxggHuMIIB6gIBADBSMEoxCzAJBgNVBAYTAkRFMQ8wDQYDVQQKEwZFbHN0ZXIxCzAJBgNVBAsTAkNBMR0wGwYDVQQDExRFbHN0ZXJJZE5yU29mdFRlc3RDQQIEPy/ZvjANBgkqhkiG9w0BAQEFAASCAYAxRUuLe/vobUfv6fLsOLZnOPy6V4SspPhCL6vKUVwjxRLxH+UlihkLdSp3y7EXJv4RlNfEWjb6HNAgrLt8RkoRSgfIxyQiki5cTr+lFdWKwSKp3qbvheXeJqTBcY1zuhYX/BFwdUdIsdH6QlMC3wWRh2JmMrBktcfxVddXXjtUQ0jTPkMRufNUrvrrSO3DYlFG9WUHlYdjJnJVU/Oz1ScFjGw2Nd7YCafaVqNH2QR8l4jeVryU8ddr/Lwj9d9NDUHf0W0dY09mSYHUgxCZq3teoeLkK3X52GZW2NTFT4F/iTYNW7IrKuX52H0m6uG3xlnaWEDMNS4+T2QrT+LxuUh+2lvvvycN94y8nmlgFuIBHgBL5MSApwkMiZkDH9tHPAXDp0+rICwy7E/r0jsZt3/wjTGgxTfMw4FRmh9X2AHRjnCFVj7n4ftdpqhl/67sOEwLH+B3BKGcOjyk5cqULM3UtyRdlUD19Tot++69+2q8YiIu4uhkfCyy1fzbDCI+ywQwgd0GCSqGSIb3DQEHATAdBglghkgBZQMEASoEEFz/xex5/+tDESk8iep/UcOAgbA7odu43lGC4o9sucjcmP34nd7I9hHNxHGApZEoJmrYjHwaSfv+A7fuGIACfLu3Qy7Vn/maF+xDASoDjDa7wxGRWaizNJfr4CkUATzVYomBbaSu7Dq/DKHjPGR1B3hhHyMVXZ8ShMIkUyPmgdpCVXpUGku/6nVCLdqW5NJOZcydW4hXeSJEYvss0I3TURG7xlHAKSEMb/LsFULg5AFYcui0skTv3tiVXdnQjvkfMLBSVQ==";
const BELEG =
  `<?xml version="1.0" encoding="ISO-8859-15"?><VaSt_LStB xmlns="http://finkonsens.de/elster/elstervast/vastlstb/v202501" version="202501">` +
  "<ArbGName>Müller € GmbH</ArbGName></VaSt_LStB>";

// UPSTREAM: DATENPAKET is encrypted for the public demo certificate of the SDK
const demo = join(resolveLibDir(), "..", "Beispiel", "ericdemo-python", "test-softidnr-pse.pfx");
const crypto = { pfx: new Uint8Array(await Bun.file(demo).arrayBuffer()), pin: "123456" };

using eric = new Eric();

assert.deepEqual(eric.dekodiereBelege([DATENPAKET, DATENPAKET], crypto), [BELEG, BELEG]);
console.log("Receipts -> decrypted as ISO-8859-15");

assert.throws(
  () => eric.dekodiereBelege(["bm8gQ01T"], crypto),
  (error: unknown) => {
    assert.ok(error instanceof EricError);
    assert.equal(error.fn, "EricDekodiereDaten");
    assert.equal(Math.floor(error.code / 1000), 610201, `${error.message} is not an ERIC_CRYPT code`);
    console.log(`Invalid package -> ${error.message}`);
    return true;
  },
);
