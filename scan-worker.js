import { loadIndex, saveIndex } from './database.js';
import { catalog, scan } from './catalog.js';
import { folderError } from './folders.js';

self.onmessage = async ({ data: { id, root, access, force } }) => {
  let previous = [];
  try {
    previous = await loadIndex(id);
  } catch {
    // El índice se puede reconstruir desde la carpeta.
  }
  if (previous.length) self.postMessage({ type: 'cached', ...catalog(previous) });
  if (access !== 'read') return self.postMessage({ type: 'failure', state: access });
  try {
    const { records, partial, changed } = await scan(root, force ? [] : previous,
      progress => self.postMessage({ type: 'progress', ...progress }));
    const result = catalog(records);
    let stored = !force && !changed;
    // Un fallo de lectura parcial nunca sustituye el último índice completo.
    if (!partial && !stored) {
      try {
        await saveIndex(id, records);
        stored = true;
      } catch {
        // Permitir jugar con los metadatos en memoria aunque el disco esté lleno.
      }
    }
    const images = records.filter(r=>r.kind==='art').map(({path,size,kind})=>({path,size,kind}));
    self.postMessage({ type: 'complete', ...result, images, partial, stored });
  } catch (error) {
    self.postMessage({ type: 'failure', state: folderError(error) });
  }
};
