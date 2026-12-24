// A file comes as gzip, zip (sometimes under a .gz name) or plain, in UTF-8, UTF-16 or Windows-1255.

async function inflate(data: Uint8Array, format: 'gzip' | 'deflate-raw'): Promise<Uint8Array> {
  const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The first file in a zip, found through the directory at its end: sizes at its start may be left out. */
async function unzip(data: Uint8Array): Promise<Uint8Array> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let end = data.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('A zip file that was cut short');
  const entry = view.getUint32(end + 16, true);
  const method = view.getUint16(entry + 10, true);
  const size = view.getUint32(entry + 20, true);
  const local = view.getUint32(entry + 42, true);
  const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
  const body = data.subarray(start, start + size);
  if (method === 0) return body;
  if (method === 8) return inflate(body, 'deflate-raw');
  throw new Error(`A zip method that isn't supported: ${method}`);
}

export async function decode(data: Uint8Array): Promise<string> {
  let bytes = data;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = await inflate(bytes, 'gzip');
  else if (bytes[0] === 0x50 && bytes[1] === 0x4b) bytes = await unzip(bytes);

  let charset = 'utf-8';
  if (bytes[0] === 0xff && bytes[1] === 0xfe) charset = 'utf-16le';
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) charset = 'utf-16be';
  else if (/encoding=["']windows-1255/i.test(new TextDecoder('latin1').decode(bytes.subarray(0, 200)))) charset = 'windows-1255';
  const text = new TextDecoder(charset).decode(bytes);
  if (!/<\w/.test(text.slice(0, 2000)) || /<html/i.test(text.slice(0, 2000))) {
    throw new Error('The portal answered with something that is not a price file');
  }
  return text;
}
