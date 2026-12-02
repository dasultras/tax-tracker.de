# Entscheidungen

## Entwicklungs- und CI-Workflow

Im Kontext kleiner PRs für den Tax-Tracker, angesichts des öffentlichen MCP-Vertrags und sensibler Steuerdaten, haben wir uns für PR-Beschreibungen und ADRs in Y-Form, einen MCP-Katalog-Snapshot, einen PR-Titel-Check, einen Docker-Smoke-Test und ausgewählte E2E-Medien aus Fixtures als native GitHub-Anhänge über `gh pr comment --attach` entschieden und gegen die sofortige Einführung von LLM-Agent-Evals und einen Orphan Branch für Medien, um Änderungen schnell und anhand reproduzierbarer Nachweise prüfen zu können. Wir nehmen den Pflegeaufwand für Snapshot und E2E-Medien in Kauf, weil beide Änderungen am Tool-Katalog und an UI-Flows im Review sichtbar machen. Das Ruleset erlaubt nur Squash-Merges mit linearer History, der PR-Titel wird zum Commit-Betreff. Es verlangt einen aktuellen Branch und die Checks `verify`, `docker` und `e2e`.
