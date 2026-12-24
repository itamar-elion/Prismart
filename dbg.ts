import { CHAINS } from './packages/prices/src/chains.ts';
import { Http } from './packages/prices/src/http.ts';
import { decode } from './packages/prices/src/decode.ts';
import { inJerusalem, parseBranches } from './packages/prices/src/parse.ts';
import { openPortal } from './packages/prices/src/portals.ts';
const B = 'https://url.publishedprices.co.il';
for (const user of ['RamiLevi', 'osherad', 'Stop_Market', 'yohananof']) try {
  const h = new Http(); const tok = (s: string) => /name="csrftoken"\s+content="([^"]+)"/.exec(s)?.[1] ?? '';
  const t = tok(await (await h.get(B + '/login')).text());
  const r = await h.post(B + '/login/user', { r: '', username: user, password: '', Submit: 'Sign in', csrftoken: t });
  const page = await r.text();
  console.log('##', user, r.url, /<title>([^<]*)/.exec(page)?.[1]);
  for (const s of ['', 'Stores', 'stores']) {
    const x = await (await h.post(B + '/file/json/dir', { sEcho: '1', iDisplayStart: '0', iDisplayLength: '100000', sSearch: s, cd: '/', csrftoken: tok(page) })).text();
    try { const a = JSON.parse(x).aaData; const c: any = {}; for (const n of a) { const k = n.name.replace(/\d.*/, ''); (c[k] ??= []).push(n.name); }
      console.log(JSON.stringify(s), a.length, Object.entries(c).map(([k, v]: any) => `${k}:${v.length} ${v[0]} ${v.at(-1)}`)); } catch { console.log(s, x.slice(0, 300)); }
  }
} catch (e) { console.log(user, e); }
for (const key of ['shufersal', 'yohananof', 'supersapir', 'goodpharm', 'kingstore', 'zolvebegadol', 'maayan2000', 'shukhair', 'tivtaam', 'keshet', 'politzer', 'freshmarket', 'salachdabach']) try {
  const b = parseBranches(await decode(await (await openPortal(CHAINS.find((c) => c.key === key)!).branches()).read()));
  const j = b.filter(inJerusalem);
  console.log('##', key, b.length, 'jerusalem', j.length, JSON.stringify((j.length ? j : b).slice(0, key === 'shufersal' ? 6 : 14).map((x) => [x.storeId, x.name, x.address, x.city])));
} catch (e) { console.log(key, String(e)); }
