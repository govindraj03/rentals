import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

if (existsSync('.env') && process.env.NODE_ENV !== 'production') process.loadEnvFile('.env');

// A setting left empty on the host counts as not set.
const optional = z.string().trim().optional().transform((v) => v || undefined);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  LINK_SECRET: z.string().min(32, 'must be at least 32 characters'),
  WEB_ORIGIN: z.url().default('http://localhost:5173').transform((u) => new URL(u).origin),
  PORT: z.coerce.number().default(3000),
  STORAGE_DIR: z.string().default('../../.local/files').transform((p) => resolve(p)),
  TRUST_PROXY: z.coerce.number().default(0),
  // A header the host always overwrites with the visitor's address. Never set this on a host that doesn't.
  CLIENT_IP_HEADER: optional,
  RESEND_API_KEY: optional,
  // For example: RentTent <hello@your-domain.in>
  EMAIL_FROM: optional,
  // Turns on AI search. Without it nothing is sent to an AI service and nothing is charged.
  ANTHROPIC_API_KEY: optional,
  AI_MODEL: optional.transform((v) => v ?? 'claude-opus-5-6'),
  // The most questions a day that go to AI. After that, searches are read without it.
  AI_DAILY_LIMIT: z.coerce.number().int().min(0).default(200),
  // Folder of the built website. When set, this server hosts the website too.
  WEB_DIST: z.string().optional(),
}).refine((e) => !e.RESEND_API_KEY === !e.EMAIL_FROM, { path: ['EMAIL_FROM'], message: 'and RESEND_API_KEY must be set together' });

const parsed = schema.safeParse({
  ...process.env,
  // Render tells the server its own address. WEB_ORIGIN wins once there is a custom domain.
  WEB_ORIGIN: process.env.WEB_ORIGIN || process.env.RENDER_EXTERNAL_URL,
  ...(process.env.NODE_ENV === 'test' && { LINK_SECRET: 'test-only-secret-test-only-secret', ANTHROPIC_API_KEY: '' }),
});
if (!parsed.success) {
  // Names only, never values.
  throw new Error(`Check these settings: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
}
export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';
