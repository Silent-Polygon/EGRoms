const preference = 'egroms.fullscreen';
let automatic = true;
let pending = false;
try { automatic = localStorage.getItem(preference) !== 'window'; } catch {}

function remember(value) {
  try { localStorage.setItem(preference, value); } catch {}
}

export function setupFullscreen(onLeave) {
  const buttons = document.querySelectorAll('[data-fullscreen]');
  const messages = document.querySelectorAll('[data-fullscreen-note]');
  function sync() {
    const full = !!document.fullscreenElement;
    for (const button of buttons) {
      button.textContent = full ? 'Salir de pantalla completa' : 'Pantalla completa';
      button.setAttribute('aria-pressed', String(full));
    }
    for (const note of messages) note.textContent = '';
  }
  async function toggle() {
    if (pending) return;
    pending = true;
    automatic = false;
    const exiting = !!document.fullscreenElement;
    try {
      if (exiting) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
      remember(exiting ? 'window' : 'auto');
      sync();
    } catch {
      for (const note of messages) note.textContent = exiting
        ? 'Pulsa Esc para salir de pantalla completa.'
        : 'El navegador no permitió la pantalla completa. Puedes seguir en ventana o usar el botón para reintentar.';
    } finally { pending = false; }
  }
  for (const button of buttons) button.onclick = toggle;
  document.addEventListener('fullscreenchange', () => {
    sync();
    if (!document.fullscreenElement) {
      automatic = false;
      onLeave();
    }
  });
  // La selección de carpeta, los archivos y la instalación necesitan su propio gesto.
  function first(event) {
    if (!automatic || !event.isTrusted || document.fullscreenElement || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.type === 'keydown' && (event.repeat || event.code !== 'Enter')) return;
    if (event.target.closest?.('[data-fullscreen], #pick, #install, #folders, #progress, #instructions, #controls, input, select, label')) return;
    if (navigator.userActivation?.isActive === false) return;
    void toggle();
  }
  document.addEventListener('click', first, true);
  document.addEventListener('keydown', first, true);
  sync();
}
