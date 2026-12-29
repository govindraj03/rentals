import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

if (existsSync('.env') && process.env.NODE_ENV !== 'production') process.loadEnvFile('.env');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  LINK_SECRET: z.string().min(32, 'must be at least 32 characters'),
  WEB_ORIGIN: z.url().default('http://localhost:5173').transform((u) => new URL(u).origin),
  PORT: z.coerce.number().default(3000),
  STORAGE_DIR: z.string().default('../../.local/files').transform((p) => resolve(p)),
  TRUST_PROXY: z.coerce.number().default(0),
  // Folder of the built website. When set, this server hosts the website too.
  WEB_DIST: z.string().optional(),
});

const parsed = schema.safeParse({
  ...process.env,
  ...(process.env.NODE_ENV === 'test' && { LINK_SECRET: 'test-only-secret-test-only-secret' }),
});
if (!parsed.success) {
  // Names only, never values.
  throw new Error(`Check these settings: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
}
export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';
