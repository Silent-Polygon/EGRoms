// Las pistas siempre se resuelven dentro de una sola raíz autorizada.
export function relativeTo(path, name) {
  if (!name || /^[/\\]/.test(name) || /[:\x00-\x1f]/.test(name)) return null;
  const parts = path.split('/').slice(0, -1);
  for (const part of name.split(/[/\\]/)) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.join('/') || null;
}

export async function descriptorLines(file) {
  if (!file.size || file.size > 256 * 1024) return [];
  const data = await file.arrayBuffer();
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    text = new TextDecoder('windows-1252').decode(data);
  }
  return text.split(/\r\n?|\n/).map(line => line.trim());
}

export function cueFile(line) {
  if (line.length > 4096) return;
  const match = /^FILE\s+(?:"([^"]+)"|(.+?))\s+(\S+)$/i.exec(line);
  if (match) return { name: match[1] ?? match[2], type: match[3].toUpperCase() };
}

export function psxInfo(bytes) {
  for (const [stride, start, mode] of [[2352, 24, 'MODE2/2352'], [2352, 16, 'MODE1/2352'], [2048, 0, 'MODE1/2048']]) {
    const pvd = stride * 16 + start;
    const text = new TextDecoder('ascii');
    if (!text.decode(bytes.subarray(pvd, pvd + 20)).startsWith('\x01CD001\x01\x00PLAYSTATION')) continue;
    const at = stride * 4 + start;
    const license = text.decode(bytes.subarray(at, at + 128)).toLowerCase().replace(/[^a-z]/g, '');
    let region;
    if (license.includes('america')) region = 'us';
    else if (license.includes('europe')) region = 'eu';
    else if (license.includes('entertainmentinc') || license.includes('japan')) region = 'jp';
    return { region, mode, stride };
  }
}

// Un CHD también puede pertenecer a otro sistema. Comprobar el primer tipo de pista
// sin descomprimir el disco. El emulador determina la región al abrir el contenido.
export async function inspectCHD(file) {
  const header = new DataView(await file.slice(0, 124).arrayBuffer());
  if (header.byteLength < 124 || header.getUint32(8) !== 124 || header.getUint32(12) !== 5) return;
  if (header.getBigUint64(0) !== 0x4d436f6d70724844n) return; // MComprHD
  const block = header.getUint32(56);
  const size = header.getBigUint64(32);
  const map = Number(header.getBigUint64(40));
  if (header.getUint32(60) !== 2448 || !block || block % 2448 || block > 16 * 1024 * 1024) return;
  if (!size || size > 0x7fffffffn || map < 124 || map >= file.size) return;
  let offset = Number(header.getBigUint64(48));
  for (let i = 0; i < 32 && offset >= 124 && offset + 16 <= file.size; i++) {
    const bytes = await file.slice(offset, offset + 528).arrayBuffer();
    const meta = new DataView(bytes);
    const tag = meta.getUint32(0);
    const length = meta.getUint32(4) & 0xffffff;
    if (tag === 0x43485432 || tag === 0x43485452) {
      if (!length || length + 16 > bytes.byteLength) return;
      const text = new TextDecoder().decode(new Uint8Array(bytes, 16, length));
      if (/^TRACK:1 TYPE:MODE2(_RAW|_FORM1)?\s/.test(text)) return { mode: 'CHD', probable: true };
      return;
    }
    offset = Number(meta.getBigUint64(8));
  }
}
