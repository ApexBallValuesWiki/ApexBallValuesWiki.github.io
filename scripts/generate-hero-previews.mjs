import { mkdir, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

// Reproducible desktop presentation copies of the 38 Hero showcase PNGs.
// Note: provided/nightmareball.png remains on disk for Trade Card backgrounds,
// but is excluded from the hero carousel.
const HERO_EXCLUDED = new Set(['nightmareball.png']);

function shapeHeroLuminance(file, luminance) {
  if (file === 'zeusball.png') {
    // Zeus Ball has dense high-luminance white areas (cloud, beard, lightning).
    // Apply highlight-recovering gamma compression + crisp midtone separation
    // so the storm cloud facets and beard details read cleanly without clipping.
    const gammaL = 255 * Math.pow(Math.max(0, Math.min(1, luminance / 255)), 1.85);
    return Math.round(Math.max(0, Math.min(255, (gammaL - 108) * 1.2 + 108)));
  }
  if (file === 'shadowprince.png') {
    // Shadow Prince is dark obsidian armor + scythe + glowing white eyes.
    // Preserve deep obsidian blacks at low end while lifting metallic 12..100
    // bevels into crisp high-contrast silver/charcoal so scythe & crown pop.
    const norm = Math.max(0, Math.min(1, luminance / 255));
    const shaped = Math.pow(norm, 0.62) * 255;
    return Math.round(Math.max(0, Math.min(255, (shaped - 88) * 1.22 + 88)));
  }
  return Math.round(Math.max(0, Math.min(255, ((luminance - 127.5) * 1.1 + 127.5) * 1.12)));
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'src/assets/units/provided');
const destination = path.join(root, 'src/assets/units/hero-desktop');
await mkdir(destination, { recursive: true });

for (const excluded of HERO_EXCLUDED) {
  await unlink(path.join(destination, excluded.replace(/\.png$/, '.webp'))).catch(() => {});
}

const allHeroFiles = (await readdir(source))
  .filter((file) => file.endsWith('.png') && !HERO_EXCLUDED.has(file))
  .sort();
if (allHeroFiles.length !== 38) throw new Error(`Expected the 38 hero images, found ${allHeroFiles.length}.`);

const onlyArgs = new Set(process.argv.slice(2));
const files = onlyArgs.size > 0 ? allHeroFiles.filter((file) => onlyArgs.has(file)) : allHeroFiles;

for (const file of files) {
  const { data, info } = await sharp(path.join(source, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let index = 0; index < data.length; index += 4) {
    const luminance = 0.2126 * data[index] + 0.7152 * data[index + 1] + 0.0722 * data[index + 2];
    const adjusted = shapeHeroLuminance(file, luminance);
    data[index] = adjusted;
    data[index + 1] = adjusted;
    data[index + 2] = adjusted;
  }
  await sharp(data, { raw: info })
    .resize(info.width * 2, info.height * 2, { kernel: sharp.kernel.lanczos3 })
    .sharpen({ sigma: 0.8, m1: 0.3, m2: 0.8 })
    .webp({ lossless: true, effort: 6 })
    .toFile(path.join(destination, file.replace(/\.png$/, '.webp')));
  console.log(`Prepared ${file}`);
}
