import {
  isKgNodeLabel,
  isKgRelationshipType,
  type KgNodeLabel,
  type KgRelationshipType,
} from '../../shared/graphSchema.ts';
import { ValidationError } from '../errors.ts';

/**
 * Parameterized Cypher Query Builder (server-side only — NEVER exposed to frontend).
 *
 * Enforces strict centralized allowlists before placing any label or relationship
 * type identifier into a Cypher statement. All data values are exclusively passed
 * via `$param` placeholders to prevent Cypher injection.
 */

export interface ParameterizedCypher {
  query: string;
  params: Record<string, unknown>;
}

function assertSafeLabel(label: string): KgNodeLabel {
  if (!isKgNodeLabel(label)) {
    throw new ValidationError(`Disallowed Cypher node label: "${label}"`);
  }
  return label;
}

function assertSafeRelType(type: string): KgRelationshipType {
  if (!isKgRelationshipType(type)) {
    throw new ValidationError(`Disallowed Cypher relationship type: "${type}"`);
  }
  return type;
}

export function buildMergeNodeQuery(input: {
  id: string;
  label: KgNodeLabel;
  displayName: string;
  properties: Record<string, unknown>;
  managedBySync: boolean;
  externalRefId: string | null;
  now: string;
}): ParameterizedCypher {
  const safeLabel = assertSafeLabel(input.label);
  return {
    query: `
MERGE (n:${safeLabel} {id: $id})
ON CREATE SET n.createdAt = $now
SET n.displayName = $displayName,
    n.managedBySync = $managedBySync,
    n.externalRefId = $externalRefId,
    n.updatedAt = $now,
    n += $props
RETURN n`.trim(),
    params: {
      id: input.id,
      displayName: input.displayName,
      managedBySync: input.managedBySync,
      externalRefId: input.externalRefId,
      now: input.now,
      props: input.properties,
    },
  };
}

export function buildMergeRelationshipQuery(input: {
  id: string;
  type: KgRelationshipType;
  sourceLabel: KgNodeLabel;
  sourceId: string;
  targetLabel: KgNodeLabel;
  targetId: string;
  origin: string;
  confidence: number;
  status: string;
  evidenceIds: string[];
  notes: string;
  managedBySync: boolean;
  now: string;
}): ParameterizedCypher {
  const safeType = assertSafeRelType(input.type);
  const safeSource = assertSafeLabel(input.sourceLabel);
  const safeTarget = assertSafeLabel(input.targetLabel);
  return {
    query: `
MATCH (a:${safeSource} {id: $sourceId}), (b:${safeTarget} {id: $targetId})
MERGE (a)-[r:${safeType} {id: $id}]->(b)
ON CREATE SET r.createdAt = $now
SET r.origin = $origin,
    r.confidence = $confidence,
    r.status = $status,
    r.evidenceIds = $evidenceIds,
    r.notes = $notes,
    r.managedBySync = $managedBySync,
    r.updatedAt = $now
RETURN r`.trim(),
    params: {
      id: input.id,
      sourceId: input.sourceId,
      targetId: input.targetId,
      origin: input.origin,
      confidence: input.confidence,
      status: input.status,
      evidenceIds: input.evidenceIds,
      notes: input.notes,
      managedBySync: input.managedBySync,
      now: input.now,
    },
  };
}

export function buildDeleteNodeQuery(nodeId: string, detach = true): ParameterizedCypher {
  return {
    query: detach ? 'MATCH (n {id: $nodeId}) DETACH DELETE n' : 'MATCH (n {id: $nodeId}) DELETE n',
    params: { nodeId },
  };
}

export function buildNeighborhoodQuery(input: {
  centerNodeId: string;
  depth: number;
  direction: 'in' | 'out' | 'both';
  relationshipTypes?: KgRelationshipType[];
  minConfidence?: number;
}): ParameterizedCypher {
  const safeDepth = Math.max(1, Math.min(4, Math.floor(input.depth)));
  const relClause =
    input.relationshipTypes && input.relationshipTypes.length > 0
      ? `:${input.relationshipTypes.map(assertSafeRelType).join('|')}`
      : '';
  const pattern =
    input.direction === 'out'
      ? `(c {id: $centerNodeId})-[r${relClause}*1..${safeDepth}]->(n)`
      : input.direction === 'in'
        ? `(c {id: $centerNodeId})<-[r${relClause}*1..${safeDepth}]-(n)`
        : `(c {id: $centerNodeId})-[r${relClause}*1..${safeDepth}]-(n)`;
  return {
    query: `
MATCH p = ${pattern}
WHERE ALL(rel IN relationships(p) WHERE coalesce(rel.confidence, 1.0) >= $minConfidence)
RETURN p
LIMIT 250`.trim(),
    params: {
      centerNodeId: input.centerNodeId,
      minConfidence: input.minConfidence ?? 0,
    },
  };
}

export function buildShortestPathQuery(input: {
  sourceId: string;
  targetId: string;
  maxDepth: number;
  relationshipTypes?: KgRelationshipType[];
}): ParameterizedCypher {
  const safeDepth = Math.max(1, Math.min(6, Math.floor(input.maxDepth)));
  const relClause =
    input.relationshipTypes && input.relationshipTypes.length > 0
      ? `:${input.relationshipTypes.map(assertSafeRelType).join('|')}`
      : '';
  return {
    query: `
MATCH (a {id: $sourceId}), (b {id: $targetId}),
      p = allShortestPaths((a)-[${relClause}*..${safeDepth}]-(b))
RETURN p
LIMIT 10`.trim(),
    params: {
      sourceId: input.sourceId,
      targetId: input.targetId,
    },
  };
}
