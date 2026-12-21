import { XMLParser } from 'fast-xml-parser';
import JSZip from 'jszip';
import { ValidationError } from '../errors.ts';

/**
 * Safe ZIP and XML helpers for OOXML formats (DOCX, PPTX, XLSX).
 * Guards against decompression bombs and disables external XML entity expansion.
 */

const MAX_ARCHIVE_ENTRIES = 600;
const MAX_TOTAL_XML_BYTES = 50 * 1024 * 1024; // 50 MB uncompressed cap

export async function loadSafeZip(buffer: Buffer): Promise<JSZip> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new ValidationError('Invalid or corrupted Office Open XML archive');
  }
  const entryCount = Object.keys(zip.files).length;
  if (entryCount > MAX_ARCHIVE_ENTRIES) {
    throw new ValidationError(`Archive contains too many entries (${entryCount})`);
  }
  return zip;
}

export async function readZipXmlText(
  zip: JSZip,
  entryPath: string,
  budget: { usedBytes: number },
): Promise<string | null> {
  const file = zip.file(entryPath);
  if (!file) return null;
  const text = await file.async('string');
  const bytes = Buffer.byteLength(text, 'utf-8');
  if (budget.usedBytes + bytes > MAX_TOTAL_XML_BYTES) {
    throw new ValidationError('Extracted archive content exceeds safe decompression limit');
  }
  budget.usedBytes += bytes;
  return text;
}

export function createSafeXmlParser(): XMLParser {
  return new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    processEntities: false,
    parseTagValue: false,
    trimValues: false,
  });
}

export function ensureArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

export function parseCoreProperties(xml: string | null): {
  title: string | null;
  author: string | null;
  subject: string | null;
  keywords: string[];
  createdAt: string | null;
  modifiedAt: string | null;
} {
  if (!xml) {
    return {
      title: null,
      author: null,
      subject: null,
      keywords: [],
      createdAt: null,
      modifiedAt: null,
    };
  }
  try {
    const parser = createSafeXmlParser();
    const doc = parser.parse(xml) as {
      'cp:coreProperties'?: Record<string, unknown>;
      coreProperties?: Record<string, unknown>;
    };
    const props = doc['cp:coreProperties'] ?? doc.coreProperties ?? {};
    const str = (key: string): string | null => {
      const val = props[key];
      if (typeof val === 'string' && val.trim()) return val.trim();
      if (val && typeof val === 'object' && '#text' in val) {
        const text = (val as { '#text'?: unknown })['#text'];
        if (typeof text === 'string' && text.trim()) return text.trim();
      }
      return null;
    };
    const rawKeywords = str('cp:keywords') ?? str('keywords') ?? '';
    return {
      title: str('dc:title') ?? str('title'),
      author: str('dc:creator') ?? str('creator'),
      subject: str('dc:subject') ?? str('subject'),
      keywords: rawKeywords
        .split(/[,;]+/)
        .map((k) => k.trim())
        .filter(Boolean)
        .slice(0, 20),
      createdAt: str('dcterms:created') ?? str('created'),
      modifiedAt: str('dcterms:modified') ?? str('modified'),
    };
  } catch {
    return {
      title: null,
      author: null,
      subject: null,
      keywords: [],
      createdAt: null,
      modifiedAt: null,
    };
  }
}

/** Recursively collect text values matching a target XML tag name (e.g. w:t, a:t). */
export function collectTextByTag(node: unknown, tagName: string, out: string[]): void {
  if (node === null || node === undefined) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectTextByTag(item, tagName, out);
    }
    return;
  }
  if (typeof node === 'object') {
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key === tagName) {
        if (typeof value === 'string') {
          out.push(value);
        } else if (typeof value === 'number' || typeof value === 'boolean') {
          out.push(String(value));
        } else if (value && typeof value === 'object') {
          if ('#text' in value && (value as { '#text'?: unknown })['#text'] !== undefined) {
            out.push(String((value as { '#text'?: unknown })['#text']));
          }
          if (Array.isArray(value)) {
            for (const v of value) collectTextByTag(v, tagName, out);
          }
        }
      } else {
        collectTextByTag(value, tagName, out);
      }
    }
  }
}
