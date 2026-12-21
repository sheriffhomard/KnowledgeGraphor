import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  MAX_UPLOAD_BYTES,
  type DocumentFileMeta,
} from '../../shared/schema.ts';
import { NotFoundError, PayloadTooLargeError, ValidationError } from '../errors.ts';

/**
 * Local filesystem document storage abstraction.
 * Stores files using UUID-based storage keys inside a strictly confined base directory.
 * Never trusts user-supplied paths.
 */

export interface FileStorageStats {
  count: number;
  totalBytes: number;
  baseDirectory: string;
}

const ALLOWED_EXTENSIONS_SET = new Set<string>(ALLOWED_UPLOAD_EXTENSIONS);

function sanitizeOriginalFilename(rawName: string): string {
  const base = path
    .basename(rawName)
    .replace(/[\r\n\0"\\]/g, '_')
    .trim();
  const cleaned = base.replace(/[^a-zA-Z0-9._\- ()]/g, '_');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return 'document.txt';
  }
  return cleaned.slice(0, 180);
}

function validateExtension(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (!ext || !ALLOWED_EXTENSIONS_SET.has(ext)) {
    throw new ValidationError(
      `File type "${ext || 'unknown'}" is not allowed. Supported extensions: ${ALLOWED_UPLOAD_EXTENSIONS.join(', ')}`,
    );
  }
  return ext;
}

function sanitizeMimeType(mimeType: string): string {
  const trimmed = mimeType.trim().toLowerCase();
  if (!/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(trimmed)) {
    return 'application/octet-stream';
  }
  return trimmed;
}

export class LocalFileStorage {
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
    fs.mkdirSync(this.baseDir, { recursive: true });
  }

  private resolveSafePath(storageKey: string): string {
    // Enforce strict UUID + allowed extension pattern for storage keys
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$/i.test(storageKey)
    ) {
      throw new ValidationError('Invalid storage key format');
    }
    const resolved = path.resolve(this.baseDir, storageKey);
    if (!resolved.startsWith(this.baseDir + path.sep)) {
      throw new ValidationError('Access outside storage directory is forbidden');
    }
    return resolved;
  }

  public saveBase64File(params: {
    filename: string;
    mimeType: string;
    contentBase64: string;
  }): DocumentFileMeta {
    const safeFilename = sanitizeOriginalFilename(params.filename);
    const ext = validateExtension(safeFilename);
    const safeMime = sanitizeMimeType(params.mimeType);

    // Strip optional data URL prefix safely if client sent one
    const rawBase64 = params.contentBase64.includes(',')
      ? params.contentBase64.slice(params.contentBase64.indexOf(',') + 1)
      : params.contentBase64;

    // Quick length check before decoding to avoid memory blowups
    const estimatedBytes = Math.ceil((rawBase64.length * 3) / 4);
    if (estimatedBytes > MAX_UPLOAD_BYTES + 1024) {
      throw new PayloadTooLargeError(
        `File exceeds maximum allowed size of ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB`,
      );
    }

    const buffer = Buffer.from(rawBase64, 'base64');
    if (buffer.length === 0) {
      throw new ValidationError('Uploaded file is empty or contains invalid base64 data');
    }
    if (buffer.length > MAX_UPLOAD_BYTES) {
      throw new PayloadTooLargeError(
        `File exceeds maximum allowed size of ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB`,
      );
    }

    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const storageKey = `${crypto.randomUUID()}${ext}`;
    const targetPath = this.resolveSafePath(storageKey);

    fs.writeFileSync(targetPath, buffer);

    return {
      storageKey,
      originalFilename: safeFilename,
      mimeType: safeMime,
      sizeBytes: buffer.length,
      sha256,
      uploadedAt: new Date().toISOString(),
    };
  }

  public readFileBuffer(storageKey: string): Buffer {
    const targetPath = this.resolveSafePath(storageKey);
    if (!fs.existsSync(targetPath)) {
      throw new NotFoundError('Stored document file not found on disk');
    }
    return fs.readFileSync(targetPath);
  }

  public deleteFile(storageKey: string): boolean {
    const targetPath = this.resolveSafePath(storageKey);
    if (!fs.existsSync(targetPath)) {
      return false;
    }
    fs.unlinkSync(targetPath);
    return true;
  }

  public getStats(): FileStorageStats {
    if (!fs.existsSync(this.baseDir)) {
      return { count: 0, totalBytes: 0, baseDirectory: path.basename(this.baseDir) };
    }
    const entries = fs.readdirSync(this.baseDir, { withFileTypes: true });
    let count = 0;
    let totalBytes = 0;
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const fullPath = path.resolve(this.baseDir, entry.name);
      if (!fullPath.startsWith(this.baseDir + path.sep)) continue;
      const stat = fs.statSync(fullPath);
      count += 1;
      totalBytes += stat.size;
    }
    return {
      count,
      totalBytes,
      baseDirectory: 'data/files',
    };
  }
}
