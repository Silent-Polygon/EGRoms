// El código de cada acción identifica la entrada que espera el reproductor.
// Las teclas físicas y los botones que la activan se pueden personalizar.
const directions = [
  ['ArrowUp', 'Arriba', 12], ['ArrowDown', 'Abajo', 13],
  ['ArrowLeft', 'Izquierda', 14], ['ArrowRight', 'Derecha', 15],
];
const shared = [['Enter', 'Start', 9], ['Space', 'Select', 8], ['Pause', 'Pausa', 10]];
const shoulders = [['KeyQ', 'L', 4], ['KeyW', 'R', 5]];
const handheld = [['KeyX', 'A', 1], ['KeyZ', 'B', 0]];
const start = [shared[0], shared[2]];
// Los dos mandos de Arcade tienen sus propios botones 0–63.
const arcade = [...directions, ['Space','Crédito',8], ['Enter','Inicio',9],
  ['KeyZ','Botón 1',0], ['KeyX','Botón 2',1], ['KeyA','Botón 3',2],
  ['KeyS','Botón 4',3], ['KeyQ','Botón 5',4], ['KeyW','Botón 6',5]];
const player2 = ['KeyI','KeyK','KeyJ','KeyL','Digit5','Digit2','KeyV','KeyB','KeyF','KeyG','KeyR','KeyT'];
export const second = code => code.startsWith('P2-');
export const arcadeButton = (code, n) => n + (second(code) ? 64 : 0);
export const actions = {
  arcade: [...arcade, shared[2], ...arcade.map(([id,label,pad]) => ['P2-' + id, 'J2 · ' + label, pad + 64])],
  gb: [...directions, ...handheld, ...shared],
  gbc: [...directions, ...handheld, ...shared],
  gba: [...directions, ...handheld, ...shoulders, ...shared],
  snes: [...directions, ...handheld, ['KeyS','X',3], ['KeyA','Y',2], ...shoulders, ...shared],
  sms: [...directions, ['KeyZ','1',0], ['KeyX','2',1], ...start],
  gg: [...directions, ['KeyZ','1',0], ['KeyX','2',1], ...start],
  genesis: [...directions, ['KeyA','A',2], ['KeyZ','B',0], ['KeyX','C',1],
    ['KeyQ','X',4], ['KeyS','Y',3], ['KeyW','Z',5], ['Space','Mode',8], ...start],
  saturn: [...directions, ['KeyZ','A',0], ['KeyX','B',1], ['KeyW','C',5], ['KeyA','X',2],
    ['KeyS','Y',3], ['KeyQ','Z',4], ['Digit1','L',6], ['Digit2','R',7], ...start],
  n64: [...directions, ['KeyZ','A',0], ['KeyA','B',2], ...shoulders, ['Digit1','Z',6],
    ['KeyI','C ↑',3], ['KeyK','C ↓',7], ['KeyJ','C ←',8], ['KeyL','C →',1],
    ['KeyT','Cruceta ↑',12], ['KeyG','Cruceta ↓',13], ['KeyF','Cruceta ←',14], ['KeyH','Cruceta →',15], ...start],
  nes: [...directions, ['KeyX', 'A', 0], ['KeyZ', 'B', 2], ...shared],
  ps1: [...directions, ['KeyZ', '× Cruz', 0], ['KeyX', '○ Círculo', 1],
    ['KeyA', '□ Cuadrado', 2], ['KeyS', '△ Triángulo', 3],
    ['KeyQ', 'L1', 4], ['KeyW', 'R1', 5], ['Digit1', 'L2', 6], ['Digit2', 'R2', 7], ...shared],
};
// En N64, la palanca y la cruceta son controles independientes.
for (let i = 0; i < 4; i++) actions.n64[i] = [directions[i][0], 'Palanca · ' + directions[i][1], 64 + i];

export function defaults(system) {
  return Object.fromEntries(actions[system].map(([action, , button], i) =>
    [action, { key: action === 'Pause' ? 'KeyP' : second(action) ? player2[i - arcade.length - 1] : action, pad: button }]));
}

export const validKey = code => /^(Key[A-Z]|Digit[0-9]|Numpad[0-9]|Arrow(Up|Down|Left|Right)|Enter|Space|Backspace|Comma|Period|Slash|Semicolon|Quote|Minus|Equal|Bracket(Left|Right)|Backslash|Backquote|IntlBackslash|Shift(Left|Right))$/.test(code);
export const validButton = number => Number.isInteger(number) && number >= 0 && number < 68;

export function readProfile(system, stored) {
  const profile = defaults(system);
  if (!stored) return profile;
  for (const field of ['key', 'pad']) {
    const values = Object.keys(profile).map(action => stored[action]?.[field]);
    const valid = field === 'key' ? validKey : (value,i) => {
      if (system === 'arcade') {
        const n = value - arcadeButton(actions.arcade[i][0],0);
        return Number.isInteger(value) && n >= 0 && n < 64;
      }
      return validButton(value) && (value < 64 || system === 'n64');
    };
    if (!values.every(valid) || new Set(values).size !== values.length) continue;
    for (const action of Object.keys(profile)) profile[action][field] = stored[action][field];
  }
  return profile;
}

export function assigned(profile, field, value) {
  return Object.keys(profile).find(action => profile[action][field] === value);
}

const labels = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Space: 'Espacio', Enter: 'Intro', Backspace: 'Retroceso', ShiftLeft: 'Mayús izq.',
  ShiftRight: 'Mayús der.', Comma: ',', Period: '.', Slash: '/', Semicolon: ';',
  Quote: "'", Minus: '−', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Backquote: '\x60', IntlBackslash: '<',
};
export const keyLabel = key => labels[key] ?? key.replace(/^(Key|Digit)/, '').replace('Numpad', 'Num ');
const buttons = ['A / ×', 'B / ○', 'X / □', 'Y / △', 'LB / L1', 'RB / R1', 'LT / L2', 'RT / R2',
  'Select', 'Start', 'L3', 'R3', 'Cruceta ↑', 'Cruceta ↓', 'Cruceta ←', 'Cruceta →', 'Inicio'];
export const padLabel = (n, standard = true) => n >= 64 ? 'Palanca ' + keyLabel(directions[n - 64][0])
  : standard && buttons[n] || 'Botón ' + (n + 1);

export function sample(pad, previous = new Set()) {
  const down = new Set();
  for (let i = 0; i < Math.min(pad.buttons.length, 64); i++) {
    const b = pad.buttons[i];
    if (b?.pressed || b?.value > (previous.has(i) ? 0.4 : 0.6)) down.add(i);
  }
  // Umbrales distintos al inclinar y soltar para evitar oscilaciones.
  const [x, y] = pad.axes;
  for (const [action, value] of [['ArrowUp', -y], ['ArrowDown', y], ['ArrowLeft', -x], ['ArrowRight', x]]) {
    if (value > (previous.has(action) ? 0.35 : 0.6)) down.add(action);
  }
  return down;
}

export const padDirection = button => typeof button === 'string' ? button : directions.find(d => d[2] === button)?.[0];

// L3 comparte la palanca de movimiento. Una inclinación o un segundo botón
// cancela el gesto completo hasta que se suelte L3, incluso si se vuelve al centro.
export function pauseGesture() {
  const pending = new Map();
  function check(pad, down, old, now) {
    const id = pad.index;
    const centered = Math.hypot(pad.axes[0] ?? 0, pad.axes[1] ?? 0) <= 0.35;
    if (!down.has(10) || down.size !== 1 || !centered) {
      pending.delete(id);
      return false;
    }
    if (!old.has(10)) pending.set(id, now);
    if (!pending.has(id) || now - pending.get(id) < 350) return false;
    pending.delete(id);
    return true;
  }
  return { check, clear: () => pending.clear(), forget: id => pending.delete(id) };
}

// Dos fuentes pueden mantener pulsada la misma acción. Solo la última libera.
export function inputRouter(send) {
  const held = new Map();
  function change(source, action) {
    const old = held.get(source);
    if (old === action) return;
    held.delete(source);
    const others = new Set(held.values());
    if (old && !others.has(old)) send(old, false);
    if (action) {
      held.set(source, action);
      if (!others.has(action)) send(action, true);
    }
  }
  function clear(prefix = '') {
    for (const source of held.keys()) if (source.startsWith(prefix)) change(source);
  }
  return { change, clear };
}
