import { detectCart, maxNES } from './formats.js';
import { extractCartridge } from './zip.js';

const readOnly = Object.freeze({ mode: 'read' });
export function pickFolder() {
  return window.showDirectoryPicker({ id: 'egroms-library', ...readOnly });
}

export function folderError(error) {
  if (error.name === 'NotAllowedError' || error.name === 'SecurityError') return 'permission';
  if (error.name === 'NotFoundError' || error.name === 'NotReadableError') return 'missing';
  return 'error';
}

export async function checkFolder(handle, ask = false) {
  try {
    const permission = ask
      ? await handle.requestPermission(readOnly)
      : await handle.queryPermission(readOnly);
    return permission === 'granted' ? 'read' : 'permission';
  } catch (error) {
    return folderError(error);
  }
}

// Resolver la ruta al jugar. No guardar referencias individuales ni archivos.
export const readNES = (root, game) => readCartridge(root, { ...game, system: 'nes' });
export async function openLocalFile(root, path) {
  const parts = path.split('/');
  if (parts.some(p => !p || p === '.' || p === '..' || p.includes('\\'))) return null;
  const name = parts.pop();
  let folder = root;
  for (const part of parts) folder = await folder.getDirectoryHandle(part);
  const handle = await folder.getFileHandle(name);
  return handle.getFile();
}

export async function readCartridge(root, game) {
  const file = await openLocalFile(root, game.path);
  if (!file) return null;
  const limit = game.system === 'nes' ? maxNES : 64 * 1024 * 1024;
  if (!game.member && (file.size < 16 || file.size > limit)) return null;
  const bytes = game.member ? await extractCartridge(file, game.member, limit) : new Uint8Array(await file.arrayBuffer());
  const path = game.member?.name ?? game.path;
  if (detectCart(path, bytes, bytes.length) !== game.system) return null;
  if (game.system === 'n64') {
    const swap = bytes[0] === 0x37 ? 1 : bytes[0] === 0x40 ? 3 : 0;
    if (bytes.length % 4) return null;
    if (swap) for (let i = 0; i < bytes.length; i++) {
      const j = i ^ swap;
      if (i < j) [bytes[i], bytes[j]] = [bytes[j], bytes[i]];
    }
  }
  return bytes;
}

export async function existingFolder(entries, handle) {
  for (const entry of entries) {
    try {
      if (await entry.handle.isSameEntry(handle)) return entry;
    } catch {
      // Una unidad desmontada no impide vincular otra carpeta.
    }
  }
}
