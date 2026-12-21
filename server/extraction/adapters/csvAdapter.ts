import crypto from 'node:crypto';
import type { DocumentSectionRef } from '../../../shared/documents.ts';
import type {
  ExtractionAdapter,
  ExtractionContext,
  RawChunkInput,
  RawExtractionOutput,
} from '../types.ts';

/** RFC 4180 CSV parser handling quoted fields, escaped quotes, and embedded newlines. */
function parseCsvRows(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const text = input.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((v) => v.length > 0)) rows.push(row);
  return rows;
}

const ROWS_PER_CHUNK = 40;

export const csvAdapter: ExtractionAdapter = {
  name: 'csv-rfc4180-v1',
  formats: ['csv'],

  async extract(context: ExtractionContext): Promise<RawExtractionOutput> {
    const raw = context.buffer.toString('utf-8');
    const rows = parseCsvRows(raw);
    if (rows.length === 0) {
      return {
        fullText: '',
        chunks: [],
        structure: [],
        metadata: { rowCount: 0, csvColumns: [] },
        adapterName: this.name,
      };
    }

    const headers = rows[0];
    const dataRows = rows.slice(1);
    const lines = [headers.join(' | '), ...dataRows.map((r) => r.join(' | '))];
    const fullText = lines.join('\n').trim();

    const chunks: RawChunkInput[] = [];
    const structure: DocumentSectionRef[] = [];

    for (let start = 0; start < Math.max(1, dataRows.length); start += ROWS_PER_CHUNK) {
      const slice = dataRows.slice(start, start + ROWS_PER_CHUNK);
      const fromRow = start + 1;
      const toRow = start + slice.length;
      const label = dataRows.length === 0 ? 'Headers' : `Rows ${fromRow}–${toRow}`;
      const chunkLines = [headers.join(' | '), ...slice.map((r) => r.join(' | '))];
      const text = chunkLines.join('\n').trim();
      const idx = chunks.length + 1;
      chunks.push({
        referenceLabel: label,
        referenceType: 'rows',
        referenceNumber: fromRow,
        heading: headers.join(', ').slice(0, 120),
        text,
      });
      structure.push({
        id: crypto.randomUUID(),
        label,
        level: 1,
        referenceType: 'rows',
        referenceNumber: idx,
      });
    }

    return {
      fullText,
      chunks,
      structure,
      metadata: {
        rowCount: dataRows.length,
        csvColumns: headers.slice(0, 40),
      },
      adapterName: this.name,
    };
  },
};
