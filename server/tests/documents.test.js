import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { DocumentModel } from '../src/models/index.js';
import { LocalStorageDriver } from '../src/services/storage/LocalStorageDriver.js';
import { exeBytes, legacyPptBytes, pdfBytes, plainZipBytes, pptxBytes } from './fixtures.js';
import { app, createSemester, signUp } from './helpers.js';

const STORAGE_ROOT = path.resolve('./.test-storage');

async function setupSubject(agent, name = 'Physics') {
  const semester = await createSemester(agent, { name: `Sem for ${name}` });
  const res = await agent.post(`/api/semesters/${semester.id}/subjects`).send({ name });
  return { semester, subject: res.body.subject };
}

const upload = (agent, subjectId, buffer, filename) =>
  agent.post(`/api/subjects/${subjectId}/documents`).attach('file', buffer, filename);

async function storedPath(documentId) {
  const record = await DocumentModel.findById(documentId).lean();
  return path.join(STORAGE_ROOT, record.storageKey);
}

describe('document upload', () => {
  it('stores a PDF and queues it for processing without exposing internal fields', async () => {
    const { agent } = await signUp();
    const { subject } = await setupSubject(agent);
    const bytes = pdfBytes('lecture-1');

    const res = await upload(agent, subject.id, bytes, 'Lecture 1 - Kinematics.pdf');
    expect(res.status).toBe(201);
    expect(res.body.document).toMatchObject({
      subjectId: subject.id,
      originalName: 'Lecture 1 - Kinematics.pdf',
      kind: 'pdf',
      mimeType: 'application/pdf',
      sizeBytes: bytes.length,
      status: 'QUEUED',
      pageCount: null,
    });
    expect(res.body.document).not.toHaveProperty('storageKey');
    expect(res.body.document).not.toHaveProperty('sha256');

    // The file is on disk under a server-generated key, not the user's filename.
    const file = await storedPath(res.body.document.id);
    expect(file).not.toContain('Kinematics');
    expect(file.endsWith(`${res.body.document.id}.pdf`)).toBe(true);
    expect(readFileSync(file).equals(bytes)).toBe(true);
  });

  it('accepts PowerPoint (.pptx) files', async () => {
    const { agent } = await signUp();
    const { subject } = await setupSubject(agent);
    const res = await upload(agent, subject.id, pptxBytes(), 'Week 2.PPTX');
    expect(res.status).toBe(201);
    expect(res.body.document.kind).toBe('pptx');
  });

  it('keeps non-ASCII filenames and strips path components', async () => {
    const { agent } = await signUp();
    const { subject } = await setupSubject(agent);
    const unicode = await upload(agent, subject.id, pdfBytes(), 'थर्मोडायनामिक्स नोट्स.pdf');
    expect(unicode.body.document.originalName).toBe('थर्मोडायनामिक्स नोट्स.pdf');

    const traversal = await upload(agent, subject.id, pdfBytes(), '../../etc/evil.pdf');
    expect(traversal.status).toBe(201);
    expect(traversal.body.document.originalName).toBe('evil.pdf');
    expect((await storedPath(traversal.body.document.id)).startsWith(STORAGE_ROOT)).toBe(true);
  });

  it.each([
    ['an old .ppt file', legacyPptBytes(), 'slides.ppt', 415, 'UNSUPPORTED_FILE_TYPE'],
    ['an executable', exeBytes(), 'setup.exe', 415, 'UNSUPPORTED_FILE_TYPE'],
    ['an executable renamed to .pdf', exeBytes(), 'notes.pdf', 415, 'FILE_CONTENT_MISMATCH'],
    ['a Word file renamed to .pptx', plainZipBytes(), 'deck.pptx', 415, 'FILE_CONTENT_MISMATCH'],
    ['a .ppt renamed to .pptx', legacyPptBytes(), 'deck.pptx', 415, 'UNSUPPORTED_FILE_TYPE'],
    ['an empty file', Buffer.alloc(0), 'empty.pdf', 400, 'EMPTY_FILE'],
  ])('rejects %s', async (_label, buffer, filename, status, code) => {
    const { agent } = await signUp();
    const { subject } = await setupSubject(agent);
    const res = await upload(agent, subject.id, buffer, filename);
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
    expect(await DocumentModel.countDocuments()).toBe(0);
  });

  it('explains how to fix an old .ppt file', async () => {
    const { agent } = await signUp();
    const { subject } = await setupSubject(agent);
    const res = await upload(agent, subject.id, legacyPptBytes(), 'slides.ppt');
    expect(res.body.error.message).toMatch(/save it as \.pptx or PDF/);
  });

  it('rejects files over the size limit, requests without a file, and multiple files', async () => {
    const { agent } = await signUp();
    const { subject } = await setupSubject(agent);

    const tooBig = await upload(agent, subject.id, pdfBytes('big', 1.2 * 1024 * 1024), 'big.pdf');
    expect(tooBig.status).toBe(413);
    expect(tooBig.body.error.code).toBe('FILE_TOO_LARGE');

    const noFile = await agent.post(`/api/subjects/${subject.id}/documents`).field('note', 'x');
    expect(noFile.status).toBe(400);
    expect(noFile.body.error.code).toBe('NO_FILE');

    const twoFiles = await agent
      .post(`/api/subjects/${subject.id}/documents`)
      .attach('file', pdfBytes(), 'a.pdf')
      .attach('file', pdfBytes(), 'b.pdf');
    expect(twoFiles.status).toBe(400);
    expect(twoFiles.body.error.code).toBe('INVALID_UPLOAD');
  });

  it('rejects the same file twice in one subject but allows it in another', async () => {
    const { agent } = await signUp();
    const { subject } = await setupSubject(agent, 'Maths');
    const { subject: other } = await setupSubject(agent, 'Chemistry');
    const bytes = pdfBytes('same');

    expect((await upload(agent, subject.id, bytes, 'first.pdf')).status).toBe(201);
    const dup = await upload(agent, subject.id, bytes, 'renamed copy.pdf');
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_DOCUMENT');
    expect(dup.body.error.message).toContain('first.pdf');

    expect((await upload(agent, other.id, bytes, 'first.pdf')).status).toBe(201);
  });

  it('enforces the per-user storage quota', async () => {
    const { agent } = await signUp();
    const { subject } = await setupSubject(agent);
    const nearlyOneMb = 0.9 * 1024 * 1024;
    for (const n of [1, 2, 3]) {
      expect((await upload(agent, subject.id, pdfBytes(`f${n}`, nearlyOneMb), `f${n}.pdf`)).status).toBe(201);
    }
    const over = await upload(agent, subject.id, pdfBytes('f4', nearlyOneMb), 'f4.pdf');
    expect(over.status).toBe(413);
    expect(over.body.error.code).toBe('STORAGE_QUOTA_EXCEEDED');

    const list = await agent.get(`/api/subjects/${subject.id}/documents`);
    expect(list.body.usage).toEqual({ usedBytes: Math.floor(nearlyOneMb) * 3, quotaBytes: 3 * 1024 * 1024 });
  });
});

describe('document access', () => {
  it('lists documents newest first and serves the original file inline or as a download', async () => {
    const { agent } = await signUp();
    const { subject } = await setupSubject(agent);
    const bytes = pdfBytes('serve-me');
    const first = (await upload(agent, subject.id, bytes, 'Unit 1 notes.pdf')).body.document;
    const second = (await upload(agent, subject.id, pptxBytes(), 'Unit 2.pptx')).body.document;

    const list = await agent.get(`/api/subjects/${subject.id}/documents`);
    expect(list.body.documents.map((d) => d.id)).toEqual([second.id, first.id]);

    const one = await agent.get(`/api/documents/${first.id}`);
    expect(one.body.document.originalName).toBe('Unit 1 notes.pdf');

    const inline = await agent.get(`/api/documents/${first.id}/file`).buffer(true);
    expect(inline.status).toBe(200);
    expect(inline.headers['content-type']).toBe('application/pdf');
    expect(inline.headers['content-disposition']).toBe('inline; filename="Unit 1 notes.pdf"');
    expect(inline.headers['cache-control']).toBe('private, no-store');
    expect(Buffer.from(inline.body).equals(bytes)).toBe(true);

    const download = await agent.get(`/api/documents/${first.id}/file?download=1`);
    expect(download.headers['content-disposition']).toMatch(/^attachment;/);
  });

  it('shows document counts on subjects and the dashboard', async () => {
    const { agent } = await signUp();
    const { semester, subject } = await setupSubject(agent);
    await upload(agent, subject.id, pdfBytes(), 'a.pdf');
    await upload(agent, subject.id, pdfBytes(), 'b.pdf');

    const subjects = await agent.get(`/api/semesters/${semester.id}/subjects`);
    expect(subjects.body.subjects[0].documentCount).toBe(2);
    const dashboard = await agent.get('/api/dashboard');
    expect(dashboard.body.stats.documents).toBe(2);
    expect(dashboard.body.recentSubjects[0].documentCount).toBe(2);
  });

  it("never lets another user upload to, list, read, download or delete someone's documents", async () => {
    const owner = await signUp();
    const intruder = await signUp();
    const { subject } = await setupSubject(owner.agent);
    const doc = (await upload(owner.agent, subject.id, pdfBytes(), 'private.pdf')).body.document;

    expect((await upload(intruder.agent, subject.id, pdfBytes(), 'x.pdf')).status).toBe(404);
    expect((await intruder.agent.get(`/api/subjects/${subject.id}/documents`)).status).toBe(404);
    expect((await intruder.agent.get(`/api/documents/${doc.id}`)).status).toBe(404);
    expect((await intruder.agent.get(`/api/documents/${doc.id}/file`)).status).toBe(404);
    expect((await intruder.agent.delete(`/api/documents/${doc.id}`)).status).toBe(404);

    expect((await request(app).get(`/api/documents/${doc.id}/file`)).status).toBe(401);
    expect(await DocumentModel.countDocuments()).toBe(1);
  });
});

describe('document deletion', () => {
  it('deletes the record and the stored file', async () => {
    const { agent } = await signUp();
    const { subject } = await setupSubject(agent);
    const doc = (await upload(agent, subject.id, pdfBytes(), 'gone.pdf')).body.document;
    const file = await storedPath(doc.id);
    expect(existsSync(file)).toBe(true);

    expect((await agent.delete(`/api/documents/${doc.id}`)).status).toBe(204);
    expect(existsSync(file)).toBe(false);
    expect((await agent.get(`/api/documents/${doc.id}`)).status).toBe(404);
  });

  it('deleting a subject deletes its documents and files', async () => {
    const { agent } = await signUp();
    const { subject } = await setupSubject(agent);
    const doc = (await upload(agent, subject.id, pdfBytes(), 'a.pdf')).body.document;
    const file = await storedPath(doc.id);

    const res = await agent.delete(`/api/subjects/${subject.id}`);
    expect(res.body).toEqual({ deletedDocuments: 1 });
    expect(existsSync(file)).toBe(false);
    expect(await DocumentModel.countDocuments()).toBe(0);
  });

  it('deleting a semester deletes documents in every subject, including moved-in subjects', async () => {
    const { agent } = await signUp();
    const { semester, subject } = await setupSubject(agent, 'Maths');
    const { subject: moved } = await setupSubject(agent, 'Physics');
    await agent.patch(`/api/subjects/${moved.id}`).send({ semesterId: semester.id });
    const a = (await upload(agent, subject.id, pdfBytes(), 'a.pdf')).body.document;
    const b = (await upload(agent, moved.id, pdfBytes(), 'b.pdf')).body.document;
    const files = [await storedPath(a.id), await storedPath(b.id)];

    const res = await agent.delete(`/api/semesters/${semester.id}`);
    expect(res.body).toEqual({ deletedSubjects: 2, deletedDocuments: 2 });
    files.forEach((file) => expect(existsSync(file)).toBe(false));
  });
});

describe('LocalStorageDriver', () => {
  it('refuses keys that escape the storage folder', async () => {
    const driver = new LocalStorageDriver(STORAGE_ROOT);
    await expect(driver.put('../outside.txt', Buffer.from('x'))).rejects.toThrow(/outside the storage root/);
    await expect(driver.get('../../etc/passwd')).rejects.toThrow(/outside the storage root/);
  });
});
