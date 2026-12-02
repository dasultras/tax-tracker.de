# Self-Hosting

Compose veröffentlicht nur den Port von `web`. Leite den HTTPS-Verkehr für die Domain an diesen Port weiter.
`web` leitet `/api`, `/mcp` und `/.well-known` intern an die API. Den Aufbau zeigt das
[Architekturdiagramm](../README.md#architecture).

## Voraussetzungen

- Docker mit Compose v2
- x86_64 Prozessor. ERiC gibt es nur für x86_64, auf ARM-Hosts läuft `eric` nur per Emulation.
- Bun ≥ 1.4.2 auf dem Host, nur für `init-env` und `eric:extract`
- Eine Domain mit TLS
- Ein OpenID-Connect-Provider, zum Beispiel Pocket ID, Authentik, Keycloak oder Zitadel
- Zugang zum ELSTER-Entwicklerbereich für das ERiC-SDK

## 1. Repository und ERiC-SDK

```sh
git clone https://github.com/dasultras/tax-tracker.de.git
cd tax-tracker.de
```

Entpacke das Linux-x86_64-SDK wie in der [ERiC-Anleitung](../packages/eric/README.md#setup) beschrieben.
Compose bindet das in [`ERIC_HOST_DIR`](#konfiguration) konfigurierte Verzeichnis schreibgeschützt in `eric` ein.
Ohne SDK starten alle Dienste, aber Finanzamtsuche, Validierung und PDF-Vorschau schlagen fehl.

## 2. OIDC-Client anlegen

Lege beim Identity Provider einen Confidential Client an:

- Redirect URI: `https://<deine-domain>/api/auth/callback/oidc`
- Scopes: `openid profile email`
- Der Provider muss `email_verified: true` liefern. Sonst braucht es ein eigenes `mapProfileToUser` in
  `apps/api/src/auth.ts`.

## 3. `.env` erzeugen

```sh
bun run init-env
```

Das Skript erzeugt alle Secrets und Schlüssel, fragt nach `OIDC_CLIENT_SECRET` und den freigeschalteten Adressen
(`AUTH_ALLOWED_EMAILS`, kommagetrennt) und schreibt `.env` mit Modus `600`. Ohne Terminal liest es beide Werte aus der
Umgebung.
Danach in `.env` setzen:

| Variable                        | Wert                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `WEB_ORIGIN`, `BETTER_AUTH_URL` | `https://<deine-domain>`                                                                                     |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID` | Werte deines Providers; das Template enthält Dev-Werte                                                       |
| `AUTH_ACCESS_MODE`              | `allowlist` beibehalten; `oidc` nur, wenn der Provider den Client selbst auf die richtigen Nutzer beschränkt |

## 4. Starten

```sh
docker compose up -d
```

`docker compose ps` zeigt `web`, `api` und `eric` als `healthy`.

## 5. Claude oder ChatGPT verbinden

Richte den Custom Connector nach der [MCP-Anleitung](KI%20Interface.md#verbinden-und-autorisierung) ein.

## Homepage und Rechtstexte

Standardmäßig leitet `/` auf die Web-App `/app` um. `PUBLIC_HOMEPAGE=true` zeigt stattdessen die Projekt-Homepage.
Für eine öffentliche Instanz aktivieren die `LEGAL_*`-Variablen `/impressum` und `/datenschutz`. Die Texte gehen von
einer Privatperson aus, die die Instanz nicht kommerziell und nur für freigeschaltete Konten betreibt und Belege auf
demselben Server speichert. Bei anderen Konstellationen musst du sie anpassen.

## Portainer

Lege einen Stack mit dem Inhalt von `compose.yml` an und lade die mit `bun run init-env` erzeugte `.env` über **Load
variables from .env file** hoch. Compose liest die Werte aus `stack.env`. `ERIC_HOST_DIR` muss auf das ERiC-SDK als
absoluten Pfad auf dem Host zeigen.

## Update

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

Die API validiert ihre Konfiguration mit [`packages/shared/src/env.ts`](../packages/shared/src/env.ts).

| Variable                                                                       | Default                                          | Zweck                                                                                |
| ------------------------------------------------------------------------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `WEB_ORIGIN`                                                                   | `http://localhost:3000`                          | Öffentliche Web-Origin für MCP und Better Auth                                       |
| `BETTER_AUTH_URL`                                                              | `WEB_ORIGIN`                                     | Öffentliche Basis-URL für Anmeldung und MCP-OAuth; `https://` außer bei `localhost`  |
| `BETTER_AUTH_SECRET`                                                           | Dev-Secret                                       | Session-Signatur, mindestens 32 Zeichen; in Produktion Pflicht                       |
| `PORT`                                                                         | `3000`                                           | Host-Port von `web`                                                                  |
| `PUBLIC_HOMEPAGE`                                                              | `false`                                          | Siehe [Homepage und Rechtstexte](#homepage-und-rechtstexte)                          |
| `OIDC_ISSUER`                                                                  | `http://127.0.0.1:9090/dev-oidc`                 | OpenID-Connect-Issuer                                                                |
| `OIDC_DISCOVERY_URL`                                                           | `<OIDC_ISSUER>/.well-known/openid-configuration` | Discovery-Dokument                                                                   |
| `OIDC_CLIENT_ID`                                                               | `tax-tracker-dev`                                | OAuth-Client-ID                                                                      |
| `OIDC_CLIENT_SECRET`                                                           | –                                                | OAuth-Client-Secret                                                                  |
| `AUTH_ACCESS_MODE`                                                             | `allowlist`                                      | `oidc` überlässt die Zugriffskontrolle dem Identity Provider                         |
| `AUTH_ALLOWED_EMAILS`                                                          | leer                                             | Kommagetrennte, verifizierte Adressen für Anmeldung und MCP; leer sperrt alle        |
| `MCP_ALLOW_DCR`                                                                | `false`                                          | Siehe [MCP-Client-Registrierung](KI%20Interface.md#verbinden-und-autorisierung)      |
| `DATA_KEY`                                                                     | –                                                | 32-Byte-Schlüssel (Hex oder Base64) für Profile und Belege (AES-256-GCM)             |
| `CERT_KEY`                                                                     | –                                                | 32-Byte-Schlüssel, reserviert für ELSTER-Zertifikate                                 |
| `DOCUMENT_STORAGE`                                                             | `filesystem`                                     | `filesystem` speichert Belege im Daten-Volume, `s3` in einem S3-kompatiblen Speicher |
| `S3_ENDPOINT`                                                                  | AWS S3                                           | Endpoint bei `s3`, z. B. MinIO, Garage oder Cloudflare R2                            |
| `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`                        | –                                                | Pflicht bei `s3`                                                                     |
| `S3_REGION`                                                                    | –                                                | Region des S3-Anbieters                                                              |
| `ERIC_HOST_DIR`                                                                | `./vendor/eric/ERiC-44.3.6.0/Linux-x86_64`       | Host-Verzeichnis des ERiC-SDK                                                        |
| `LEGAL_NAME`, `LEGAL_STREET`, `LEGAL_POSTAL_CODE`, `LEGAL_CITY`, `LEGAL_EMAIL` | –                                                | Pflichtangaben für Impressum und Datenschutz                                         |
| `LEGAL_COUNTRY`                                                                | `Deutschland`                                    | Land im Impressum                                                                    |
| `LEGAL_PHONE`                                                                  | –                                                | Telefon im internationalen Format, z. B. `+49 251 1234567`                           |
| `LEGAL_HOSTER`                                                                 | –                                                | Hoster in der Datenschutzerklärung                                                   |
| `LEGAL_CLOUDFLARE`                                                             | `false`                                          | `true`, wenn Cloudflare im Spiel ist                                                 |
| `LEGAL_OIDC_PROVIDER`                                                          | –                                                | Identity Provider in der Datenschutzerklärung                                        |

Compose setzt `HOST`, `API_PORT`, `ERIC_PORT`, `API_URL`, `ERIC_URL`, `DATABASE_PATH` und `DOCUMENTS_PATH`
selbst. Die
`LEGAL_*`-Werte liest `web` zur Laufzeit; nach einer Änderung reicht `docker compose up -d`. Native ERiC-Variablen
stehen in [packages/eric](../packages/eric/README.md#environment-variables).
