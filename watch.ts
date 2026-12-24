import { CHAINS } from './packages/prices/src/chains.ts';
import { decode } from './packages/prices/src/decode.ts';
import { inJerusalem, parseBranches } from './packages/prices/src/parse.ts';
import { openPortal } from './packages/prices/src/portals.ts';
const left = new Set(['ramilevy', 'osherad']);
const end = Date.now() + 5.7 * 3600_000;
while (left.size && Date.now() < end) {
  for (const key of [...left]) try {
    const file = await openPortal(CHAINS.find((c) => c.key === key)!).branches();
    const all = parseBranches(await decode(await file.read()));
    console.log('FOUND', key, new Date().toISOString(), file.name, all.length, JSON.stringify(all.filter(inJerusalem)));
    left.delete(key);
  } catch (e) { console.log(key, new Date().toISOString(), String(e).slice(0, 120)); }
  if (left.size) await new Promise((r) => setTimeout(r, 12 * 60_000));
}
