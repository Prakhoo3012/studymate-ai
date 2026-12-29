import { z } from 'zod';

// Output schemas for structured AI calls (Gemini or Claude). Kept to plain JSON Schema
// features (no length constraints); sizes are checked after parsing.

export const visionPdfSchema = z.object({
  pages: z.array(
    z.object({
      pageNumber: z.number().describe('1-based page number within the attached PDF'),
      extractedText: z.string().describe('All readable text on the page that is part of images or scans'),
      visualDescription: z.string().describe('What diagrams, charts, figures or images show; empty if none'),
      hasDiagram: z.boolean(),
    }),
  ),
});

export const visionSlideSchema = z.object({
  extractedText: z.string().describe('Text that appears inside the images'),
  visualDescription: z.string().describe('What the images/diagrams show and mean in context; empty if decorative'),
  hasDiagram: z.boolean(),
});

export const DIFFICULTY_VALUES = ['beginner', 'intermediate', 'advanced'];

export const outlineSchema = z.object({
  topics: z.array(
    z.object({
      title: z.string(),
      summary: z.string().describe('2-3 sentences on what the topic covers'),
      difficulty: z.enum(DIFFICULTY_VALUES),
      prerequisites: z.array(z.string()).describe('Concepts the student should know first'),
      sources: z.array(z.string()).describe('Slide keys such as "D1-S4"'),
      subtopics: z.array(
        z.object({
          title: z.string(),
          summary: z.string(),
          sources: z.array(z.string()),
        }),
      ),
    }),
  ),
});

export const SECTION_TYPES = [
  'overview',
  'prerequisite',
  'explanation',
  'formula',
  'derivation',
  'diagram',
  'example',
  'worked_example',
  'practice',
  'summary',
  'recap',
];

export const lessonSchema = z.object({
  title: z.string(),
  summary: z.string().describe('One or two sentences'),
  sections: z.array(
    z.object({
      kind: z
        .enum(['professor', 'supplementary'])
        .describe('professor = explains what is on the slides; supplementary = added by the AI'),
      type: z.enum(SECTION_TYPES),
      heading: z.string(),
      body: z.string().describe('Markdown; LaTeX math in $...$ or $$...$$'),
      sourceKeys: z.array(z.string()).describe('Keys of the course material used, e.g. "S1"'),
    }),
  ),
  keyTerms: z.array(z.object({ term: z.string(), definition: z.string() })),
  followUpQuestions: z.array(z.string()).describe('Questions the student could ask next'),
});

export const QUESTION_TYPES = ['mcq', 'true_false', 'short_answer', 'numerical'];

export const questionsSchema = z.object({
  questions: z.array(
    z.object({
      type: z.enum(QUESTION_TYPES),
      difficulty: z.enum(DIFFICULTY_VALUES),
      stem: z.string().describe('The question, Markdown + LaTeX allowed'),
      options: z.array(z.string()).describe('Four options for mcq, empty otherwise'),
      correctOptionIndex: z.number().describe('0-based index for mcq, -1 otherwise'),
      correctBoolean: z.boolean().nullable().describe('Answer for true_false, null otherwise'),
      modelAnswer: z.string().describe('Model answer for short_answer; short final answer for others'),
      numericAnswer: z.number().nullable().describe('Final numeric value for numerical, null otherwise'),
      numericExpression: z
        .string()
        .describe('numerical only: arithmetic expression that evaluates to numericAnswer; empty otherwise'),
      unit: z.string().describe('Unit of the numeric answer, empty if none'),
      tolerancePercent: z.number().describe('Accepted relative error in percent for numerical, e.g. 1'),
      explanation: z.string().describe('Step-by-step solution / why the answer is right'),
      sourceKeys: z.array(z.string()),
    }),
  ),
});

export const gradingSchema = z.object({
  grades: z.array(
    z.object({
      answerId: z.string(),
      score: z.number().describe('0, 0.5 or 1'),
      feedback: z.string().describe('1-3 sentences addressed to the student'),
    }),
  ),
});
