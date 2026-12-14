export const systems = {
  nes: 'NES', snes: 'Super Nintendo', n64: 'Nintendo 64',
  gb: 'Game Boy', gbc: 'Game Boy Color', gba: 'Game Boy Advance',
  genesis: 'Mega Drive / Genesis', sms: 'Master System', gg: 'Game Gear',
  ps1: 'PlayStation', saturn: 'Sega Saturn', arcade: 'Arcade', disc: 'Disco por identificar',
};

export const cartridge = /\.(nes|sfc|smc|gb|gbc|gba|z64|n64|v64|gen|md|smd|sms|gg)$/i;
export const image = /\.(bin|img|iso|chd)$/i;
export const descriptor = /\.(cue|m3u)$/i;
export const maxNES = 16 * 1024 * 1024;
export const leaf = path => path.slice(path.lastIndexOf('/') + 1);
export const titleOf = path => leaf(path).replace(/\.[^.]+$/, '').trim() || leaf(path);

export function biosName(path) {
  return /^(?:scph[-_ ]?\d{3,5}[a-z]?|psxonpsp660|ps1_rom|openbios|saturn_bios|sega_10[01]|mpr-17933|mpr-18811-mx|mpr-19367-mx|(?:gba?|gbc|gg|sms|psx?|ps1|saturn)[-_ ]?bios|bios(?:[-_ ].*)?)\.(bin|rom|img|bios|gb|gbc|gba|sms|gg|md)$/i.test(leaf(path));
}

export function validNES(bytes, size) {
  if (size > maxNES || bytes.length < 16 || !matches(bytes, 0, 'NES\x1a')) return false;
  const extended = (bytes[7] & 12) === 8;
  function length(low, high, unit) {
    if (high === 15) return (2 ** (low >> 2)) * (2 * (low & 3) + 1);
    return (high * 256 + low) * unit;
  }
  const prg = length(bytes[4], extended ? bytes[9] & 15 : 0, 16384);
  const chr = length(bytes[5], extended ? bytes[9] >> 4 : 0, 8192);
  return prg > 0 && size >= 16 + ((bytes[6] & 4) ? 512 : 0) + prg + chr;
}

function matches(bytes, offset, signature) {
  for (let i = 0; i < signature.length; i++) {
    if (bytes[offset + i] !== signature.charCodeAt(i)) return false;
  }
  return true;
}

// Límites de las ventanas necesarias para cada formato. No leer el disco entero.
export function headerSize(path) {
  if (/\.nes$/i.test(path)) return 16;
  if (/\.(z64|n64|v64)$/i.test(path)) return 4;
  if (/\.(gbc?|gba|md|gen)$/i.test(path)) return 512;
  if (/\.smd$/i.test(path)) return 0x2300;
  if (/\.(gg|sms)$/i.test(path)) return 0x8000;
  if (/\.chd$/i.test(path)) return 16;
  if (/\.(img|iso)$/i.test(path)) return 0x9400;
  return 0x10200;
}

export function detectCart(path, b, size) {
  if (validNES(b, size)) return 'nes';
  if (size >= 4096 && [0x80371240, 0x37804012, 0x40123780].includes(
    (b[0] * 0x1000000) + (b[1] << 16) + (b[2] << 8) + b[3])) return 'n64';
  if (size >= 0x150 && matches(b, 0x104, '\xce\xed\x66\x66\xcc\x0d')) {
    return b[0x143] & 128 ? 'gbc' : 'gb';
  }
  if (size >= 192 && b[0xb2] === 0x96 && matches(b, 4, '\x24\xff\xae\x51')) return 'gba';
  if (size >= 512 && (matches(b, 256, 'SEGA MEGA') || matches(b, 256, 'SEGA GENESIS'))) return 'genesis';
  if (/\.smd$/i.test(path) && matches(b, 0x280, 'EA') && matches(b, 0x2280, 'SG')) return 'genesis';
  for (const offset of [0x7ff0, 0x3ff0, 0x1ff0]) {
    if (!matches(b, offset, 'TMR SEGA')) continue;
    const region = b[offset + 15] >> 4;
    if (region >= 5 && region <= 7) return 'gg';
    if (region === 3 || region === 4) return 'sms';
  }
  const copier = size % 0x8000 === 512 ? 512 : 0;
  for (const offset of [0x7fc0 + copier, 0xffc0 + copier]) {
    if (offset + 64 > b.length) continue;
    const mode = b[offset + 21] & 0xef;
    const pair = (b[offset + 28] ^ b[offset + 30]) === 255 && (b[offset + 29] ^ b[offset + 31]) === 255;
    if (mode >= 0x20 && mode <= 0x25 && (pair || (/\.(sfc|smc)$/i.test(path) && b[offset + 61] >= 128))) return 'snes';
  }
}

export function detectDisc(bytes) {
  for (const start of [0, 16, 24]) {
    if (matches(bytes, start, 'SEGA SEGASATURN')) return 'saturn';
    const sector = start ? 2352 : 2048;
    const pvd = 16 * sector + start;
    if (matches(bytes, pvd + 1, 'CD001') && matches(bytes, pvd + 8, 'PLAYSTATION')) return 'ps1';
  }
  if (matches(bytes, 0, 'MComprHD')) return 'disc';
}
