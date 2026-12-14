import { firmware, identifyBIOS, biosIssue } from './bios.js';
import { cueFile, descriptorLines, relativeTo } from './disc.js';

export class DiscError extends Error {}

async function reopen(root, record) {
  try {
    const parts = record.path.split('/');
    if (parts.some(p => !p || p === '.' || p === '..' || /[\\:]/.test(p))) throw Error();
    const name = parts.pop();
    for (const part of parts) root = await root.getDirectoryHandle(part);
    const file = await (await root.getFileHandle(name)).getFile();
    if (record.size != null && (file.size !== record.size || file.lastModified !== record.modified)) {
      throw new DiscError('Cambió «' + record.path + '». Actualiza la carpeta antes de jugar.');
    }
    return file;
  } catch (error) {
    if (error instanceof DiscError) throw error;
    throw new DiscError('No se pudo leer «' + record.path + '». Comprueba el acceso y actualiza la carpeta.');
  }
}

async function loadBios(game) {
  const bios = new Map();
  for (const candidate of game.bios) {
    if (bios.has(candidate.region)) continue;
    try {
      const check = await identifyBIOS(await reopen(candidate.root, candidate));
      if (check?.region === candidate.region) bios.set(check.region, check.bytes);
    } catch {
      // Otra ubicación autorizada puede contener la misma BIOS.
    }
  }
  const problem = biosIssue(game.region, [...bios.keys()].map(region => ({ region })));
  if (problem) throw new DiscError(problem);
  return [...bios].map(([region, bytes]) => ({ name: firmware[region].file, bytes }));
}

// Traducir únicamente las referencias FILE. Los nombres del usuario nunca llegan
// al sistema virtual. Conservar pistas, índices, pausas y sus tiempos originales.
async function makeCue(record, file, stem, add) {
  const tracks = new Map();
  for (const [i, track] of record.tracks.entries()) {
    const extension = track.path.split('.').pop().toLowerCase();
    if (!/^(bin|img|iso|wav|flac|ogg|mp3|ape|aiff?)$/.test(extension)) throw new DiscError('Formato de pista no compatible.');
    const alias = stem + '-t' + (i + 1) + '.' + extension;
    tracks.set(track.path.toLowerCase(), alias);
    await add(alias, track);
  }
  const lines = [];
  const found = new Set();
  let count = 0;
  for (const line of await descriptorLines(file)) {
    if (!line || /^(REM|TITLE|PERFORMER|SONGWRITER|CDTEXTFILE|CATALOG|ISRC)\b/i.test(line)) continue;
    const ref = cueFile(line);
    if (ref) {
      const alias = tracks.get(relativeTo(record.path, ref.name)?.toLowerCase());
      if (!alias || !/^(BINARY|WAVE|AIFF|MP3|FLAC|OGG)$/i.test(ref.type)) {
        throw new DiscError('Revisa las pistas de «' + record.path + '» y actualiza la carpeta.');
      }
      found.add(alias);
      lines.push('FILE "' + alias + '" ' + ref.type);
    } else if (/^TRACK\s+\d{1,2}\s+(AUDIO|MODE[12]\/(2048|2336|2352))$/i.test(line)) {
      count++;
      lines.push(line.toUpperCase());
    } else if (/^(INDEX\s+\d{1,2}|PREGAP|POSTGAP)\s+\d{1,3}:\d\d:\d\d$/i.test(line) || /^FLAGS\s+[A-Z0-9 ]+$/i.test(line)) {
      lines.push(line.toUpperCase());
    } else {
      throw new DiscError('Hay una instrucción de disco no compatible en «' + record.path + '».');
    }
  }
  if (!count || count > 99 || found.size !== tracks.size) throw new DiscError('Comprueba las pistas de «' + record.path + '».');
  return lines.join('\n') + '\n';
}

export async function prepareDiscs(game) {
  if (game.issue || !game.discs?.length) throw new DiscError(game.issue || 'No se pudo identificar el disco.');
  const bios = game.system === 'saturn' ? [] : await loadBios(game);
  if (game.playlist) await reopen(game.root, game.playlist);
  const files = [];
  const names = [];
  async function add(name, record) {
    files.push({ name, file: await reopen(game.root, record) });
  }
  for (const [i, disc] of game.discs.entries()) {
    const stem = 'disc' + (i + 1);
    const file = await reopen(game.root, disc);
    if (disc.sbi) await add(stem + '.sbi', disc.sbi);
    if (disc.mode === 'CHD') {
      const name = stem + '.chd';
      files.push({ name, file });
      names.push(name);
      continue;
    }
    let text;
    if (disc.tracks.length) {
      text = await makeCue(disc, file, stem, add);
    } else {
      if (!/^MODE[12]\/(2048|2352)$/.test(disc.mode)) throw new DiscError('No se pudo identificar el formato del disco.');
      files.push({ name: stem + '.bin', file });
      text = 'FILE "' + stem + '.bin" BINARY\nTRACK 01 ' + disc.mode + '\nINDEX 01 00:00:00\n';
    }
    const name = stem + '.cue';
    files.push({ name, text });
    names.push(name);
  }
  const main = names.length === 1 ? names[0] : 'game.m3u';
  if (names.length > 1) files.push({ name: main, text: names.join('\n') + '\n' });
  return { bios, files, main, count: names.length };
}
