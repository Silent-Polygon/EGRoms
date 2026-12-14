function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('egroms', 2);
    request.onupgradeneeded = event => {
      const db = request.result;
      if (event.oldVersion < 1) db.createObjectStore('folders', { keyPath: 'id' });
      if (event.oldVersion < 2) db.createObjectStore('indexes', { keyPath: 'id' });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function transaction(stores, mode, operation) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      const request = operation(name => tx.objectStore(name));
      tx.oncomplete = () => resolve(request?.result);
      tx.onabort = () => reject(tx.error ?? Error('Operación interrumpida'));
    });
  } finally {
    db.close();
  }
}

export const loadFolders = () => transaction('folders', 'readonly', store => store('folders').getAll());

export function saveFolder(id, handle, replaceId) {
  return transaction(['folders', 'indexes'], 'readwrite', store => {
    if (replaceId) {
      store('folders').delete(replaceId);
      store('indexes').delete(replaceId);
    }
    return store('folders').put({ id, handle });
  });
}

export function forgetFolder(id) {
  return transaction(['folders', 'indexes'], 'readwrite', store => {
    store('indexes').delete(id);
    return store('folders').delete(id);
  });
}

const indexVersion = 7;
export async function loadIndex(id) {
  const row = await transaction('indexes', 'readonly', store => store('indexes').get(id));
  return row?.version === indexVersion ? row.records : [];
}

export function saveIndex(id, records) {
  return transaction(['folders', 'indexes'], 'readwrite', store => {
    // Otra ventana puede haber desvinculado la carpeta durante el recorrido.
    const exists = store('folders').getKey(id);
    exists.onsuccess = () => {
      if (exists.result !== undefined) store('indexes').put({ id, version: indexVersion, records });
    };
  });
}
