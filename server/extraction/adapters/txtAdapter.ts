import crypto from 'node:crypto';
import type { DocumentSectionRef } from '../../../shared/documents.ts';
import {
  splitLargeText,
  type ExtractionAdapter,
  type ExtractionContext,
  type RawChunkInput,
  type RawExtractionOutput,
} from '../types.ts';

export const txtAdapter: ExtractionAdapter = {
  name: 'txt-utf8-v1',
  formats: ['txt'],

  async extract(context: ExtractionContext): Promise<RawExtractionOutput> {
    const fullText = context.buffer
      .toString('utf-8')
      .replace(/^\uFEFF/, '')
      .replace(/\r\n/g, '\n')
      .trim();
    const parts = splitLargeText(fullText, 1600);
    const chunks: RawChunkInput[] = parts.map((text, index) => ({
      referenceLabel: `Section ${index + 1}`,
      referenceType: 'section',
      referenceNumber: index + 1,
      heading: null,
      text,
    }));

    const structure: DocumentSectionRef[] = chunks.map((chunk, index) => ({
      id: crypto.randomUUID(),
      label: chunk.referenceLabel,
      level: 1,
      referenceType: 'section',
      referenceNumber: index + 1,
    }));

    const firstLine =
      fullText
        .split('\n')
        .map((l) => l.trim())
        .find(Boolean) ?? null;
    const derivedTitle = firstLine && firstLine.length <= 120 ? firstLine : null;

    return {
      fullText,
      chunks,
      structure,
      metadata: {
        title: derivedTitle,
      },
      adapterName: this.name,
    };
  },
};
