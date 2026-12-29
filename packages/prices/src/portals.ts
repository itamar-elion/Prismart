// One reader for each portal. All of them answer the same three questions.
import type { Chain } from './chains.ts';
import { Http } from './http.ts';
import { newest } from './parse.ts';

export type Kind = 'PriceFull' | 'PromoFull';
export type RemoteFile = { name: string; read: () => Promise<Uint8Array> };
export interface Portal {
  /** The list of the chain's branches. */
  branches(): Promise<RemoteFile>;
  /** The newest file of each branch asked for. A branch without one is left out. */
  files(kind: Kind, storeIds: string[]): Promise<Map<string, RemoteFile>>;
}

const starts = (name: string, prefix: string) => name.toLowerCase().startsWith(prefix.toLowerCase());
const fileName = (url: string) => new URL(url).pathname.split('/').pop()!;

/** Some chains put the list of branches up for only part of the day. */
export class NoBranchesFile extends Error {}

/** `Stores<chain>-...-<date>`: the last by name is the newest. */
function lastStores<T>(files: T[], name: (file: T) => string, chain: Chain): T {
  const last = files.filter((f) => starts(name(f), 'stores')).sort((a, b) => (name(a) < name(b) ? -1 : 1)).pop();
  if (!last) throw new NoBranchesFile(`${chain.name}: the portal lists no branches file`);
  return last;
}

function shufersal(chain: Chain, http: Http): Portal {
  const list = async (category: number, storeId = '0') => {
    const page = await (await http.get(`https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=${category}&storeId=${storeId}`)).text();
    return [...page.matchAll(/href="(https:\/\/pricesprodpublic[^"]+)"/g)].map((m) => m[1]!.replaceAll('&amp;', '&'));
  };
  const file = (url: string): RemoteFile => ({ name: fileName(url), read: () => http.bytes(url) });
  return {
    branches: async () => file(lastStores(await list(5), fileName, chain)),
    async files(kind, storeIds) {
      const out = new Map<string, RemoteFile>();
      for (const storeId of storeIds) {
        const urls = new Map((await list(kind === 'PriceFull' ? 2 : 4, storeId)).map((url) => [fileName(url), url]));
        const name = newest(urls.keys()).get(storeId);
        if (name) out.set(storeId, file(urls.get(name)!));
      }
      return out;
    },
  };
}

function published(chain: Chain & { portal: 'published' }, http: Http): Portal {
  const base = 'https://url.publishedprices.co.il';
  let signedIn: Promise<string> | undefined;
  const token = (page: string) => {
    const found = /name="csrftoken"\s+content="([^"]+)"/.exec(page)?.[1];
    if (!found) throw new Error(`${chain.name}: the portal's page has changed (no token)`);
    return found;
  };
  const signIn = async () => {
    const first = token(await (await http.get(`${base}/login`)).text());
    const form = { r: '', username: chain.user, password: '', Submit: 'Sign in', csrftoken: first };
    return token(await (await http.post(`${base}/login/user`, form)).text());
  };
  /** Files with nothing in them are left out: Osher Ad puts up its list of branches empty. */
  const list = async (search: string): Promise<string[]> => {
    const csrftoken = await (signedIn ??= signIn());
    const answer = await http.post(`${base}/file/json/dir`, {
      sEcho: '1', iDisplayStart: '0', iDisplayLength: '100000', sSearch: search, cd: '/', csrftoken,
    });
    const { aaData } = (await answer.json()) as { aaData?: { name: string; size?: number }[] };
    if (!aaData) throw new Error(`${chain.name}: the portal gave no list of files`);
    return aaData.filter((row) => row.size !== 0).map((row) => row.name).filter((name) => starts(name, search));
  };
  const file = (name: string): RemoteFile => ({ name, read: () => http.bytes(`${base}/file/d/${encodeURIComponent(name)}`) });
  return {
    branches: async () => file(lastStores(await list('Stores'), (n) => n, chain)),
    async files(kind, storeIds) {
      const names = newest(await list(kind));
      return new Map(storeIds.filter((id) => names.has(id)).map((id) => [id, file(names.get(id)!)]));
    },
  };
}

function carrefour(chain: Chain, http: Http): Portal {
  const base = 'https://prices.carrefour.co.il';
  const days = new Map<string, Promise<{ folder: string; names: string[] }>>();
  const day = (date = '') => {
    if (!days.has(date)) {
      days.set(date, (async () => {
        const page = await (await http.get(date ? `${base}/?date=${date}` : `${base}/`)).text();
        const folder = /const path = ['"](\d{8})['"]/.exec(page)?.[1];
        if (!folder) throw new Error(`${chain.name}: the portal's page has changed (no folder)`);
        return { folder, names: [...page.matchAll(/"name"\s*:\s*"([^"]+)"/g)].map((m) => m[1]!) };
      })());
    }
    return days.get(date)!;
  };
  /** Today and three days back: just after midnight today's folder is almost empty. */
  async function* recent() {
    const today = await day();
    yield today;
    const at = Date.UTC(+today.folder.slice(0, 4), +today.folder.slice(4, 6) - 1, +today.folder.slice(6));
    for (let back = 1; back <= 3; back++) yield day(new Date(at - back * 86_400_000).toISOString().slice(0, 10).replaceAll('-', ''));
  }
  const file = (folder: string, name: string): RemoteFile => ({ name, read: () => http.bytes(`${base}/${folder}/${name}`) });
  return {
    async branches() {
      for await (const { folder, names } of recent()) {
        if (names.some((n) => starts(n, 'stores'))) return file(folder, lastStores(names, (n) => n, chain));
      }
      throw new NoBranchesFile(`${chain.name}: the portal lists no branches file`);
    },
    async files(kind, storeIds) {
      const out = new Map<string, RemoteFile>();
      for await (const { folder, names } of recent()) {
        const latest = newest(names.filter((n) => starts(n, kind)));
        for (const id of storeIds) if (!out.has(id) && latest.has(id)) out.set(id, file(folder, latest.get(id)!));
        if (out.size === storeIds.length) break;
      }
      return out;
    },
  };
}

function bina(chain: Chain & { portal: 'bina' }, http: Http): Portal {
  const base = `https://${chain.prefix}.binaprojects.com`;
  const list = async (type: number, storeId = '') => {
    const query = new URLSearchParams({ _: chain.chainId, wReshet: 'הכל', WFileType: String(type), WDate: '', WStore: storeId });
    return ((await (await http.get(`${base}/MainIO_Hok.aspx?${query}`)).json()) as { FileNm: string }[]).map((row) => row.FileNm);
  };
  const file = (name: string): RemoteFile => ({
    name,
    async read() {
      const [found] = (await (await http.get(`${base}/Download.aspx?FileNm=${encodeURIComponent(name)}`)).json()) as { SPath: string }[];
      if (!found) throw new Error(`${chain.name}: no address for ${name}`);
      return http.bytes(new URL(found.SPath, base).href);
    },
  });
  return {
    branches: async () => file(lastStores(await list(1), (n) => n, chain)),
    async files(kind, storeIds) {
      const out = new Map<string, RemoteFile>();
      for (const id of storeIds) {
        const name = newest((await list(kind === 'PriceFull' ? 4 : 5, id)).filter((n) => starts(n, kind))).get(id);
        if (name) out.set(id, file(name));
      }
      return out;
    },
  };
}

/** Pages of 20 files, the newest first. Asking for a page after the last one gives the last one again. */
function superpharm(chain: Chain, http: Http): Portal {
  const base = 'https://prices.super-pharm.co.il';
  const page = async (category: string, number: number) => {
    const html = await (await http.get(`${base}/?${new URLSearchParams({ 'Category-equals': category, page: String(number) })}`)).text();
    // Instead of the table, it can send a page that checks for a browser. That is not to be got around, only told.
    if (!html.includes('<tbody')) throw new Error(`${chain.name}: the portal answered without its table of files`);
    return [...html.matchAll(/href="(\/Download\/[^"]+)"/g)].map((m) => `${base}${m[1]!.replaceAll('&amp;', '&')}`);
  };
  const file = (url: string): RemoteFile => ({ name: fileName(url), read: () => http.bytes(url) });
  return {
    branches: async () => file(lastStores(await page('Stores', 1), fileName, chain)),
    async files(kind, storeIds) {
      const urls = new Map<string, string>();
      for (let number = 1; ; number++) {
        const before = urls.size;
        for (const url of await page(kind, number)) if (starts(fileName(url), kind)) urls.set(fileName(url), url);
        const names = newest(urls.keys());
        if (urls.size === before || storeIds.every((id) => names.has(id))) {
          return new Map(storeIds.filter((id) => names.has(id)).map((id) => [id, file(urls.get(names.get(id)!)!)]));
        }
      }
    },
  };
}

export function openPortal(chain: Chain, http = new Http()): Portal {
  switch (chain.portal) {
    case 'shufersal': return shufersal(chain, http);
    case 'published': return published(chain, http);
    case 'carrefour': return carrefour(chain, http);
    case 'superpharm': return superpharm(chain, http);
    case 'bina': return bina(chain, http);
  }
}
