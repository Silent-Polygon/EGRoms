import { renderLibrary } from './library.js';
import { startUI } from './interface.js';
import { prepareOffline, checkPackage } from './offline.js';
import { checkFolder, existingFolder, pickFolder } from './folders.js';
import { loadFolders, saveFolder, forgetFolder } from './database.js';
import { play, inGame } from './session.js';

startUI();
const byId = id => document.getElementById(id);
const install = byId('install');
const offline = byId('offline');
const picker = byId('pick');
const note = byId('note');
const list = byId('folders');
const entries = new Map();
let installEvent;
let busy = false;

// La persistencia cubre todo el origen, incluida la base de partidas.
// No retrasar la apertura de la biblioteca si el navegador tarda o la deniega.
const protect = byId('protect');
async function protectSaves() {
  if (protect.disabled) return;
  protect.disabled = true;
  let persistent = false;
  let supported = false;
  try {
    const storage = navigator.storage;
    supported = typeof storage?.persist === 'function';
    persistent = await storage?.persisted?.() || (supported && await storage.persist());
  } catch { /* El perfil puede limitar el acceso a StorageManager. */ }
  for (const label of document.querySelectorAll('[data-protection]')) {
    label.dataset.state = persistent ? 'persistent' : 'temporary';
    label.textContent = persistent
      ? 'Almacenamiento persistente activo. Tus partidas están protegidas frente a la limpieza automática por falta de espacio.'
      : 'Almacenamiento sin protección confirmada. Si falta espacio, el navegador podría borrar tus partidas. Exporta las que quieras conservar.';
  }
  protect.hidden = persistent || !supported;
  protect.disabled = false;
}
protect.onclick = protectSaves;
window.addEventListener('appinstalled',protectSaves);
void protectSaves();

let opened = false;
const service = prepareOffline((state, text) => {
  offline.dataset.state = state;
  offline.textContent = text;
  if (!opened && (state === 'ready' || state === 'update')) {
    opened = true;
    void restore();
  }
  if (!opened && state === 'error') note.textContent = text;
});

function help() {
  byId('update-result').textContent = '';
  byId('instructions').showModal();
}
byId('help').onclick = help;
byId('credits').ontoggle = async event => {
  const notices = byId('notices');
  if (!event.target.open || notices.dataset.loaded) return;
  notices.textContent = 'Leyendo los avisos locales…';
  try {
    const response = await fetch('./avisos.txt');
    if (!response.ok) throw Error();
    notices.textContent = await response.text();
    notices.dataset.loaded = 'yes';
  } catch {
    notices.textContent = 'Usa Ayuda → Verificar y reparar para recuperar los avisos.';
  }
};
byId('repair').onclick = async () => {
  const result = byId('update-result');
  byId('repair').disabled = byId('update').disabled = true;
  result.textContent = 'Verificando la copia local…';
  try {
    const reg = await service;
    if (!reg?.active) throw Error();
    const { complete, repaired } = await checkPackage(reg.active,true);
    if (!complete) throw Error();
    result.textContent = repaired ? 'Copia reparada. Cierra EGRoms y vuelve a abrir.' : 'Copia íntegra. Todos los recursos coinciden.';
    if (!reg.waiting) {
      offline.dataset.state = 'ready';
      offline.textContent = 'Disponible sin conexión';
    }
  } catch {
    result.textContent = 'No se pudo verificar la copia. Comprueba tu conexión y vuelve a intentarlo.';
    offline.dataset.state = 'error';
    offline.textContent = 'Revisa la copia local en Ayuda';
  } finally {
    byId('repair').disabled = byId('update').disabled = false;
  }
};
byId('update').onclick = async event => {
  const button = event.currentTarget;
  const result = byId('update-result');
  button.disabled = byId('repair').disabled = true;
  result.textContent = 'Buscando actualizaciones…';
  try {
    const registration = await service;
    if (!registration) throw Error();
    if (!registration.installing && !registration.waiting) await registration.update();
    const worker = registration.installing;
    if (worker) {
      await new Promise((resolve, reject) => {
        worker.addEventListener('statechange', () => {
          if (['installed','activating','activated'].includes(worker.state)) resolve();
          if (worker.state === 'redundant') reject(Error());
        });
      });
    }
    result.textContent = registration.waiting
      ? 'Cierra todas las ventanas de EGRoms y vuelve a abrir para actualizar.'
      : 'Ya usas la última versión disponible.';
  } catch {
    result.textContent = 'No se pudo comprobar el paquete. Comprueba tu conexión.';
  } finally {
    button.disabled = byId('repair').disabled = false;
  }
};

install.hidden = matchMedia('(display-mode: standalone)').matches;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installEvent = event;
});
window.addEventListener('appinstalled', () => { install.hidden = true; });
install.onclick = async () => {
  if (!installEvent) return help();
  try {
    const prompt = installEvent;
    installEvent = undefined;
    await prompt.prompt();
    if ((await prompt.userChoice).outcome === 'accepted') install.hidden = true;
  } catch {
    help();
  }
};

const descriptions = {
  permission: 'Vuelve a permitir la lectura para acceder a esta carpeta.',
  missing: 'Carpeta no disponible. Conecta la unidad o localiza la carpeta si la moviste.',
  error: 'No se pudo revisar la carpeta. Comprueba la unidad y vuelve a intentarlo.',
};

function addButton(group, label, action, type = 'secondary') {
  const button = document.createElement('button');
  button.textContent = label;
  button.className = type;
  button.onclick = () => run(action);
  group.append(button);
}

function folderInfo(entry) {
  const { state, stats, games, partial, stored } = entry;
  if (descriptions[state]) return descriptions[state];
  const info = [];
  if (entry.scanning) info.push('Revisando… ' + entry.visited.toLocaleString('es') + ' entradas');
  else info.push(games.size ? games.size + (games.size === 1 ? ' juego' : ' juegos') : 'Sin juegos reconocidos');
  if (stats?.bios) info.push(stats.bios + (stats.bios === 1 ? ' posible BIOS' : ' posibles BIOS'));
  if (stats?.arcade) info.push('ZIP de Arcade sin identificar · ' + stats.arcade);
  if (stats?.skipped) info.push('Sin identificar · ' + stats.skipped);
  if (partial) info.push('Lectura incompleta. Comprueba el acceso y actualiza la carpeta.');
  else if (stored === false) info.push('No se pudo guardar el índice. Puedes jugar durante esta sesión.');
  return info.join('   ·   ');
}

function render() {
  if (inGame()) return;
  const linked = entries.size > 0;
  document.body.classList.toggle('linked',linked);
  byId('primary').hidden = !linked;
  const area = byId('picker-area');
  const parent = linked ? byId('directories') : document.querySelector('main');
  if (area.parentNode !== parent) parent.append(area);
  byId('welcome').hidden = linked;
  byId('locations').hidden = !linked;
  picker.hidden = false;
  byId('privacy').hidden = linked;
  picker.querySelector('span').textContent = linked ? 'Añadir carpeta' : 'Elegir carpeta de juegos';
  list.replaceChildren();
  for (const entry of entries.values()) {
    const { id, handle, state } = entry;
    const row = document.createElement('li');
    row.dataset.state = state;
    const name = document.createElement('strong');
    name.textContent = handle.name;
    entry.info = document.createElement('p');
    entry.info.textContent = folderInfo(entry);
    const actions = document.createElement('div');
    if (!entry.scanning) {
      if (state === 'permission') {
        addButton(actions, 'Volver a dar acceso', () => refresh(entry, true), '');
      } else {
        addButton(actions, state === 'read' ? 'Actualizar carpeta' : 'Reintentar', () => refresh(entry, false, true));
      }
      if (state !== 'read') addButton(actions, 'Localizar carpeta', () => choose(id));
    }
    addButton(actions, 'Desvincular', async () => {
      if (!confirm('¿Desvincular «' + handle.name + '»? Los archivos permanecerán en tu equipo.')) return;
      await forgetFolder(id);
      entries.delete(id);
      entry.finish?.();
    }, 'text');
    row.append(name, entry.info, actions);
    list.append(row);
  }
  renderLibrary(entries);
  if (!linked && document.activeElement === document.body) picker.focus({preventScroll:true});
}

function merge(entry, games) {
  for (const game of games) entry.games.set(JSON.stringify([game.path, game.member?.offset]), game);
}

// Un recorrido por ubicación. Limitar los accesos simultáneos a dos carpetas raíz.
const queue = [];
let workers = 0;
function startNext() {
  while (workers < 2 && queue.length) {
    const { entry, force } = queue.shift();
    if (!entries.has(entry.id)) continue;
    workers++;
    let worker;
    function finish(state = 'error') {
      if (entry.finish !== finish) return;
      worker?.terminate();
      workers--;
      entry.finish = null;
      entry.scanning = false;
      entry.state = state;
      render();
      startNext();
    }
    entry.finish = finish;
    try {
      worker = new Worker('./scan-worker.js', { type: 'module' });
      worker.onerror = worker.onmessageerror = () => finish();
      worker.onmessage = ({ data }) => {
        if (data.type === 'failure') return finish(data.state);
        if (data.type === 'progress') {
          entry.visited = data.visited;
          if (entry.info) entry.info.textContent = folderInfo(entry);
          if (data.additions.length) {
            merge(entry, data.additions);
            if (!inGame() && entry.games.size >= entry.nextRender) {
              renderLibrary(entries);
              entry.nextRender = Math.ceil(entry.games.size * 1.25) + 1;
            }
          }
          return;
        }
        entry.games.clear();
        merge(entry, data.games);
        entry.stats = data.stats;
        entry.bios = data.bios;
        entry.images = data.images;
        if (data.type === 'cached') {
          entry.nextRender = entry.games.size + 1;
          render();
          return;
        }
        entry.partial = data.partial;
        entry.stored = data.stored;
        finish('read');
      };
      worker.postMessage({ id: entry.id, root: entry.handle, access: entry.state, force });
    } catch {
      finish();
    }
  }
}

async function refresh(entry, ask = false, force = false) {
  if (entry.scanning) return;
  entry.scanning = true;
  entry.visited = 0;
  entry.nextRender = 1;
  entry.state = await checkFolder(entry.handle, ask);
  queue.push({ entry, force });
  render();
  startNext();
}

function register(id, handle) {
  const entry = { id, handle, games: new Map(), state: 'pending' };
  entries.set(id, entry);
  return entry;
}

async function choose(replaceId) {
  const handle = await pickFolder();
  const duplicate = await existingFolder(entries.values(), handle);
  if (duplicate && duplicate.id !== replaceId) {
    await refresh(duplicate);
    note.textContent = 'Esta carpeta ya está vinculada.';
    return;
  }
  const state = await checkFolder(handle);
  if (state !== 'read') {
    note.textContent = descriptions[state];
    return;
  }
  const id = crypto.randomUUID();
  await saveFolder(id, handle, replaceId);
  if (replaceId) entries.delete(replaceId);
  await refresh(register(id, handle));
}

async function run(action) {
  if (busy) return;
  busy = true;
  note.textContent = '';
  list.inert = true;
  picker.disabled = true;
  try {
    await action();
  } catch (error) {
    if (error.name !== 'AbortError') {
      note.textContent = error.name === 'NotAllowedError'
        ? 'No se concedió acceso a la carpeta.'
        : 'No se pudo guardar el cambio. Comprueba el almacenamiento local del navegador.';
    }
  } finally {
    busy = false;
    list.inert = false;
    picker.disabled = false;
    render();
  }
}

picker.onclick = () => run(() => choose());
byId('session').addEventListener('close', render);
async function restore() {
  if (!window.showDirectoryPicker || !window.indexedDB) {
    note.textContent = 'Para vincular carpetas, abre EGRoms en Chrome o Edge de escritorio.';
    return;
  }
  try {
    const saved = await loadFolders();
    note.textContent = '';
    const restored = saved.map(({ id, handle }) => register(id, handle));
    await Promise.all(restored.map(entry => refresh(entry)));
    render();
  } catch {
    note.textContent = 'No se pudo abrir el almacenamiento local. Reabre la aplicación en tu perfil habitual.';
    return;
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || busy || inGame()) return;
    for (const entry of entries.values()) if (entry.state === 'missing') void refresh(entry);
  });
}
