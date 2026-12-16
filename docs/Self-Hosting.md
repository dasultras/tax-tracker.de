# Self-Hosting

Compose veröffentlicht nur den Port von `web`. Leite den HTTPS-Verkehr für die Domain an diesen Port weiter.
`web` leitet `/api`, `/mcp` und `/.well-known` intern an die API. Den Aufbau zeigt das
[Architekturdiagramm](../README.md#architecture).

## Voraussetzungen

- Docker mit Compose v2
- x86_64-Prozessor oder Docker mit amd64-Emulation auf einem ARM-Host
- Ein veröffentlichtes Release-Image mit ERiC unter `ghcr.io/dasultras/tax-tracker.de:latest`
- Bun ≥ 1.4.5 auf dem Host für `init-env`
- Eine Domain mit TLS
- Ein OpenID-Connect-Provider, zum Beispiel Pocket ID, Authentik, Keycloak oder Zitadel

## 1. Repository klonen

```sh
git clone https://github.com/dasultras/tax-tracker.de.git
cd tax-tracker.de
```

Web, API und ERiC starten aus demselben [Release-Image](Elster/ERiC.md#gemeinsames-release-image).
Die ERiC-Bibliotheken und ihre Lizenz sind enthalten.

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

Alle Variablen mit Zweck und Default stehen kommentiert in [`.env.example`](../.env.example); `bun run init-env`
übernimmt die Kommentare in deine `.env`. Die API prüft die Werte beim Start mit
[`packages/shared/src/env.ts`](../packages/shared/src/env.ts).
