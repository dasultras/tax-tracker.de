# Self-Hosting

Tax-Tracker läuft als Docker-Compose-Stack: `web` (Next.js), `api` (Elysia + MCP), `eric` (ELSTER-Anbindung) und
`garage` (S3 für Belege). Nach außen geht nur `web`. Der Dienst leitet `/api`, `/mcp` und `/.well-known` intern an die
API weiter.

```mermaid
flowchart LR
  user["Browser"] --> proxy["Reverse Proxy (TLS)"]
  llm["Claude / ChatGPT"] -->|"/mcp, OAuth"| proxy
  proxy --> web["web :3000"]
  web --> api["api :3001"]
  api --> eric["eric :3002"]
  api --> garage["garage :3900"]
  api --> db[("SQLite")]
  eric -.->|"ab M5"| elster["ELSTER"]
```

## Voraussetzungen

- Docker mit Compose v2
- x86_64 Prozessor. ERiC gibt es nur für x86_64, auf ARM-Hosts läuft `eric` nur per Emulation.
- Bun ≥ 1.4.2 auf dem Host, nur für `init-env` und `eric:extract`
- Eine Domain mit TLS, zum Beispiel über Caddy oder Cloudflare Tunnel
- Ein OpenID-Connect-Provider, zum Beispiel Pocket ID, Authentik, Keycloak oder Zitadel
- Zugang zum ELSTER-Entwicklerbereich für das ERiC-SDK

## 1. Repository und ERiC-SDK

```sh
git clone https://github.com/dasultras/tax-tracker.de.git
cd tax-tracker.de
```

Die ERiC-Lizenz erlaubt keine Weitergabe, deshalb steckt das SDK nicht im Image. Lade
`ERiC-44.3.6.0-Linux-x86_64.jar` aus dem ELSTER-Entwicklerbereich nach `docs/Elster/` und entpacke die nativen
Bibliotheken:

```sh
bun run eric:extract
```

Compose bindet `vendor/eric/ERiC-44.3.6.0/Linux-x86_64` read-only in `eric` ein (`ERIC_HOST_DIR` überschreibt den
Pfad). Ohne SDK starten alle Dienste, aber Finanzamtsuche, Validierung und PDF-Vorschau schlagen fehl.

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

> [!WARNING]
> Sichere `.env` getrennt vom Server. Ohne `DATA_KEY` sind Profile und Belege nicht mehr lesbar.

## 4. Starten

```sh
docker compose up -d
```

Beim ersten Start legt `garage-init` Layout, Zugangsschlüssel und Bucket an, danach wendet die API die
Datenbankmigrationen an. `docker compose ps` zeigt `web`, `api`, `eric` und `garage` als `healthy`.


## 5. Claude oder ChatGPT verbinden

Füge `https://<deine-domain>/mcp` als Custom Connector hinzu
([Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp),
[ChatGPT](https://developers.openai.com/plugins/build/auth)). Der Client meldet sich per OAuth an, du bestätigst die
Berechtigungen unter `/consent`. Details zu Scopes und Clients: [KI Interface](KI%20Interface.md#verbinden-und-autorisierung).

## Homepage und Rechtstexte

Standardmäßig leitet `/` auf die Web-App `/app` um. `PUBLIC_HOMEPAGE=true` zeigt stattdessen die Projekt-Homepage.
Für eine öffentliche Instanz aktivieren die `LEGAL_*`-Variablen `/impressum` und `/datenschutz`. Die Texte gehen von
einer Privatperson aus, die die Instanz nicht kommerziell und nur für freigeschaltete Konten betreibt. Bei anderen
Konstellationen musst du sie anpassen.

## Update

```sh
git pull
docker compose pull
docker compose up -d --build
```

`--build` baut nur `garage-init` neu. Die API wendet neue Migrationen beim Start an.

## Backup

```sh
docker compose stop
docker compose cp api:/app/data backup/
docker compose cp garage:/var/lib/garage backup/
docker compose start
```

Zusätzlich gehört `.env` ins Backup. Zum Wiederherstellen kopierst du die Verzeichnisse bei gestopptem Stack mit
`docker compose cp -a` zurück.

## Konfiguration

`packages/shared/src/env.ts` validiert alle Variablen beim Start.

| Variable                                                                       | Default                                          | Zweck                                                                               |
| ------------------------------------------------------------------------------ | ------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `WEB_ORIGIN`                                                                   | `http://localhost:3000`                          | Öffentliche Web-Origin für MCP und Better Auth                                      |
| `BETTER_AUTH_URL`                                                              | `WEB_ORIGIN`                                     | Öffentliche Basis-URL für Anmeldung und MCP-OAuth; `https://` außer bei `localhost` |
| `BETTER_AUTH_SECRET`                                                           | Dev-Secret                                       | Session-Signatur, mindestens 32 Zeichen; in Produktion Pflicht                      |
| `PORT`                                                                         | `3000`                                           | Host-Port von `web`                                                                 |
| `PUBLIC_HOMEPAGE`                                                              | `false`                                          | `true` zeigt die Projekt-Homepage unter `/`                                         |
| `OIDC_ISSUER`                                                                  | `http://127.0.0.1:9090/dev-oidc`                 | OpenID-Connect-Issuer                                                               |
| `OIDC_DISCOVERY_URL`                                                           | `<OIDC_ISSUER>/.well-known/openid-configuration` | Discovery-Dokument                                                                  |
| `OIDC_CLIENT_ID`                                                               | `tax-tracker-dev`                                | OAuth-Client-ID                                                                     |
| `OIDC_CLIENT_SECRET`                                                           | –                                                | OAuth-Client-Secret                                                                 |
| `AUTH_ACCESS_MODE`                                                             | `allowlist`                                      | `oidc` überlässt die Zugriffskontrolle dem Identity Provider                        |
| `AUTH_ALLOWED_EMAILS`                                                          | leer                                             | Kommagetrennte, verifizierte Adressen für Anmeldung und MCP; leer sperrt alle       |
| `MCP_ALLOW_DCR`                                                                | `false`                                          | Öffentliche Dynamic Client Registration für ältere MCP-Clients                      |
| `DATA_KEY`                                                                     | –                                                | 32-Byte-Schlüssel (Hex oder Base64) für Profile und Belege (AES-256-GCM)            |
| `CERT_KEY`                                                                     | –                                                | 32-Byte-Schlüssel, reserviert für ELSTER-Zertifikate                                |
| `GARAGE_RPC_SECRET`                                                            | –                                                | 32 Byte Hex für Garage                                                              |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`                                     | –                                                | Garage-Zugang: `GK` + 24 Hex-Ziffern, Secret 64 Hex-Ziffern                         |
| `S3_BUCKET`                                                                    | `tax-tracker`                                    | Bucket für verschlüsselte Belege                                                    |
| `S3_REGION`                                                                    | `garage`                                         | Garage-Region                                                                       |
| `ERIC_HOST_DIR`                                                                | `./vendor/eric/ERiC-44.3.6.0/Linux-x86_64`       | Host-Verzeichnis des ERiC-SDK                                                       |
| `LEGAL_NAME`, `LEGAL_STREET`, `LEGAL_POSTAL_CODE`, `LEGAL_CITY`, `LEGAL_EMAIL` | –                                                | Pflichtangaben für Impressum und Datenschutz                                        |
| `LEGAL_COUNTRY`                                                                | `Deutschland`                                    | Land im Impressum                                                                   |
| `LEGAL_PHONE`                                                                  | –                                                | Telefon im internationalen Format, z. B. `+49 251 1234567`                          |
| `LEGAL_HOSTER`                                                                 | –                                                | Hoster in der Datenschutzerklärung                                                  |
| `LEGAL_CLOUDFLARE`                                                             | `false`                                          | `true`, wenn Cloudflare im Spiel ist                                                |
| `LEGAL_OIDC_PROVIDER`                                                          | –                                                | Identity Provider in der Datenschutzerklärung                                       |

Compose setzt `HOST`, `API_PORT`, `ERIC_PORT`, `API_URL`, `ERIC_URL`, `DATABASE_PATH` und `S3_ENDPOINT` selbst. Die
`LEGAL_*`-Werte liest `web` zur Laufzeit; nach einer Änderung reicht `docker compose up -d`. Native ERiC-Variablen
stehen in [packages/eric](../packages/eric/README.md#umgebungsvariablen).
