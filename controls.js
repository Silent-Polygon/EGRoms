import { actions, defaults, readProfile, assigned, validKey, keyLabel, padLabel,
  sample, padDirection, inputRouter, second, arcadeButton, pauseGesture } from './bindings.js';
import { changeSection, navigate, surface } from './menu.js';
import { machine } from './interface.js';
import { setupFullscreen } from './fullscreen.js';
import { systems } from './formats.js';
import { setupHaptics } from './haptics.js';

const get = id => document.getElementById(id);
const profiles = {};
const storageKey = system => 'egroms.controls.1.' + system;
for (const system of Object.keys(actions)) {
  let stored;
  try { stored = JSON.parse(localStorage.getItem(storageKey(system))); } catch {}
  profiles[system] = readProfile(system, stored);
}

export function setupControls({ pause, send }) {
  const dialog = get('controls');
  const systemSelect = get('control-system');
  systemSelect.replaceChildren(...Object.keys(systems).filter(id => actions[id]).map(id => new Option(systems[id], id)));
  const notice = get('binding-note');
  const router = inputRouter(send);
  const gesture = pauseGesture();
  const haptics = setupHaptics();
  let system = 'nes';
  let playing = false;
  let capture;
  let conflict;
  let previous = new Map();
  let count = -1;
  let standard = true;
  let neutral = true;
  let repeat;
  let lastSurface;
  let usingPad = false;
  const axisButton = value => system === 'n64' && typeof value === 'string'
    ? 64 + actions.n64.findIndex(([code]) => code === value) : value;

  function hint() {
    const profile = profiles[system];
    const label = action => usingPad && count
      ? (action === 'Pause' && profile.Pause.pad === 10 ? 'Mantén ' : '') + padLabel(profile[action].pad, standard)
      : keyLabel(profile[action].key);
    if (system === 'arcade') {
      const pair = (name, prefix) => name + ' · Crédito ' + keyLabel(profile[prefix + 'Space'].key)
        + ' · Inicio ' + keyLabel(profile[prefix + 'Enter'].key);
      get('keys').textContent = usingPad && count ? 'Crédito · ' + label('Space') + '　 Inicio · ' + label('Enter') +
        '　 Un mando por jugador' : pair('J1', '') + '　 ' + pair('J2', 'P2-');
      get('pause').textContent = 'Pausar · ' + (usingPad && count ? label('Pause') : 'Esc');
      return;
    }
    const movement = usingPad && count ? 'Palanca izq.' : ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].map(label).join(' ');
    const help = actions[system].slice(4).map(([action, title]) => label(action) + ' · ' + title);
    get('keys').textContent = [movement + ' · Mover', ...help].join('　 ');
    get('pause').textContent = 'Pausar · ' + (usingPad && count ? label('Pause') : 'Esc');
  }
  function reset() {
    gesture.clear();
    router.clear();
    neutral = true;
    repeat = undefined;
  }
  function mode(value, name) {
    reset();
    haptics.mode(value);
    playing = value;
    if (name) system = name;
    hint();
  }
  function usePad(value) {
    if (value === usingPad) return;
    usingPad = value;
    document.body.dataset.pad = String(value);
    hint();
  }
  function render() {
    const name = systemSelect.value;
    get('pad-art').replaceChildren(machine(name));
    get('bindings').replaceChildren(...actions[name].map(([action, title]) => {
      const row = document.createElement('tr');
      const label = document.createElement('th');
      label.scope = 'row';
      label.textContent = title;
      row.append(label);
      for (const field of ['key', 'pad']) {
        const cell = document.createElement('td');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'secondary';
        btn.dataset.action = action;
        btn.dataset.field = field;
        const value = profiles[name][action][field];
        btn.textContent = field === 'key' ? keyLabel(value) :
          (action === 'Pause' && value === 10 ? 'Mantén ' : '') + padLabel(second(action) ? value - 64 : value, standard);
        btn.setAttribute('aria-label', title + ' · ' + (field === 'key' ? 'Teclado' : 'Mando') + ' · ' + btn.textContent);
        btn.onclick = () => {
          cancel();
          capture = { action, field, btn };
          btn.dataset.waiting = 'true';
          btn.focus();
          notice.textContent = field === 'key'
            ? 'Pulsa una tecla para «' + title + '». Esc cancela.'
            : 'Pulsa un botón del mando para «' + title + '». Esc cancela.';
          get('cancel-binding').hidden = false;
          neutral = true;
        };
        cell.append(btn);
        row.append(cell);
      }
      return row;
    }));
  }
  function cancel() {
    if (capture) delete capture.btn.dataset.waiting;
    capture = conflict = undefined;
    get('cancel-binding').hidden = get('swap-binding').hidden = true;
    notice.textContent = '';
  }
  function store(profile, focus) {
    const name = systemSelect.value;
    cancel();
    profiles[name] = profile;
    try {
      localStorage.setItem(storageKey(name), JSON.stringify(profile));
      notice.textContent = 'Controles guardados.';
    } catch {
      notice.textContent = 'Los cambios solo durarán hasta cerrar la aplicación.';
    }
    render();
    hint();
    reset();
    if (focus) dialog.querySelector('[data-action="' + focus.action + '"][data-field="' + focus.field + '"]')?.focus();
  }
  function bind(value) {
    const { action, field } = capture;
    if (field === 'pad') value = arcadeButton(action, value);
    const name = systemSelect.value;
    const profile = structuredClone(profiles[name]);
    const other = assigned(profile, field, value);
    if (other && other !== action) {
      const title = actions[name].find(([id]) => id === other)[1];
      notice.textContent = 'Ya se usa para «' + title + '». Puedes intercambiar las dos asignaciones.';
      profile[other][field] = profile[action][field];
      profile[action][field] = value;
      conflict = { profile, focus: capture };
      get('swap-binding').hidden = false;
      get('swap-binding').focus();
      delete capture.btn.dataset.waiting;
      capture = undefined;
      neutral = true;
      return;
    }
    profile[action][field] = value;
    store(profile, capture);
  }
  function tab(name) {
    cancel();
    for (const el of get('tabs').children) el.setAttribute('aria-pressed',String(el.dataset.tab===name));
    for (const pane of get('panes').children) pane.hidden = pane.id !== name;
    get('panes').scrollTop = 0;
  }
  for (const el of get('tabs').children) el.onclick = () => tab(el.dataset.tab);
  function open(name) {
    reset();
    cancel();
    systemSelect.disabled = get('session').open;
    systemSelect.value = systemSelect.disabled ? system : (actions[get('systems').value] ? get('systems').value : system);
    render();
    get('tabs').firstElementChild.hidden = get('session').open || get('locations').hidden;
    tab(name);
    dialog.showModal();
    dialog.scrollTop = 0;
    if (name !== 'mapping') return dialog.querySelector('[aria-pressed=true][data-tab]').focus();
    (systemSelect.disabled ? get('bindings').querySelector('button') : systemSelect).focus();
  }
  get('open-controls').onclick = get('pause-controls').onclick = () => open('mapping');
  get('settings').onclick = () => open(get('locations').hidden ? 'sound':'directories');
  get('close-controls').onclick = () => dialog.close();
  get('cancel-binding').onclick = () => {
    const btn = capture?.btn ?? conflict?.focus.btn;
    cancel();
    btn?.focus();
    reset();
  };
  get('swap-binding').onclick = () => { if (conflict) store(conflict.profile, conflict.focus); };
  get('reset-controls').onclick = () => store(defaults(systemSelect.value));
  systemSelect.onchange = () => { cancel(); render(); };
  dialog.oncancel = event => {
    if (capture || conflict) {
      event.preventDefault();
      get('cancel-binding').click();
    }
  };
  dialog.onclose = () => { cancel(); reset(); };

  function keyboard(event) {
    const code = event.code;
    const down = event.type === 'keydown';
    if (!playing || event.type === 'keypress') return;
    const action = assigned(profiles[system], 'key', code);
    if (!action && code !== 'Escape') return;
    if (down && (event.repeat || event.ctrlKey || event.altKey || event.metaKey)) return;
    event.preventDefault();
    usePad(false);
    if (code === 'Escape' || action === 'Pause') {
      if (down) pause();
    } else router.change('key:' + code, down ? action : undefined);
  }
  document.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (!playing) usePad(false);
    if (dialog.open && (capture || conflict)) {
      if (event.code === 'Escape') {
        event.preventDefault();
        get('cancel-binding').click();
        return;
      }
      if (capture && event.code !== 'Tab') {
        event.preventDefault();
        if (event.repeat) return;
        if (capture.field === 'key' && validKey(event.code)) bind(event.code);
        else notice.textContent = capture.field === 'key' ? 'Elige otra tecla. Esc cancela.' : 'Pulsa un botón del mando. Esc cancela.';
        return;
      }
    }
    if (playing) {
      if (event.code === 'Escape') keyboard(event);
      return;
    }
    if (event.code.startsWith('Arrow') && !event.target.matches('input, select')) {
      event.preventDefault();
      navigate(event.code);
    }
  }, true);
  document.addEventListener('pointerdown', () => { if (!playing) usePad(false); },true);
  setupFullscreen(() => { if (playing) pause(); });

  function menuPress(button, now) {
    if (button === 4 || button === 5) {
      repeat = undefined;
      changeSection(button === 4 ? -1 : 1);
      return;
    }
    const dir = padDirection(button);
    if (dir) {
      navigate(dir);
      repeat = { button, next: now + 400 };
    } else if (button === 2 || button === 3) {
      document.activeElement.closest('li[data-key]')?.querySelector(button===2?'.manage-saves':'.heart')?.click();
    } else if (button === 0 || button === 9) navigate('ok');
    else if (button === 1 || button === 8) {
      if (conflict) get('cancel-binding').click();
      else navigate('back');
    } else if (button === 10 && get('session').open && surface() === get('overlay')) navigate('back');
  }

  function connected(pads) {
    const normal = !pads.length || pads[0].mapping === 'standard';
    if (count === pads.length && normal === standard) return;
    count = pads.length;
    standard = normal;
    get('pad-status').dataset.connected = String(count > 0);
    get('pad-status').textContent = !count ? 'Teclado' : count === 1 ? 'Mando conectado' : count + ' mandos conectados';
    get('connection').textContent = get('pad-status').textContent;
    get('pad-help').textContent = !count ? 'Pulsa un botón para detectar tu mando.' :
      (standard ? 'A / × acepta · B / ○ vuelve · LB y RB cambian de sección en la biblioteca.'
        : 'Mando sin distribución estándar. Ajusta los botones según su número.');
    if (dialog.open && !capture && !conflict) render();
    hint();
  }

  function poll(now) {
    let pads;
    try { pads = Array.from(navigator.getGamepads?.() ?? []).filter(pad => pad && pad.connected !== false); }
    catch { pads = []; }
    const next = new Map(pads.map(pad => [pad.index, sample(pad, previous.get(pad.index))]));
    for (const index of previous.keys()) if (!next.has(index)) {
      router.clear('pad:' + index + ':');
      gesture.forget(index);
    }
    if (playing && previous.size && !next.size) pause('Mando desconectado');
    else if (playing && system === 'arcade' && [...previous.keys()].slice(0,2)
      .some((id,i) => pads[i]?.index !== id)) pause('Cambió la conexión de los mandos');
    connected(pads);
    haptics.connect(pads);
    haptics.tick(now);
    const here = playing ? 'playing' : surface();
    if (here !== lastSurface) { neutral = true; repeat = undefined; lastSurface = here; }
    const before = previous;
    previous = next;
    if (document.hidden || !document.hasFocus()) {
      if (!neutral) reset();
      return;
    }
    if (neutral) {
      neutral = [...next.values()].some(down => down.size > 0);
      return;
    }
    for (const [position, pad] of pads.entries()) {
      const index = pad.index;
      const down = next.get(index);
      const old = before.get(index) ?? new Set();
      const slot = system === 'arcade' ? position : 0;
      const guard = playing && slot === 0 && profiles[system].Pause.pad === 10;
      if (guard && gesture.check(pad, down, old, now)) { pause(); return; }
      const prefix = 'pad:' + index + ':';
      for (const button of old) if (!down.has(button)) router.change(prefix + button);
      for (const button of down) {
        if (old.has(button)) continue;
        haptics.select(index,pads);
        usePad(true);
        if (capture) {
          if (capture.field === 'pad' && typeof button === 'number') bind(button);
          else if (capture.field === 'pad' && systemSelect.value === 'n64') bind(64 + actions.n64.findIndex(([code]) => code === button));
          else if (capture.field === 'key' && button === 1) get('cancel-binding').click();
          return;
        }
        if (playing) {
          const mapped = axisButton(button);
          if (slot > 1) continue;
          const action = typeof mapped === 'string' ? (slot ? 'P2-' : '') + mapped
            : assigned(profiles[system], 'pad', mapped + slot * 64);
          if (action === 'Pause') {
            if (guard) continue;
            pause();
            return;
          }
          if (action) router.change(prefix + button, action);
        } else {
          menuPress(button, now);
          return;
        }
      }
    }
    if (repeat && !playing) {
      if (![...next.values()].some(down => down.has(repeat.button))) repeat = undefined;
      else if (now >= repeat.next) { navigate(padDirection(repeat.button)); repeat.next = now + 130; }
    }
  }
  function tick(now) {
    requestAnimationFrame(tick);
    poll(now);
  }
  window.addEventListener('blur', reset);
  document.addEventListener('visibilitychange', reset);
  connected([]);
  requestAnimationFrame(tick);
  return { mode, keyboard, reset, haptics };
}
