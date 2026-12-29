import { join } from 'node:path';
import sharp from 'sharp';

const LABEL = '<svg xmlns="http://www.w3.org/2000/svg" width="330" height="64"><rect width="330" height="64" rx="32" fill="#22261f"/><text x="165" y="42" text-anchor="middle" font-family="Arial, Helvetica, DejaVu Sans, sans-serif" font-size="30" fill="#fff">Placeholder photo</text></svg>';

/** A stock photo (Unsplash) that stands in for a demo home. The label is part of the picture, so it can't be lost. */
export const placeholderPhoto = async (name: string) => {
  const base = await sharp(join(__dirname, '../../demo-photos', `${name}.jpg`)).resize(1200, 900, { fit: 'cover' }).toBuffer();
  return sharp(base).composite([{ input: Buffer.from(LABEL), left: 435, top: 800 }]).jpeg({ quality: 90 }).toBuffer();
};

export function placeholderLicence(title: string, number: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1400"><rect width="1000" height="1400" fill="#fff"/><rect x="40" y="40" width="920" height="1320" fill="none" stroke="#53625a" stroke-width="6"/>
    <g font-family="Arial, Helvetica, DejaVu Sans, sans-serif" fill="#17261f" text-anchor="middle"><text x="500" y="260" font-size="60" font-weight="700">DEMO DOCUMENT</text>
    <text x="500" y="340" font-size="36">Not a real licence</text><text x="500" y="620" font-size="44">${title}</text><text x="500" y="690" font-size="36">${number}</text></g></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
