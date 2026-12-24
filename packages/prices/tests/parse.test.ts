import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateRawSync, gzipSync } from 'node:zlib';
import { decode } from '../src/decode.ts';
import { isBarcode } from '../src/barcode.ts';
import { fileStoreAndTime, inJerusalem, newest, parseBranches, parseItems } from '../src/parse.ts';

const ITEMS = `<?xml version="1.0" encoding="utf-8"?><Root><Items Count="4">
<Item><ItemCode>07290000066318</ItemCode><ItemNm>קמח &amp; "לבן"</ItemNm><ManufacturerName/><Quantity>1.00</Quantity><UnitQty>ק"ג</UnitQty><bIsWeighted>0</bIsWeighted><ItemPrice>4.90</ItemPrice></Item>
<Item><ItemCode>3329</ItemCode><ItemName><![CDATA[עגבניות <שרי>]]></ItemName><bIsWeighted>1</bIsWeighted><ItemPrice>6.9</ItemPrice></Item>
<Item><ItemCode>7290000000024</ItemCode><ItemName>free</ItemName><ItemPrice>0</ItemPrice></Item>
</Items></Root>`;

function zip(text: string): Uint8Array {
  const body = deflateRawSync(text);
  const local = Buffer.alloc(31);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(1, 26); local.write('a', 30);
  const entry = Buffer.alloc(47);
  entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(body.length, 20); entry.writeUInt16LE(1, 28); entry.write('a', 46);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt32LE(local.length + body.length, 16);
  return Buffer.concat([local, body, entry, end]);
}

test('items are read whatever the packing and the encoding', async () => {
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(ITEMS, 'utf16le')]);
  for (const data of [Buffer.from(ITEMS), gzipSync(ITEMS), zip(ITEMS), utf16, gzipSync(utf16)]) {
    const items = parseItems(await decode(new Uint8Array(data)));
    assert.deepEqual(items.map((i) => [i.code, i.barcode, i.name, i.price, i.weighted]), [
      ['7290000066318', '7290000066318', 'קמח & "לבן"', 4.9, false],
      ['3329', null, 'עגבניות <שרי>', 6.9, true],
    ]);
  }
});

test('a web page or a file that was cut short is an error, not an empty price list', async () => {
  await assert.rejects(decode(Buffer.from('<!DOCTYPE html><html><body>Blocked</body></html>')));
  await assert.rejects(decode(gzipSync(ITEMS).subarray(0, 60)));
});

test('a Jerusalem street in another city is not Jerusalem', () => {
  const branches = parseBranches(`<Stores>
    <STORE><STOREID>001</STOREID><STORENAME>תלפיות</STORENAME><ADDRESS>האומן 1</ADDRESS><CITY>3000</CITY></STORE>
    <Store><StoreId>2</StoreId><StoreName>יפו</StoreName><Address>שדרות ירושלים 10</Address><City>5000</City></Store>
    <Store><StoreId>3</StoreId><StoreName>סניף</StoreName><Address>שד' ירושלים 10</Address><City>0</City></Store>
    <Store><StoreId>4</StoreId><StoreName>ירושלים מרכז</StoreName><Address>unknown</Address><City>0</City></Store>
    <Store><StoreId>5</StoreId><StoreName>רמות</StoreName><Address>x</Address><City>ירושלים</City></Store>
    <Store><StoreId>6</StoreId><StoreName>מוצקין</StoreName><Address>ירושלים 1</Address><City>0</City></Store>
    <Store><StoreId>7</StoreId><StoreName>וולט ירושלים</StoreName><Address>x</Address><City>3000</City></Store></Stores>`);
  assert.deepEqual(branches.filter(inJerusalem).map((b) => b.storeId), ['1', '4', '5']);
});

test('both kinds of file names give the branch and the time, and the newest wins', () => {
  assert.deepEqual(fileStoreAndTime('PriceFull7290058140886-001-044-20260922-120023.gz'), { storeId: '44', time: '20260922120023' });
  assert.deepEqual(fileStoreAndTime('PriceFull7290785400000-025-202609220010.gz'), { storeId: '25', time: '202609220010' });
  assert.deepEqual([...newest(['P1-001-044-20260922-120023.gz', 'P1-001-044-20260923-010000.gz', 'P1-001-044-20260921-230000.gz'])],
    [['44', 'P1-001-044-20260923-010000.gz']]);
});

test('a chain\'s own number is not taken for a barcode', () => {
  for (const real of ['7290000066318', '10900035187', '3400500', '3402809']) assert.ok(isBarcode(real), real);
  for (const own of ['1022788', '1022801', '7290000066317', '3329']) assert.ok(!isBarcode(own), own);
});
