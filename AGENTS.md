# AGENTS.md

Bun monorepo, early development: breaking changes allowed.

- `apps/api`: Elysia HTTP API and Streamable HTTP MCP under `/mcp`, shared backend services
- `apps/web`: Next.js 16, React 19, Tailwind CSS v4, shadcn/ui; Eden Treaty typed against `@tax-tracker/api`'s `App`
- `apps/eric`: isolated Elysia process for blocking native ERiC FFI calls
- `packages/shared`: Zod contracts, env validation, Drizzle + SQLite
- `packages/eric`: `bun:ffi` wrapper around ERiC

## Code

- Ship the smallest complete change. Reuse existing code and patterns.
- Delete the legacy and dead code you replace. No legacy compat shims.
- No abstractions, wrappers, options, or flexibility the task does not need.
- No drive-by refactors or reformatting. No new dependencies without approval.
- Comment only the non-obvious why, never what the code does.
- English for code, comments, `AGENTS.md`, and README. German for prose docs, PR bodies, and chat.

## Boundaries

- Never read or edit `.env*` (except `.env.example`), dependencies, build output, or generated files. Let Bun update `bun.lock`.
- Data classes per `docs/Datenmodell.md`: never expose Class A (certificates, PIN) or raw Class B (tax profile, IDs, IBAN, ERiC errors containing profile values) to MCP. Never keep `eric.log` permanently.
- The MCP tool catalog in `apps/api/src/__snapshots__/mcp.test.ts.snap` is a public contract. Removing or narrowing a tool or field is breaking (`!`).
- Start MCP descriptions with the task, card and next action.
- Give protected links to users. Never ask agents to open them or request private values.
- Point to a reachable tool or safe link whenever a task continues elsewhere.
- Keep guidance visible to the model. Keep Class A and raw Class B out of cards too.
- Separate validation from transmission. Only users submit. Never explain a false certificate status.
- Record architecture decisions, and only those, as MADRs in `docs/decisions/`.

## Commands

- `bun run dev`: Dev-OIDC (`9090`) via Docker, web (`3000`), API + MCP (`3001`), ERiC service (`3002`). `bun run dev:apps`: apps only.
- Schema changes: `bun run db:generate`, then `bun run db:migrate`.
- Iterate with `bun test <path>`. Run `bun run verify` (`bun check`, `bun lint`, and `bun fmt --check`) and `bun run test` before pushing.
- `bun run test:native` needs the separately supplied ERiC SDK (`bun run eric:extract`).

## PRs

- One PR per cohesive feature or fix. Merges are squash-only with linear history, so avoid stacked PRs; split only truly independent changes.
- Keep unfinished work unreachable through navigation and MCP tool registration.
- Conventional Commits for commits and PR titles; the PR title becomes the squash commit subject. Follow `.github/pull_request_template.md`.
- Required checks: `verify` (check, test, build), `docker`, `e2e`. `pr-title` lints the title.
- Capture PR media only from E2E or dev fixtures, never from a checkout with real data: call `capturePrMedia(page, "kebab-case-name")` from `e2e/pr-media.ts`, run `CAPTURE_PR_MEDIA=1 bun run test:e2e`, and attach `test-results/*/pr-media-*.png` plus the sibling `video.webm` with `gh pr create|edit --attach <file>`. Capturing uses full Chromium, because the headless shell cannot render PDFs: `bun x --no-install playwright install --with-deps chromium`.
