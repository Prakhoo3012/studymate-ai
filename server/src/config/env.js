import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const booleanString = z.enum(['true', 'false']).transform((value) => value === 'true');

/** Treat `KEY=` (empty) in .env files the same as an unset variable. */
const emptyAsUndefined = (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value);
const optionalString = z.preprocess(emptyAsUndefined, z.string().trim().optional());

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
    /** Optional DNS servers for Node (comma-separated IPs), for networks where Node cannot resolve mongodb+srv addresses. */
    DNS_SERVERS: optionalString,
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long'),
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    // On Render, defaults to the service's own public URL (RENDER_EXTERNAL_URL).
    CLIENT_ORIGIN: z
      .preprocess(emptyAsUndefined, z.string().optional())
      .transform((value) => value ?? process.env.RENDER_EXTERNAL_URL ?? 'http://localhost:3000')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim().replace(/\/$/, ''))
          .filter(Boolean),
      ),
    /** Serve the built React app (client/dist) from Express. Defaults to on in production. */
    SERVE_CLIENT: booleanString.optional(),
    CLIENT_DIST_DIR: z.string().default('../client/dist'),
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(1),
    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
    RATE_LIMIT_ENABLED: booleanString.default(true),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

    // ─── File storage ─────────────────────────────────────────────────────
    STORAGE_DRIVER: z.enum(['local', 's3', 'gridfs']).default('local'),
    STORAGE_LOCAL_DIR: z.string().default('./storage'),
    S3_ENDPOINT: z.preprocess(emptyAsUndefined, z.url().optional()),
    S3_REGION: z.string().default('auto'),
    S3_BUCKET: optionalString,
    S3_ACCESS_KEY_ID: optionalString,
    S3_SECRET_ACCESS_KEY: optionalString,
    S3_FORCE_PATH_STYLE: booleanString.default(false),
    MAX_UPLOAD_MB: z.coerce.number().positive().max(500).default(50),
    USER_STORAGE_QUOTA_MB: z.coerce.number().positive().default(1024),

    // ─── AI teacher (Gemini by default, or Claude) ───────────────────────
    AI_PROVIDER: z.enum(['gemini', 'anthropic', 'fake']).default('gemini'),
    GEMINI_API_KEY: optionalString,
    GEMINI_MODEL: z.string().default('gemini-3.8-flash'),
    /** Used when GEMINI_MODEL is overloaded (503). Empty turns the fallback off. */
    GEMINI_FALLBACK_MODEL: z.preprocess((v) => (v === undefined ? 'gemini-3.5-flash-lite' : v), z.string().trim()),
    ANTHROPIC_API_KEY: optionalString,
    /** Claude model, used when AI_PROVIDER=anthropic. */
    AI_MODEL: z.string().default('claude-opus-5-6'),
    AI_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('medium'),
    // Scanned pages / slide images analysed with vision, per document.
    VISION_MAX_PAGES_PER_DOCUMENT: z.coerce.number().int().min(0).max(500).default(60),

    // ─── Embeddings (Voyage AI) ───────────────────────────────────────────
    EMBEDDING_PROVIDER: z.enum(['voyage', 'fake']).default('voyage'),
    VOYAGE_API_KEY: optionalString,
    EMBEDDING_MODEL: z.string().default('voyage-4'),
    EMBEDDING_DIMENSIONS: z.coerce
      .number()
      .int()
      .refine((value) => [256, 512, 1024, 2048].includes(value), 'Use 256, 512, 1024 or 2048')
      .default(1024),
    // atlas: MongoDB Atlas Vector Search. local: brute-force similarity in the API (tests, small data).
    VECTOR_SEARCH: z.enum(['atlas', 'local']).default('atlas'),

    // ─── Background jobs ──────────────────────────────────────────────────
    REDIS_URL: optionalString,
    // bullmq: Redis-backed queue + separate worker process. inline: run jobs in the API process.
    QUEUE_DRIVER: z.preprocess(emptyAsUndefined, z.enum(['bullmq', 'inline']).optional()),
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(2),
    /** Wait this long after an upload before rebuilding the course outline, so batches rebuild once. */
    OUTLINE_DEBOUNCE_MS: z.coerce.number().int().min(0).max(600_000).default(8000),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === 'production' && value.BCRYPT_ROUNDS < 10) {
      ctx.addIssue({
        code: 'custom',
        path: ['BCRYPT_ROUNDS'],
        message: 'BCRYPT_ROUNDS must be at least 10 in production',
      });
    }
    if (value.NODE_ENV === 'production' && value.JWT_SECRET.includes('change-me')) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'Replace the example JWT_SECRET before running in production',
      });
    }
    if (value.NODE_ENV === 'production' && (value.AI_PROVIDER === 'fake' || value.EMBEDDING_PROVIDER === 'fake')) {
      ctx.addIssue({
        code: 'custom',
        path: ['AI_PROVIDER'],
        message: 'The fake AI providers are for tests only and cannot run in production',
      });
    }
    if (value.QUEUE_DRIVER === 'bullmq' && !value.REDIS_URL) {
      ctx.addIssue({ code: 'custom', path: ['REDIS_URL'], message: 'REDIS_URL is required when QUEUE_DRIVER=bullmq' });
    }
    if (value.STORAGE_DRIVER === 's3') {
      for (const key of ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY']) {
        if (!value[key]) {
          ctx.addIssue({ code: 'custom', path: [key], message: `${key} is required when STORAGE_DRIVER=s3` });
        }
      }
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const problems = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n');
  // The logger depends on env, so print directly and stop: running with a bad
  // configuration is never safe.
  console.error(`Invalid server environment configuration:\n${problems}`);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  // Default to Redis-backed jobs when Redis is configured, otherwise run them in-process.
  QUEUE_DRIVER: parsed.data.QUEUE_DRIVER ?? (parsed.data.REDIS_URL ? 'bullmq' : 'inline'),
};
export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
