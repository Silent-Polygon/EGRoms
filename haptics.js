import { pref, readPref } from './gallery.js';

function motor(pad) {
  const actuator = pad?.vibrationActuator;
  if (typeof actuator?.playEffect !== 'function') return;
  if (actuator.effects?.length && !actuator.effects.includes('dual-rumble')) return;
  return actuator;
}

export function setupHaptics() {
  const get = id => document.getElementById(id);
  const note = get('pulse-note');
  const test = get('pulse-test');
  let device, index, selected;
  let playing = false;
  let strong = 0, weak = 0, changed = false, refresh = 0;
  function option(name, fallback) {
    const input = get(name);
    input.checked = readPref(name,fallback);
    input.onchange = () => {
      stop();
      pref(name,input.checked);
      pak.disabled = !game.checked;
    };
    return input;
  }
  const menu = option('pulse-menu',true);
  const game = option('pulse-game',true);
  const pak = option('pulse-pak',false);
  pak.disabled = !game.checked;
  function stop() {
    strong = weak = refresh = 0;
    changed = false;
    try { device?.reset?.()?.catch?.(()=>{}); } catch {}
  }
  async function pulse(duration,strongMagnitude,weakMagnitude) {
    if (!device || document.hidden || !document.hasFocus()) return false;
    try {
      const result = await device.playEffect('dual-rumble',{startDelay:0,duration,strongMagnitude,weakMagnitude});
      return result === 'complete';
    } catch { return false; }
  }
  test.onclick = async () => {
    const current = device;
    const ok = await pulse(240,.48,.6);
    if (current === device) note.textContent = ok ? 'Prueba enviada al mando.' : 'No se pudo completar la prueba.';
  };
  function connect(pads) {
    const pad = pads.find(p=>p.index===selected) ?? pads.find(motor) ?? pads[0];
    const next = motor(pad);
    if (pad?.index === index && !!next === !!device && note.textContent) return;
    stop();
    device = next;
    index = pad?.index;
    test.disabled = !device;
    note.textContent = device ? 'Mando con vibración disponible.' : pad
      ? 'El navegador no ofrece vibración para este mando.' : 'Pulsa un botón del mando para detectarlo.';
  }
  function mode(value) {
    playing = value;
    stop();
  }
  // Libretro entrega los dos motores por separado. Combinar los cambios
  // del fotograma y renovar solo las señales sostenidas con pulsos acotados.
  function rumble(port,effect,strength) {
    if (!playing || !game.checked || !device || port!==0 || (effect!==0 && effect!==1)
        || document.hidden || !document.hasFocus()) return 0;
    const value = (strength & 65535) / 65535;
    if (effect===0 && strong!==value) { strong=value; changed=true; }
    if (effect===1 && weak!==value) { weak=value; changed=true; }
    return 1;
  }
  function tick(now) {
    if (!playing || !device || !game.checked) return;
    if (!changed && (!refresh || now < refresh)) return;
    if (!strong && !weak) { stop(); return; }
    changed = false;
    refresh = now + 240;
    void pulse(320,strong,weak);
  }
  window.addEventListener('blur',stop);
  document.addEventListener('visibilitychange',stop);
  window.addEventListener('pagehide',stop);
  return {
    connect, mode, rumble, tick,
    select(id,pads) { selected=id; connect(pads); },
    accessory: () => ({ dualShock:game.checked && !!device, rumblePak:game.checked && pak.checked }),
    feedback(start) {
      if (menu.checked) void (start ? pulse(110,.24,.43) : pulse(65,.12,.28));
    },
  };
}
