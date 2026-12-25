// npm run prices -- osherad ramilevy --limit 1 --keep
// Reads the price files and says what is in them. Writes to the database only with --save.
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { CHAINS } from './chains.ts';
import { keptList } from './lists.ts';
import { type BranchPrices, type Failure, readChain } from './read.ts';
import { savedBranches, saveToSupabase, SUPABASE_URL } from './save.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { limit: { type: 'string' }, keep: { type: 'boolean' }, save: { type: 'boolean' }, branches: { type: 'boolean' }, help: { type: 'boolean' } },
});

const unknown = positionals.filter((key) => !CHAINS.some((chain) => chain.key === key));
const limit = values.limit === undefined ? undefined : Number(values.limit);
const badLimit = limit !== undefined && !(Number.isInteger(limit) && limit > 0);
if (values.help || unknown.length || badLimit) {
  if (unknown.length) console.error(`No such chain: ${unknown.join(', ')}\n`);
  if (badLimit) console.error('--limit takes a whole number above 0\n');
  console.log(`npm run prices -- [chain ...] [--limit N] [--keep] [--save]

  chain     ${CHAINS.map((chain) => chain.key).join(', ')} (all of them if none is named)
  --limit   at most N Jerusalem branches of each chain
  --keep    leaves the downloaded files, and a report, in data/
  --branches  prints the branches in full, for known-branches.json
  --save    writes to Supabase; needs SUPABASE_SECRET_KEY, which npm run prices:setup keeps in .env.local`);
  process.exit(values.help ? 0 : 1);
}

const url = (process.env.SUPABASE_URL ?? SUPABASE_URL).replace(/\/$/, '');
const key = process.env.SUPABASE_SECRET_KEY;
if (values.save && !key) {
  console.error('--save needs the secret key. Run npm run prices:setup once.');
  process.exit(1);
}

const lines: string[] = [];
const say = (line: string) => {
  console.log(line);
  lines.push(line);
};
const describe = ({ branch, items, promos }: BranchPrices) => {
  say(`  ${branch.storeId} ${branch.name}: ${items.length} prices (${items.filter((i) => i.barcode).length} with a barcode), ` +
    `${promos.length} promotions (${promos.filter((p) => !p.clubs.length).length} for everyone)`);
  for (const item of items.filter((i) => i.barcode).slice(0, 2)) say(`      ${item.barcode} ${item.name}: ${item.price}`);
};

const failures: Failure[] = [];
for (const chain of CHAINS.filter((c) => !positionals.length || positionals.includes(c.key))) {
  say(`${chain.key} (${chain.name})`);
  const kept = await keptList(chain);
  const known = kept.length ? kept : values.save ? await savedBranches(url, key!, chain).catch(() => []) : undefined;
  const result = await readChain(chain, {
    ...(known && { known }),
    ...(limit && { limit }),
    ...(values.keep && {
      keep: async (c, name, data) => {
        const folder = join('data', c.key);
        await mkdir(folder, { recursive: true });
        await writeFile(join(folder, basename(name)), data);
      },
    }),
    save: async (c, prices) => {
      if (values.save) await saveToSupabase(url, key!, c, prices);
      describe(prices);
    },
  });
  if (values.branches) say(`  branches ${JSON.stringify(result.branches)}`);
  if (!result.branches.length && !result.failures.length) say('  no branches in Jerusalem');
  for (const failure of result.failures) say(`  FAILED ${failure.branch ?? 'the whole chain'}: ${failure.reason}`);
  failures.push(...result.failures);
}
say(failures.length ? `\n${failures.length} failed` : '\nAll read');
if (values.keep || values.save) {
  await mkdir('data', { recursive: true });
  await writeFile(join('data', 'report.txt'), `${new Date().toISOString()}${values.save ? ', saved' : ''}\n\n${lines.join('\n')}\n`);
}
process.exitCode = failures.length ? 1 : 0;
