// Token Radar v2 entrypoint.
//
// Reads the sealed snapshot, builds the ranked board plus the dashboard
// payload, copies the static dashboard and screenshots beside them, and
// writes the dossier the judge reads.  Everything is derived from the
// snapshot bytes: no network, no clock and no unseeded randomness, so two
// runs over the same snapshot write identical files.

import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRadar, type Snapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

interface Options {
  input: string;
  output: string;
}

function parseOptions(argv: string[]): Options {
  let input = process.env.MAKEFUN_INPUT_DIR
    ? join(process.env.MAKEFUN_INPUT_DIR, 'snapshot.json')
    : '/input/snapshot.json';
  let output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--input' && argv[i + 1]) {
      input = argv[i + 1];
      i += 1;
    } else if (arg === '--output' && argv[i + 1]) {
      output = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--input=')) {
      input = arg.slice('--input='.length);
    } else if (arg.startsWith('--output=')) {
      output = arg.slice('--output='.length);
    }
  }
  return { input: resolve(input), output: resolve(output) };
}

function writeJson(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function main(): void {
  const options = parseOptions(process.argv.slice(2));
  const repoRoot = dirname(fileURLToPath(import.meta.url));
  const snapshot = JSON.parse(readFileSync(options.input, 'utf8')) as Snapshot;
  const radar = buildRadar(snapshot);

  mkdirSync(options.output, { recursive: true });

  // The gate's board: ranked rows with the farm steps a reader can act on.
  // Extra fields are allowed, so the derivation and verdict travel with each
  // row instead of living only in the dashboard payload.
  writeJson(join(options.output, 'board.json'), {
    as_of: radar.meta.asOf,
    source: radar.meta.source,
    model: {
      kind: 'huber-size-curve',
      formula: 'log10(implied_value_usd) = intercept + slope * (log10(tvl_usd) - 8), clamped to 0.01x-3x TVL',
      intercept: radar.meta.model.intercept,
      slope: radar.meta.model.slope,
      train_count: radar.meta.model.trainCount,
    },
    coverage: radar.meta.coverage,
    validation: radar.validation,
    rows: radar.board.map((row) => ({
      slug: row.slug,
      name: row.name,
      rank: row.rank,
      implied_value_usd: row.value,
      farm_steps: row.farm.steps,
      category: row.category,
      chains: row.chains,
      tvl_usd: row.tvl,
      change_7d: row.change7d,
      listed_at: row.listedAt,
      watchlist: row.watchlist,
      multiple: row.multiple,
      peer_token_share_context: row.peerShare,
      farm_verdict: {
        verdict: row.farm.verdict,
        net_per_hour_usd: row.farm.netPerHour,
        scenario_gross_usd: row.farm.gross,
        estimated_costs_usd: row.farm.costs,
        active_hours: row.farm.activeHours,
        break_even_allocation: row.farm.breakEvenAllocation,
        chain: row.farm.chain,
      },
    })),
  });

  // Static dashboard and screenshots, copied fresh so stale generated files
  // from an earlier run cannot leak into the dossier.
  for (const directory of ['dashboard', 'screenshots']) {
    const target = join(options.output, directory);
    if (existsSync(target)) rmSync(target, { recursive: true, force: true });
    cpSync(join(repoRoot, directory), target, { recursive: true });
  }

  // The dashboard payload.  A plain assignment keeps the page usable from
  // file:// with no fetch and no network.
  writeFileSync(
    join(options.output, 'dashboard', 'data.js'),
    `window.RADAR_DATA = ${JSON.stringify(radar)};\n`,
  );

  writeFileSync(
    join(options.output, 'dossier.json'),
    buildDossier(options.output, { text_max_bytes: 65536 }),
  );

  const watchlistCovered = radar.board.filter((row) => row.watchlist).length;
  console.log(
    `token-radar v2: ${radar.board.length} ranked, watchlist ${watchlistCovered}/${radar.meta.watchlistCount}, ` +
      `universe ${radar.universe.length}, model log10(mcap) = ${radar.meta.model.intercept} + ${radar.meta.model.slope} * (log10(TVL) - 8)`,
  );
}

main();
