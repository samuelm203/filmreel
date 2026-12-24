# SQLite on a single instance

filmreel stores its data in a SQLite file on a persistent volume instead of in PostgreSQL. Only the Owner writes, so a separate database service would add cost and upkeep without a benefit we need today.

## Consequences

- The app must run as exactly one instance; scaling out means changing databases first.
- Backups are our responsibility and must cover the volume.
