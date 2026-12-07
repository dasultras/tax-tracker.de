# AGENTS.md

- Always remove legacy code.
- Early dev, breaking changes allowed
- Bun monorepo: `apps/api` (Elysia HTTP API + Streamable HTTP MCP under `/mcp`, shared backend services), `apps/web` (Next.js 16, React 19, Tailwind CSS v4, shadcn/ui, Eden Treaty `@elysia/eden` typed against `@tax-tracker/api`'s `App`), `apps/eric` (isolated Elysia process for blocking native ERiC FFI calls), `packages/shared` (Zod contracts, env validation, Drizzle + SQLite), `packages/eric` (`bun:ffi` wrapper around ERiC 44.3.6.0).
- Keep changes small. Reuse existing code; add no dependencies without approval.
- Use English for code, comments, `AGENTS.md`, and README. Use German for prose docs, PR bodies, and chat.
- Never read or edit `.env*` (except `.env.example`), dependencies, build output or generated files. Let Bun update `bun.lock`.
- Respect data classes from `docs/Datenmodell.md`: never expose Class A (certificates, PIN) or raw Class B (tax profile, IDs, IBAN, ERiC error texts containing profile values) to MCP, and never keep `eric.log` permanently.
- Capture screenshots and videos only from E2E or dev fixtures. Never capture from a checkout with real data. In E2E specs, call `capturePrMedia(page, "kebab-case-name")` from `e2e/pr-media.ts`, run `CAPTURE_PR_MEDIA=1 bun run test:e2e`, and attach `test-results/*/pr-media-*.png` plus the sibling `video.webm` with `gh pr create|edit --attach <file>` (gh ≥ 2.99).

- `bun run dev` starts Dev-OIDC (`9090`) via Docker, then web (`3000`), API + MCP (`3001`) and ERiC service (`3002`)
- `bun run dev:apps` starts only the apps
- Schema changes: `bun run db:generate` & `bun run db:migrate`
- Iterate with `bun test <path>`. Run `bun run check` and `bun run test` before pushing. `bun run test:native` requires the separately supplied ERiC SDK (`bun run eric:extract`)
- CI runs `verify` (check, test, build), `docker` (application build stages and Compose), `e2e` (Playwright), and `pr-title` (PR title check). The release workflow tests all three container entrypoints and native ERiC before publishing. The ruleset requires `verify`, `docker`, and `e2e`; allows only squash merges, and keeps history linear; the PR title becomes the commit subject.
- The MCP tool catalog in `apps/api/src/__snapshots__/mcp.test.ts.snap` is a public contract. Removing or narrowing a tool or field is a breaking change (`!`).
- Keep each PR to one logical change, excluding lockfiles, snapshots, and migrations. Keep unfinished work unreachable through navigation and MCP tool registration.
- Use Conventional Commits for commits and PR titles. Follow `.github/pull_request_template.md` for the PR body.
- Record architecture decisions, and only those, as MADRs in `docs/decisions/` (see its README).
