// KnowledgeGraphor Neo4j Schema Migration 0001
// Uniqueness constraints for all 9 canonical node labels + key lookup indexes

CREATE CONSTRAINT uq_document_id IF NOT EXISTS FOR (n:Document) REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT uq_person_id IF NOT EXISTS FOR (n:Person) REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT uq_organization_id IF NOT EXISTS FOR (n:Organization) REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT uq_documenttype_id IF NOT EXISTS FOR (n:DocumentType) REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT uq_concept_id IF NOT EXISTS FOR (n:Concept) REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT uq_entity_id IF NOT EXISTS FOR (n:Entity) REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT uq_source_id IF NOT EXISTS FOR (n:Source) REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT uq_collection_id IF NOT EXISTS FOR (n:Collection) REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT uq_evidence_id IF NOT EXISTS FOR (n:Evidence) REQUIRE n.id IS UNIQUE;

CREATE CONSTRAINT uq_documenttype_name IF NOT EXISTS FOR (n:DocumentType) REQUIRE n.name IS UNIQUE;
CREATE CONSTRAINT uq_collection_name IF NOT EXISTS FOR (n:Collection) REQUIRE n.name IS UNIQUE;
CREATE CONSTRAINT uq_source_source_key IF NOT EXISTS FOR (n:Source) REQUIRE n.sourceKey IS UNIQUE;

CREATE INDEX ix_document_sha256 IF NOT EXISTS FOR (n:Document) ON (n.sha256);
CREATE INDEX ix_document_title IF NOT EXISTS FOR (n:Document) ON (n.title);
CREATE INDEX ix_person_normalized_name IF NOT EXISTS FOR (n:Person) ON (n.normalizedName);
CREATE INDEX ix_organization_normalized_name IF NOT EXISTS FOR (n:Organization) ON (n.normalizedName);
CREATE INDEX ix_concept_normalized_name IF NOT EXISTS FOR (n:Concept) ON (n.normalizedName);
CREATE INDEX ix_entity_name IF NOT EXISTS FOR (n:Entity) ON (n.name);
CREATE INDEX ix_evidence_document_id IF NOT EXISTS FOR (n:Evidence) ON (n.documentId);
