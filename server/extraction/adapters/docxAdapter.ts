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
  ensureArray,
  loadSafeZip,
  parseCoreProperties,
  readZipXmlText,
} from '../zipUtils.ts';

export const docxAdapter: ExtractionAdapter = {
  name: 'docx-ooxml-v1',
  formats: ['docx'],

  async extract(context: ExtractionContext): Promise<RawExtractionOutput> {
    const zip = await loadSafeZip(context.buffer);
    const budget = { usedBytes: 0 };

    const coreXml = await readZipXmlText(zip, 'docProps/core.xml', budget);
    const core = parseCoreProperties(coreXml);

    const docXml = await readZipXmlText(zip, 'word/document.xml', budget);
    if (!docXml) {
      throw new Error('DOCX archive is missing word/document.xml');
    }

    const parser = createSafeXmlParser();
    const parsed = parser.parse(docXml) as {
      'w:document'?: { 'w:body'?: { 'w:p'?: unknown; 'w:tbl'?: unknown } };
    };
    const body = parsed['w:document']?.['w:body'];
    const paragraphs = ensureArray(body?.['w:p']);

    const structure: DocumentSectionRef[] = [];
    const lines: string[] = [];
    let sectionNum = 0;

    for (const para of paragraphs) {
      const tokens: string[] = [];
      collectTextByTag(para, 'w:t', tokens);
      const text = tokens.join('').replace(/\s+/g, ' ').trim();
      if (!text) continue;

      const pObj = para as { 'w:pPr'?: { 'w:pStyle'?: { '@_w:val'?: string } } };
      const styleVal = String(pObj?.['w:pPr']?.['w:pStyle']?.['@_w:val'] ?? '');
      const headingMatch = /^Heading([1-6])$/i.exec(styleVal);

      if (headingMatch) {
        sectionNum += 1;
        structure.push({
          id: crypto.randomUUID(),
          label: text.slice(0, 120),
          level: Number(headingMatch[1]),
          referenceType: 'section',
          referenceNumber: sectionNum,
        });
      }
      lines.push(text);
    }

    // Extract text inside tables if present
    const tables = ensureArray(body?.['w:tbl']);
    for (const table of tables) {
      const tableTokens: string[] = [];
      collectTextByTag(table, 'w:t', tableTokens);
      const tableText = tableTokens.join(' ').replace(/\s+/g, ' ').trim();
      if (tableText) lines.push(tableText);
    }

    const fullText = lines.join('\n\n').trim();
    const parts = splitLargeText(fullText, 1600);
    const chunks: RawChunkInput[] = parts.map((text, index) => ({
      referenceLabel: `Section ${index + 1}`,
      referenceType: 'section',
      referenceNumber: index + 1,
      heading: structure[index]?.label ?? null,
      text,
    }));

    return {
      fullText,
      chunks,
      structure,
      metadata: {
        title: core.title,
        author: core.author,
        subject: core.subject,
        keywords: core.keywords,
        createdAt: core.createdAt,
        modifiedAt: core.modifiedAt,
      },
      adapterName: this.name,
    };
  },
};
