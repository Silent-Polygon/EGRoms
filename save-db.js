import { hint, verify, compatible, sourceStamp } from './saves.js';

// Base independiente del índice reconstruible y del service worker.
let opening;
function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('egroms-saves', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('heads').createIndex('hint', 'hint');
      db.createObjectStore('slots');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = undefined; };
      resolve(db);
    };
    request.onerror = () => { opening = undefined; reject(request.error); };
  });
  return opening;
}

async function read(store, query) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store);
    const req = query(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
  });
}

export const candidates = game => read('heads', store => store.index('hint').getAll(hint(game)));
const slot = (id, name) => read('slots', store => store.get(id + '/' + name));

export async function findSave(game, id) {
  for (const name of ['auto', 'previous']) {
    const item = await slot(id, name);
    if (item && await verify(id, item)) return { date: item.date, resume: compatible(game, item) };
  }
}

export async function openBook(game, id, preview) {
  const head = await read('heads', store => store.get(id));
  const book = { id, hint: hint(game), preview, stamp: await sourceStamp(game), history: head?.history ?? [], revision: head?.revision };
  if (!head) return book;
  await Promise.all(['auto', 'manual', 'previous'].map(async name => {
    const item = await slot(id, name);
    if (item && await verify(id, item)) book[name] = item;
  }));
  if (!book.auto) {
    book.auto = book.previous;
    book.recovered = true;
  }
  return book;
}

export async function archived(book, key) {
  if (!book.history.some(h => h.key === key)) throw Error();
  const record = await slot(book.id, key);
  if (!await verify(book.id, record)) throw Error();
  return record;
}

// La transacción comprueba la revisión para que una segunda ventana nunca
// sustituya la partida más reciente con su copia antigua.
export async function commit(book, auto, { manual, protect = false } = {}) {
  const db = await open();
  const { id, preview, hint, stamp } = book;
  const history = book.history.slice();
  const revision = crypto.randomUUID();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['heads', 'slots'], 'readwrite', { durability: 'strict' });
    const heads = tx.objectStore('heads');
    const slots = tx.objectStore('slots');
    const check = heads.get(id);
    let conflict = false;
    check.onsuccess = () => {
      if (check.result?.revision !== book.revision) {
        conflict = true;
        tx.abort();
        return;
      }
      const put = (name, record) => slots.put(record, id + '/' + name);
      function archive(record, kind) {
        if (!record || history.some(h => h.hash === record.hash)) return;
        const key = crypto.randomUUID();
        history.unshift({ key, kind, date: record.date, hash: record.hash });
        put(key, record);
      }
      if (protect) {
        archive(book.auto, 'Automático');
        if (manual) archive(book.manual, 'Manual');
      }
      if (book.auto && book.auto.hash !== auto.hash) put('previous', book.auto);
      put('auto', auto);
      if (manual) put('manual', manual);
      heads.put({ id, preview, hint, stamp, revision, history }, id);
    };
    tx.oncomplete = resolve;
    tx.onabort = () => reject(conflict ? new DOMException('Otra ventana guardó antes.', 'InvalidStateError') : tx.error);
  });
  if (book.auto && book.auto.hash !== auto.hash) book.previous = book.auto;
  Object.assign(book, { revision, history, auto, recovered: false });
  if (manual) book.manual = manual;
}
