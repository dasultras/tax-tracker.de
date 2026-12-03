# Entscheidungen

## Entwicklungs- und CI-Workflow

Im Kontext kleiner PRs für den Tax-Tracker, angesichts des öffentlichen MCP-Vertrags und sensibler Steuerdaten, haben wir uns für PR-Beschreibungen und ADRs in Y-Form, einen MCP-Katalog-Snapshot, einen PR-Titel-Check, einen Docker-Smoke-Test und ausgewählte E2E-Medien aus Fixtures als native GitHub-Anhänge entschieden und gegen die sofortige Einführung von LLM-Agent-Evals und einen Orphan Branch für Medien, um Änderungen schnell und anhand reproduzierbarer Nachweise prüfen zu können. Wir nehmen den Pflegeaufwand für Snapshot und E2E-Medien in Kauf, weil beide Änderungen am Tool-Katalog und an UI-Flows im Review sichtbar machen. Das Ruleset erlaubt nur Squash-Merges mit linearer History, der PR-Titel wird zum Commit-Betreff. Es verlangt einen aktuellen Branch und die Checks `verify`, `docker` und `e2e`.

## PR-Medien

Im Kontext von PR-Nachweisen mit Screenshots und Videos, angesichts dessen, dass der `GITHUB_TOKEN` keine GitHub-Anhänge hochladen darf, haben wir uns für einen lokalen Upload durch den Agent nach `CAPTURE_PR_MEDIA=1 bun run test:e2e` mit `gh pr create|edit --attach` entschieden und gegen einen Upload aus der CI mit User-Token als Actions-Secret und einen reinen Artifact-Link, um Medien ohne zusätzliches Secret inline im PR zu zeigen, und nehmen in Kauf, dass der Agent lokal einen freien E2E-Stack braucht, weil das E2E-Setup nur Fixture-Daten nutzt.
