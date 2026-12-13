// Token Launch Radar v5 entrypoint (Node 22, standard library only).
// Reads the sealed snapshot, ranks pre-token protocols by expected value
// (median size-curve launch value x 518-peer token odds, lib/model.ts),
// writes board.json + dashboard data, copies the static dashboard and
// screenshots, and writes dossier.json via the vendored make.fun library.
// Deterministic: same snapshot in, same bytes out. Evidence (walk-forward,
// held-out odds, placebos, bootstrap) is computed in lib/model.ts and shown
// on the dashboard cover, so the entry argues from tests, not assertions.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: board refused by own checks: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length}, need 3\n`);
  process.exit(1);
}

const dossier = buildDossier(out, { text_max_bytes: 65_536 });
writeFileSync(join(out, 'dossier.json'), dossier);
const ev = radar.evidence;
process.stdout.write(
  `token radar v5: ${ev.universe} accounted, ${board.length} ranked, watchlist ${snapshot.watchlist.length} covered, ` +
  `${ev.peers_trained}-peer odds (repeated CV) Brier ${ev.odds_brier.toFixed(3)}/AUC ${ev.odds_auc.toFixed(3)}, WF x${ev.wf_median_err_x.toFixed(2)}, ` +
  `${ev.verdicts.farm} FARM/${ev.verdicts.marginal} MARGINAL/${ev.verdicts.skip} SKIP, ` +
  `top ${board[0]!.name} $${board[0]!.implied_value_usd.toLocaleString('en-US')}, dossier ${dossier.length} bytes\n`,
);
