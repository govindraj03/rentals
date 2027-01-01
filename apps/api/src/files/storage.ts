import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { env } from '../common/env';

/** Thrown when an upload isn't a file we accept. The message is safe to show. */
export class BadFile extends Error {}

const FOLDERS = { photos: join(env.STORAGE_DIR, 'photos'), licences: join(env.STORAGE_DIR, 'licences') };
export const pathOf = (folder: keyof typeof FOLDERS, file: string) => join(FOLDERS[folder], file);
/** For sending a file to a browser. Express won't read outside `root`. */
export const rootOf = (folder: keyof typeof FOLDERS) => ({ root: FOLDERS[folder], cacheControl: false });

async function put(folder: keyof typeof FOLDERS, file: string, data: Buffer) {
  await mkdir(FOLDERS[folder], { recursive: true });
  await writeFile(pathOf(folder, file), data, { mode: 0o600 });
}

/**
 * Pictures are always redrawn. That drops hidden data, such as the GPS position of a phone photo,
 * and anything that only pretends to be a picture.
 */
async function redraw(data: Buffer, size: number, quality: number) {
  try {
    const img = sharp(data, { limitInputPixels: 60_000_000, failOn: 'error' });
    const { format } = await img.metadata();
    if (!format || !['jpeg', 'png', 'webp'].includes(format)) throw new BadFile();
    return await img.rotate().resize(size, size, { fit: 'inside', withoutEnlargement: true }).webp({ quality }).toBuffer();
  } catch {
    throw new BadFile('Use a JPG, PNG or WebP picture.');
  }
}

/** Saves a large and a small copy and returns the name both share. */
export async function savePhoto(data: Buffer) {
  const id = randomUUID();
  const [large, small] = await Promise.all([redraw(data, 1600, 78), redraw(data, 640, 70)]);
  await Promise.all([put('photos', `${id}-large.webp`, large), put('photos', `${id}-small.webp`, small)]);
  return id;
}
export const deletePhoto = (id: string) =>
  Promise.all(['large', 'small'].map((s) => rm(pathOf('photos', `${id}-${s}.webp`), { force: true })));

export async function saveLicence(data: Buffer) {
  const id = randomUUID();
  if (data.subarray(0, 5).toString('latin1') === '%PDF-') {
    await put('licences', `${id}.pdf`, data);
    return { file: `${id}.pdf`, mime: 'application/pdf' };
  }
  try {
    await put('licences', `${id}.webp`, await redraw(data, 2400, 85));
  } catch (e) {
    throw e instanceof BadFile ? new BadFile('Use a PDF, JPG or PNG file.') : e;
  }
  return { file: `${id}.webp`, mime: 'image/webp' };
}
export const deleteLicence = (file: string) => rm(pathOf('licences', file), { force: true });
