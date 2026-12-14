// ZIP clásico local. Las rutas internas son etiquetas, nunca destinos de escritura.
import { biosName, cartridge, detectCart, headerSize, maxNES } from './formats.js';
import { picture, zipArt } from './covers.js';

const utf8 = new TextDecoder();
const view = async (file, from, length) => new DataView(await file.slice(from, from + length).arrayBuffer());
const u16 = (data, i) => data.getUint16(i, true);
const u32 = (data, i) => data.getUint32(i, true);
const maxMember = 64 * 1024 * 1024;
function check(valid) {
  if (!valid) throw Error('ZIP dañado o no compatible');
}

export async function directory(file) {
  check(file.size >= 22);
  let end = await view(file, file.size - 22, 22);
  if (u32(end, 0) !== 0x06054b50 || u16(end, 20)) {
    const length = Math.min(file.size, 65535 + 22);
    const tail = await view(file, file.size - length, length);
    let pos = length - 22;
    while (pos >= 0 && (u32(tail, pos) !== 0x06054b50 || pos + 22 + u16(tail, pos + 20) !== length)) pos--;
    check(pos >= 0);
    end = new DataView(tail.buffer, pos, 22);
  }
  const count = u16(end, 10);
  const length = u32(end, 12);
  const start = u32(end, 16);
  check(!u32(end, 4) && count === u16(end, 8) && count <= 8192 && length <= 4 * 1024 * 1024);
  check(start + length === file.size - 22 - u16(end, 20));
  const data = await view(file, start, length);
  const list = [];
  let pos = 0;
  for (let i = 0; i < count; i++) {
    check(u32(data, pos) === 0x02014b50 && !u16(data, pos + 34));
    const nameLength = u16(data, pos + 28);
    check(nameLength <= 2048);
    const raw = new Uint8Array(data.buffer, pos + 46, nameLength);
    const name = utf8.decode(raw).replaceAll('\\', '/');
    const next = pos + 46 + nameLength + u16(data, pos + 30) + u16(data, pos + 32);
    check(next <= length);
    if (name && !name.endsWith('/') && !name.startsWith('__MACOSX/')) {
      check(!/[:\x00-\x1f]/.test(name) && !name.split('/').some(p => !p || p === '.' || p === '..'));
      list.push({
        name, raw, start, flags: u16(data, pos + 8), method: u16(data, pos + 10),
        crc: u32(data, pos + 16), packed: u32(data, pos + 20), size: u32(data, pos + 24),
        offset: u32(data, pos + 42),
      });
    }
    pos = next;
  }
  check(pos === length);
  return list;
}

const table = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});

function crc32(data) {
  let crc = -1;
  for (const byte of data) crc = (crc >>> 8) ^ table[(crc ^ byte) & 255];
  return ~crc >>> 0;
}

async function readMember(file, entry, limit) {
  const { offset, method, flags, packed, size, raw, start } = entry;
  check(!(flags & 65) && [0, 8].includes(method) && size && size <= maxMember && packed <= maxMember + 65536);
  check(method !== 0 || packed === size);
  const local = await view(file, offset, 30 + raw.length);
  check(u32(local, 0) === 0x04034b50 && u16(local, 6) === flags && u16(local, 8) === method);
  check(u16(local, 26) === raw.length && raw.every((byte, i) => local.getUint8(i + 30) === byte));
  const from = offset + 30 + raw.length + u16(local, 28);
  check(from + packed <= start);
  const wanted = Math.min(size, limit);
  let bytes;
  if (!method) {
    bytes = new Uint8Array(await file.slice(from, from + wanted).arrayBuffer());
  } else {
    // Limitar tanto la entrada de cada paso como la salida total, aunque el ZIP mienta.
    let cursor = from;
    const source = new ReadableStream({
      async pull(controller) {
        if (cursor === from + packed) return controller.close();
        const next = Math.min(cursor + 4096, from + packed);
        const chunk = await file.slice(cursor, next).arrayBuffer();
        check(chunk.byteLength === next - cursor);
        cursor = next;
        controller.enqueue(new Uint8Array(chunk));
      },
    });
    const reader = source.pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    bytes = new Uint8Array(wanted);
    let written = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        check(written + value.length <= size);
        const chunk = value.subarray(0, wanted - written);
        bytes.set(chunk, written);
        written += chunk.length;
        if (written === wanted && wanted < size) break;
      }
      check(written === wanted);
    } finally {
      await reader.cancel().catch(() => {});
    }
  }
  check(bytes.length === wanted);
  if (wanted === size) check(crc32(bytes) === entry.crc);
  return bytes;
}

export async function inspectZip(file, entries, archive = file.name ?? '') {
  const list = (entries ?? await directory(file)).filter(entry => !biosName(entry.name));
  const chips = list.filter(e => /\.(?:bin|rom|ic\d+|[0-9][a-z0-9]{0,4}|[a-z]\d{1,3})$/i.test(e.name));
  let candidates = list.filter(entry => cartridge.test(entry.name) && !/(^|\/)readme\.md$/i.test(entry.name));
  if (!candidates.length) {
    if (list.some(e => /\.(cue|chd|iso|m3u)$/i.test(e.name))) return { kind: 'unknown' };
    // Un conjunto de chips no se descomprime ni se presenta como un cartucho.
    if (chips.length > 1) return { kind: 'arcade' };
    candidates = chips.filter(e => /\.(bin|rom)$/i.test(e.name));
  }
  const members = [];
  let skipped = 0;
  let budget = 16 * 1024 * 1024;
  for (const entry of candidates) {
    const limit = headerSize(entry.name);
    budget -= limit;
    if (budget < 0) { skipped++; continue; }
    try {
      const bytes = await readMember(file, entry, limit);
      const system = detectCart(entry.name, bytes, entry.size);
      if (!system) { skipped++; continue; }
      members.push({ name: entry.name, offset: entry.offset, crc: entry.crc, size: entry.size, system });
    } catch {
      skipped++;
    }
  }
  const covers = list.filter(e => picture.test(e.name));
  for (const member of members) member.art = zipArt(covers, member.name, members.length, archive);
  return { kind: 'zip', members, skipped };
}

export async function extractCartridge(file, member, limit = maxNES) {
  const entry = (await directory(file)).find(e =>
    e.offset === member.offset && e.name === member.name && e.crc === member.crc);
  check(entry && entry.size <= limit);
  return readMember(file, entry, limit);
}
