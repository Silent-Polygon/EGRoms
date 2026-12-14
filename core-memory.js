// ABI de las compilaciones incluidas. tools/package.js comprueba los binarios
// antes de generar el paquete. Una compilación distinta exige revisar la tabla.
const mgba = { file: 'mgba_libretro.wasm', version: 'mgba-5d48e074-raw1',
  sha: '0056acaf057cdf1ee9778a300152ba722d758f3675a6a394d55d5a6665238ba5' };
const sega = { file: 'genesis_plus_gx_libretro.wasm', version: 'genesis-plus-gx-64316344-raw1',
  sha: '84dbab16f7d6ed4c1a32aa3877b54ebc8cf7d52a0c3016bad030c07fa77d2ea9' };
export const engines = {
  arcade: { file: 'mame2003_plus_libretro.wasm', version: 'mame2003-plus-ejs-4.2.3-state1',
    sha: '368c682fb15296cb8003fa771d9e5cc25616624747d3dc7ec7eab29f060dc9b7' },
  gb: mgba, gbc: mgba, gba: mgba, genesis: sega, sms: sega, gg: sega,
  snes: { file: 'snes9x_libretro.wasm', version: 'snes9x-ae16176a-raw1',
    sha: '5948b0695aa1aa78a4bce83cee30b6a4ae475e21aed76dd51456587978d3990a' },
  n64: { file: 'parallel_n64_libretro.wasm', version: 'parallel-n64-b804ab1a-raw1',
    sha: 'abefa776ecbd6760d84761411a189796377cf38d8556652f55557f0e9d57d87e' },
  saturn: { file: 'yabause_libretro.wasm', version: 'yabause-c7e02721-raw1',
    sha: '40b83099f7b3e26b925f9a3cbe8b3dfbaba365b76dc67d2f02f3fc55cf4e86d8' },
  nes: {
    file: 'nestopia_libretro.wasm', version: 'nestopia-a9e197f2-raw1',
    sha: 'db44f9d7209e0ada06280ed6ae4c808d0973d661674068007b077d02d396c28e',
  },
  ps1: {
    file: 'mednafen_psx_hw_libretro.wasm', version: 'beetle-psx-hw-f3dedf53-raw1',
    sha: '67e7fab6350c2aed4b86e2b0ac0a44a92c2304fa234e9ca8bda61ea39bc89fd9',
  },
};
export const limits = Object.fromEntries(Object.keys(engines).map(system =>
  [system, (system === 'n64' ? 17 : ['ps1','saturn','arcade'].includes(system) ? 16 : system === 'snes' ? 8 : 2) * 1024 ** 2]));

// Esta revisión de Yabause coloca la memoria de respaldo al inicio del
// bloque OTHR del estado YSS y no la expone como RETRO_MEMORY_SAVE_RAM.
export function saturnMemory(state) {
  const view = new DataView(state.buffer, state.byteOffset, state.byteLength);
  if (state.length < 24 || view.getUint32(0) !== 0x59535301 || view.getUint32(8, true) + 20 !== state.length) return;
  for (let i = 20; i + 12 + 0x210000 <= state.length; i += 12 + view.getUint32(i + 8, true)) {
    if (view.getUint32(i) !== 0x4f544852) continue;
    if (view.getUint32(i+4, true) === 1 && view.getUint32(i+8, true) >= 0x210000) {
      return state.subarray(i+12, i+12 + 65536);
    }
  }
}

export function validState(system, bytes) {
  const magic = system === 'nes' ? 'NST\x1a' : 'MDFNSVST';
  if (!Object.hasOwn(engines, system) || !bytes || bytes.length < 32 || bytes.length > limits[system]) return false;
  if (system === 'arcade') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    const size = view.getUint32(12,true);
    return new TextDecoder().decode(bytes.subarray(0,12)) === 'RASTATE\x01MEM ' &&
      size >= 32 && size + 16 <= bytes.length &&
      new TextDecoder().decode(bytes.subarray(16,24)) === 'MAMESAVE';
  }
  if (engines[system] === mgba) return new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true) ===
    (system === 'gba' ? 0x1000004 : 0x400002);
  if (engines[system] === sega) return new TextDecoder().decode(bytes.subarray(0,10)) === 'GENPLUS-GX';
  if (system === 'snes') return new TextDecoder().decode(bytes.subarray(0,9)) === '#!s9xsnp:';
  if (system === 'saturn') return !!saturnMemory(bytes);
  if (system === 'n64') return bytes.length === 16789312 && new TextDecoder().decode(bytes.subarray(0,8)) === 'M64+SAVE';
  if (system === 'ps1' && bytes.length !== limits.ps1) return false;
  if (system === 'nes' && new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true) + 8 !== bytes.length) return false;
  return [...magic].every((c, i) => c.charCodeAt(0) === bytes[i]);
}

export function validRam(system, ram) {
  if (system === 'arcade') return false;
  if (!ram?.length || ram.length > 1024 * 1024) return false;
  if (system === 'ps1') return ram.length === 131072 && ram[0] === 77 && ram[1] === 67;
  if (system === 'saturn') return ram.length === 65536;
  return Object.hasOwn(engines, system);
}

export function coreMemory(system, mod, table) {
  // retro_get_memory_size/data, retro_unserialize, retro_serialize y retro_serialize_size.
  const [length, address, load, save, size] = [5, 6, 13, 14, 15].map(i => table.get(i));
  if ([length, address, load, save, size].map(f => f.length).join() !== '1,1,2,2,0') throw Error();
  let pointer;
  function buffer() {
    pointer ||= mod._malloc(limits[system]);
    if (!pointer || pointer + limits[system] > mod.HEAPU8.length) throw Error();
    return pointer;
  }
  function ram() {
    // Genesis Plus GX informa solo el tramo modificado en ejecución.
    const n = engines[system] === sega ? (address(0) ? 65536 : 0) : length(0);
    if (!n && system !== 'ps1') return null;
    const start = address(0);
    if (n <= 0 || n > 1024 ** 2 || !start || start + n > mod.HEAPU8.length) throw Error();
    return mod.HEAPU8.subarray(start, start + n);
  }
  function setRam(bytes) {
    if (!bytes) return;
    if (system === 'saturn' && validRam(system, bytes)) return; // Cargada desde /cards al iniciar.
    const view = ram();
    if (!validRam(system, bytes) || !view || (view.length !== bytes.length &&
        !(engines[system] === sega && bytes.length <= view.length) &&
        !(system === 'gba' && view.length === 131072 && bytes.length < view.length))) throw Error('Memoria incompatible');
    view.set(bytes);
  }
  function snapshot() {
    const memory = ram()?.slice() ?? null;
    if (memory && !validRam(system, memory)) throw Error();
    const n = size();
    if (!n && memory) return { state: null, ram: memory };
    if (n < 32 || n > limits[system]) throw Error();
    const start = buffer();
    // Evitar conservar bytes de una captura anterior en el relleno de PS1.
    mod.HEAPU8.fill(0, start, start + n);
    if (!save(start, n)) throw Error('El emulador rechazó la captura de estado.');
    const state = mod.HEAPU8.slice(start, start + n);
    if (!validState(system, state)) throw Error('Formato de estado no reconocido.');
    return { state, ram: system === 'saturn' ? saturnMemory(state).slice() : memory };
  }
  function restore(bytes) {
    if (!validState(system, bytes)) throw Error();
    const start = buffer();
    const keep = system === 'saturn' ? snapshot().ram : ram()?.slice();
    mod.HEAPU8.set(bytes, start);
    if (system === 'saturn') saturnMemory(mod.HEAPU8.subarray(start, start + bytes.length)).set(keep);
    try {
      if (!load(start, bytes.length)) throw Error('Estado rechazado por el emulador.');
    } finally {
      // Retroceder en el juego conserva la última memoria del cartucho o tarjeta.
      setRam(keep);
    }
  }
  return { snapshot, restore, setRam };
}
