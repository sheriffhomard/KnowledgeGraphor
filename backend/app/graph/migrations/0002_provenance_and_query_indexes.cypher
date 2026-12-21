// KnowledgeGraphor Neo4j Schema Migration 0002
// Composite operational & provenance query indexes

CREATE INDEX ix_document_format_status IF NOT EXISTS FOR (n:Document) ON (n.format, n.processingStatus);
CREATE INDEX ix_evidence_version_id IF NOT EXISTS FOR (n:Evidence) ON (n.versionId);
CREATE INDEX ix_schema_migration_version IF NOT EXISTS FOR (m:_SchemaMigration) ON (m.version);
