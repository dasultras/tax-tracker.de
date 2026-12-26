# Self-Hosting

Compose veröffentlicht nur den Port von `web`. Leite den HTTPS-Verkehr für die Domain an diesen Port weiter.
`web` leitet `/api`, `/mcp` und `/.well-known` intern an die API. Den Aufbau zeigt das
[Architekturdiagramm](../README.md#architecture).

## Voraussetzungen

- Docker mit Compose v2
- x86_64-Prozessor oder Docker mit amd64-Emulation auf einem ARM-Host
- Ein veröffentlichtes Release-Image mit ERiC unter `ghcr.io/dasultras/tax-tracker.de:latest`
- Bun ≥ 1.5.0 auf dem Host für `init-env`
- Eine Domain mit TLS
- Mindestens ein Anmeldedienst für die erste Anmeldung, zum Beispiel Google, GitHub oder ein eigener OIDC-Provider

## 1. Repository klonen

```sh
git clone https://github.com/dasultras/tax-tracker.de.git
cd tax-tracker.de
```

Web, API und ERiC starten aus demselben [Release-Image](Elster/ERiC.md#gemeinsames-release-image).
Die ERiC-Bibliotheken und ihre Lizenz sind enthalten.

## 2. Anmeldung einrichten

Lege bei jedem gewünschten Anbieter einen Client an. Die Redirect URI lautet
`https://<deine-domain>/api/auth/callback/<provider>`. Setze für `<provider>` die ID in Kleinbuchstaben ein.

Für die meisten [Anbieter von Better Auth](https://better-auth.com/docs/concepts/oauth) reichen zwei Variablen in `.env`.
Der Name vor `_CLIENT_ID` und `_CLIENT_SECRET` ist die ID in Großbuchstaben.

| Anbieter                                                       | Pfad der Redirect URI        | Variablen                                    |
| -------------------------------------------------------------- | ---------------------------- | -------------------------------------------- |
| [Google](https://better-auth.com/docs/authentication/google)   | `/api/auth/callback/google`  | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`   |
| [GitHub](https://better-auth.com/docs/authentication/github)   | `/api/auth/callback/github`  | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`   |
| [Discord](https://better-auth.com/docs/authentication/discord) | `/api/auth/callback/discord` | `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` |

- [Apple](https://developer.apple.com/documentation/signinwithapple/configuring-your-environment-for-sign-in-with-apple)
  setzt eine App im App Store mit „Mit Apple anmelden“ und eine öffentliche HTTPS-Domain voraus. Verwende für `apple`
  die Services ID als `APPLE_CLIENT_ID`, dazu `APPLE_TEAM_ID`, `APPLE_KEY_ID` und den Inhalt der `.p8`-Datei in einer Zeile
  als `APPLE_PRIVATE_KEY`. Die API erzeugt daraus das Client Secret. Wer die E-Mail-Adresse verbirgt, braucht die
  [Relay-Adresse](https://support.apple.com/de-de/105078) in der Allowlist.
- [Amazon Cognito](https://better-auth.com/docs/authentication/cognito) braucht für `cognito` zusätzlich
  `COGNITO_DOMAIN` (ohne `https://`), `COGNITO_REGION` und `COGNITO_USERPOOL_ID`.
- Für [Microsoft Entra ID](https://github.com/better-auth/better-auth/blob/v1.7.31/packages/core/src/social-providers/microsoft-entra-id.ts#L320-L338)
  muss das ID Token die E-Mail-Adresse bestätigen. Der Adapter prüft `email_verified`. Fehlt dieser Claim, muss
  die Adresse in `verified_primary_email` oder `verified_secondary_email` stehen.
- Verwende für [PayPal](https://better-auth.com/docs/authentication/paypal) einen Live-Client.
- Für eigenes [OpenID Connect](https://better-auth.com/docs/plugins/generic-oauth) ist die ID `oidc`. Setze
  `OIDC_CLIENT_ID` und entweder `OIDC_ISSUER` oder `OIDC_DISCOVERY_URL`. Bei einem Confidential Client kommt
  `OIDC_CLIENT_SECRET` dazu. Gib die Scopes `openid profile email` frei. Verwende für den
  [Issuer](https://openid.net/specs/openid-connect-discovery-1_0.html#ProviderConfig) eine URL ohne Query und Fragment.
  Die API hängt `/.well-known/openid-configuration` an. Eine explizite `OIDC_DISCOVERY_URL` hat Vorrang.

Die API prüft beim Start die lokalen Einstellungen. Fehlt ein Pflichtwert oder kann der Anbieter keine bestätigte
E-Mail-Adresse liefern, überspringt die API ihn und protokolliert den Grund in `docker compose logs api`.
Das betrifft zum Beispiel [Facebook](https://github.com/better-auth/better-auth/blob/v1.7.31/packages/core/src/social-providers/facebook.ts#L228-L259)
und [GitLab](https://github.com/better-auth/better-auth/blob/v1.7.31/packages/core/src/social-providers/gitlab.ts#L131-L151).
Bei beiden fehlt im Standardprofil die Bestätigung, die der Adapter erwartet. Ob ein aktivierter Anbieter deine
Zugangsdaten akzeptiert und die E-Mail-Adresse des Kontos bestätigt, zeigt sich erst bei der Anmeldung.

Die OIDC-Discovery läuft im Hintergrund. Gleichzeitige Anmeldungen teilen sich eine Anfrage.
Die API wartet höchstens zehn Sekunden auf das Ergebnis. Mit „Erneut versuchen“ kannst du die Discovery
nach einem Fehler oder Timeout neu starten. Die anderen Anmeldearten bleiben verfügbar.

Meldet sich jemand über verschiedene Anbieter mit derselben bestätigten E-Mail-Adresse an, landet er im selben Konto.

**Passkeys** richtest du bei `AUTH_ACCESS_MODE=allowlist` nach der ersten Anmeldung im Kontomenü ein.
Einrichten und Anmelden erfordern [WebAuthn](https://developer.mozilla.org/en-US/docs/Web/API/PublicKeyCredential)
auf einer HTTPS-Domain oder auf `localhost`. Eine IP-Adresse reicht auch mit HTTPS nicht aus.
Die Domain in `BETTER_AUTH_URL` ist die [RP ID](https://www.w3.org/TR/webauthn-3/#relying-party-identifier).
Nach einem Wechsel der RP ID musst du die Passkeys neu einrichten. Vorhandene Passkeys kannst du auch
in einem Browser ohne WebAuthn auflisten und löschen.

## 3. `.env` erzeugen

```sh
bun run init-env
```

Das Skript erzeugt `BETTER_AUTH_SECRET` und `DATA_KEY`, fragt nach den freigeschalteten Adressen (`AUTH_ALLOWED_EMAILS`,
kommagetrennt) und schreibt `.env` mit Modus `600`. Ohne Terminal liest es die Adressen aus der Umgebung.
Danach in `.env` setzen:

| Variable                        | Wert                                                                                                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WEB_ORIGIN`, `BETTER_AUTH_URL` | `https://<deine-domain>`                                                                                                                                                                    |
| Variablen deiner Anbieter       | Werte aus [Schritt 2](#2-anmeldung-einrichten)                                                                                                                                              |
| `AUTH_ACCESS_MODE`              | Bei `allowlist` sind nur bestätigte Adressen aus `AUTH_ALLOWED_EMAILS` zugelassen. Bei `oidc` entscheidet allein der eigene OIDC-Provider. Alle anderen Anmeldearten sind dann deaktiviert. |

Wenn du `AUTH_ACCESS_MODE` änderst, beendet die API beim nächsten Start alle Web-Sitzungen und widerruft
die MCP-Freigaben. Das gilt auch einmalig beim Update von einer Version, die den Modus noch nicht gespeichert hat.
Alle müssen sich neu anmelden und ihren MCP-Clients erneut Zugriff geben. Konten, Passkeys und Steuerdaten bleiben erhalten.

## 4. Starten

Wenn dein GHCR-Paket nur mit Anmeldung erreichbar ist, nutze `docker login ghcr.io` mit Leserechten für das Paket.

```sh
docker compose up -d
```

`docker compose ps` zeigt `web`, `api` und `eric` als `healthy`. Der Healthcheck für `eric` ruft dazu die
Liste der Finanzamts-Landesnummern über die nativen Bibliotheken ab.

## 5. Claude oder ChatGPT verbinden

Richte den Custom Connector nach der [MCP-Anleitung](KI%20Interface.md#verbinden-und-autorisierung) ein.
Für ältere Clients ist die öffentliche OAuth-Clientregistrierung (DCR) standardmäßig aktiv. Wer nur
vorab registrierte Clients oder Client ID Metadata Documents (CIMD) nutzt, kann sie mit
`MCP_ALLOW_DCR=false` abschalten. Bereits registrierte Clients bleiben erhalten.

## Homepage und Rechtstexte

Standardmäßig leitet `/` auf die Web-App `/app` um. `PUBLIC_HOMEPAGE=true` zeigt stattdessen die Projekt-Homepage.
Für eine öffentliche Instanz aktivieren die `LEGAL_*`-Variablen `/impressum` und `/datenschutz`. Die Texte gehen von
einer Privatperson aus, die die Instanz nicht kommerziell und nur für freigeschaltete Konten betreibt und Belege auf
demselben Server speichert. Bei anderen Konstellationen musst du sie anpassen. `web` liest die `LEGAL_*`-Werte zur
Laufzeit; nach einer Änderung reicht `docker compose up -d`.

## Portainer

Lege einen Stack mit dem Inhalt von `compose.yml` an und lade die mit `bun run init-env` erzeugte `.env` über **Load
variables from .env file** hoch. Compose liest die Werte aus `stack.env`.

## Update

Warte beim Umstieg auf das erste [Release-Image mit ERiC](Elster/ERiC.md#gemeinsames-release-image) unter `:latest`.
Entferne erst dann alte Compose-Overrides für ein eigenes ERiC-Image oder einen Mount nach `/opt/eric`.

```sh
git pull
docker compose pull
docker compose up -d
```

Die API wendet neue Migrationen beim Start an.

## Backup

```sh
docker compose stop
docker compose cp api:/app/data backup/
docker compose start
```

Sichere `.env` getrennt vom Server. Ohne `DATA_KEY` sind Profile und Belege nicht mehr lesbar.
Zum Wiederherstellen kopierst du das Verzeichnis bei gestopptem Stack mit `docker compose cp -a` zurück.

## Konfiguration

`bun run init-env` übernimmt die Kommentare aus [`.env.example`](../.env.example) in deine `.env`.
Docker Compose gibt die Werte aus `.env` an `web` und `api` weiter, auch die Zugangsdaten der Anbieter.
Nur `eric` erhält den `CERT_KEY`. Die API prüft beim Start die [Einstellungen](../packages/shared/src/env.ts)
und aktiviert die [Anmeldedienste](../apps/api/src/auth-providers.ts).
