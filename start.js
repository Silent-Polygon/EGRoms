// Tomar el bloqueo antes de cargar los módulos que leen mandos, audio y partidas.
// El navegador lo libera al destruir el documento, incluso tras un cierre inesperado.
const panel = document.getElementById('other-window');
const retry = document.getElementById('retry-open');
const title = document.getElementById('window-title');
const note = document.getElementById('window-note');
function blocked(message, detail) {
  title.textContent = message;
  note.textContent = detail;
  panel.hidden = false;
  retry.disabled = false;
  retry.focus();
}

async function launch() {
  retry.disabled = true;
  try {
    await navigator.locks.request('egroms.launcher', {ifAvailable:true}, async lock => {
      if (!lock) {
        blocked('EGRoms ya está abierto', 'Continúa en la otra ventana. Si ya la cerraste, vuelve a intentarlo aquí.');
        return;
      }
      panel.hidden = true;
      document.body.classList.remove('starting');
      window.launchQueue?.setConsumer?.(() => {}); // El navegador ya ha enfocado la ventana.
      await import('./app.js');
      await new Promise(resolve => {
        window.addEventListener('pagehide', event => {
          if (!event.persisted) return;
          // Una página restaurada desde la caché de navegación debe volver a competir.
          document.body.inert = true;
          window.addEventListener('pageshow', () => location.reload(), {once:true});
          resolve();
        });
      });
    });
  } catch {
    document.body.classList.add('starting');
    blocked('No se pudo abrir EGRoms', 'Abre la aplicación en Chrome o Edge. Si el problema continúa, comprueba la conexión y recarga la página.');
  }
}
retry.onclick = () => location.reload();
void launch();
