// BALLAST hand-in program (Node 22, standard library only).
//
// The game lives beside this file in game/ as plain static files a desktop
// browser loads offline. This program copies game/ and screenshots/ into the
// output directory (/output in the grader, MAKEFUN_OUTPUT_DIR elsewhere) and
// writes dossier.json with the vendored make.fun library, so the dossier is
// byte for byte what the scorer rebuilds from the same tree.
//
// Grader-safety notes (learned from earlier entries):
// - The output directory itself is never removed; only its contents are
//   cleared, because /output is a mount the grade process cannot delete.
// - Copied trees keep the read-only modes of the mounted repo, so the copy
//   is chmodded best-effort before anything is written into it.

import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this bounty: 160 KiB of source text in the dossier,
// at most 4 screenshots of at most 256 KiB, game/ within 993 entries.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function clearContents(dir: string): void {
  for (const name of readdirSync(dir)) {
    rmSync(join(dir, name), { recursive: true, force: true });
  }
}

function copyTree(from: string, to: string): void {
  cpSync(from, to, { recursive: true });
  try {
    chmodSync(to, 0o755);
  } catch {
    // Best effort only: on a writable tree the modes already allow writing.
  }
}

// Pre-flight: fail loudly here, with the reason on stderr, rather than
// handing the grader a tree it must refuse. The checks mirror the caps
// above: the page exists, the screenshot set is 3-4 real images within
// the per-file byte cap, the game tree stays within the entry cap, and
// no game file reaches outside game/ (no http references at all).
// JPEG dimensions from the SOF0/SOF2 segment, or null when the bytes
// carry no frame header. The scorer caps the long side at 1280 and
// wants the short side at least 480, so a screenshot that drifts off
// 1280x720 should fail here, not in the grader.
function jpegSize(bytes: Buffer): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    if (marker === 0xc0 || marker === 0xc2) {
      return { height: bytes.readUInt16BE(i + 5), width: bytes.readUInt16BE(i + 7) };
    }
    i += 2 + bytes.readUInt16BE(i + 2);
  }
  return null;
}

function assertEntryValid(): void {
  const problems: string[] = [];
  if (!existsSync(join(here, 'game', 'index.html'))) problems.push('game/index.html is missing');
  const shotsDir = join(here, 'screenshots');
  const shots = existsSync(shotsDir) ? readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort() : [];
  if (shots.length < 3 || shots.length > caps.screenshots!.max) {
    problems.push(`screenshots/ holds ${shots.length} files (want 3-${caps.screenshots!.max})`);
  }
  // Cover-first contract: the judge reads the first screenshot by name
  // as the cover, so the set must open with the cover frame.
  if (shots.length > 0 && !shots[0].startsWith('1-')) {
    problems.push(`first screenshot is ${shots[0]} (want a 1- cover frame first)`);
  }
  for (const name of shots) {
    const bytes = readFileSync(join(shotsDir, name));
    const isJpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8;
    const isPng = bytes.length > 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    if (!isJpeg && !isPng) problems.push(`screenshots/${name} is not a JPEG or PNG image`);
    if (bytes.length > caps.screenshots!.max_bytes) {
      problems.push(`screenshots/${name} is ${bytes.length} bytes (cap ${caps.screenshots!.max_bytes})`);
    }
    if (isJpeg) {
      const size = jpegSize(bytes);
      if (!size) problems.push(`screenshots/${name} has no readable JPEG frame header`);
      else if (Math.max(size.width, size.height) > 1280 || Math.min(size.width, size.height) < 480) {
        problems.push(`screenshots/${name} is ${size.width}x${size.height} (want long side <= 1280, short side >= 480)`);
      }
    }
  }
  let gameFiles = 0;
  const countFiles = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) countFiles(join(dir, entry.name));
      else gameFiles += 1;
    }
  };
  countFiles(join(here, 'game'));
  if (gameFiles > caps.game_max_files) {
    problems.push(`game/ holds ${gameFiles} files (cap ${caps.game_max_files})`);
  }
  const scan = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) scan(path);
      else if (/\.(?:html|js|mjs|css|json)$/.test(entry.name)) {
        const text = readFileSync(path, 'utf8');
        if (/https?:\/\//.test(text)) problems.push(`${path.slice(here.length)} names a network address`);
      }
    }
  };
  scan(join(here, 'game'));
  if (problems.length > 0) {
    console.error(`main.ts: entry pre-flight failed:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
}

assertEntryValid();
mkdirSync(out, { recursive: true });
clearContents(out);
copyTree(join(here, 'game'), join(out, 'game'));
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  copyTree(join(here, 'screenshots'), join(out, 'screenshots'));
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
