import crypto from 'node:crypto';
import { parse } from 'node-html-parser';
import type { DocumentSectionRef } from '../../../shared/documents.ts';
import {
  splitLargeText,
  type ExtractionAdapter,
  type ExtractionContext,
  type RawChunkInput,
  type RawExtractionOutput,
} from '../types.ts';

export const htmlAdapter: ExtractionAdapter = {
  name: 'html-dom-v1',
  formats: ['html'],

  async extract(context: ExtractionContext): Promise<RawExtractionOutput> {
    const html = context.buffer.toString('utf-8').replace(/^\uFEFF/, '');
    const root = parse(html, { comment: false });

    const htmlLang = root.querySelector('html')?.getAttribute('lang')?.trim() ?? null;
    const title = root.querySelector('title')?.text?.trim() || null;

    const getMeta = (name: string): string | null => {
      const node =
        root.querySelector(`meta[name="${name}"]`) ??
        root.querySelector(`meta[property="${name}"]`);
      return node?.getAttribute('content')?.trim() || null;
    };

    const author = getMeta('author');
    const subject = getMeta('description');
    const keywordsRaw = getMeta('keywords') ?? '';
    const keywords = keywordsRaw
      .split(/[,;]+/)
      .map((k) => k.trim())
      .filter(Boolean)
      .slice(0, 20);

    // Strip non-content executable/styling tags before extracting visible text
    root.querySelectorAll('script, style, noscript, svg, template').forEach((el) => el.remove());

    const headings = root.querySelectorAll('h1, h2, h3, h4, h5, h6');
    const structure: DocumentSectionRef[] = headings.map((h, idx) => ({
      id: crypto.randomUUID(),
      label: h.text.replace(/\s+/g, ' ').trim() || `Heading ${idx + 1}`,
      level: Number(h.tagName.slice(1)) || 1,
      referenceType: 'section',
      referenceNumber: idx + 1,
    }));

    const bodyNode = root.querySelector('body') ?? root;
    const rawText = bodyNode.text
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    const parts = splitLargeText(rawText, 1600);
    const chunks: RawChunkInput[] = parts.map((text, index) => ({
      referenceLabel: `Section ${index + 1}`,
      referenceType: 'section',
      referenceNumber: index + 1,
      heading: structure[index]?.label ?? null,
      text,
    }));

    return {
      fullText: rawText,
      chunks,
      structure,
      metadata: {
        title,
        author,
        subject,
        keywords,
        detectedLanguage: htmlLang ? htmlLang.slice(0, 2).toLowerCase() : undefined,
      },
      adapterName: this.name,
    };
  },
};
