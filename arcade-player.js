import { engines, validState } from './core-memory.js';

// RetroPad, puertos 0 y 1. Los eventos físicos solo se leen en el launcher.
const buttons = { KeyZ: 0, KeyA: 1, Space: 2, Enter: 3, ArrowUp: 4, ArrowDown: 5,
  ArrowLeft: 6, ArrowRight: 7, KeyX: 8, KeyS: 9, KeyQ: 10, KeyW: 11 };

export async function startArcade(data, options, nextFrame, stopped) {
  // El contexto de OpenAL pertenece exclusivamente a este iframe de partida.
  let audio;
  const Audio = window.AudioContext;
  window.AudioContext = class extends Audio {
    constructor(...args) {
      super(...args);
      audio = this;
    }
  };
  const script = document.createElement('script');
  script.src = './' + engines.arcade.file.replace('.wasm', '.js');
  await new Promise((resolve,reject) => {
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
  if (stopped()) return;
  let rejected = false;
  const log = text => {
    if (/Failed to load state|Failed to unserialize|Error loading state/i.test(text)) rejected = true;
    options.print(text);
  };
  const mod = await window.EJS_Runtime({ ...options, parent: document.body, print: log, printErr: log });
  window.Module = mod;
  const fs = mod.FS;
  fs.mkdir('/rom');
  // Mantener los ZIP intactos en el sistema de archivos volátil de la partida.
  for (const { name, file } of data.files) {
    if (!/^[a-z0-9_]+\.zip$/.test(name)) throw Error();
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (stopped()) return;
    fs.writeFile('/rom/' + name, bytes, { canOwn: true });
  }
  fs.writeFile('/retroarch.cfg', [
    'video_driver = "gl"', 'video_font_enable = "false"', 'pause_nonactive = "false"',
    'history_list_enable = "false"', 'config_save_on_exit = "false"', 'rewind_enable = "false"',
    'core_options_path = "/settings.cfg"', 'savestate_auto_save = "false"', 'savestate_auto_load = "false"', '',
  ].join('\n'));
  fs.writeFile('/settings.cfg', 'mame2003-plus_input_interface = "retropad"\n');
  mod.callMain(['-c', '/retroarch.cfg', '/rom/' + data.main, '--verbose']);
  if (stopped()) { void audio?.close(); return; }
  const info = mod.cwrap('save_state_info', 'string', []);
  const load = mod.cwrap('load_state', 'number', ['string','number']);
  function snapshot() {
    const [length, start, ok] = info().split('|').map(Number);
    if (ok !== 1 || !(start > 0 && length > 0 && start + length <= mod.HEAPU8.length)) throw Error();
    const state = mod.HEAPU8.slice(start, start + length);
    if (!validState('arcade',state)) throw Error();
    return { state, ram: null };
  }
  return {
    audio,
    supportsStates() {
      if (!mod._supports_states()) return false;
      try { snapshot(); return true; } catch { return false; }
    },
    input(code, down) {
      const player = code.startsWith('P2-') ? 1 : 0;
      const key = buttons[player ? code.slice(3) : code];
      if (Number.isInteger(key)) mod._simulate_input(player, key, down ? 1 : 0);
    },
    snapshot,
    async restore(bytes) {
      if (!validState('arcade', bytes) || bytes.length !== snapshot().state.length) throw Error();
      fs.writeFile('/game.state', bytes);
      rejected = false;
      try {
        if (load('game.state',0) !== 0) throw Error();
        // RetroArch procesa la petición en su cola al avanzar el bucle.
        mod.resumeMainLoop();
        for (let i = 0; i < 3; i++) await nextFrame();
        if (rejected) throw Error();
      } finally {
        mod.pauseMainLoop();
        fs.unlink('/game.state');
      }
    },
  };
}

