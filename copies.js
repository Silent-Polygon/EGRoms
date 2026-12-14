import { hint, identity } from './saves.js';
import { titleOf } from './formats.js';
import { attachCovers } from './covers.js';

// Las entradas de cada escaneo son objetos nuevos. Reutilizar las huellas
// durante la navegación, nunca tras volver a leer la carpeta.
const checked = new WeakMap();

function names(game) {
  const clean = title => title.normalize('NFC').toLowerCase()
    .replace(/(?:\s*\(\d+\)|\s*-\s*(?:copia|copy)(?:\s*\(\d+\))?)+$/i, '').trim();
  const keys = ['title:' + clean(game.title)];
  if (game.member) keys.push('title:' + clean(titleOf(game.path)), 'crc:' + game.member.crc);
  return new Set(keys);
}

// El nombre, el tamaño y el CRC solo reducen la lista de archivos a leer.
// Para unir dos fichas se exige la misma identidad completa que en Partidas.
export function compareCopies(rows, readGame, cancelled) {
  const first = new Map();
  const candidates = new Set();
  for (const row of rows) {
    if (!row.available) continue;
    const prefix = hint(row.game) + ':';
    for (const name of names(row.game)) {
      const key = prefix + name;
      if (first.has(key)) {
        candidates.add(first.get(key));
        candidates.add(row);
      } else first.set(key,row);
    }
  }
  const pending = [...candidates].filter(row => !checked.has(row.original));
  if (!pending.length) return;
  // Limitar a una lectura simultánea, especialmente para discos y ZIP.
  return (async () => {
    for (const {game,original,entry,bios} of pending) {
      if (cancelled()) return;
      try {
        const data = await readGame({...game,root:entry.handle,bios});
        if (!data || cancelled()) continue;
        const id = await identity(data,false,cancelled,game.system);
        if (!cancelled()) checked.set(original,id);
      } catch { /* Ante cualquier duda se conservan las dos fichas. */ }
    }
  })();
}

export function uniqueGames(rows,recent) {
  const groups = new Map();
  const ranks = new Map(recent.map((key,i)=>[key,i]));
  for (const row of rows) {
    const id = row.available && checked.get(row.original);
    if (!id) continue;
    if (!groups.has(id)) groups.set(id,[]);
    groups.get(id).push(row);
  }
  // Una carátula que parecía ambigua puede corresponder a un solo juego.
  // Mantener todas las ediciones distintas en la comprobación de cada carpeta.
  const folders = new Set();
  for (const copies of groups.values()) {
    if (copies.length<2) continue;
    for (const {entry} of copies) if (entry.images?.length) folders.add(entry);
  }
  for (const entry of folders) {
    attachCovers([...entry.games.values()],entry.images,game=>checked.get(game) ?? game);
  }
  const result = [];
  for (const row of rows) {
    if (row.game !== row.original && row.original.cover) row.game.cover = row.original.cover;
    const id = row.available && checked.get(row.original);
    const copies = groups.get(id);
    if (!copies || copies.length < 2) { result.push(row); continue; }
    if (copies[0] !== row) continue;
    const ordered = [...copies].sort((a,b)=>(ranks.get(a.key)??Infinity)-(ranks.get(b.key)??Infinity));
    result.push({...ordered[0], copies:ordered, digest:id, keys:ordered.map(c=>c.key),
      lookup:ordered.map(c=>c.lookup).join(' ')});
  }
  return result;
}
