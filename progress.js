import { readCartridge } from './folders.js';
import { prepareDiscs } from './ps1.js';
import { identity, compatible, download, readBackup, sourceStamp } from './saves.js';
import { candidates, findSave, openBook, archived, commit } from './save-db.js';

const get = id => document.getElementById(id);
const dialog = get('progress');
export const dateLabel = time => new Date(time).toLocaleString('es-GT', { dateStyle: 'medium', timeStyle: 'short' });
export const readGame = game => game.arcade ? import('./arcade.js').then(({ readArcade }) => readArcade(game))
  : game.discs ? prepareDiscs(game) : readCartridge(game.root, game);

export async function bookFor(game, data, cancelled) {
  const id = await identity(data, false, cancelled, game.system);
  return openBook(game, id, data.main ? await identity(data, true, undefined, game.system) : id);
}

// Consultar solo los títulos visibles del mismo tamaño que una partida existente.
let queue = Promise.resolve();
export function previewGame(game, item, show) {
  queue = queue.then(async () => {
    if (!item.isConnected) return;
    const rows = await candidates(game);
    if (!rows.length || !item.isConnected) return;
    const data = await readGame(game);
    if (!data || !item.isConnected) return;
    const preview = await identity(data, true, undefined, game.system);
    const matches = rows.filter(row => row.preview === preview);
    if (!matches.length) return;
    const stamp = await sourceStamp(game);
    const id = matches.length === 1 && matches[0].stamp === stamp
      ? matches[0].id : await identity(data, false, () => !item.isConnected, game.system);
    const info = await findSave(game, id);
    if (info && item.isConnected) show(info);
  }).catch(() => {}); // Al abrir se vuelve a comprobar y se informa de cualquier error.
}

export function problemText(error) {
  if (error?.name === 'QuotaExceededError') return 'No queda espacio suficiente. Libera espacio o exporta una copia.';
  if (error?.name === 'InvalidStateError') return 'Otra ventana ha guardado esta partida. Exporta tu progreso antes de salir.';
  return 'No se pudo guardar. La última copia confirmada sigue disponible.';
}

export async function manageProgress(game, start, refresh) {
  if (dialog.open) return;
  const note = get('progress-note');
  const actions = get('progress-actions');
  const picker = get('import-file');
  const previous = get('previous-saves');
  let book;
  let busy = false;
  get('progress-title').textContent = game.title;
  note.textContent = 'Comprobando partidas…';
  actions.hidden = true;
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  get('progress-close').onclick = () => dialog.close();
  dialog.showModal();
  const current = () => dialog.open && dialog.onclose === refreshView;
  function refreshView() { refresh(); }
  dialog.onclose = refreshView;
  function update(message) {
    const auto = book.auto;
    note.textContent = message || (auto ? 'Último guardado · ' + dateLabel(auto.date) : 'Aún no hay partidas guardadas.');
    actions.hidden = false;
    get('export-file').hidden = !auto;
    get('from-start').hidden = !auto && !book.recovered;
    get('from-start').textContent = auto?.state ? 'Empezar desde el inicio' : 'Empezar con la memoria vacía';
    previous.replaceChildren();
    function add(title, date, action) {
      const button = document.createElement('button');
      button.className = 'secondary';
      button.textContent = 'Recuperar · ' + title + ' · ' + dateLabel(date);
      button.onclick = () => apply(async () => ({ auto: await action() }));
      previous.append(button);
    }
    if (book.previous && book.previous.hash !== auto?.hash) add('Anterior', book.previous.date, () => book.previous);
    if (book.manual && book.manual.hash !== auto?.hash) add('Manual', book.manual.date, () => book.manual);
    for (const h of book.history) if (h.hash !== auto?.hash) add(h.kind, h.date, () => archived(book, h.key));
  }
  async function apply(read) {
    if (busy) return;
    busy = true;
    actions.inert = get('progress-close').disabled = true;
    let copy;
    try {
      copy = await read();
      if (copy.auto.state && !compatible(game, copy.auto)) throw Error();
      if (copy.raw && book.auto && book.auto.ram?.length !== copy.auto.ram.length) throw Error();
      const warning = copy.raw ? 'Este archivo no identifica el juego. Comprueba que corresponde a esta edición. '
        : copy.auto.ram ? 'También se restaurará la memoria del juego. ' : '';
      if (!confirm(warning + '¿Restaurar la partida de «' + game.title + '»? Se conservará la anterior.')) return;
      await commit(book, copy.auto, { manual: copy.manual, protect: true });
      update('Partida restaurada. Ábrela desde la biblioteca.');
    } catch (error) {
      note.textContent = error instanceof DOMException ? problemText(error)
        : 'Copia dañada o incompatible con este juego. Se conservan tus partidas.';
    } finally {
      busy = false;
      actions.inert = get('progress-close').disabled = false;
    }
  }
  try {
    const data = await readGame(game);
    if (!data || !current()) throw Error();
    book = await bookFor(game, data, () => !current());
    if (!current()) return;
    update();
  } catch {
    if (current()) note.textContent = 'No se pudo identificar el juego o abrir sus partidas. Comprueba el acceso a la carpeta.';
    return;
  }
  get('export-file').onclick = () => download(game, book.auto, book.manual);
  get('import-copy').onclick = () => { picker.value = ''; picker.click(); };
  picker.onchange = () => {
    const file = picker.files[0];
    if (file && current()) void apply(() => readBackup(game, book.id, file));
  };
  get('from-start').onclick = () => {
    dialog.close();
    start(true);
  };
}
