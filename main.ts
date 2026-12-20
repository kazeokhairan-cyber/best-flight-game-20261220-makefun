// Dawnwing Archipelago hand-in program.
//
// The game is the static site under game/ (index.html plus its ES modules,
// no build step and no network). This program's only job is to hand that
// site in: copy game/ and screenshots/ from beside this file into the
// output directory (/output in the grader, MAKEFUN_OUTPUT_DIR elsewhere)
// and write dossier.json there with the vendored buildDossier library.
//
// The caps below mirror the scorer's limits so an over-size entry fails
// here, with a readable reason, instead of failing silently at grading.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps: DossierCaps = {
  // The dossier's source text is capped at 160 KiB; the whole dossier,
  // screenshots included, must stay under 1.5 MiB.
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 50_331_648,
  game_path_max_bytes: 1_000,
};

function copyIntoOutput(name: string): void {
  const from = join(repoRoot, name);
  if (!existsSync(from)) {
    throw new Error(`Dawnwing hand-in: ${name}/ is missing beside main.ts`);
  }
  cpSync(from, join(outputDir, name), { recursive: true });
}

mkdirSync(outputDir, { recursive: true });
copyIntoOutput('game');
copyIntoOutput('screenshots');

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`Dawnwing Archipelago: dossier.json written (${dossier.length} bytes)`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`Dawnwing hand-in refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
