import { mountDiscs } from './disc-reader.js';
import { coreMemory, engines } from './core-memory.js';
const ext = { nes: 'nes', gb: 'gb', gbc: 'gbc', gba: 'gba', snes: 'sfc', genesis: 'md', sms: 'sms', gg: 'gg', n64: 'z64' };
// Un documento por partida. El cargador clásico de Emscripten crea Module y RA.
(() => {
  const canvas = document.getElementById('canvas');
  const userDir = '/home/web_user/retroarch/userdata';
  const config = [
    'input_player1_start = "enter"', 'input_player1_select = "space"',
    'input_player1_a = "x"', 'input_player1_b = "z"',
    'input_player1_up = "up"', 'input_player1_down = "down"',
    'input_player1_left = "left"', 'input_player1_right = "right"',
    'input_toggle_fast_forward = "nul"', 'input_hold_fast_forward = "nul"',
    'rgui_show_start_screen = "false"', 'menu_driver = "rgui"',
    'video_font_enable = "false"', 'pause_nonactive = "false"',
    'history_list_enable = "false"', 'config_save_on_exit = "false"', '',
    'savefile_directory = "/cards"',
    'savestate_file_compression = "false"', 'save_file_compression = "false"',
    'block_sram_overwrite = "true"', 'savestate_auto_save = "false"',
    'savestate_auto_load = "false"', 'savestate_auto_index = "false"', '',
    'system_directory = "/system"',
    'core_options_path = "' + userDir + '/retroarch-core-options.cfg"',
    'input_player1_x = "s"', 'input_player1_y = "a"',
    'input_player1_l = "q"', 'input_player1_r = "w"',
    'input_player1_l2 = "num1"', 'input_player1_r2 = "num2"',
    'input_disk_eject_toggle = "u"', 'input_disk_next = "i"', 'input_disk_prev = "o"',
    'input_slowmotion = "nul"', 'input_slowmotion_toggle = "nul"',
    'input_rewind = "nul"', 'input_toggle_fullscreen = "nul"',
    'input_ai_service = "nul"', 'input_audio_mute = "nul"',
    'input_state_slot_increase = "nul"', 'input_state_slot_decrease = "nul"',
    'input_overlay_next = "nul"', 'input_quit_gamepad_combo = "0"',
    'input_exit_emulator = "nul"', 'input_shader_next = "nul"', 'input_shader_prev = "nul"',
    'input_player1_l3 = "nul"', 'input_player1_r3 = "nul"', '',
  ];
  // Solo el launcher lee dispositivos. El cargador heredado consulta el mando
  // por su cuenta, lo que duplicaría las acciones y eludiría la reasignación.
  Object.defineProperty(navigator, 'getGamepads', { value: () => [] });
  for (const type of ['gamepadconnected', 'gamepaddisconnected']) {
    addEventListener(type, event => event.stopImmediatePropagation(), true);
  }
  const codes = {
    ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40,
    Enter: 13, Space: 32, KeyX: 88, KeyZ: 90, KeyA: 65, KeyS: 83,
    KeyQ: 81, KeyW: 87, Digit1: 49, Digit2: 50,
    KeyI: 73, KeyK: 75, KeyJ: 74, KeyL: 76, KeyT: 84, KeyG: 71, KeyF: 70, KeyH: 72,
  };
  const held = new Map();
  const pending = new Set();
  let frame = 0;
  let controls;
  let memory;
  let stopped = false;
  let paused = false;
  let discCount = 0;
  let afterFrame;
  let trayOpen = false;
  let selected = 1;
  const commands = new WeakSet();
  let initialized;
  const ready = new Promise(resolve => { initialized = resolve; });

  function fail(message) {
    initialized(false);
    if (!stopped) controls?.error(typeof message === 'string' ? message : undefined);
  }
  function log(line) {
    console.debug(line);
    const missing = /Firmware is missing:\s*(?:\/system\/)?(scph550[012]\.bin)/i.exec(line);
    if (missing) fail('Falta la BIOS «' + missing[1] + '». Añade tu copia a una carpeta vinculada y actualízala.');
    if (/Failed to load content|Load content blocked|Failed to load game/i.test(line)) {
      fail('No se pudo abrir el juego. Comprueba el formato y los archivos de la carpeta.');
    }
    if (/Ejected: 1|Ejected virtual disc tray/i.test(line)) trayOpen = true;
    if (/Ejected: 0|Closed virtual disc tray/i.test(line)) trayOpen = false;
    const index = /Setting disc in tray:\s*(\d+)/i.exec(line);
    if (index) selected = Number(index[1]);
  }

  function connectRumble(system) {
    if (!['gb','gbc','gba','ps1','n64'].includes(system)) return false;
    try {
      // RETRO_ENVIRONMENT_GET_RUMBLE_INTERFACE devuelve la entrada 87
      // en las compilaciones verificadas por tools/package.js. El adaptador
      // importa y reexporta (i32,i32,i32)->i32 para usarlo en la tabla WASM.
      const adapter = new WebAssembly.Module(Uint8Array.of(
        0,97,115,109,1,0,0,0, 1,8,1,96,3,127,127,127,1,127,
        2,7,1,1,101,1,114,0,0, 7,5,1,1,114,0,0));
      const bridge = new WebAssembly.Instance(adapter,{e:{r:(port,effect,strength)=>
        paused || stopped ? 0 : controls.rumble(port,effect,strength)}});
      if (window.wasmTable.get(87)?.length!==3) return false;
      window.wasmTable.set(87,bridge.exports.r);
      return true;
    } catch { return false; }
  }
  window.addEventListener('error', fail, true);
  window.addEventListener('unhandledrejection', fail);
  canvas.addEventListener('webglcontextlost', fail);
  window.Module = {
    canvas, noInitialRun: true, onAbort: fail,
    onRuntimeInitialized: () => initialized(true),
    printErr: log, print: log,
    postMainLoop() {
      // Al reanudar en otro disco, la pulsación de bandeja debe llegar al
      // fotograma siguiente. Dejar que termine primero el bucle de arranque.
      if (++frame === 1) queueMicrotask(() => { if (!stopped) controls.started(); });
      if (!paused && (frame === 30 || frame % 300 === 0)) capture();
      for (const code of pending) lift(code);
      if (afterFrame) {
        const done = afterFrame;
        afterFrame = undefined;
        done();
      }
    },
  };

  // Leer en el mismo fotograma antes de que WebGL descarte el búfer.
  function capture() {
    try {
      const thumb = document.createElement('canvas');
      thumb.width = Math.min(640,canvas.width);
      thumb.height = Math.round(thumb.width * canvas.height / canvas.width);
      const ctx = thumb.getContext('2d');
      ctx.drawImage(canvas,0,0,thumb.width,thumb.height);
      const pixels = ctx.getImageData(0,0,thumb.width,thumb.height).data;
      if (!pixels.some((v,i) => i%4 !== 3 && v > 32)) return;
      thumb.toBlob(blob => { if (blob && !stopped) controls.picture(blob); },'image/webp',.83);
    } catch { /* Una captura opcional nunca interrumpe el juego. */ }
  }

  // Evitar atajos del menú interno y liberar botones al perder el foco.
  function keyboard(event) {
    if (commands.has(event)) return;
    event.stopImmediatePropagation();
    if (!paused && !stopped) controls?.key(event);
  }
  for (const type of ['keydown', 'keyup', 'keypress']) addEventListener(type, keyboard, true);
  function dispatch(code, down) {
    if (controls.system === 'arcade') return memory?.input(code, down);
    const keyCode = codes[code];
    const key = code === 'Space' ? ' ' : code.replace(/^(Key|Digit)/, '');
    const event = new KeyboardEvent(down ? 'keydown' : 'keyup', {
      code, key: key.length === 1 ? key.toLowerCase() : key, keyCode, which: keyCode, bubbles: true, cancelable: true,
    });
    commands.add(event);
    canvas.dispatchEvent(event);
  }
  function lift(code) {
    pending.delete(code);
    if (held.delete(code)) dispatch(code, false);
  }
  function input(code, down) {
    if (paused || stopped || (controls.system !== 'arcade' && !codes[code])) return;
    if (down) {
      pending.delete(code);
      if (held.has(code)) return;
      held.set(code, frame);
      dispatch(code, true);
    } else if (held.get(code) === frame) {
      // Dos eventos entre fotogramas deben contar como una pulsación.
      pending.add(code);
    } else lift(code);
  }
  function release() {
    for (const code of held.keys()) lift(code);
  }
  addEventListener('blur', () => { release(); controls?.release(); });

  // El núcleo de 2022 expone los controles de bandeja a través de RetroArch.
  // Sincronizarlos con el bucle y comprobar la respuesta antes de actualizar la interfaz.
  function nextFrame() {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        afterFrame = undefined;
        reject(Error('El emulador no respondió al cambio de disco.'));
      }, 3000);
      afterFrame = () => {
        clearTimeout(timeout);
        resolve();
      };
    });
  }
  async function pulse(letter) {
    const keyCode = letter.charCodeAt(0);
    function send(type) {
      const event = new KeyboardEvent(type, {
        code: 'Key' + letter, key: letter.toLowerCase(), keyCode, which: keyCode, bubbles: true,
      });
      commands.add(event);
      canvas.dispatchEvent(event);
    }
    send('keydown');
    try { await nextFrame(); }
    finally { send('keyup'); }
    await nextFrame();
  }
  async function changeDisc(target) {
    if (!paused || !Number.isInteger(target) || target < 1 || target > discCount) throw Error();
    if (selected === target && !trayOpen) return;
    Module.resumeMainLoop();
    try {
      if (!trayOpen) await pulse('U');
      if (!trayOpen) throw Error('No se abrió la bandeja.');
      const direction = target > selected ? 'I' : 'O';
      const steps = Math.abs(target - selected);
      for (let i = 0; i < steps; i++) await pulse(direction);
      await pulse('U');
      if (trayOpen || selected !== target) throw Error('Disco sin confirmar.');
    } finally {
      Module.pauseMainLoop();
    }
  }

  window.player = {
    async start(data, callbacks, savedRam) {
      controls = callbacks;
      const system = callbacks.system;
      if (system === 'arcade') {
        const { startArcade } = await import('./arcade-player.js');
        memory = await startArcade(data, window.Module, nextFrame, () => stopped);
        if (memory?.audio?.state === 'suspended') controls.audioBlocked();
        return;
      }
      const ps1 = system === 'ps1';
      const main = data.main || 'game.' + ext[system];
      const script = document.createElement('script');
      script.src = './' + engines[system].file.replace('.wasm', '.js');
      document.head.append(script);
      if (!await ready) return fail();
      if (stopped) return;
      const rumble = connectRumble(system);
      if (ps1 && rumble && callbacks.dualShock) config.push('input_libretro_device_p1 = "517"');
      const fs = Module.FS;
      fs.createPath('/', 'rom', true, true);
      fs.createPath('/', userDir.slice(1), true, true);
      fs.mkdir('/cards');
      if (savedRam) fs.writeFile('/cards/' + main.split('.')[0] + '.srm', savedRam);
      fs.mkdir('/system');
      if (data.main) {
        discCount = data.count;
        for (const bios of data.bios) fs.writeFile('/system/' + bios.name, bios.bytes);
        mountDiscs(fs, data.files, () => fail('No se pudo leer el disco. Comprueba la unidad y actualiza la carpeta.'));
        fs.writeFile(userDir + '/retroarch-core-options.cfg', (ps1 ? [
          'beetle_psx_hw_renderer = "software"',
          'beetle_psx_hw_use_mednafen_memcard0_method = "libretro"',
          'beetle_psx_hw_enable_memcard1 = "disabled"',
          'beetle_psx_hw_shared_memory_cards = "disabled"',
          'beetle_psx_hw_skip_bios = "disabled"', '',
        ] : ['yabause_force_hle_bios = "enabled"', '']).join('\n'));
      } else {
        fs.writeFile('/rom/' + main, data);
        if (system === 'n64') {
          config.push('input_disk_next = "nul"', 'input_frame_advance = "nul"', 'input_toggle_fullscreen = "nul"',
            'input_netplay_game_watch = "nul"', 'input_grab_mouse_toggle = "nul"', 'input_disk_eject_toggle = "nul"',
            'input_player1_l_y_minus = "up"', 'input_player1_l_y_plus = "down"',
            'input_player1_l_x_minus = "left"', 'input_player1_l_x_plus = "right"',
            'input_player1_r_y_minus = "i"', 'input_player1_r_y_plus = "k"',
            'input_player1_r_x_minus = "j"', 'input_player1_r_x_plus = "l"',
            'input_player1_up = "t"', 'input_player1_down = "g"', 'input_player1_left = "f"', 'input_player1_right = "h"', '');
          fs.writeFile(userDir + '/retroarch-core-options.cfg', [
            'parallel-n64-alt-map = "disabled"', '',
            ...(rumble && callbacks.rumblePak ? ['parallel-n64-pak1 = "rumble"', ''] : []),
          ].join('\n'));
        }
      }
      // Las asignaciones específicas pueden sustituir los valores comunes.
      fs.writeFile(userDir + '/retroarch.cfg', [...new Map(config.map(line => [line.split(' ')[0], line])).values()].join('\n') + '\n');
      Module.callMain(['/rom/' + main, '--verbose']);
      if (stopped) return;
      memory = coreMemory(system, Module, window.wasmTable);
      try {
        memory.setRam(savedRam);
      } catch {
        return fail('La memoria guardada no coincide con este juego. Puedes recuperar otra copia desde Partidas.');
      }
      // El motor espera al reloj de audio antes de producir la primera imagen.
      if (window.RA?.context?.state === 'suspended') controls.audioBlocked();
    },
    focus() { canvas.focus(); },
    supportsStates() { return memory?.supportsStates?.() ?? true; },
    input,
    changeDisc,
    snapshot() {
      if (trayOpen || stopped) throw Error();
      return { ...memory.snapshot(), disc: selected };
    },
    async restore(saved) {
      if (!paused || stopped) throw Error();
      try {
        if (discCount > 1) await changeDisc(saved.disc);
        await memory.restore(saved.state);
      } catch (error) {
        log('No se pudo restaurar · ' + error.message);
        throw error;
      }
    },
    activateAudio() { return (memory?.audio ?? window.RA.context).resume(); },
    pause() {
      release();
      paused = true;
      Module.pauseMainLoop();
      if (discCount) Module._cmd_savefiles();
    },
    resume() {
      paused = false;
      Module.resumeMainLoop();
      canvas.focus();
    },
    stop() {
      stopped = true;
      if (memory?.audio && memory.audio.state !== 'closed') void memory.audio.close();
      if (window.RA?.context && RA.context.state !== 'closed') void RA.context.close();
    },
  };
})();
