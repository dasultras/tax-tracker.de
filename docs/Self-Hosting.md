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
Compose bindet das in [`ERIC_HOST_DIR`](../.env.example) konfigurierte Verzeichnis schreibgeschützt in `eric` ein.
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
demselben Server speichert. Bei anderen Konstellationen musst du sie anpassen. `web` liest die `LEGAL_*`-Werte zur
Laufzeit; nach einer Änderung reicht `docker compose up -d`.

## Portainer

Lege einen Stack mit dem Inhalt von `compose.yml` an und lade die mit `bun run init-env` erzeugte `.env` über **Load
variables from .env file** hoch. Compose liest die Werte aus `stack.env`. `ERIC_HOST_DIR` muss auf das ERiC-SDK als
absoluten Pfad auf dem Host zeigen.

## Privates ERiC-Image

Das private Paket aus dem [ERiC-Workflow](Elster/ERiC.md#privates-eric-image) ist für den Eigenbetrieb und die CI
vorgesehen. Die ERiC-Lizenz erlaubt die Weitergabe als Bestandteil eines eigenen, einheitlichen Softwareprodukts
unter den [Lizenzbedingungen für die Weitergabe](Elster/ERiC.md#lizenz-und-weitergabe).

Statt des `ERIC_HOST_DIR`-Mounts in `compose.override.yml` (Compose ≥ 2.24):

```yaml
services:
  eric:
    image: ghcr.io/dasultras/tax-tracker-eric:<version>@sha256:<digest>
    volumes: !reset []
```

`docker login ghcr.io` braucht ein Token mit `read:packages`.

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

Alle Variablen mit Zweck und Default stehen kommentiert in [`.env.example`](../.env.example); `bun run init-env`
übernimmt die Kommentare in deine `.env`. Die API prüft die Werte beim Start mit
[`packages/shared/src/env.ts`](../packages/shared/src/env.ts).
