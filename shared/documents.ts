import { z } from 'zod';

/**
 * Shared Document Management & Ingestion Contracts.
 * Supports PDF, DOCX, TXT, Markdown, HTML, XLSX, CSV, and PPTX.
 * OCR for scanned PDFs is explicitly tracked as a separate optional capability.
 */

export const SUPPORTED_DOCUMENT_FORMATS = [
  'pdf',
  'docx',
  'txt',
  'md',
  'html',
  'xlsx',
  'csv',
  'pptx',
] as const;

export type DocumentFormat = (typeof SUPPORTED_DOCUMENT_FORMATS)[number];

export const DOCUMENT_FORMAT_LABELS: Record<DocumentFormat, string> = {
  pdf: 'PDF',
  docx: 'DOCX',
  txt: 'Plain Text',
  md: 'Markdown',
  html: 'HTML',
  xlsx: 'Excel (XLSX)',
  csv: 'CSV',
  pptx: 'PowerPoint (PPTX)',
};

export const DOCUMENT_EXTENSION_TO_FORMAT: Record<string, DocumentFormat> = {
  '.pdf': 'pdf',
  '.docx': 'docx',
  '.txt': 'txt',
  '.md': 'md',
  '.markdown': 'md',
  '.html': 'html',
  '.htm': 'html',
  '.xlsx': 'xlsx',
  '.csv': 'csv',
  '.pptx': 'pptx',
};

export const DOCUMENT_ALLOWED_EXTENSIONS = Object.keys(DOCUMENT_EXTENSION_TO_FORMAT);
export const MAX_DOCUMENT_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_BATCH_UPLOAD_COUNT = 12;

export const PROCESSING_STATUSES = [
  'UPLOADED',
  'QUEUED',
  'PROCESSING',
  'EXTRACTED',
  'COMPLETED',
  'FAILED',
] as const;

export type ProcessingStatus = (typeof PROCESSING_STATUSES)[number];

export const PROCESSING_STATUS_LABELS: Record<ProcessingStatus, string> = {
  UPLOADED: 'Uploaded',
  QUEUED: 'Queued',
  PROCESSING: 'Processing',
  EXTRACTED: 'Extracted',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
};

export interface DocumentSectionRef {
  id: string;
  label: string;
  level: number;
  referenceType: 'page' | 'slide' | 'sheet' | 'section' | 'rows';
  referenceNumber: number | null;
}

export interface ExtractedDocumentMetadata {
  title: string | null;
  author: string | null;
  subject: string | null;
  keywords: string[];
  createdAt: string | null;
  modifiedAt: string | null;
  pageCount: number | null;
  slideCount: number | null;
  sheetCount: number | null;
  rowCount: number | null;
  wordCount: number;
  charCount: number;
  detectedLanguage: string;
  languageConfidence: number;
  ocrRequired: boolean;
  sheetNames?: string[];
  csvColumns?: string[];
  extractionAdapter: string;
}

export interface UserDocumentMetadata {
  title: string;
  description: string;
  authors: string[];
  tags: string[];
  languageOverride: string | null;
  customFields: Record<string, string>;
}

export interface AiDocumentMetadata {
  status: 'NOT_RUN';
  summary: string | null;
  notes: string;
  updatedAt: string | null;
}

export interface DocumentCollectionRecord {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentTypeRecord {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  createdAt: string;
}

export interface DocumentVersionRecord {
  id: string;
  documentId: string;
  versionNumber: number;
  storageKey: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  processingStatus: ProcessingStatus;
  notes: string;
  uploadedAt: string;
}

export interface DocumentChunkRecord {
  id: string;
  documentId: string;
  versionId: string;
  index: number;
  referenceLabel: string;
  referenceType: 'page' | 'slide' | 'sheet' | 'section' | 'rows';
  referenceNumber: number | null;
  heading: string | null;
  text: string;
  charCount: number;
  wordCount: number;
}

export interface ProcessingJobRecord {
  id: string;
  documentId: string;
  versionId: string;
  idempotencyKey: string;
  status: ProcessingStatus;
  progressPercent: number;
  currentStep: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  ocrRequested: boolean;
  queuedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  updatedAt: string;
}

export interface ManagedDocumentRecord {
  id: string;
  currentVersionNumber: number;
  currentVersionId: string;
  originalFilename: string;
  format: DocumentFormat;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  storageKey: string;
  processingStatus: ProcessingStatus;
  ocrRequested: boolean;
  ocrAvailable: boolean;
  collectionIds: string[];
  documentTypeId: string | null;
  extractedMetadata: ExtractedDocumentMetadata;
  userMetadata: UserDocumentMetadata;
  aiMetadata: AiDocumentMetadata;
  structure: DocumentSectionRef[];
  extractedTextPreview: string;
  chunkCount: number;
  latestJobId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentDetailResponse {
  document: ManagedDocumentRecord;
  versions: DocumentVersionRecord[];
  chunks: DocumentChunkRecord[];
  jobs: ProcessingJobRecord[];
  extractedText: string;
}

export interface DocumentLibraryResponse {
  documents: ManagedDocumentRecord[];
  collections: DocumentCollectionRecord[];
  documentTypes: DocumentTypeRecord[];
  totalCount: number;
  countsByStatus: Record<ProcessingStatus, number>;
  countsByFormat: Record<DocumentFormat, number>;
}

export interface BatchUploadItemResult {
  filename: string;
  status: 'imported' | 'duplicate' | 'error';
  documentId: string | null;
  jobId: string | null;
  duplicateOfId: string | null;
  duplicateOfTitle: string | null;
  error: string | null;
}

export interface BatchUploadResponse {
  results: BatchUploadItemResult[];
  importedCount: number;
  duplicateCount: number;
  errorCount: number;
}

// Validation Schemas
export const UploadDocumentItemSchema = z.object({
  filename: z.string().trim().min(1, 'Filename is required').max(255),
  mimeType: z.string().trim().min(1).max(150).default('application/octet-stream'),
  contentBase64: z.string().min(1, 'File content is required'),
  title: z.string().trim().max(200).optional(),
  description: z.string().trim().max(4000).optional(),
  authors: z.array(z.string().trim().min(1).max(120)).max(25).optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  collectionIds: z.array(z.string().uuid()).max(20).optional(),
  documentTypeId: z.string().uuid().nullable().optional(),
  ocrRequested: z.boolean().optional().default(false),
  allowDuplicate: z.boolean().optional().default(false),
});

export type UploadDocumentItemInput = z.infer<typeof UploadDocumentItemSchema>;

export const BatchUploadSchema = z.object({
  files: z
    .array(UploadDocumentItemSchema)
    .min(1, 'At least one file is required')
    .max(MAX_BATCH_UPLOAD_COUNT, `Maximum ${MAX_BATCH_UPLOAD_COUNT} files per batch`),
});

export type BatchUploadInput = z.infer<typeof BatchUploadSchema>;

export const UpdateDocumentMetadataSchema = z.object({
  title: z.string().trim().min(1, 'Title cannot be empty').max(200).optional(),
  description: z.string().trim().max(4000).optional(),
  authors: z.array(z.string().trim().min(1).max(120)).max(25).optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  languageOverride: z.string().trim().max(16).nullable().optional(),
  customFields: z
    .record(z.string().trim().min(1).max(64), z.string().max(1000))
    .refine((obj) => Object.keys(obj).length <= 32, 'Maximum 32 custom metadata fields')
    .optional(),
  collectionIds: z.array(z.string().uuid()).max(20).optional(),
  documentTypeId: z.string().uuid().nullable().optional(),
  ocrRequested: z.boolean().optional(),
});

export type UpdateDocumentMetadataInput = z.infer<typeof UpdateDocumentMetadataSchema>;

export const CreateCollectionSchema = z.object({
  name: z.string().trim().min(1, 'Collection name is required').max(120),
  description: z.string().trim().max(500).default(''),
});

export type CreateCollectionInput = z.infer<typeof CreateCollectionSchema>;

export const UpdateCollectionSchema = z.object({
  name: z.string().trim().min(1, 'Collection name cannot be empty').max(120).optional(),
  description: z.string().trim().max(500).optional(),
});

export type UpdateCollectionInput = z.infer<typeof UpdateCollectionSchema>;

export const CreateDocumentTypeSchema = z.object({
  name: z.string().trim().min(1, 'Document type name is required').max(80),
  description: z.string().trim().max(300).default(''),
});

export type CreateDocumentTypeInput = z.infer<typeof CreateDocumentTypeSchema>;
