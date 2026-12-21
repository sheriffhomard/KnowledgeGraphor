# Neo4j Community Edition — Backup, Restore & Security Guide

Neo4j Community Edition stores the **KnowledgeGraphor** knowledge graph (`kg_neo4j_data`). PostgreSQL remains the source of truth for operational records and documents, so Neo4j can also be rebuilt or reconciled at any time using the reconciliation CLI (`python -m app.graph.reconcile`).

## Security Baseline (Local / Debian Linux)

- Ports `7474` (HTTP Browser) and `7687` (Bolt) are bound to `127.0.0.1` only in `docker-compose.yml`. Never expose Bolt directly to the public internet; place behind a reverse proxy or VPN if remote access is required.
- Always change `NEO4J_PASSWORD` from the example value in `.env` before deploying.
- Usage telemetry is disabled (`NEO4J_dbms_usage__report_enabled=false`).
- All application Cypher queries are parameterized; dynamic labels and relationship types are strictly validated against the centralized allowlist before query execution.

## Creating an Offline Dump (Community Edition)

Neo4j Community Edition supports consistent offline dumps via `neo4j-admin database dump`.

```bash
# 1. Stop Neo4j briefly for a consistent snapshot
docker compose stop neo4j

# 2. Run neo4j-admin dump into the mounted /backups volume
docker compose run --rm \
  -v kg_neo4j_data:/data \
  -v kg_neo4j_backups:/backups \
  neo4j neo4j-admin database dump neo4j --to-path=/backups --overwrite-destination=true

# 3. Restart Neo4j
docker compose start neo4j
```

Copy the dump out of the Docker volume with a timestamp:

```bash
TIMESTAMP=$(date -u +%Y%m%dT%H%M%SZ)
docker run --rm -v kg_neo4j_backups:/backups -v "$PWD/backups":/host \
  alpine cp /backups/neo4j.dump "/host/neo4j-${TIMESTAMP}.dump"
```

## Restoring from a Dump

```bash
docker compose stop neo4j

docker run --rm -v kg_neo4j_backups:/backups -v "$PWD/backups":/host \
  alpine cp /host/neo4j-YYYYMMDDTHHMMSSZ.dump /backups/neo4j.dump

docker compose run --rm \
  -v kg_neo4j_data:/data \
  -v kg_neo4j_backups:/backups \
  neo4j neo4j-admin database load neo4j --from-path=/backups --overwrite-destination=true

docker compose start neo4j
```

## Post-Restore Verification & Reconciliation

1. Verify Bolt health and constraints:
   ```bash
   docker compose exec neo4j cypher-shell -u "$NEO4J_USER" -p "$NEO4J_PASSWORD" "SHOW CONSTRAINTS;"
   ```
2. Re-run versioned graph migrations (idempotent):
   ```bash
   docker compose exec backend python -m app.graph.migrations.runner
   ```
3. Reconcile PostgreSQL operational state into Neo4j to capture any changes made after the backup timestamp:
   ```bash
   docker compose exec backend python -m app.graph.reconcile
   ```

## Retention Recommendation

- Keep daily dumps for 14 days, weekly dumps for 8 weeks, and monthly dumps for 12 months.
- Store encrypted off-host copies of `neo4j-*.dump`, PostgreSQL `pg_dump` archives, and `kg_document_files` together so timestamps remain consistent.
