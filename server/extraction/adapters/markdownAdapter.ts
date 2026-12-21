import crypto from 'node:crypto';
import type { DocumentSectionRef } from '../../../shared/documents.ts';
import {
  splitLargeText,
  type ExtractionAdapter,
  type ExtractionContext,
  type RawChunkInput,
  type RawExtractionOutput,
} from '../types.ts';

export const markdownAdapter: ExtractionAdapter = {
  name: 'markdown-structure-v1',
  formats: ['md'],

  async extract(context: ExtractionContext): Promise<RawExtractionOutput> {
    const raw = context.buffer
      .toString('utf-8')
      .replace(/^\uFEFF/, '')
      .replace(/\r\n/g, '\n');
    const lines = raw.split('\n');

    interface SectionBuffer {
      heading: string | null;
      level: number;
      body: string[];
    }

    const sections: SectionBuffer[] = [];
    let current: SectionBuffer = { heading: null, level: 1, body: [] };
    let docTitle: string | null = null;
    let inFence = false;

    for (const line of lines) {
      if (line.trim().startsWith('```')) {
        inFence = !inFence;
        current.body.push(line);
        continue;
      }
      const match = !inFence ? /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line) : null;
      if (match) {
        if (current.heading || current.body.join('').trim()) {
          sections.push(current);
        }
        const level = match[1].length;
        const headingText = match[2].trim();
        if (!docTitle && level === 1) docTitle = headingText;
        current = { heading: headingText, level, body: [] };
      } else {
        current.body.push(line);
      }
    }
    if (current.heading || current.body.join('').trim()) {
      sections.push(current);
    }

    const structure: DocumentSectionRef[] = [];
    const chunks: RawChunkInput[] = [];
    let secNum = 0;

    for (const section of sections) {
      const bodyText = section.body.join('\n').trim();
      if (!bodyText && !section.heading) continue;
      secNum += 1;
      const label = section.heading ? `${section.heading}` : `Section ${secNum}`;
      structure.push({
        id: crypto.randomUUID(),
        label,
        level: section.level,
        referenceType: 'section',
        referenceNumber: secNum,
      });

      const combined = section.heading ? `${section.heading}\n\n${bodyText}`.trim() : bodyText;
      const parts = splitLargeText(combined, 1600);
      parts.forEach((part, partIdx) => {
        chunks.push({
          referenceLabel: parts.length > 1 ? `${label} (${partIdx + 1}/${parts.length})` : label,
          referenceType: 'section',
          referenceNumber: secNum,
          heading: section.heading,
          text: part,
        });
      });
    }

    return {
      fullText: raw.trim(),
      chunks,
      structure,
      metadata: {
        title: docTitle,
      },
      adapterName: this.name,
    };
  },
};
