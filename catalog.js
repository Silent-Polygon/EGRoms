import { identifyBIOS } from './bios.js';
import { relativeTo, descriptorLines, cueFile, psxInfo, inspectCHD } from './disc.js';
import { biosName, cartridge, descriptor, image, headerSize, detectCart, detectDisc, titleOf } from './formats.js';
import { inspectArchive, arcadeGames } from './arcade.js';
import { picture, attachCovers } from './covers.js';

const audio = /\.(wav|flac|ogg|mp3|ape|aiff?)$/i;
const archive = /\.zip$/i;
const candidate = path => picture.test(path) || cartridge.test(path) || image.test(path) || descriptor.test(path)
  || audio.test(path) || archive.test(path) || /\.(rom|bios|sbi)$/i.test(path) || biosName(path);

async function readDescriptor(path, file) {
  const lines = await descriptorLines(file);
  const playlist = /\.m3u$/i.test(path);
  const refs = new Set();
  let invalid = false;
  for (const line of lines) {
    let name = line.trim();
    if (!name || name.startsWith('#')) continue;
    if (name.length > 4096) { invalid = true; continue; }
    if (!playlist) {
      const match = cueFile(name);
      if (!match) continue;
      name = match.name;
    } else {
      name = name.replace(/^"(.*)"$/, '$1');
      if (!/\.(cue|chd|iso|img|bin)$/i.test(name)) continue;
    }
    const relative = relativeTo(path, name);
    if (!relative || relative.length > 2048) invalid = true;
    else refs.add(relative);
    if (refs.size > 256) return { kind: 'unknown' };
  }
  if (![...refs].some(ref => image.test(ref) || (playlist && /\.cue$/i.test(ref)))) return { kind: 'unknown' };
  return { kind: playlist ? 'playlist' : 'cue', refs: [...refs], invalid };
}

async function inspect(path, file) {
  if (picture.test(path)) return { kind: 'art' };
  if (/\.sbi$/i.test(path)) return { kind: 'track' };
  if (/\.(bin|rom|bios|img)$/i.test(path)) {
    const bios = await identifyBIOS(file);
    if (bios) return { kind: 'bios', region: bios.region };
  }
  if (biosName(path)) return { kind: 'bios' };
  if (descriptor.test(path)) return readDescriptor(path, file);
  if (audio.test(path)) return { kind: 'track' };
  if (archive.test(path)) return inspectArchive(path, file);
  const bytes = new Uint8Array(await file.slice(0, headerSize(path)).arrayBuffer());
  if (image.test(path)) {
    const system = detectDisc(bytes);
    if (system === 'saturn') {
      const mode = bytes[0] === 83 ? 'MODE1/2048' : bytes[16] === 83 ? 'MODE1/2352' : 'MODE2/2352';
      return { kind: 'image', system, mode };
    }
    if (system === 'disc') {
      const info = await inspectCHD(file);
      if (info) return { kind: 'image', system: 'ps1', ...info };
    }
    if (system) return { kind: 'image', system, ...(system === 'ps1' ? psxInfo(bytes) : {}) };
    if (!/\.bin$/i.test(path) || file.size > 64 * 1024 * 1024) return { kind: 'unknown' };
  }
  const system = detectCart(path, bytes, file.size);
  return system ? { kind: 'cart', system } : { kind: 'unknown' };
}

function carts(record) {
  const { path, kind, system } = record;
  if (kind === 'cart') return [{ path, title: titleOf(path), system, size: record.size }];
  if (kind === 'zip') return record.members.map(member => ({
    path, member, title: titleOf(member.name), system: member.system,
  }));
  return [];
}

// Volver a resolver relaciones en cada apertura, aunque los descriptores no hayan cambiado.
export function catalog(records) {
  const files = new Map(records.map(record => [record.path.toLowerCase(), record]));
  const grouped = new Set();
  const discs = new Map();
  function source(record) {
    return { path: record.path, size: record.size, modified: record.modified };
  }
  function disc(record, tracks = []) {
    const sbi = files.get(record.path.replace(/\.[^.]+$/, '.sbi').toLowerCase());
    return { ...source(record), mode: record.mode, region: record.region, probable: record.probable,
      tracks, sbi: sbi?.kind === 'track' ? source(sbi) : undefined };
  }
  function resolve(record) {
    const sources = [];
    const systems = new Set();
    const parts = [];
    const tracks = [];
    let region;
    let issue = record.invalid ? 'Hay una referencia fuera de la carpeta vinculada.' : '';
    for (const ref of record.refs) {
      const target = files.get(ref.toLowerCase());
      if (!target || !target.size || target.kind === 'error') {
        issue ||= 'Falta el archivo «' + ref + '» o no se puede leer. Añádelo y actualiza la carpeta.';
        continue;
      }
      const child = discs.get(target.path);
      if (record.kind === 'playlist' && /\.cue$/i.test(ref) && !child) {
        issue ||= 'Revisa el archivo «' + ref + '» y sus pistas.';
        continue;
      }
      if (target.kind === 'bios' || (!image.test(ref) && !audio.test(ref) && !child)) {
        issue ||= 'Revisa las referencias del disco.';
        continue;
      }
      const system = child?.system ?? (target.kind === 'image' ? target.system : null);
      if (system && system !== 'disc') systems.add(system);
      if (child?.issue) issue ||= child.issue;
      if (record.kind === 'playlist') {
        if (child) parts.push(...child.discs);
        else if (target.system === 'ps1' || target.system === 'saturn') parts.push(disc(target));
        else issue ||= 'No se pudo identificar el disco «' + ref + '».';
      } else {
        region ||= target.region;
        tracks.push(source(target));
      }
      grouped.add(target.path);
      sources.push(target.path);
    }
    if (record.kind === 'cue') parts.push({ ...disc(record, tracks), region });
    if (systems.size > 1) issue ||= 'La lista combina discos de consolas distintas.';
    return {
      path: record.path, title: titleOf(record.path), system: systems.size === 1 ? [...systems][0] : 'disc',
      issue, sources, discs: parts, region: parts[0]?.region, count: record.kind === 'playlist' ? record.refs.length : 1,
      playlist: record.kind === 'playlist' ? source(record) : undefined,
    };
  }
  for (const kind of ['cue', 'playlist']) {
    for (const record of records) if (record.kind === kind) discs.set(record.path, resolve(record));
  }
  const games = arcadeGames(records);
  const stats = { bios: 0, arcade: 0, skipped: 0 };
  for (const record of records) {
    if (grouped.has(record.path)) continue;
    if (discs.has(record.path)) games.push(discs.get(record.path));
    else if (record.kind === 'image') games.push({
      path: record.path, title: titleOf(record.path), system: record.system,
      region: record.region, discs: [disc(record)],
    });
    else if (record.kind === 'bios' || record.kind === 'arcade') stats[record.kind]++;
    else if (record.kind === 'unknown' || record.kind === 'error') stats.skipped++;
    else {
      games.push(...carts(record));
      stats.skipped += record.skipped || 0;
    }
  }
  const bios = records.filter(r => r.kind === 'bios' && r.region).map(r => ({ path: r.path, region: r.region }));
  attachCovers(games, records);
  return { games, stats, bios };
}

export async function scan(root, previous = [], report = () => {}) {
  const prior = new Map(previous.map(r => [r.path, r]));
  const records = [];
  const queue = [{ folder: root, prefix: '' }];
  let visited = 0;
  let skippedFolders = 0;
  let failedReads = 0;
  let additions = [];
  let last = 0;
  let first = true;

  function progress(done = false) {
    if (!done && !(first && additions.length) && performance.now() - last < 200) return;
    if (additions.length) first = false;
    report({ visited, additions });
    additions = [];
    last = performance.now();
  }

  async function index(handle, path) {
    const old = prior.get(path);
    let file;
    try {
      file = await handle.getFile();
    } catch {
      failedReads++;
      return { path, kind: 'error' };
    }
    if (old && old.size === file.size && old.modified === file.lastModified && old.kind !== 'error') return old;
    let data;
    try {
      data = await inspect(path, file);
    } catch (error) {
      if (error instanceof DOMException && ['NotAllowedError', 'NotFoundError', 'NotReadableError'].includes(error.name)) failedReads++;
      data = { kind: 'error' };
    }
    const record = { path, size: file.size, modified: file.lastModified, ...data };
    // Mostrar cartuchos en lotes. Esperar a tener todas las pistas antes de mostrar discos.
    if (!old && !image.test(path)) additions.push(...carts(record));
    return record;
  }

  let batch = [];
  async function flush() {
    records.push(...await Promise.all(batch));
    batch = [];
    progress();
  }
  while (queue.length) {
    const { folder, prefix } = queue.pop();
    try {
      for await (const item of folder.values()) {
        visited++;
        const path = prefix + item.name;
        if (item.kind === 'directory') queue.push({ folder: item, prefix: path + '/' });
        else if (candidate(path)) batch.push(index(item, path));
        if (batch.length === 8) await flush();
        if (visited % 256 === 0) progress();
      }
    } catch (error) {
      if (!prefix) throw error;
      skippedFolders++;
    }
    if (batch.length) await flush();
  }
  progress(true);
  const changed = records.length !== previous.length || records.some(record => prior.get(record.path) !== record);
  return { records, partial: skippedFolders + failedReads, changed };
}
