# AGENTS.md

- Always remove legacy code.
- Bun monorepo: `apps/api` (Elysia HTTP API + Streamable HTTP MCP under `/mcp`, shared backend services), `apps/web` (Next.js 16, React 19, Tailwind CSS v4, shadcn/ui, Eden Treaty `@elysia/eden` typed against `@tax-tracker/api`'s `App`), `apps/eric` (isolated Elysia process for blocking native ERiC FFI calls), `packages/shared` (Zod contracts, env validation, Drizzle + SQLite), `packages/eric` (`bun:ffi` wrapper around ERiC 44.3.6.0).
- Keep changes small. Reuse existing code; add no dependencies without approval.
- Code, comments, `AGENTS.md` and README in English; prose docs and chat in German.
- Never read or edit `.env*`, dependencies, build output, generated files, `vendor/eric/` or gitignored ERiC SDK files under `docs/Elster/`. Let Bun update `bun.lock`.
- Respect data classes from `docs/Datenmodell.md`: never expose Class A (certificates, PIN) or raw Class B (tax profile, IDs, IBAN, ERiC error texts containing profile values) to MCP, and never keep `eric.log` permanently.
- `bun run dev` starts Dev-OIDC (`9090`) and Garage (`3900`) via Docker, then web (`3000`), API + MCP (`3001`) and ERiC service (`3002`); `bun run dev:apps` starts only the apps. Schema changes: `bun run db:generate` and `bun run db:migrate`.
- Run `bun run check`, `bun run test` and `bun run build` before finishing. `bun run test:native` requires the separately supplied ERiC SDK (`bun run eric:extract`).
- CI runs `check`, `test` and `build` on pushes to `main` and PRs. Use Conventional Commits.
