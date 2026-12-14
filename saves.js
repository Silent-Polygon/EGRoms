import { engines, limits, validRam, validState } from './core-memory.js';

const encode = text => new TextEncoder().encode(text);
const MB = 1024 * 1024;
async function hash(input) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', input));
  return Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('');
}

// El tamaño solo sirve para descartar candidatos en la biblioteca.
export function hint(game) {
  if (game.arcade) return 'arcade:' + game.arcade;
  if (!game.discs) return game.system + ':' + (game.member?.size ?? game.size);
  const lengths = game.discs.map(d => d.tracks?.length ? d.tracks.map(t => t.size) : [d.size]);
  return game.system + ':' + JSON.stringify(lengths);
}

// Ayuda a reusar una identificación comprobada en la biblioteca, sin depender
// de este dato para abrir o escribir la partida. No persiste rutas en la base.
export async function sourceStamp(game) {
  if (game.arcade) return hash(encode(JSON.stringify([game.folderId, game.archives])));
  if (!game.discs) return null;
  const files = game.discs.flatMap(d => [d, ...d.tracks, d.sbi].filter(Boolean))
    .map(d => [d.path, d.size, d.modified]);
  return hash(encode(JSON.stringify([game.folderId, files])));
}

// La vista previa evita leer discos completos al navegar. Al jugar o importar
// siempre se verifica el contenido entero, por bloques y sin copiarlo a la base.
export async function identity(data, preview = false, cancelled = () => false, system = data.main ? 'ps1' : 'nes') {
  if (!data.main) return system + ':' + await hash(data);
  const contents = system === 'arcade' ? [data.main] : [];
  for (const { file, text } of data.files) {
    if (!file) {
      contents.push(text);
      continue;
    }
    const pieces = [file.size];
    if (preview && file.size > 192 * 1024) {
      const n = 64 * 1024;
      for (const pos of [0, Math.floor(file.size / 2), file.size - n]) {
        pieces.push(await hash(await file.slice(pos, pos + n).arrayBuffer()));
      }
    } else {
      for (let pos = 0; pos < file.size; pos += 8 * MB) {
        if (cancelled()) throw Error();
        pieces.push(await hash(await file.slice(pos, pos + 8 * MB).arrayBuffer()));
      }
    }
    contents.push(pieces);
  }
  return system + ':' + await hash(encode(JSON.stringify(contents)));
}

export function compatible(game, record) {
  return !!record?.state && record.engine === engineId(game.system) &&
    Number.isInteger(record.disc) && record.disc >= 1 && record.disc <= (game.discs?.length ?? 1);
}

function engineId(system) {
  return engines[system].version + '/' + engines[system].sha;
}

async function checksum(record) {
  const { id, engine, date, disc, state, ram } = record;
  return hash(encode(JSON.stringify([id, engine, date, disc, state && await hash(state), ram && await hash(ram)])));
}

export async function pack(id, shot) {
  const system = id.split(':')[0];
  const { state, ram, disc = 1 } = shot;
  if (!state && !ram || state && !validState(system, state) || ram && !validRam(system, ram)) throw Error();
  const compressed = state ? new Uint8Array(await new Response(
    new Blob([state]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()) : null;
  const record = { id, engine: engineId(system), date: Date.now(), disc, state: compressed, ram: ram ?? null };
  record.hash = await checksum(record);
  return record;
}

export async function verify(id, record) {
  const system = id.split(':')[0];
  try {
    return record?.id === id && Number.isSafeInteger(record.date) && record.date > 0 && record.date <= 8640000000000000 &&
      typeof record.engine === 'string' && Number.isInteger(record.disc) && record.disc > 0 &&
      !!(record.state || record.ram) && (!record.state || record.state.length <= limits[system] + MB) &&
      (!record.ram || validRam(system, record.ram)) && await checksum(record) === record.hash;
  } catch { return false; }
}

export async function unpack(game, id, record) {
  if (!compatible(game, record) || !await verify(id, record)) throw Error('Estado incompatible');
  const stream = new Blob([record.state]).stream().pipeThrough(new DecompressionStream('gzip'));
  const pieces = [];
  let length = 0;
  for await (const block of stream) {
    length += block.length;
    if (length > limits[game.system]) throw Error('Estado demasiado grande');
    pieces.push(block);
  }
  const state = new Uint8Array(await new Blob(pieces).arrayBuffer());
  if (!validState(game.system, state)) throw Error('Estado incompleto');
  return { state, disc: record.disc };
}

// Formato local binario. Solo guarda datos de partida, sin ROM, BIOS o rutas.
export function makeBackup(auto, manual) {
  if (!auto) throw Error();
  const parts = [];
  const rows = [auto, manual].filter(Boolean).map(record => {
    const { state, ram, id, date, disc, engine, hash } = record;
    if (state) parts.push(state);
    if (ram) parts.push(ram);
    return { id, date, disc, engine, hash, state: state?.length ?? 0, ram: ram?.length ?? 0 };
  });
  const header = encode(JSON.stringify({ format: 'egroms-1', rows }));
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, header.length);
  return new Blob([size, header, ...parts], { type: 'application/octet-stream' });
}

export async function readBackup(game, id, file) {
  if (file.size < 1 || file.size > 40 * MB) throw Error('Tamaño incorrecto');
  const data = new Uint8Array(await file.arrayBuffer());
  if (/\.(srm|sav|mcr)$/i.test(file.name)) {
    if (!validRam(game.system, data) || game.system !== 'ps1' && /\.mcr$/i.test(file.name)) throw Error();
    return { auto: await pack(id, { ram: data }), raw: true };
  }
  const size = new DataView(data.buffer).getUint32(0);
  if (size > 4096 || size + 4 > data.length) throw Error();
  const { format, rows } = JSON.parse(new TextDecoder().decode(data.subarray(4, 4 + size)));
  if (format !== 'egroms-1' || !Array.isArray(rows) || ![1, 2].includes(rows.length)) throw Error();
  let pos = 4 + size;
  function consume(n) {
    if (!Number.isSafeInteger(n) || n < 0 || pos + n > data.length) throw Error();
    const start = pos;
    pos += n;
    return n ? data.slice(start, pos) : null;
  }
  for (const row of rows) {
    row.state = consume(row.state);
    row.ram = consume(row.ram);
    if (!await verify(id, row)) throw Error();
    if (row.state) await unpack(game, id, row);
  }
  if (pos !== data.length || rows[1] && !rows[1].state) throw Error();
  return { auto: rows[0], manual: rows[1] };
}

export function download(game, auto, manual) {
  const a = document.createElement('a');
  a.download = game.title.replace(/[\\/:*?"<>|]/g, '_') + '-' + Date.now() + '.egsave';
  a.href = URL.createObjectURL(makeBackup(auto, manual));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
