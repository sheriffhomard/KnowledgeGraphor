import crypto from 'node:crypto';
import { extractText, getDocumentProxy, getMeta } from 'unpdf';
import type { DocumentSectionRef } from '../../../shared/documents.ts';
import {
  splitLargeText,
  type ExtractionAdapter,
  type ExtractionContext,
  type RawChunkInput,
  type RawExtractionOutput,
} from '../types.ts';

export const pdfAdapter: ExtractionAdapter = {
  name: 'pdf-unpdf-v1',
  formats: ['pdf'],

  async extract(context: ExtractionContext): Promise<RawExtractionOutput> {
    const uint8 = new Uint8Array(
      context.buffer.buffer,
      context.buffer.byteOffset,
      context.buffer.byteLength,
    );

    const pdf = await getDocumentProxy(uint8);
    const { totalPages, text: pages } = await extractText(pdf, { mergePages: false });
    const metaResult = await getMeta(pdf).catch(() => ({ info: null }));
    const info = (metaResult.info ?? {}) as Record<string, unknown>;

    const pageTexts = Array.isArray(pages) ? pages : [String(pages ?? '')];
    const chunks: RawChunkInput[] = [];
    const structure: DocumentSectionRef[] = [];
    const nonEmptyPages: string[] = [];

    pageTexts.forEach((rawPage, idx) => {
      const pageNum = idx + 1;
      const cleaned = rawPage.replace(/\r\n/g, '\n').trim();
      structure.push({
        id: crypto.randomUUID(),
        label: `Page ${pageNum}`,
        level: 1,
        referenceType: 'page',
        referenceNumber: pageNum,
      });

      if (!cleaned) return;
      nonEmptyPages.push(`[Page ${pageNum}]\n${cleaned}`);
      const parts = splitLargeText(cleaned, 1600);
      parts.forEach((part, partIdx) => {
        chunks.push({
          referenceLabel:
            parts.length > 1
              ? `Page ${pageNum} (${partIdx + 1}/${parts.length})`
              : `Page ${pageNum}`,
          referenceType: 'page',
          referenceNumber: pageNum,
          heading: `Page ${pageNum}`,
          text: part,
        });
      });
    });

    const fullText = nonEmptyPages.join('\n\n').trim();
    // Flag scanned PDFs honestly so OCR remains an explicit separate capability
    const ocrRequired = totalPages > 0 && fullText.replace(/\s+/g, '').length < 30;

    const str = (key: string): string | null => {
      const val = info[key];
      return typeof val === 'string' && val.trim() ? val.trim() : null;
    };

    const keywordsRaw = str('Keywords') ?? '';
    const keywords = keywordsRaw
      .split(/[,;]+/)
      .map((k) => k.trim())
      .filter(Boolean)
      .slice(0, 20);

    return {
      fullText,
      chunks,
      structure,
      metadata: {
        title: str('Title'),
        author: str('Author'),
        subject: str('Subject'),
        keywords,
        pageCount: totalPages,
        ocrRequired,
      },
      adapterName: this.name,
    };
  },
};
