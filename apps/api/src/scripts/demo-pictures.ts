import sharp from 'sharp';

type Scene = 'beds' | 'dining' | 'front' | 'desk';
const LOOKS = [
  ['#dfe9dc', '#b9c9b3', '#2e6b52', '#e8b94a'], ['#e9e2d3', '#cdbf9f', '#31586e', '#d9764a'], ['#dbe5ea', '#aebfc7', '#8a4b38', '#efc35a'],
  ['#ece3da', '#c9b5a2', '#4d6b3c', '#c8553d'], ['#e2e0ec', '#b7b3cd', '#37506b', '#e7a93c'], ['#e6ead2', '#c0c896', '#6b4a35', '#4f8a72'],
];

const bed = (x: number, w: number, c: string, d: string) => `
  <rect x="${x}" y="470" width="${w}" height="150" rx="14" fill="#8b6b4f"/><rect x="${x + 8}" y="520" width="${w - 16}" height="120" rx="16" fill="#fff"/>
  <path d="M${x + 8} 575h${w - 16}v90a14 14 0 0 1-14 14H${x + 22}a14 14 0 0 1-14-14z" fill="${c}"/><path d="M${x + 8} 610h${w - 16}v18H${x + 8}z" fill="${d}"/>
  <rect x="${x + 28}" y="500" width="${w - 56}" height="52" rx="20" fill="#f4f1ea"/><path d="M${x + 14} 679v40M${x + w - 14} 679v40" stroke="#6b4f38" stroke-width="12"/>`;

/** A drawing that stands in for a photo of a demo PG. It says so on the picture. */
export function placeholderPhoto(scene: Scene, look: number, beds = 2) {
  const [wall, shade, main, pop] = LOOKS[look % LOOKS.length];
  const window = `<rect x="470" y="130" width="260" height="250" rx="8" fill="#fff"/><rect x="486" y="146" width="228" height="218" fill="#bfe0e6"/>
    <path d="M486 330c50-60 90-30 120-58 40-34 70-16 108-40v132H486z" fill="#7fb08a"/><path d="M600 146v218M486 254h228" stroke="#fff" stroke-width="12"/>`;
  const width = beds > 2 ? 270 : 340;
  const gap = (1200 - beds * width) / (beds + 1);
  const scenes: Record<Scene, string> = {
    beds: window + Array.from({ length: beds }, (_, i) => bed(gap + i * (width + gap), width, i % 2 ? pop : main, i % 2 ? main : pop)).join('')
      + `<path d="M860 0v130" stroke="${main}" stroke-width="6"/><path d="M800 190a60 60 0 0 1 120 0z" fill="${pop}"/>`,
    dining: `${window}<path d="M250 540h700v26H250zM300 566v170M900 566v170" fill="#8b6b4f" stroke="#8b6b4f" stroke-width="22"/>
      ${[340, 540, 740].map((x) => `<ellipse cx="${x + 40}" cy="534" rx="72" ry="13" fill="#c9ced0"/><path d="M${x + 6} 526a34 26 0 0 1 68 0z" fill="${pop}"/>`).join('')}
      ${[300, 560, 820].map((x) => `<rect x="${x}" y="620" width="110" height="20" rx="8" fill="${main}"/><path d="M${x + 14} 640v110M${x + 96} 640v110" stroke="${main}" stroke-width="12"/>`).join('')}`,
    desk: `${window}<path d="M200 520h560v24H200zM230 544v200M730 544v200" fill="#8b6b4f" stroke="#8b6b4f" stroke-width="20"/>
      <rect x="380" y="410" width="180" height="110" rx="8" fill="#33423b"/><rect x="392" y="422" width="156" height="86" fill="#cfe3d8"/>
      <path d="M260 520v-90l50-40" stroke="${pop}" stroke-width="12" fill="none"/><path d="M292 366l64 30-34 34z" fill="${pop}"/>
      <rect x="850" y="250" width="210" height="490" rx="8" fill="${main}"/><path d="M955 250v490" stroke="${shade}" stroke-width="6"/><circle cx="938" cy="500" r="8" fill="${pop}"/><circle cx="972" cy="500" r="8" fill="${pop}"/>`,
    front: `<rect width="1200" height="640" fill="#cfe6ea"/><rect x="230" y="110" width="740" height="560" fill="${wall}"/><path d="M200 110h800v-34H200z" fill="${main}"/>
      ${[0, 1].map((r) => [0, 1, 2].map((c) => `<rect x="${290 + c * 220}" y="${170 + r * 190}" width="150" height="100" fill="#fff"/><rect x="${300 + c * 220}" y="${180 + r * 190}" width="130" height="80" fill="#9fc6cc"/><path d="M${280 + c * 220} ${290 + r * 190}h170" stroke="${main}" stroke-width="12"/>`).join('')).join('')}
      <rect x="535" y="540" width="130" height="130" fill="${pop}"/><path d="M80 670c-60-190 20-300 90-330 80 40 120 190 50 330z" fill="#4f8a5c"/><path d="M1080 670c-50-150 10-240 60-270 70 40 90 150 50 270z" fill="#5f9a63"/>`,
  };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" width="1200" height="900">
    <rect width="1200" height="900" fill="${wall}"/><rect y="${scene === 'front' ? 670 : 700}" width="1200" height="230" fill="${shade}"/>${scenes[scene]}
    <rect x="40" y="800" width="430" height="60" rx="8" fill="#17261f"/><text x="62" y="841" font-family="Arial, Helvetica, DejaVu Sans, sans-serif" font-size="30" font-weight="700" fill="#fff">Placeholder, not a real PG</text></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export function placeholderLicence(title: string, number: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1400"><rect width="1000" height="1400" fill="#fff"/><rect x="40" y="40" width="920" height="1320" fill="none" stroke="#53625a" stroke-width="6"/>
    <g font-family="Arial, Helvetica, DejaVu Sans, sans-serif" fill="#17261f" text-anchor="middle"><text x="500" y="260" font-size="60" font-weight="700">DEMO DOCUMENT</text>
    <text x="500" y="340" font-size="36">Not a real licence</text><text x="500" y="620" font-size="44">${title}</text><text x="500" y="690" font-size="36">${number}</text></g></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
