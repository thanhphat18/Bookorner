# Bookorner production instructions

In the original Bookorner workspace, start with the parent [AGENTS.md](../AGENTS.md) and [PROGRESS.md](../PROGRESS.md), then consult the relevant [roadmap](../ROADMAP.md) and [decisions](../DECISIONS.md). The [project context](BOOKORNER_CONTEXT.md) is available here for standalone checkouts. Follow sections 5 and 6 for engineering rules and folder layout.

- Work on the current authorized step. Follow the user's selected learning or implementation mode.
- Keep React in the UI layer. UI calls application services. Domain code depends only on the domain. Infrastructure implements ports and contains persistence and native calls. Keep SQL in `src/infrastructure/sqlite/` and wire dependencies in `src/infrastructure/composition.ts` when they are needed.
- Mirror source paths under `tests/` for unit tests. Run `npm test` and `npm run build` for frontend verification. Record manual checks separately.
- Keep Bookorner local and offline. Keep app data, backups and generated output out of version control. Follow the roadmap for Git milestones.
- Register every SQLite migration through the guarded startup runner. Before a pending migration runs, create a consistent SQLite backup, verify integrity and foreign keys, and save the verified file under the app data `backups` directory. Abort the migration on any backup or verification error. Keep applied migration files immutable. Test on a disposable database and obtain explicit approval before running a migration against the user's existing database, including by launching a build with pending migrations.
