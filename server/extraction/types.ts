import type {
  DocumentFormat,
  DocumentSectionRef,
  ExtractedDocumentMetadata,
} from '../../shared/documents.ts';

export interface RawChunkInput {
  referenceLabel: string;
  referenceType: 'page' | 'slide' | 'sheet' | 'section' | 'rows';
  referenceNumber: number | null;
  heading: string | null;
  text: string;
}

export interface RawExtractionOutput {
  fullText: string;
  chunks: RawChunkInput[];
  structure: DocumentSectionRef[];
  metadata: Partial<ExtractedDocumentMetadata>;
  adapterName: string;
}

export interface ExtractionContext {
  buffer: Buffer;
  filename: string;
  format: DocumentFormat;
  ocrRequested: boolean;
}

export interface ExtractionAdapter {
  readonly name: string;
  readonly formats: readonly DocumentFormat[];
  extract(context: ExtractionContext): Promise<RawExtractionOutput>;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function splitLargeText(text: string, maxChars = 1600): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const paragraphs = normalized.split(/\n{2,}/);
  const parts: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    const clean = para.trim();
    if (!clean) continue;
    if (clean.length > maxChars) {
      if (current) {
        parts.push(current);
        current = '';
      }
      for (let i = 0; i < clean.length; i += maxChars) {
        parts.push(clean.slice(i, i + maxChars).trim());
      }
      continue;
    }
    if (!current) {
      current = clean;
    } else if (current.length + 2 + clean.length <= maxChars) {
      current += `\n\n${clean}`;
    } else {
      parts.push(current);
      current = clean;
    }
  }
  if (current) parts.push(current);
  return parts;
}
