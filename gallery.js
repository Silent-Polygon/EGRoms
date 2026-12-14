import { openLocalFile } from './folders.js';
import { extractCartridge } from './zip.js';
import { placeholder } from './controllers.js';
import { maxPicture } from './covers.js';

export function readPref(name, fallback) {
  try { return JSON.parse(localStorage.getItem('egroms.ui.'+name)) ?? fallback; }
  catch { return fallback; }
}
export function pref(name, value) {
  try { localStorage.setItem('egroms.ui.'+name, JSON.stringify(value)); return true; }
  catch { return false; }
}

const favorites = new Set(readPref('favorites',[]));
export const liked = key => favorites.has(key);
export function like(key, keys = [key]) {
  const remove = keys.some(liked);
  for (const id of keys) {
    if (remove) favorites.delete(id); else favorites.add(id);
  }
  pref('favorites',[...favorites]);
}
export const recent = readPref('recent',[]);
export function remember(game) {
  const key = game.card;
  if (!key) return;
  const index = recent.indexOf(key);
  if (index >= 0) recent.splice(index,1);
  recent.unshift(key);
  recent.splice(100);
  pref('recent',recent);
}

// Identificadores de presentación. Las partidas siguen usando su SHA-256 independiente.
export function cardID(id, game) {
  let x = 2166136261, y = 5381;
  for (const c of JSON.stringify([id, game.path, game.member?.name, game.system])) {
    x = Math.imul(x ^ c.codePointAt(0),16777619);
    y = Math.imul(y,33) ^ c.codePointAt(0);
  }
  return (x>>>0).toString(36)+'-'+(y>>>0).toString(36);
}
let database;
async function pictures() {
  return database ??= new Promise((resolve,reject) => {
    const req = indexedDB.open('egroms-pictures',1);
    req.onupgradeneeded = () => req.result.createObjectStore('frames');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function savePicture(game,blob) {
  if (!game.card) return;
  try {
    const db = await pictures();
    // Una imagen por juego, incluso después de salir de los 100 más recientes.
    const store = db.transaction('frames','readwrite').objectStore('frames');
    if (game.digest && game.copies) {
      store.put(blob,game.digest);
      for (const key of game.copies) store.put(game.digest,key);
    } else store.put(blob,game.card);
  } catch {}
}
async function frame(key) {
  if (!key) return;
  const db = await pictures();
  return new Promise((resolve,reject)=>{
    const store = db.transaction('frames').objectStore('frames');
    const req = store.get(key);
    req.onsuccess = () => {
      if (typeof req.result !== 'string') return resolve(req.result);
      const linked = store.get(req.result);
      linked.onsuccess = () => resolve(linked.result);
      linked.onerror = () => reject(linked.error);
    };
    req.onerror = () => reject(req.error);
  });
}
async function adjacent(game,root) {
  if (!game.cover) return;
  const file = await openLocalFile(root,game.cover);
  if (file?.size && file.size <= maxPicture) return file;
}
async function embedded(game,root) {
  const member = game.art ?? game.member?.art;
  if (!member) return;
  const bytes = await extractCartridge(await openLocalFile(root,game.path),member,maxPicture);
  return new Blob([bytes], {type: /\.png$/i.test(member.name) ? 'image/png' :
    /\.webp$/i.test(member.name) ? 'image/webp' : 'image/jpeg'});
}

export function artwork({game,entry,copies = [{game,entry}]}, hero) {
  const art = document.createElement('div');
  art.className = 'cover';
  art.append(placeholder(game.system));
  const sources = [];
  if (entry.state === 'read') {
    const captures = copies.map(copy=>()=>frame(copy.game.card));
    if (hero) sources.push(...captures);
    for (const {game:g,entry:e} of copies) {
      if (g.cover) sources.push(()=>adjacent(g,e.handle));
      if (g.art || g.member?.art) sources.push(()=>embedded(g,e.handle));
    }
    if (!hero) sources.push(...captures);
  }
  if (!sources.length) return art;
  async function decorate() {
    for (const source of sources) {
      let url;
      try {
        if (!art.isConnected) return;
        const file = await source();
        if (!file) continue;
        const img = new Image();
        img.alt = '';
        url = URL.createObjectURL(file);
        img.src = url;
        await img.decode();
        if (!art.isConnected) return;
        const bg = img.cloneNode();
        bg.className = 'blur';
        await bg.decode();
        if (!art.isConnected) return;
        art.classList.add('pictured');
        art.replaceChildren(bg,img);
        return;
      } catch {} finally { if (url) URL.revokeObjectURL(url); }
    }
  }
  queueMicrotask(decorate);
  return art;
}

