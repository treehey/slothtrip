# M4 execution log

## M4-A — contracts and engineering foundation

- Baseline: safely fast-forwarded this worktree to `dfa20d54ffe8e0ed67e27adb90ca0e653f373389` before implementation.
- Dependencies: Redux Toolkit 2.12.0, React Redux 9.3.0, React Aria Components 1.20.0, and current dnd-kit React family 0.5.0 are runtime dependencies. Their published peer ranges include React 19. Tailwind CSS 4.3.3 and `@tailwindcss/vite` 4.3.3 are Vite build tooling and are dev dependencies.
- dnd-kit decision: use only `@dnd-kit/react` (including its future `./sortable` export); do not mix legacy `@dnd-kit/core` / `@dnd-kit/sortable` APIs.
- Lockfile audit: pnpm 10 reserializes the pre-existing v9 lockfile YAML and adds Tailwind/Vite peer-resolution context (`jiti`/`lightningcss`). The semantic additions are limited to the six selected packages and their transitive graphs; the broad quote/style churn is tool serialization noise, not a dependency upgrade.
- Completed: schema-root runtime guards; typed Core editing commands; patch/inverse/affected-ID history coverage; reliability selectors; Studio intent/outcome/selection/runtime interfaces; repair boundary interfaces; Tailwind token layer and React Aria primitives.
- Deferred by design: runtime implementation, storage/bootstrap, import UI/repair engine, prompts, Plan/Map pages, drag interactions, export UI, providers, and M5.

## Verification

- `pnpm --filter @slothtrip/schema typecheck` — PASS
- `pnpm --filter @slothtrip/core typecheck` — PASS
- `pnpm --filter @slothtrip/importer typecheck` — PASS
- `pnpm --filter @slothtrip/studio typecheck` — PASS
