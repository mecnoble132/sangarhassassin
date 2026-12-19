// Reports colours written in the code that are not close to a palette token (AAA-ROADMAP.md 3.5: within 6%).
// Looks at plain colours, flat(0x…) and paint(0x…), and at cloth dyes, `color: 0x…`. Textured surfaces are tinted
// onto their token by tintOver(), so they need no check. Run: node tools/check-palette.mjs [--strict]
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../src/', import.meta.url);
const palette = readFileSync(new URL('data/palette.js', root), 'utf8').split('/** The colours a far')[0];
const tokens = [...palette.matchAll(/(\w+): 0x([0-9a-f]{6})/gi)].map((m) => [m[1], parseInt(m[2], 16)]);
const rgb = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const off = (a, b) => Math.max(...rgb(a).map((v, i) => Math.abs(v - rgb(b)[i]))) / 255;

let total = 0;
const bad = [];
for (const file of readdirSync(root, { recursive: true })) {
  const f = file.replaceAll('\\', '/');
  if (!f.endsWith('.js') || f.startsWith('data/') || f.startsWith('dev/')) continue;
  readFileSync(new URL(f, root), 'utf8').split('\n').forEach((line, i) => {
    for (const m of line.matchAll(/(?:flat\(|paint\(|color: )0x([0-9a-f]{6})\b/gi)) {
      const hex = parseInt(m[1], 16);
      total++;
      const [name, token] = tokens.reduce((a, b) => (off(hex, b[1]) < off(hex, a[1]) ? b : a));
      if (off(hex, token) > 0.06) bad.push({ at: `src/${f}:${i + 1}`, hex: m[1], name, d: off(hex, token) });
    }
  });
}
bad.sort((a, b) => b.d - a.d);
for (const b of bad) console.log(`${b.at}  #${b.hex}  nearest ${b.name}  ${(b.d * 100).toFixed(0)}% off`);
console.log(`\n${bad.length} of ${total} colours are more than 6% from every token.`);
if (bad.length && process.argv.includes('--strict')) process.exitCode = 1;
