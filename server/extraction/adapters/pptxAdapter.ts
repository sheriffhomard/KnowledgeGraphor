import crypto from 'node:crypto';
import type { DocumentSectionRef } from '../../../shared/documents.ts';
import {
  splitLargeText,
  type ExtractionAdapter,
  type ExtractionContext,
  type RawChunkInput,
  type RawExtractionOutput,
} from '../types.ts';
import {
  collectTextByTag,
  createSafeXmlParser,
  loadSafeZip,
  parseCoreProperties,
  readZipXmlText,
} from '../zipUtils.ts';

export const pptxAdapter: ExtractionAdapter = {
  name: 'pptx-ooxml-v1',
  formats: ['pptx'],

  async extract(context: ExtractionContext): Promise<RawExtractionOutput> {
    const zip = await loadSafeZip(context.buffer);
    const budget = { usedBytes: 0 };

    const coreXml = await readZipXmlText(zip, 'docProps/core.xml', budget);
    const core = parseCoreProperties(coreXml);

    const slidePaths = Object.keys(zip.files)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
      .sort((a, b) => {
        const na = Number(/slide(\d+)\.xml/i.exec(a)?.[1] ?? 0);
        const nb = Number(/slide(\d+)\.xml/i.exec(b)?.[1] ?? 0);
        return na - nb;
      });

    const parser = createSafeXmlParser();
    const structure: DocumentSectionRef[] = [];
    const chunks: RawChunkInput[] = [];
    const slideBlocks: string[] = [];

    for (const slidePath of slidePaths) {
      const slideNum = Number(/slide(\d+)\.xml/i.exec(slidePath)?.[1] ?? 0);
      const slideXml = await readZipXmlText(zip, slidePath, budget);
      if (!slideXml) continue;

      const parsed = parser.parse(slideXml);
      const tokens: string[] = [];
      collectTextByTag(parsed, 'a:t', tokens);
      const text = tokens
        .map((t) => t.trim())
        .filter(Boolean)
        .join('\n')
        .trim();

      structure.push({
        id: crypto.randomUUID(),
        label: `Slide ${slideNum}`,
        level: 1,
        referenceType: 'slide',
        referenceNumber: slideNum,
      });

      if (!text) continue;
      slideBlocks.push(`[Slide ${slideNum}]\n${text}`);
      const parts = splitLargeText(text, 1600);
      parts.forEach((part, partIdx) => {
        chunks.push({
          referenceLabel:
            parts.length > 1
              ? `Slide ${slideNum} (${partIdx + 1}/${parts.length})`
              : `Slide ${slideNum}`,
          referenceType: 'slide',
          referenceNumber: slideNum,
          heading: `Slide ${slideNum}`,
          text: part,
        });
      });
    }

    return {
      fullText: slideBlocks.join('\n\n').trim(),
      chunks,
      structure,
      metadata: {
        title: core.title,
        author: core.author,
        subject: core.subject,
        keywords: core.keywords,
        createdAt: core.createdAt,
        modifiedAt: core.modifiedAt,
        slideCount: slidePaths.length,
      },
      adapterName: this.name,
    };
  },
};
