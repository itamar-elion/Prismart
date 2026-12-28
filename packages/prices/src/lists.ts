// npm run prices:lists    looks once for the branch lists that some chains put up only now and then, and keeps them
// The daily task goes by the list that is kept. Once every list was found, the hourly task removes itself.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { type Chain, CHAINS } from './chains.ts';
import { decode } from './decode.ts';
import { type Branch, inJerusalem, parseBranches } from './parse.ts';
import { NoBranchesFile, openPortal, type Portal } from './portals.ts';

export const LISTS_TASK = 'Prismart branch lists';
const RARE = ['ramilevy', 'osherad'];
const FOLDER = join(import.meta.dirname, '..', '..', '..', 'data', 'lists');
const fileOf = (folder: string, chain: Chain) => join(folder, `${chain.key}.json`);

/** The Jerusalem branches from the last list that was found, or none. */
export async function keptList(chain: Chain, folder = FOLDER): Promise<Branch[]> {
  const file = fileOf(folder, chain);
  return existsSync(file) ? (JSON.parse(await readFile(file, 'utf8')) as Branch[]) : [];
}

/** Says what it found. The file is kept as it was published too, in case it, or a Jerusalem branch in it, is not recognised. */
export async function lookForList(chain: Chain, portal: Portal = openPortal(chain), folder = FOLDER): Promise<string> {
  try {
    const file = await portal.branches();
    const data = await file.read();
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, basename(file.name)), data);
    const all = parseBranches(await decode(data));
    const found = all.filter(inJerusalem);
    if (!found.length) return `${file.name}: ${all.length} branches, none recognised in Jerusalem`;
    await writeFile(fileOf(folder, chain), `${JSON.stringify(found, null, 2)}\n`);
    return `FOUND ${file.name}: ${all.length} branches, in Jerusalem: ${found.map((b) => `${b.storeId} ${b.name}`).join(', ')}`;
  } catch (error) {
    return error instanceof NoBranchesFile ? 'not listed' : `failed: ${(error as Error).message}`;
  }
}

async function main(): Promise<void> {
  const chains = CHAINS.filter((chain) => RARE.includes(chain.key));
  const missing = async () => {
    const kept = await Promise.all(chains.map((chain) => keptList(chain)));
    return chains.filter((_, i) => !kept[i]!.length);
  };
  await mkdir(FOLDER, { recursive: true });
  for (const chain of await missing()) {
    const line = `${new Date().toISOString()} ${chain.key}: ${await lookForList(chain)}`;
    console.log(line);
    await appendFile(join(FOLDER, 'log.txt'), `${line}\n`);
  }
  if (process.argv.includes('--scheduled') && !(await missing()).length) {
    spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Unregister-ScheduledTask -TaskName '${LISTS_TASK}' -Confirm:$false`], { stdio: 'inherit' });
  }
}

if (process.argv[1]?.endsWith('lists.ts')) await main();
