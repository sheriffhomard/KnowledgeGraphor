import type { EntityType, RelationshipType } from '../../shared/schema.ts';

/**
 * Isolated Demo Fixtures.
 * NEVER auto-loaded into production state.
 * Only inserted when explicitly requested by the user and always marked with `isDemo: true`
 * so they remain cleanly separated and removable without affecting user records.
 */

export interface DemoEntitySeed {
  key: string;
  type: EntityType;
  title: string;
  description: string;
  metadata: Record<string, string>;
}

export interface DemoRelationshipSeed {
  type: RelationshipType;
  sourceKey: string;
  targetKey: string;
  notes: string;
}

// Deterministic UUIDs reserved strictly for isolated demo fixtures so loading is idempotent.
export const DEMO_ENTITY_IDS: Record<string, string> = {
  'org-northwind': '10000000-0000-4000-8000-000000000001',
  'org-meridian': '10000000-0000-4000-8000-000000000002',
  'type-policy': '10000000-0000-4000-8000-000000000010',
  'type-spec': '10000000-0000-4000-8000-000000000011',
  'type-report': '10000000-0000-4000-8000-000000000012',
  'author-elena': '10000000-0000-4000-8000-000000000020',
  'author-marcus': '10000000-0000-4000-8000-000000000021',
  'person-claire': '10000000-0000-4000-8000-000000000022',
  'concept-retention': '10000000-0000-4000-8000-000000000030',
  'concept-gdpr': '10000000-0000-4000-8000-000000000031',
  'concept-outbox': '10000000-0000-4000-8000-000000000032',
  'doc-data-policy': '10000000-0000-4000-8000-000000000040',
  'doc-sync-spec': '10000000-0000-4000-8000-000000000041',
  'doc-q3-audit': '10000000-0000-4000-8000-000000000042',
};

export const DEMO_ENTITIES: readonly DemoEntitySeed[] = [
  {
    key: 'org-northwind',
    type: 'ORGANIZATION',
    title: 'Northwind Operations',
    description: 'Sample internal business unit owning engineering and compliance documentation.',
    metadata: { department: 'Operations', region: 'EU' },
  },
  {
    key: 'org-meridian',
    type: 'ORGANIZATION',
    title: 'Meridian Advisory',
    description: 'Sample external compliance partner collaborating on annual reviews.',
    metadata: { role: 'External Auditor' },
  },
  {
    key: 'type-policy',
    type: 'DOCUMENT_TYPE',
    title: 'Governance Policy',
    description: 'Mandatory organizational policy document with review cadence.',
    metadata: { reviewCycle: 'Annual' },
  },
  {
    key: 'type-spec',
    type: 'DOCUMENT_TYPE',
    title: 'Technical Specification',
    description: 'Architectural design and engineering contract document.',
    metadata: { audience: 'Engineering' },
  },
  {
    key: 'type-report',
    type: 'DOCUMENT_TYPE',
    title: 'Audit Report',
    description: 'Periodic compliance or operational verification report.',
    metadata: { retentionYears: '7' },
  },
  {
    key: 'author-elena',
    type: 'AUTHOR',
    title: 'Elena Novak',
    description: 'Sample lead architect responsible for system specifications.',
    metadata: { title: 'Principal Architect' },
  },
  {
    key: 'author-marcus',
    type: 'AUTHOR',
    title: 'Marcus Lindholm',
    description: 'Sample governance lead authoring data handling policies.',
    metadata: { title: 'Compliance Lead' },
  },
  {
    key: 'person-claire',
    type: 'PERSON',
    title: 'Claire Moreau',
    description: 'Sample external reviewer from Meridian Advisory.',
    metadata: { title: 'Senior Auditor' },
  },
  {
    key: 'concept-retention',
    type: 'CONCEPT',
    title: 'Document Retention',
    description: 'Rules governing lifecycle archival and deletion schedules.',
    metadata: { domain: 'Compliance' },
  },
  {
    key: 'concept-gdpr',
    type: 'CONCEPT',
    title: 'GDPR Compliance',
    description: 'Data protection and privacy obligations across stored documents.',
    metadata: { jurisdiction: 'EU' },
  },
  {
    key: 'concept-outbox',
    type: 'CONCEPT',
    title: 'Transactional Outbox',
    description: 'Pattern ensuring reliable cross-database synchronization.',
    metadata: { domain: 'Architecture' },
  },
  {
    key: 'doc-data-policy',
    type: 'DOCUMENT',
    title: 'Data Retention Policy',
    description: 'Defines retention intervals, archival controls, and deletion approval workflows.',
    metadata: { version: '2.1', effectiveDate: '2026-01-15' },
  },
  {
    key: 'doc-sync-spec',
    type: 'DOCUMENT',
    title: 'Outbox Synchronization Spec',
    description: 'Specifies idempotency keys, retry handling, and graph projection guarantees.',
    metadata: { version: '1.4', status: 'Approved' },
  },
  {
    key: 'doc-q3-audit',
    type: 'DOCUMENT',
    title: 'Q3 Governance Review',
    description: 'Quarterly assessment referencing the retention policy and synchronization spec.',
    metadata: { quarter: 'Q3 2026', scope: 'Internal' },
  },
];

export const DEMO_RELATIONSHIPS: readonly DemoRelationshipSeed[] = [
  {
    type: 'OF_TYPE',
    sourceKey: 'doc-data-policy',
    targetKey: 'type-policy',
    notes: 'Classified as Governance Policy.',
  },
  {
    type: 'OF_TYPE',
    sourceKey: 'doc-sync-spec',
    targetKey: 'type-spec',
    notes: 'Classified as Technical Specification.',
  },
  {
    type: 'OF_TYPE',
    sourceKey: 'doc-q3-audit',
    targetKey: 'type-report',
    notes: 'Classified as Audit Report.',
  },
  {
    type: 'AUTHORED_BY',
    sourceKey: 'doc-data-policy',
    targetKey: 'author-marcus',
    notes: 'Primary policy author.',
  },
  {
    type: 'AUTHORED_BY',
    sourceKey: 'doc-sync-spec',
    targetKey: 'author-elena',
    notes: 'Primary specification author.',
  },
  {
    type: 'AUTHORED_BY',
    sourceKey: 'doc-q3-audit',
    targetKey: 'person-claire',
    notes: 'External review author.',
  },
  {
    type: 'BELONGS_TO',
    sourceKey: 'doc-data-policy',
    targetKey: 'org-northwind',
    notes: 'Owned by Northwind Operations.',
  },
  {
    type: 'BELONGS_TO',
    sourceKey: 'doc-sync-spec',
    targetKey: 'org-northwind',
    notes: 'Owned by Northwind Operations.',
  },
  {
    type: 'AFFILIATED_WITH',
    sourceKey: 'author-elena',
    targetKey: 'org-northwind',
    notes: 'Engineering lead.',
  },
  {
    type: 'AFFILIATED_WITH',
    sourceKey: 'author-marcus',
    targetKey: 'org-northwind',
    notes: 'Compliance lead.',
  },
  {
    type: 'AFFILIATED_WITH',
    sourceKey: 'person-claire',
    targetKey: 'org-meridian',
    notes: 'Audit partner.',
  },
  {
    type: 'MENTIONS',
    sourceKey: 'doc-data-policy',
    targetKey: 'concept-retention',
    notes: 'Core subject.',
  },
  {
    type: 'MENTIONS',
    sourceKey: 'doc-data-policy',
    targetKey: 'concept-gdpr',
    notes: 'Regulatory framework.',
  },
  {
    type: 'MENTIONS',
    sourceKey: 'doc-sync-spec',
    targetKey: 'concept-outbox',
    notes: 'Core architecture pattern.',
  },
  {
    type: 'REFERENCES',
    sourceKey: 'doc-q3-audit',
    targetKey: 'doc-data-policy',
    notes: 'Evaluates adherence.',
  },
  {
    type: 'REFERENCES',
    sourceKey: 'doc-q3-audit',
    targetKey: 'doc-sync-spec',
    notes: 'Reviews auditability.',
  },
  {
    type: 'WRITTEN_FOR',
    sourceKey: 'doc-q3-audit',
    targetKey: 'org-northwind',
    notes: 'Delivered to leadership.',
  },
];

export function demoRelationshipId(index: number): string {
  const hex = (index + 1).toString(16).padStart(12, '0');
  return `20000000-0000-4000-8000-${hex}`;
}
