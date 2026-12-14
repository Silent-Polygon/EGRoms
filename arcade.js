import { sets } from './arcade-dat.js';
import { directory, inspectZip } from './zip.js';
import { openLocalFile } from './folders.js';
import { cartridge } from './formats.js';
import { zipArt, picture } from './covers.js';

const maxBytes = 128 * 1024 * 1024;
const codeOf = path => path.split('/').pop().replace(/\.zip$/i, '').toLowerCase();
const signature = entry => entry.crc.toString(16).padStart(8, '0') + ':' + entry.size.toString(36);
const pathOf = path => path.slice(0, path.lastIndexOf('/') + 1).toLowerCase();

// Leer el índice del ZIP sin inflar los chips. El nombre identifica la placa,
// el tamaño y CRC distinguen versiones y archivos compartidos.
export async function inspectArchive(path, file) {
  const id = codeOf(path);
  if (!Object.hasOwn(sets, id)) return inspectZip(file,undefined,path);
  let entries;
  try { entries = await directory(file); }
  catch { return { kind: 'set', id, chips: [], issue: 'No se puede leer este ZIP. Comprueba el archivo.' }; }
  if (entries.some(e => cartridge.test(e.name)) ||
      (entries.length === 1 && /\.(bin|rom)$/i.test(entries[0].name))) {
    const cart = await inspectZip(file, entries,path);
    if (cart.members?.length) return cart;
  }
  const issue = entries.some(e => e.flags & 65 || ![0,8].includes(e.method))
    ? 'Se necesita un ZIP sin contraseña, con almacenamiento normal o Deflate.'
    : entries.some(e => e.size > maxBytes) || entries.reduce((n,e) => n + e.size,0) > 512 * 1024 ** 2
      ? 'Este ZIP supera el límite de Arcade.' : '';
  return { kind: 'set', id, chips: entries.map(signature), issue,
    art: zipArt(entries.filter(e => picture.test(e.name)), id, 1) };
}

export function arcadeGames(records) {
  const archives = new Map();
  for (const record of records) {
    if (record.kind !== 'set' || !Object.hasOwn(sets, record.id)) continue;
    if (!archives.has(record.id)) archives.set(record.id, []);
    archives.get(record.id).push(record);
  }
  const games = [];
  for (const [id, copies] of archives) {
    const [title, parent, type, required] = sets[id];
    if (type === 'bios') continue;
    for (const item of copies) {
      const files = [];
      const missing = new Set(required.split(' '));
      function add(record) {
        const { id, path, size, modified } = record;
        files.push({ id, path, size, modified });
        for (const chip of record.chips) missing.delete(chip);
      }
      add(item);
      let issue = item.issue;
      if (type === 'disk') issue = 'Este juego requiere un disco CHD de Arcade, todavía no compatible.';
      if (type === 'unsupported') issue = 'Esta máquina aún no tiene soporte estable en esta versión.';
      const seen = new Set([id]);
      const inherited = new Set();
      let needed = '';
      for (let next = parent; next && missing.size && !seen.has(next); next = sets[next][1]) {
        seen.add(next);
        const choices = archives.get(next) ?? [];
        const folder = pathOf(item.path);
        const match = choices.find(c => pathOf(c.path) === folder)
          ?? choices.find(c => !c.issue && c.chips.some(chip => missing.has(chip)));
        if (match && !match.issue && match.chips.some(chip => missing.has(chip))) add(match);
        const shared = sets[next][3].split(' ');
        for (const chip of shared) inherited.add(chip);
        if (shared.some(chip => missing.has(chip))) needed = next;
      }
      if (missing.size) {
        const sharedOnly = needed && [...missing].every(chip => inherited.has(chip));
        issue ||= sharedOnly ? 'Falta contenido de «' + needed + '.zip». Coloca una copia compatible junto a «' +
          id + '.zip» y actualiza la carpeta.' : 'Este ZIP está incompleto o es de otra versión. Revisa el conjunto para MAME 2003-Plus.';
      }
      const size = files.reduce((n,f) => n + f.size,0);
      if (size > maxBytes) issue ||= 'Los ZIP necesarios superan los 128 MiB.';
      games.push({ path: item.path, title, system: 'arcade', arcade: id, archives: files, art: item.art,
        vertical: type === 'vertical', size, issue });
    }
  }
  return games;
}

export async function readArcade(game) {
  if (game.issue || !game.archives?.length || game.archives[0].id !== game.arcade) return null;
  const files = [];
  let total = 0;
  for (const { path, id, size, modified } of game.archives) {
    if (!Object.hasOwn(sets, id) || codeOf(path) !== id) return null;
    const file = await openLocalFile(game.root, path);
    if (!file || file.size !== size || file.lastModified !== modified || (total += size) > maxBytes) return null;
    files.push({ name: id + '.zip', file });
  }
  return { main: game.arcade + '.zip', files };
}

