// The files are large and flat, so records are cut out one at a time instead of building a tree of the whole file.
// Tag names differ in case between chains; they are matched, and returned, without it.

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function unescape(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, name: string) => {
    if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? all;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

function clean(raw: string): string {
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(raw);
  return (cdata ? cdata[1]! : unescape(raw)).replace(/\s+/g, ' ').trim();
}

/** The inside of every `<tag>`. A tag can't hold another of the same name, which is true of these files. */
export function* blocks(xml: string, tag: string): Generator<string> {
  const find = new RegExp(`<${tag}(?:\\s[^>]*)?(?:/>|>([\\s\\S]*?)</${tag}\\s*>)`, 'gi');
  for (const match of xml.matchAll(find)) yield match[1] ?? '';
}

/** The text of every simple tag in a block, by lower-case name. The first of a name wins. */
export function fields(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const match of block.matchAll(/<([\w.:-]+)(?:\s[^>]*)?>((?:<!\[CDATA\[[\s\S]*?\]\]>|[^<])*)<\/\1\s*>/g)) {
    out[match[1]!.toLowerCase()] ??= clean(match[2]!);
  }
  return out;
}

/** The text of every tag with this name, anywhere in the block. */
export function texts(block: string, tag: string): string[] {
  return [...blocks(block, tag)].map(clean);
}

/** The block without the parts inside `<tag>`, to read only what sits beside them. */
export function without(block: string, tag: string): string {
  return block.replace(new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?</${tag}\\s*>`, 'gi'), '');
}
