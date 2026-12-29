/**
 * Deterministic stand-ins for the AI provider (Gemini/Claude) and Voyage, used by the automated tests
 * (AI_PROVIDER=fake / EMBEDDING_PROVIDER=fake). They never call the network.
 */

const overrides = new Map();

/** Tests can replace the canned answer for a task. */
export function setFakeHandler(task, handler) {
  if (handler) overrides.set(task, handler);
  else overrides.delete(task);
}

function defaultStructured(task, input) {
  switch (task) {
    case 'vision-pdf':
      return {
        pages: input.pageNumbers.map((_n, index) => ({
          pageNumber: index + 1,
          extractedText: `Text read from scanned page ${input.pageNumbers[index]}`,
          visualDescription: 'A labelled diagram.',
          hasDiagram: true,
        })),
      };
    case 'vision-slide':
      return { extractedText: '', visualDescription: 'A diagram illustrating the slide.', hasDiagram: true };
    case 'course-outline': {
      const byDoc = new Map();
      for (const slide of input.slides) {
        const doc = slide.key.split('-')[0];
        byDoc.set(doc, [...(byDoc.get(doc) ?? []), slide]);
      }
      return {
        topics: [...byDoc.values()].map((slides) => ({
          title: slides[0]?.title || 'Topic',
          summary: `Covers ${slides.length} slides.`,
          difficulty: 'intermediate',
          prerequisites: ['Basic algebra'],
          sources: slides.map((s) => s.key),
          subtopics: slides.map((s) => ({ title: s.title || s.key, summary: 'Subtopic.', sources: [s.key] })),
        })),
      };
    }
    case 'slide-lesson':
    case 'topic-lesson':
      return {
        title: `Lesson: ${input.title ?? 'Slide'}`,
        summary: 'A short summary.',
        sections: [
          {
            kind: 'professor',
            type: 'explanation',
            heading: 'What the slide says',
            body: 'Explanation with $E=mc^2$.',
            sourceKeys: ['S1'],
          },
          { kind: 'supplementary', type: 'example', heading: 'Example', body: 'An everyday example.', sourceKeys: [] },
          ...(task === 'topic-lesson'
            ? [
                {
                  kind: 'supplementary',
                  type: 'worked_example',
                  heading: 'Worked example',
                  body: 'Step 1…',
                  sourceKeys: ['S1'],
                },
              ]
            : []),
        ],
        keyTerms: [{ term: 'Term', definition: 'Definition' }],
        followUpQuestions: ['Why does this work?'],
      };
    case 'questions': {
      const count = Number(input.count ?? 4);
      const kinds = ['mcq', 'true_false', 'numerical', 'short_answer'];
      return {
        questions: Array.from({ length: count }, (_v, i) => {
          const type = kinds[i % kinds.length];
          return {
            type,
            difficulty: input.difficulty ?? 'intermediate',
            stem: `Question ${i + 1} (${type})`,
            options: type === 'mcq' ? ['A', 'B', 'C', 'D'] : [],
            correctOptionIndex: type === 'mcq' ? 2 : -1,
            correctBoolean: type === 'true_false' ? true : null,
            modelAnswer: type === 'short_answer' ? 'inertia' : '',
            numericAnswer: type === 'numerical' ? 10 : null,
            numericExpression: type === 'numerical' ? '2*3+4' : '',
            unit: type === 'numerical' ? 'm' : '',
            tolerancePercent: 1,
            explanation: 'Because.',
            sourceKeys: ['S1'],
          };
        }),
      };
    }
    case 'grade-short-answers':
      return {
        grades: input.answers.map((a) => ({
          answerId: a.answerId,
          score: a.response.toLowerCase().includes(a.modelAnswer.toLowerCase()) ? 1 : 0,
          feedback: 'Feedback.',
        })),
      };
    default:
      throw new Error(`Fake AI has no answer for ${task}`);
  }
}

export class FakeAIProvider {
  name = 'fake';
  model = 'fake-model';

  async generateStructured(request) {
    const override = overrides.get(request.task);
    const raw = override ? override(request) : defaultStructured(request.task, request.input ?? {});
    // Validate exactly like the real provider's schema enforcement.
    return request.schema.parse(raw);
  }

  async streamText(request, onText) {
    const override = overrides.get(request.task);
    const text = override ? String(override(request)) : 'According to your slides [S1], the answer is explained here.';
    for (const piece of text.match(/.{1,12}/gs) ?? []) {
      onText(piece);
      // Paced like a real stream, so streaming through proxies can be checked.
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    return text;
  }
}

/** Hashed bag-of-words vectors: similar texts get similar vectors, without any network. */
export class FakeEmbeddings {
  name = 'fake';
  model = 'fake-embeddings';
  dimensions;
  constructor(dimensions) {
    this.dimensions = dimensions;
  }

  async embed(texts) {
    return texts.map((text) => {
      const vector = new Array(this.dimensions).fill(0);
      for (const word of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
        let hash = 0;
        for (const char of word) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
        vector[hash % this.dimensions] += 1;
      }
      const norm = Math.hypot(...vector) || 1;
      return vector.map((value) => value / norm);
    });
  }
}
