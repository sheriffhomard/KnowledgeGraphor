import crypto from 'node:crypto';
import type {
  DocumentChunkRecord,
  DocumentFormat,
  DocumentSectionRef,
  ExtractedDocumentMetadata,
} from '../../shared/documents.ts';
import { csvAdapter } from './adapters/csvAdapter.ts';
import { docxAdapter } from './adapters/docxAdapter.ts';
import { htmlAdapter } from './adapters/htmlAdapter.ts';
import { markdownAdapter } from './adapters/markdownAdapter.ts';
import { pdfAdapter } from './adapters/pdfAdapter.ts';
import { pptxAdapter } from './adapters/pptxAdapter.ts';
import { txtAdapter } from './adapters/txtAdapter.ts';
import { xlsxAdapter } from './adapters/xlsxAdapter.ts';
import { detectLanguage } from './languageDetector.ts';
import { countWords, type ExtractionAdapter } from './types.ts';

export interface ExtractionResult {
  fullText: string;
  chunks: DocumentChunkRecord[];
  structure: DocumentSectionRef[];
  metadata: ExtractedDocumentMetadata;
}

const DEFAULT_ADAPTERS: readonly ExtractionAdapter[] = [
  pdfAdapter,
  docxAdapter,
  txtAdapter,
  markdownAdapter,
  htmlAdapter,
  xlsxAdapter,
  csvAdapter,
  pptxAdapter,
];

export class ExtractionPipeline {
  private readonly adapterMap = new Map<DocumentFormat, ExtractionAdapter>();

  constructor(adapters: readonly ExtractionAdapter[] = DEFAULT_ADAPTERS) {
    for (const adapter of adapters) {
      for (const fmt of adapter.formats) {
        this.adapterMap.set(fmt, adapter);
      }
    }
  }

  public supportsFormat(format: DocumentFormat): boolean {
    return this.adapterMap.has(format);
  }

  public async extract(params: {
    documentId: string;
    versionId: string;
    buffer: Buffer;
    filename: string;
    format: DocumentFormat;
    ocrRequested: boolean;
  }): Promise<ExtractionResult> {
    const adapter = this.adapterMap.get(params.format);
    if (!adapter) {
      throw new Error(`No extraction adapter registered for format: ${params.format}`);
    }

    const raw = await adapter.extract({
      buffer: params.buffer,
      filename: params.filename,
      format: params.format,
      ocrRequested: params.ocrRequested,
    });

    const detected = detectLanguage(raw.fullText);
    const wordCount = countWords(raw.fullText);
    const charCount = raw.fullText.length;

    const chunks: DocumentChunkRecord[] = raw.chunks.map((chunk, index) => ({
      id: crypto.randomUUID(),
      documentId: params.documentId,
      versionId: params.versionId,
      index,
      referenceLabel: chunk.referenceLabel,
      referenceType: chunk.referenceType,
      referenceNumber: chunk.referenceNumber,
      heading: chunk.heading,
      text: chunk.text,
      charCount: chunk.text.length,
      wordCount: countWords(chunk.text),
    }));

    const metadata: ExtractedDocumentMetadata = {
      title: raw.metadata.title ?? null,
      author: raw.metadata.author ?? null,
      subject: raw.metadata.subject ?? null,
      keywords: raw.metadata.keywords ?? [],
      createdAt: raw.metadata.createdAt ?? null,
      modifiedAt: raw.metadata.modifiedAt ?? null,
      pageCount: raw.metadata.pageCount ?? null,
      slideCount: raw.metadata.slideCount ?? null,
      sheetCount: raw.metadata.sheetCount ?? null,
      rowCount: raw.metadata.rowCount ?? null,
      wordCount,
      charCount,
      detectedLanguage:
        raw.metadata.detectedLanguage && raw.metadata.detectedLanguage !== 'unknown'
          ? raw.metadata.detectedLanguage
          : detected.language,
      languageConfidence:
        raw.metadata.detectedLanguage && raw.metadata.detectedLanguage !== 'unknown'
          ? 0.9
          : detected.confidence,
      ocrRequired: Boolean(raw.metadata.ocrRequired),
      sheetNames: raw.metadata.sheetNames,
      csvColumns: raw.metadata.csvColumns,
      extractionAdapter: raw.adapterName,
    };

    return {
      fullText: raw.fullText,
      chunks,
      structure: raw.structure,
      metadata,
    };
  }
}
