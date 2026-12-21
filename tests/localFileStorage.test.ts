import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { ValidationError } from '../server/errors.ts';
import { LocalFileStorage } from '../server/storage/localFileStorage.ts';

describe('LocalFileStorage', () => {
  let tmpDir: string;
  let storage: LocalFileStorage;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kg-files-test-'));
    storage = new LocalFileStorage(tmpDir);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('saves allowed file with UUID storage key and SHA-256 checksum', () => {
    const content = Buffer.from('# KnowledgeGraphor\nNotes', 'utf-8');
    const meta = storage.saveBase64File({
      filename: '../../notes.md',
      mimeType: 'text/markdown',
      contentBase64: content.toString('base64'),
    });

    assert.equal(meta.originalFilename, 'notes.md');
    assert.match(meta.storageKey, /^[0-9a-f-]{36}\.md$/i);
    assert.equal(meta.sizeBytes, content.byteLength);
    assert.equal(meta.sha256.length, 64);

    const readBack = storage.readFileBuffer(meta.storageKey);
    assert.equal(readBack.toString('utf-8'), content.toString('utf-8'));
  });

  it('rejects unsupported file extensions', () => {
    assert.throws(
      () =>
        storage.saveBase64File({
          filename: 'script.sh',
          mimeType: 'text/plain',
          contentBase64: Buffer.from('echo hi').toString('base64'),
        }),
      ValidationError,
    );
  });

  it('blocks path traversal attempts on read and delete', () => {
    assert.throws(() => storage.readFileBuffer('../secret.txt'), ValidationError);
    assert.throws(() => storage.deleteFile('../../etc/passwd'), ValidationError);
  });
});
