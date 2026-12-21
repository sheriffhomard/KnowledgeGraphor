import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import JSZip from 'jszip';
import { ValidationError } from '../server/errors.ts';
import { ExtractionPipeline } from '../server/extraction/pipeline.ts';
import { DocumentRepository } from '../server/repositories/documentRepository.ts';
import { DocumentJobWorker } from '../server/services/documentJobWorker.ts';
import { DocumentService } from '../server/services/documentService.ts';
import { LocalFileStorage } from '../server/storage/localFileStorage.ts';

function buildHarness() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kg-docs-test-'));
  const repo = new DocumentRepository(path.join(tmpDir, 'documents-store.json'));
  const storage = new LocalFileStorage(path.join(tmpDir, 'files'));
  const pipeline = new ExtractionPipeline();
  const worker = new DocumentJobWorker({ repo, storage, pipeline });
  const service = new DocumentService({ repo, storage, worker });
  return { tmpDir, repo, storage, pipeline, worker, service };
}

/** Builds a minimal valid single-page PDF 1.4 containing extractable ASCII text. */
function makeMinimalPdf(text: string): Buffer {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >> endobj',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    `5 0 obj << /Length ${Buffer.byteLength(stream, 'utf-8')} >> stream\n${stream}\nendstream endobj`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf-8'));
    pdf += `${obj}\n`;
  }
  const xrefStart = Buffer.byteLength(pdf, 'utf-8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf-8');
}

async function makeMinimalDocx(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
     <cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"
       xmlns:dc="http://purl.org/dc/elements/1.1/">
       <dc:title>DOCX Design Spec</dc:title>
       <dc:creator>Elena Novak</dc:creator>
     </cp:coreProperties>`,
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
     <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
       <w:body>
         <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Architecture Overview</w:t></w:r></w:p>
         <w:p><w:r><w:t>This document describes the modular document pipeline for small businesses.</w:t></w:r></w:p>
       </w:body>
     </w:document>`,
  );
  return zip.generateAsync({ type: 'nodebuffer' });
}

async function makeMinimalPptx(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
     <cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"
       xmlns:dc="http://purl.org/dc/elements/1.1/">
       <dc:title>Quarterly Briefing</dc:title>
     </cp:coreProperties>`,
  );
  zip.file(
    'ppt/slides/slide1.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
     <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
            xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
       <p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Slide One Revenue Review</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>
     </p:sld>`,
  );
  zip.file(
    'ppt/slides/slide2.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
     <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
            xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
       <p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Next Steps And Roadmap</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>
     </p:sld>`,
  );
  return zip.generateAsync({ type: 'nodebuffer' });
}

async function makeMinimalXlsx(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
     <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
       <sheets><sheet name="Summary" sheetId="1" r:id="rId1"/></sheets>
     </workbook>`,
  );
  zip.file(
    'xl/sharedStrings.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
     <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
       <si><t>Department</t></si>
       <si><t>Budget</t></si>
       <si><t>Engineering</t></si>
     </sst>`,
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
     <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
       <sheetData>
         <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
         <row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>42000</v></c></row>
       </sheetData>
     </worksheet>`,
  );
  return zip.generateAsync({ type: 'nodebuffer' });
}

describe('Document Management & Modular Extraction Pipeline', () => {
  let harness: ReturnType<typeof buildHarness>;

  beforeEach(() => {
    harness = buildHarness();
  });

  afterEach(() => {
    fs.rmSync(harness.tmpDir, { recursive: true, force: true });
  });

  it('starts empty with zero fake documents or collections', () => {
    const library = harness.service.listLibrary();
    assert.equal(library.totalCount, 0);
    assert.equal(library.collections.length, 0);
    assert.ok(library.documentTypes.length > 0);
  });

  it('imports and extracts all 8 supported formats accurately', async () => {
    const fixtures: Array<{
      filename: string;
      mimeType: string;
      buffer: Buffer;
      expectText: string;
      checkDetail?: (detail: ReturnType<DocumentService['getDocumentDetail']>) => void;
    }> = [
      {
        filename: 'notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from(
          'This document explains how the knowledge system stores text and metadata for teams.',
          'utf-8',
        ),
        expectText: 'knowledge system',
        checkDetail: (d) => assert.equal(d.document.extractedMetadata.detectedLanguage, 'en'),
      },
      {
        filename: 'guide.md',
        mimeType: 'text/markdown',
        buffer: Buffer.from(
          '# Guide de configuration\n\nLes documents sont stockés dans le système avec des identifiants uniques pour les utilisateurs.\n\n## Sécurité\n\nChaque fichier est vérifié.',
          'utf-8',
        ),
        expectText: 'Guide de configuration',
        checkDetail: (d) => {
          assert.equal(d.document.extractedMetadata.title, 'Guide de configuration');
          assert.equal(d.document.structure.length, 2);
          assert.equal(d.document.extractedMetadata.detectedLanguage, 'fr');
        },
      },
      {
        filename: 'report.html',
        mimeType: 'text/html',
        buffer: Buffer.from(
          '<html lang="en"><head><title>HTML Report</title><meta name="author" content="Alice"/></head><body><script>alert(1)</script><h1>Summary</h1><p>Clean extracted body text for preview.</p></body></html>',
          'utf-8',
        ),
        expectText: 'Clean extracted body text',
        checkDetail: (d) => {
          assert.equal(d.extractedText.includes('alert(1)'), false);
          assert.equal(d.document.extractedMetadata.author, 'Alice');
        },
      },
      {
        filename: 'ledger.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('Name,Role,Amount\n"Alice, A.",Lead,1500\nBob,Analyst,900\n', 'utf-8'),
        expectText: 'Alice, A.',
        checkDetail: (d) => assert.equal(d.document.extractedMetadata.rowCount, 2),
      },
      {
        filename: 'brief.pdf',
        mimeType: 'application/pdf',
        buffer: makeMinimalPdf('KnowledgeGraphor PDF Extraction Test'),
        expectText: 'KnowledgeGraphor PDF Extraction Test',
        checkDetail: (d) => {
          assert.equal(d.document.extractedMetadata.pageCount, 1);
          assert.equal(d.document.extractedMetadata.ocrRequired, false);
        },
      },
      {
        filename: 'spec.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: await makeMinimalDocx(),
        expectText: 'Architecture Overview',
        checkDetail: (d) => {
          assert.equal(d.document.extractedMetadata.title, 'DOCX Design Spec');
          assert.equal(d.document.extractedMetadata.author, 'Elena Novak');
        },
      },
      {
        filename: 'deck.pptx',
        mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        buffer: await makeMinimalPptx(),
        expectText: 'Slide One Revenue Review',
        checkDetail: (d) => {
          assert.equal(d.document.extractedMetadata.slideCount, 2);
          assert.equal(d.chunks.length, 2);
        },
      },
      {
        filename: 'budget.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: await makeMinimalXlsx(),
        expectText: 'Engineering | 42000',
        checkDetail: (d) => {
          assert.equal(d.document.extractedMetadata.sheetCount, 1);
          assert.equal(d.document.extractedMetadata.rowCount, 2);
        },
      },
    ];

    for (const fixture of fixtures) {
      const imported = harness.service.importDocument(
        {
          filename: fixture.filename,
          mimeType: fixture.mimeType,
          contentBase64: fixture.buffer.toString('base64'),
          ocrRequested: false,
          allowDuplicate: false,
        },
        { autoStartWorker: false },
      );

      assert.equal(imported.duplicate, false, `Expected ${fixture.filename} to import`);
      assert.ok(imported.document);
      assert.ok(imported.job);

      await harness.worker.processJob(imported.job!.id);

      const detail = harness.service.getDocumentDetail(imported.document!.id);
      assert.equal(
        detail.document.processingStatus,
        'COMPLETED',
        `Expected ${fixture.filename} to complete`,
      );
      assert.ok(
        detail.extractedText.includes(fixture.expectText),
        `Expected "${fixture.expectText}" inside ${fixture.filename}`,
      );
      assert.ok(detail.chunks.length >= 1);
      assert.equal(detail.document.aiMetadata.status, 'NOT_RUN');
      fixture.checkDetail?.(detail);
    }
  });

  it('rejects unsupported file extensions', () => {
    assert.throws(
      () =>
        harness.service.importDocument(
          {
            filename: 'malware.exe',
            mimeType: 'application/octet-stream',
            contentBase64: Buffer.from('MZ').toString('base64'),
            ocrRequested: false,
            allowDuplicate: false,
          },
          { autoStartWorker: false },
        ),
      ValidationError,
    );
  });

  it('detects SHA-256 duplicates and blocks them unless allowDuplicate is true', () => {
    const content = Buffer.from('Exact duplicate document content').toString('base64');
    const first = harness.service.importDocument(
      {
        filename: 'original.txt',
        mimeType: 'text/plain',
        contentBase64: content,
        ocrRequested: false,
        allowDuplicate: false,
      },
      { autoStartWorker: false },
    );
    assert.equal(first.duplicate, false);

    const dup = harness.service.importDocument(
      {
        filename: 'copy.txt',
        mimeType: 'text/plain',
        contentBase64: content,
        ocrRequested: false,
        allowDuplicate: false,
      },
      { autoStartWorker: false },
    );
    assert.equal(dup.duplicate, true);
    assert.equal(dup.duplicateOf?.id, first.document?.id);

    const forced = harness.service.importDocument(
      {
        filename: 'copy-allowed.txt',
        mimeType: 'text/plain',
        contentBase64: content,
        ocrRequested: false,
        allowDuplicate: true,
      },
      { autoStartWorker: false },
    );
    assert.equal(forced.duplicate, false);
  });

  it('handles failed extraction and supports retryable idempotent recovery', async () => {
    // Upload corrupted DOCX bytes to trigger extraction failure
    const imported = harness.service.importDocument(
      {
        filename: 'corrupt.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        contentBase64: Buffer.from('not a real zip archive').toString('base64'),
        ocrRequested: false,
        allowDuplicate: false,
      },
      { autoStartWorker: false },
    );
    const jobId = imported.job!.id;
    const failed = await harness.worker.processJob(jobId);
    assert.equal(failed?.status, 'FAILED');
    assert.ok(failed?.lastError);
    assert.equal(failed?.attempts, 1);

    // Retry re-queues job cleanly and increments attempts
    const retried = harness.service.retryJob(jobId, { autoStartWorker: false });
    assert.equal(retried.status, 'QUEUED');
    const failedAgain = await harness.worker.processJob(jobId);
    assert.equal(failedAgain?.status, 'FAILED');
    assert.equal(failedAgain?.attempts, 2);

    // Uploading a valid new version completes cleanly and preserves v1
    const validDocx = await makeMinimalDocx();
    const updated = harness.service.uploadNewVersion(
      imported.document!.id,
      {
        filename: 'fixed.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        contentBase64: validDocx.toString('base64'),
        notes: 'Replaced corrupted archive',
      },
      { autoStartWorker: false },
    );
    const done = await harness.worker.processJob(updated.job.id);
    assert.equal(done?.status, 'COMPLETED');

    // Re-running a completed job is an idempotent no-op
    const replay = await harness.worker.processJob(updated.job.id);
    assert.equal(replay?.attempts, 1);

    const detail = harness.service.getDocumentDetail(imported.document!.id);
    assert.equal(detail.versions.length, 2);
  });

  it('persists collections, editable user metadata, and deletes stored files cleanly', async () => {
    const col = harness.service.createCollection({
      name: 'Legal Review',
      description: 'Contracts awaiting review',
    });

    const imported = harness.service.importDocument(
      {
        filename: 'policy.txt',
        mimeType: 'text/plain',
        contentBase64: Buffer.from('Retention policy for compliance').toString('base64'),
        collectionIds: [col.id],
        ocrRequested: false,
        allowDuplicate: false,
      },
      { autoStartWorker: false },
    );
    await harness.worker.processJob(imported.job!.id);

    const updated = harness.service.updateMetadata(imported.document!.id, {
      title: 'Updated Policy Title',
      authors: ['Alice Martin'],
      tags: ['compliance', '2026'],
      customFields: { owner: 'Legal' },
    });
    assert.equal(updated.userMetadata.title, 'Updated Policy Title');
    assert.deepEqual(updated.userMetadata.authors, ['Alice Martin']);
    assert.deepEqual(updated.collectionIds, [col.id]);

    const filtered = harness.service.listLibrary({ collectionId: col.id, query: 'compliance' });
    assert.equal(filtered.documents.length, 1);

    const download = harness.service.getDownloadPayload(imported.document!.id);
    assert.equal(download.buffer.toString('utf-8'), 'Retention policy for compliance');

    assert.equal(harness.storage.getStats().count, 1);
    harness.service.deleteDocument(imported.document!.id);
    assert.equal(harness.storage.getStats().count, 0);
    assert.equal(harness.service.listLibrary().totalCount, 0);
  });
});
