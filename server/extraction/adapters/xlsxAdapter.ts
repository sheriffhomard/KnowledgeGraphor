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

export const xlsxAdapter: ExtractionAdapter = {
  name: 'xlsx-ooxml-v1',
  formats: ['xlsx'],

  async extract(context: ExtractionContext): Promise<RawExtractionOutput> {
    const zip = await loadSafeZip(context.buffer);
    const budget = { usedBytes: 0 };
    const parser = createSafeXmlParser();

    const coreXml = await readZipXmlText(zip, 'docProps/core.xml', budget);
    const core = parseCoreProperties(coreXml);

    // Load shared strings lookup table
    const sharedStrings: string[] = [];
    const sstXml = await readZipXmlText(zip, 'xl/sharedStrings.xml', budget);
    if (sstXml) {
      const parsedSst = parser.parse(sstXml) as { sst?: { si?: unknown } };
      for (const si of ensureArray(parsedSst.sst?.si)) {
        const parts: string[] = [];
        collectTextByTag(si, 't', parts);
        sharedStrings.push(parts.join(''));
      }
    }

    // Load workbook sheet names
    const sheetNames: string[] = [];
    const wbXml = await readZipXmlText(zip, 'xl/workbook.xml', budget);
    if (wbXml) {
      const parsedWb = parser.parse(wbXml) as {
        workbook?: { sheets?: { sheet?: unknown } };
      };
      for (const sheet of ensureArray(parsedWb.workbook?.sheets?.sheet)) {
        const name = (sheet as { '@_name'?: string })['@_name'];
        if (name) sheetNames.push(name);
      }
    }

    const worksheetPaths = Object.keys(zip.files)
      .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
      .sort((a, b) => {
        const na = Number(/sheet(\d+)\.xml/i.exec(a)?.[1] ?? 0);
        const nb = Number(/sheet(\d+)\.xml/i.exec(b)?.[1] ?? 0);
        return na - nb;
      });

    const structure: DocumentSectionRef[] = [];
    const chunks: RawChunkInput[] = [];
    const sheetBlocks: string[] = [];
    let totalRows = 0;

    for (let i = 0; i < worksheetPaths.length; i += 1) {
      const wsXml = await readZipXmlText(zip, worksheetPaths[i], budget);
      if (!wsXml) continue;

      const sheetName = sheetNames[i] ?? `Sheet ${i + 1}`;
      const parsedWs = parser.parse(wsXml) as {
        worksheet?: { sheetData?: { row?: unknown } };
      };
      const rows = ensureArray(parsedWs.worksheet?.sheetData?.row);
      const rowLines: string[] = [];

      for (const row of rows) {
        const cells = ensureArray((row as { c?: unknown })?.c);
        const values: string[] = [];
        for (const cell of cells) {
          const cellObj = cell as {
            '@_t'?: string;
            v?: unknown;
            is?: unknown;
          };
          if (cellObj['@_t'] === 's' && cellObj.v !== undefined) {
            const idx = Number(cellObj.v);
            if (!Number.isNaN(idx) && sharedStrings[idx] !== undefined) {
              values.push(sharedStrings[idx].trim());
            }
          } else if (cellObj['@_t'] === 'inlineStr' && cellObj.is) {
            const inlineParts: string[] = [];
            collectTextByTag(cellObj.is, 't', inlineParts);
            values.push(inlineParts.join('').trim());
          } else if (cellObj.v !== undefined && cellObj.v !== null) {
            values.push(String(cellObj.v).trim());
          }
        }
        if (values.some(Boolean)) {
          rowLines.push(values.join(' | '));
        }
      }

      totalRows += rowLines.length;
      structure.push({
        id: crypto.randomUUID(),
        label: sheetName,
        level: 1,
        referenceType: 'sheet',
        referenceNumber: i + 1,
      });

      const sheetText = rowLines.join('\n').trim();
      if (!sheetText) continue;
      sheetBlocks.push(`[Sheet: ${sheetName}]\n${sheetText}`);
      const parts = splitLargeText(sheetText, 1600);
      parts.forEach((part, partIdx) => {
        chunks.push({
          referenceLabel:
            parts.length > 1 ? `${sheetName} (${partIdx + 1}/${parts.length})` : sheetName,
          referenceType: 'sheet',
          referenceNumber: i + 1,
          heading: sheetName,
          text: part,
        });
      });
    }

    return {
      fullText: sheetBlocks.join('\n\n').trim(),
      chunks,
      structure,
      metadata: {
        title: core.title,
        author: core.author,
        subject: core.subject,
        keywords: core.keywords,
        createdAt: core.createdAt,
        modifiedAt: core.modifiedAt,
        sheetCount: worksheetPaths.length,
        rowCount: totalRows,
        sheetNames: sheetNames.length > 0 ? sheetNames : undefined,
      },
      adapterName: this.name,
    };
  },
};
