// El WASM heredado lee de forma síncrona. Solo se crean URL de fragmentos de
// File locales, se revocan inmediatamente y no pasan por el servidor.
function readLocal(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const request = new XMLHttpRequest();
    request.open('GET', url, false);
    request.overrideMimeType('text/plain; charset=x-user-defined');
    request.send();
    const text = request.responseText;
    if (request.status !== 200 || text.length !== blob.size) throw Error('Lectura incompleta');
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 255;
    return bytes;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Caché volátil común para todas las pistas y discos de una partida.
export function mountDiscs(fs, files, onFailure) {
  const pages = new Map();
  const block = 256 * 1024;
  for (const { name, file, text } of files) {
    const path = '/rom/' + name;
    if (!file) {
      fs.writeFile(path, text);
      continue;
    }
    const node = fs.create(path, 0o444);
    node.usedBytes = file.size;
    node.stream_ops = {
      llseek: node.stream_ops.llseek,
      read(stream, buffer, offset, length, position) {
        const wanted = Math.min(length, Math.max(0, file.size - position));
        let copied = 0;
        try {
          while (copied < wanted) {
            const pos = position + copied;
            const base = pos - pos % block;
            const key = name + '/' + base;
            const bytes = pages.get(key) ?? readLocal(file.slice(base, base + block));
            pages.delete(key);
            pages.set(key, bytes);
            if (pages.size > 16) pages.delete(pages.keys().next().value);
            const n = Math.min(wanted - copied, bytes.length - (pos - base));
            if (n <= 0) throw Error();
            buffer.set(bytes.subarray(pos - base, pos - base + n), offset + copied);
            copied += n;
          }
          return copied;
        } catch {
          onFailure();
          throw new fs.ErrnoError(29);
        }
      },
    };
  }
}
