import { BadRequestException, type PipeTransform } from '@nestjs/common';
import { z } from 'zod';

/** Checks a request body or query against a schema. Unknown fields are refused, not ignored. */
export class Valid<T extends z.ZodType> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}
  transform(value: unknown) {
    // PostgreSQL can't store this character, so it would otherwise fail later as a server error.
    if (JSON.stringify(value ?? '').includes('\\u0000')) throw new BadRequestException('That text has a character we can’t save.');
    const result = this.schema.safeParse(value ?? {});
    if (result.success) return result.data;
    const fields: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.join('.') || 'form';
      fields[key] ??= issue.code === 'unrecognized_keys' ? 'That request has a field we don’t accept.' : issue.message;
    }
    throw new BadRequestException({ message: Object.values(fields)[0], fields });
  }
}

export const text = (label: string, min: number, max: number) =>
  z.string({ error: `Enter ${label}.` }).trim()
    .min(min, min <= 1 ? `Enter ${label}.` : `Use at least ${min} characters for ${label}.`)
    .max(max, `Keep ${label} under ${max} characters.`);

/** Whole paise, up to ₹5,00,000. */
export const paise = (label: string, min = 1) =>
  z.number({ error: `Enter ${label} in rupees.` }).int(`Enter ${label} in rupees.`)
    .min(min, `Enter ${label} in rupees.`).max(50_000_000, `${label} looks too high.`);

export const isoDate = (label: string) =>
  z.string({ error: `Choose ${label}.` }).regex(/^\d{4}-\d{2}-\d{2}$/, `Choose ${label}.`)
    .refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s), `Choose ${label}.`);

/** Today in India, as YYYY-MM-DD. */
export const today = (offsetDays = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(Date.now() + offsetDays * 86_400_000);
/** Date-only columns are stored as midnight UTC. */
export const dateOnly = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
