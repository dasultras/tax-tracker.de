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
- Mindestens ein Anmeldedienst: Google, Apple oder ein OpenID-Connect-Provider wie Pocket ID, Authentik, Keycloak oder
  Zitadel

## 1. Repository klonen

```sh
git clone https://github.com/dasultras/tax-tracker.de.git
cd tax-tracker.de
```

Web, API und ERiC starten aus demselben [Release-Image](Elster/ERiC.md#gemeinsames-release-image).
Die ERiC-Bibliotheken und ihre Lizenz sind enthalten.

## 2. Anmeldung einrichten

Lege bei mindestens einem Anbieter einen Client an. Die Anmeldeseite zeigt jeden Anbieter, dessen `*_CLIENT_ID` in `.env`
steht. Fehlt dazu ein Pflichtwert, startet die API nicht.

| Anbieter                                                                | Redirect URI                                      | Variablen                                                               |
| ----------------------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------- |
| [Google](https://console.cloud.google.com/apis/credentials)             | `https://<deine-domain>/api/auth/callback/google` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                              |
| [Apple](https://developer.apple.com/account/resources/identifiers/list) | `https://<deine-domain>/api/auth/callback/apple`  | `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` |
| OpenID Connect                                                          | `https://<deine-domain>/api/auth/callback/oidc`   | `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_ISSUER`                   |

- **Apple** setzt das Apple Developer Program und eine öffentliche HTTPS-Domain voraus. `APPLE_CLIENT_ID` ist die Services
  ID, `APPLE_PRIVATE_KEY` der Inhalt der `.p8`-Datei in einer Zeile. Wer „E-Mail-Adresse verbergen“ wählt, meldet sich mit
  einer Apple-Relay-Adresse an und braucht diese in der Allowlist.
- **OpenID Connect** braucht einen Confidential Client mit den Scopes `openid profile email`. Der Provider muss
  `email_verified: true` liefern. Sonst braucht es ein eigenes `mapProfileToUser` in `apps/api/src/auth.ts`.

Meldet sich jemand über verschiedene Anbieter mit derselben bestätigten E-Mail-Adresse an, landet er im selben Konto.

**Passkeys** richten Nutzer nach der ersten Anmeldung im Kontomenü selbst ein. Dafür braucht es
`AUTH_ACCESS_MODE=allowlist` und HTTPS. Passkeys gelten nur für die Domain in `BETTER_AUTH_URL`; nach einem Domainwechsel
müssen sie neu eingerichtet werden.

## 3. `.env` erzeugen

```sh
bun run init-env
```

Das Skript erzeugt alle Secrets und Schlüssel, fragt nach den freigeschalteten Adressen (`AUTH_ALLOWED_EMAILS`,
kommagetrennt) und schreibt `.env` mit Modus `600`. Ohne Terminal liest es die Adressen aus der Umgebung.
Danach in `.env` setzen:

| Variable                        | Wert                                                                                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WEB_ORIGIN`, `BETTER_AUTH_URL` | `https://<deine-domain>`                                                                                                                                |
| Variablen deiner Anbieter       | Werte aus [Schritt 2](#2-anmeldung-einrichten)                                                                                                          |
| `AUTH_ACCESS_MODE`              | `allowlist` beibehalten; `oidc` nur, wenn dein OIDC-Provider den Client selbst auf die richtigen Nutzer beschränkt. Mit Google oder Apple nicht erlaubt |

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
