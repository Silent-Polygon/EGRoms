import { DiscError } from './ps1.js';
import { readGame, bookFor, problemText, dateLabel } from './progress.js';
import { commit } from './save-db.js';
import { compatible, pack, unpack, download } from './saves.js';
import { setupControls } from './controls.js';
import { systems } from './formats.js';
import { remember, savePicture } from './gallery.js';

const get = id => document.getElementById(id);
const dialog = get('session');
const overlay = get('overlay');
const pause = get('pause');
const resume = get('resume');
const back = get('back');
const disc = get('disc');
let active;
const controls = setupControls({
  pause: reason => pauseGame(reason),
  send: (action, down) => active?.player?.input(action, down),
});
export const inGame = () => dialog.open;

function dispose() {
  const session = active;
  controls.mode(false);
  active = null;
  if (!session) return;
  clearTimeout(session.timer);
  clearInterval(session.interval);
  session.player?.stop();
  session.frame.remove();
}

function panel(state, title, detail = '') {
  controls.mode(state === 'playing', active?.game.system);
  dialog.dataset.state = state;
  overlay.hidden = state === 'playing';
  get('status').textContent = title;
  get('detail').textContent = detail;
  pause.disabled = state !== 'playing';
  get('exit').disabled = state !== 'playing';
  get('screen').inert = state !== 'playing';
  resume.hidden = !['paused', 'audio'].includes(state);
  get('disc-controls').hidden = state !== 'paused' || !(active?.count > 1);
  get('save-controls').hidden = state !== 'paused' || !!active?.noStates;
  get('pause-options').hidden = state !== 'paused';
  dialog.dataset.failed = 'false';
  resume.disabled = false;
  back.disabled = false;
  resume.textContent = state === 'audio' ? 'Activar sonido y jugar' : 'Reanudar';
  if (!resume.hidden) resume.focus();
  else if (!overlay.hidden) back.focus();
}

function closeGame() {
  if (active?.locked) return;
  if (active?.failed && !confirm('El último guardado falló. ¿Salir y descartar los cambios sin guardar?')) return;
  dispose();
  dialog.close();
}
function lock(session, value) {
  if (active !== session) return;
  session.locked = value;
  for (const btn of [disc, resume, back, ...dialog.querySelectorAll('#save-controls button, #pause-options button')]) btn.disabled = value;
  if (!value) resume.focus();
}
function status(session, message) {
  if (active !== session) return;
  get('detail').textContent = message;
  dialog.dataset.failed = String(!!session.failed);
  get('retry-save').hidden = !session.failed;
  get('rescue').hidden = !session.failed || !session.pending;
  get('save-state').hidden = !!session.memoryOnly;
  const manual = session.book.manual;
  get('load-state').hidden = !compatible(session.game, manual);
  if (manual) get('load-state').textContent = 'Cargar estado · ' + dateLabel(manual.date);
}
async function write(session, manual = false) {
  try {
    session.pending = undefined;
    const book = session.book;
    const shot = session.player.snapshot();
    const record = await pack(book.id, shot);
    session.pending = record;
    session.memoryOnly = !record.state;
    await commit(book, record, {
      manual: manual && record.state ? record : undefined,
      protect: session.protect || (session.memoryOnly && !!book.auto?.state),
    });
    session.protect = session.failed = false;
    session.pending = undefined;
    if (session.memoryOnly) return 'Memoria del juego guardada. Este juego no admite estados rápidos.';
    return manual ? 'Estado manual guardado.' : 'Partida guardada en este dispositivo.';
  } catch (error) {
    session.failed = true;
    return problemText(error);
  }
}
async function checkpoint(session, manual = false) {
  session.retryManual = manual;
  lock(session, true);
  status(session, 'Guardando…');
  if (session.writing) await session.writing;
  if (active !== session) return;
  const message = await write(session, manual);
  status(session, message);
  lock(session, false);
}
async function periodic(session) {
  if (session.writing || active !== session || dialog.dataset.state !== 'playing') return;
  session.writing = write(session);
  const result = await session.writing;
  session.writing = undefined;
  if (active === session && session.failed && dialog.dataset.state === 'playing') {
    session.player.pause();
    panel('paused', 'No se pudo guardar');
    status(session, result);
    lock(session, false);
  }
}
function pauseGame(reason) {
  if (dialog.dataset.state !== 'playing') return;
  active.player.pause();
  panel('paused', typeof reason === 'string' ? reason : 'En pausa');
  if (typeof reason !== 'string') controls.haptics.feedback(false);
  if (active.noStates) {
    get('detail').textContent = 'Esta máquina no admite guardado rápido. Al salir terminará la partida.';
    return;
  }
  void checkpoint(active);
}

get('save-state').onclick = () => checkpoint(active, true);
get('retry-save').onclick = () => checkpoint(active, active.retryManual);
get('rescue').onclick = () => download(active.game, active.pending, active.book.manual);
get('load-state').onclick = async () => {
  const session = active;
  const { game, book, player } = session;
  if (session.failed) return status(session, 'Reintenta el guardado antes de cargar otro estado.');
  lock(session, true);
  try {
    const saved = await unpack(game, book.id, book.manual);
    await player.restore(saved);
    disc.value = String(saved.disc);
    get('disc-status').textContent = '';
    session.protect = true;
    await checkpoint(session);
    if (!session.failed) status(session, game.arcade ? 'Estado cargado.' : 'Estado cargado. Se conservó la memoria del juego.');
  } catch {
    status(session, 'No se pudo cargar el estado. Se conserva la partida guardada.');
  } finally { lock(session, false); }
};
disc.onchange = async () => {
  const session = active;
  if (!session || session.locked) return;
  lock(session, true);
  const target = Number(disc.value);
  const status = get('disc-status');
  status.textContent = 'Cambiando disco…';
  try {
    await session.player.changeDisc(target);
    if (active !== session) return;
    status.textContent = 'Disco ' + target + ' insertado.';
    await checkpoint(session);
  } catch {
    if (active !== session) return;
    disc.selectedIndex = -1;
    status.textContent = 'No se pudo confirmar el cambio. Vuelve a elegir disco.';
  } finally {
    lock(session, false);
  }
};
pause.onclick = pauseGame;
get('exit').onclick = pauseGame;
back.onclick = closeGame;
resume.onclick = () => {
  const session = active;
  if (dialog.dataset.state === 'audio') {
    panel('loading', 'Iniciando…');
    session.watch();
    session.player.activateAudio().catch(session.error);
  } else {
    session.retryManual = false;
    panel('playing', '');
    session.player.resume();
  }
};
dialog.oncancel = event => {
  event.preventDefault();
  if (active?.locked) return;
  if (dialog.dataset.state === 'playing') pauseGame();
  else if (dialog.dataset.state === 'paused') resume.click();
  else closeGame();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden && dialog.open) pauseGame();
});
window.addEventListener('pagehide', () => { if (dialog.open) pauseGame(); });
window.addEventListener('beforeunload', event => {
  if (!active || !active.failed && !active.locked) return;
  event.preventDefault();
  event.returnValue = true;
});

export async function play(game, fresh = false) {
  if (dialog.open) return;
  const frame = document.createElement('iframe');
  const isDisc = !!game.discs;
  const session = { frame, game, count: game.discs?.length ?? 1 };
  active = session;
  get('game-title').textContent = game.title + ' · ' + systems[game.system];
  get('paused-title').textContent = get('game-title').textContent;
  frame.style.setProperty('--ratio', game.vertical ? 3/4 : ({ gb: 10/9, gbc: 10/9, gba: 3/2, gg: 10/9 })[game.system] ?? 4/3);
  disc.disabled = false;
  disc.replaceChildren(...Array.from({ length: session.count }, (_, i) => new Option('Disco ' + (i + 1), String(i + 1))));
  get('disc-status').textContent = '';
  dialog.showModal();
  panel('loading', 'Abriendo juego…', isDisc ? 'Identificando los discos para recuperar tu partida…' : '');

  function error(message = 'No se pudo iniciar el juego. Comprueba el archivo o repara la copia desde Ayuda.') {
    if (active !== session) return;
    dispose();
    panel('error', 'Juego no disponible', message);
  }
  session.error = message => error(typeof message === 'string' ? message : undefined);
  session.watch = () => {
    session.timer = setTimeout(session.error, 20000);
  };
  let data;
  try {
    data = await readGame(game);
  } catch (problem) {
    if (problem instanceof DiscError) return error(problem.message);
    if (game.member && !(problem instanceof DOMException)) {
      return error('El juego del ZIP ha cambiado o está dañado. Actualiza la carpeta y comprueba el archivo.');
    }
    return error('No se pudo leer el archivo. Comprueba la unidad y actualiza la carpeta para recuperar el acceso.');
  }
  if (active !== session) return;
  if (!data) return error('El archivo está incompleto o ha cambiado. Actualiza la carpeta.');
  let saved;
  try {
    const book = await bookFor(game, data, () => active !== session);
    if (active !== session) return;
    // Si cambió en disco desde el escaneo, no compartir su imagen con las otras copias.
    if (game.digest !== book.id) game.digest = undefined;
    session.book = book;
    session.protect = fresh || book.recovered || book.auto && !compatible(game, book.auto);
    if (book.recovered && !book.auto && !fresh) throw Error();
    if (!fresh && compatible(game, book.auto)) saved = await unpack(game, book.id, book.auto);
  } catch {
    return error('No se pudo recuperar la partida con seguridad. Revisa tus copias en Partidas.');
  }
  if (active !== session) return;
  session.watch();
  frame.title = game.title;
  frame.src = './player.html';
  frame.onload = async () => {
    if (active !== session) return;
    frame.onload = null;
    try {
      session.player = frame.contentWindow.player;
      await session.player.start(data, {
        system: game.system,
        ...controls.haptics.accessory(),
        rumble: (port,effect,strength) => active === session ? controls.haptics.rumble(port,effect,strength) : 0,
        error: session.error,
        key: controls.keyboard,
        release: controls.reset,
        picture: blob => savePicture(game,blob),
        audioBlocked() {
          if (active !== session) return;
          clearTimeout(session.timer);
          panel('audio', 'El navegador necesita un clic para iniciar el sonido.');
        },
        async started() {
          if (active !== session) return;
          clearTimeout(session.timer);
          if (saved) {
            try {
              session.player.pause();
              await session.player.restore(saved);
              if (active !== session) return;
              disc.value = String(saved.disc);
              saved = undefined;
              session.player.resume();
            } catch {
              return error('No se pudo reanudar. En Partidas puedes recuperar otra copia o empezar desde el inicio.');
            }
          }
          remember(game);
          session.noStates = session.player.supportsStates?.() === false;
          if (!session.noStates) session.interval = setInterval(() => periodic(session), 30000);
          panel('playing', '');
          session.player.focus();
          controls.haptics.feedback(true);
          if (document.hidden) pauseGame();
        },
      }, fresh && !session.book.auto?.state ? null : session.book.auto?.ram);
    } catch {
      error();
    }
  };
  get('screen').append(frame);
}
