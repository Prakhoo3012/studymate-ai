import { afterEach, describe, expect, it } from 'vitest';
import { setFakeHandler } from '../src/ai/fake.js';
import { ContentChunk, Slide, Topic } from '../src/models/index.js';
import { waitForJobs } from '../src/queues/index.js';
import { searchSubject } from '../src/services/retrieval.service.js';
import { pdfBytes, realPdf, realPptx } from './fixtures.js';
import { createSubject, signUp, uploadFile } from './helpers.js';
import { Types } from 'mongoose';

afterEach(() => {
  setFakeHandler('vision-pdf', null);
  setFakeHandler('course-outline', null);
});

const lecturePdf = () =>
  realPdf([
    {
      title: 'Newton Laws of Motion',
      lines: [
        'First law: a body keeps its velocity unless a force acts',
        'Second law: force equals mass times acceleration',
      ],
    },
    { title: 'Momentum', lines: ['Momentum p equals m times v', 'Conserved in collisions'] },
    {}, // a "scanned" page: no text layer, so vision reads it
  ]);

describe('document processing pipeline', () => {
  it('extracts, analyses scans, chunks, embeds and builds an outline in the background', async () => {
    const { agent } = await signUp();
    const subject = await createSubject(agent);
    const uploaded = await uploadFile(agent, subject.id, await lecturePdf(), 'lecture1.pdf');
    expect(uploaded.status).toBe('QUEUED');

    await waitForJobs();

    const doc = (await agent.get(`/api/documents/${uploaded.id}`)).body.document;
    expect(doc).toMatchObject({
      status: 'COMPLETED',
      stage: 'done',
      progress: 100,
      pageCount: 3,
      processingError: null,
    });

    const { body } = await agent.get(`/api/documents/${uploaded.id}/slides`);
    expect(body.slides).toHaveLength(3);
    expect(body.slides[0]).toMatchObject({ slideNumber: 1, title: 'Newton Laws of Motion' });
    // The fake vision model "read" the blank page.
    expect(body.slides[2].ocrText).toBe('Text read from scanned page 3');
    expect(body.slides[2].hasDiagram).toBe(true);
    expect(body.slides[0]).not.toHaveProperty('userId');

    const chunks = await ContentChunk.find({ documentId: uploaded.id }).select('+embedding').lean();
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks.every((c) => c.embedding.length === 256)).toBe(true);

    const outline = (await agent.get(`/api/subjects/${subject.id}/outline`)).body.outline;
    expect(outline.status).toBe('ready');
    expect(outline.topics).toHaveLength(1);
    expect(outline.topics[0].sources[0]).toEqual({
      documentId: uploaded.id,
      documentName: 'lecture1.pdf',
      slideNumber: 1,
    });
    expect(outline.topics[0].subtopics.length).toBeGreaterThan(0);

    const subjectRes = await agent.get(`/api/subjects/${subject.id}`);
    expect(subjectRes.body.subject.outlineStatus).toBe('ready');
  });

  it('retrieves the most relevant slides for a question', async () => {
    const { agent, user } = await signUp();
    const subject = await createSubject(agent);
    await uploadFile(agent, subject.id, await lecturePdf(), 'lecture1.pdf');
    await waitForJobs();
    const hits = await searchSubject(
      new Types.ObjectId(user.id),
      new Types.ObjectId(subject.id),
      'what is momentum conserved in collisions',
      2,
    );
    expect(hits[0].text).toContain('Momentum');
  });

  it('processes PowerPoint files, storing slide images behind auth', async () => {
    const { agent } = await signUp();
    const intruder = await signUp();
    const subject = await createSubject(agent);
    const deck = realPptx([
      { title: 'Circuits', bullets: [{ text: 'Current flows from + to -' }], notes: 'Draw on board' },
      { title: 'Diagram', image: true },
    ]);
    const uploaded = await uploadFile(agent, subject.id, deck, 'circuits.pptx');
    await waitForJobs();

    const { body } = await agent.get(`/api/documents/${uploaded.id}/slides`);
    expect(body.document.status).toBe('COMPLETED');
    expect(body.slides[0].notes).toBe('Draw on board');
    expect(body.slides[1].visualDescription).toBe('A diagram illustrating the slide.');
    const url = body.slides[1].images[0].url;
    expect(url).toBe(`/api/documents/${uploaded.id}/slides/2/images/1`);

    const image = await agent.get(url);
    expect(image.status).toBe(200);
    expect(image.headers['content-type']).toBe('image/png');
    expect((await intruder.agent.get(url)).status).toBe(404);
    expect((await intruder.agent.get(`/api/documents/${uploaded.id}/slides`)).status).toBe(404);
    expect((await agent.get(`/api/documents/${uploaded.id}/slides/2/images/9`)).status).toBe(404);
  });

  it('marks unreadable files FAILED with a clear reason, and can reprocess', async () => {
    const { agent } = await signUp();
    const subject = await createSubject(agent);
    const bad = await uploadFile(agent, subject.id, pdfBytes(), 'broken.pdf');
    await waitForJobs();
    const doc = (await agent.get(`/api/documents/${bad.id}`)).body.document;
    expect(doc.status).toBe('FAILED');
    expect(doc.processingError).toMatch(/could not be read/);

    const again = await agent.post(`/api/documents/${bad.id}/reprocess`);
    expect(again.status).toBe(202);
    expect(again.body.document.status).toBe('QUEUED');
    await waitForJobs();
    expect((await agent.get(`/api/documents/${bad.id}`)).body.document.status).toBe('FAILED');
    // The outline never built from nothing.
    expect((await agent.get(`/api/subjects/${subject.id}/outline`)).body.outline.status).toBe('none');
  });

  it('records vision failures as warnings instead of failing the file', async () => {
    setFakeHandler('vision-pdf', () => {
      throw new Error('vision down');
    });
    const { agent } = await signUp();
    const subject = await createSubject(agent);
    const uploaded = await uploadFile(agent, subject.id, await lecturePdf(), 'lecture.pdf');
    await waitForJobs();
    const doc = (await agent.get(`/api/documents/${uploaded.id}`)).body.document;
    expect(doc.status).toBe('COMPLETED');
    expect(doc.warnings.join(' ')).toMatch(/could not be analysed/);
  });

  it('reports outline failures on the subject', async () => {
    setFakeHandler('course-outline', () => ({ topics: [] }));
    const { agent } = await signUp();
    const subject = await createSubject(agent);
    await uploadFile(agent, subject.id, await lecturePdf(), 'lecture.pdf');
    await waitForJobs();
    const outline = (await agent.get(`/api/subjects/${subject.id}/outline`)).body.outline;
    expect(outline.status).toBe('failed');
    expect(outline.error).toMatch(/could not find topics/);
  });

  it('deleting a document removes its slides, chunks and topics; deleting the subject removes the rest', async () => {
    const { agent } = await signUp();
    const subject = await createSubject(agent);
    const first = await uploadFile(agent, subject.id, await lecturePdf(), 'a.pdf');
    const second = await uploadFile(
      agent,
      subject.id,
      realPptx([{ title: 'Waves', bullets: [{ text: 'Amplitude and frequency' }] }]),
      'b.pptx',
    );
    await waitForJobs();
    expect((await agent.get(`/api/subjects/${subject.id}/outline`)).body.outline.topics).toHaveLength(2);

    expect((await agent.delete(`/api/documents/${first.id}`)).status).toBe(204);
    await waitForJobs();
    expect(await Slide.countDocuments({ documentId: first.id })).toBe(0);
    expect(await ContentChunk.countDocuments({ documentId: first.id })).toBe(0);
    const outline = (await agent.get(`/api/subjects/${subject.id}/outline`)).body.outline;
    expect(outline.topics).toHaveLength(1);
    expect(outline.topics[0].sources[0].documentId).toBe(second.id);

    expect((await agent.delete(`/api/subjects/${subject.id}`)).status).toBe(200);
    expect(await Slide.countDocuments({ subjectId: subject.id })).toBe(0);
    expect(await Topic.countDocuments({ subjectId: subject.id })).toBe(0);
  });

  it('reports which AI features are configured on /health', async () => {
    const { agent } = await signUp();
    const res = await agent.get('/api/health');
    expect(res.body.features).toEqual({
      ai: true,
      aiProvider: 'fake',
      aiKeyName: 'GEMINI_API_KEY',
      semanticSearch: true,
      queue: 'inline',
    });
  });
});
