# Bookorner production instructions

In the original Bookorner workspace, start with the parent [AGENTS.md](../AGENTS.md) and [PROGRESS.md](../PROGRESS.md), then consult the relevant [roadmap](../ROADMAP.md) and [decisions](../DECISIONS.md). The [project context](BOOKORNER_CONTEXT.md) is available here for standalone checkouts. Follow sections 5 and 6 for engineering rules and folder layout.

- Work on the current authorized step. Follow the user's selected learning or implementation mode.
- Keep React in the UI layer. UI calls application services. Domain code depends only on the domain. Infrastructure implements ports and contains persistence and native calls. Keep SQL in `src/infrastructure/sqlite/` and wire dependencies in `src/infrastructure/composition.ts` when they are needed.
- Mirror source paths under `tests/` for unit tests. Run `npm test` and `npm run build` for frontend verification. Record manual checks separately.
- Keep Bookorner local and offline. Keep app data, backups and generated output out of version control. Follow the roadmap for Git milestones.
