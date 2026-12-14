import { pref, readPref } from './gallery.js';
import { renderSound } from './sonidos.js';

const get = id => document.getElementById(id);
const sprites = ['ps1','snes','n64','gba','genesis','arcade','nes','gb','gbc','sms','gg','saturn'];
export function machine(id) {
  const el = document.createElement('i');
  const index = sprites.indexOf(id);
  el.className = index < 0 ? 'mark' : 'sprite';
  el.setAttribute('aria-hidden','true');
  if (index >= 0) {
    el.classList.toggle('second',index>=6);
    el.style.backgroundPosition = (index%3*50)+'% '+(index%6>=3?'100%':'0%');
  }
  return el;
}

const paths = {
  search:'M17 17l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  folder:'M2 7V5q0-1 2-1h5l2 3h9q2 0 2 2v9q0 2-2 2H4q-2 0-2-2ZM2 9h20',
  pad:'M8 6h8q4 0 5 5l1 6q0 4-4 2l-3-3H9l-3 3q-4 2-4-2l1-6q1-5 5-5M6 11h4M8 9v4m7-1h.3M18 10h.3',
  gear:'M10 2h4l1 3 2 1 3-.5 2 4-2 2v2l2 2-2 4-3-1-2 1-1 3h-4l-1-3-2-1-3 1-2-4 2-2v-2l-2-2 2-4 3 .5 2-1ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
  back:'M21 12H3m8-8-8 8 8 8',
  keyboard:'M2 5h20v14H2ZM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
  grid:'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
  list:'M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13',
  sound:'M3 9h4l6-5v16l-6-5H3ZM17 8q3 4 0 8m3-11q5 7 0 14',
  screen:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 11v6m0-10v.3',
  save:'M3 3h14l4 4v14H3ZM7 3v6h9V3M7 21v-7h10v7',
  load:'M3 10a9 9 0 1 1 1 7M3 4v6h6m3-3v6l3 2',
  play:'M6 3v18l14-9Z',
};
export function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg>';
  t.content.querySelector('path').setAttribute('d',paths[name]);
  return t.content.firstChild;
}

function sounds() {
  const volume = get('volume'), mute = get('mute');
  volume.value = readPref('volume',55);
  mute.checked = readPref('mute',false);
  const buffers = new Map();
  let context, gain, intro = true, last = 0, prior, signature;
  function level() {
    get('level').textContent = volume.value+' %';
    if (gain) gain.gain.value = mute.checked ? 0 : volume.valueAsNumber/100;
  }
  level();
  volume.oninput = () => { level(); pref('volume',volume.valueAsNumber); };
  mute.onchange = () => { level(); pref('mute',mute.checked); };
  function cue(name) {
    if (!context || context.state !== 'running' || !gain.gain.value) return;
    if (signature && name!=='jugar') return;
    if (signature) signature.stop();
    if (!buffers.has(name)) {
      const channels = renderSound(name);
      const buffer = context.createBuffer(2,channels[0].length,24000);
      channels.forEach((c,i)=>buffer.copyToChannel(c,i));
      buffers.set(name,buffer);
    }
    const source = context.createBufferSource();
    if (name==='inicio') {
      signature = source;
      source.onended = () => { signature = undefined; };
    }
    source.buffer = buffers.get(name);
    source.connect(gain);
    source.start();
    last = performance.now();
  }
  function ready() {
    if (intro && context.state === 'running') {
      intro = false;
      cue('inicio');
    }
  }
  try {
    context = new AudioContext();
    gain = context.createGain();
    gain.connect(context.destination);
    level();
    context.onstatechange = ready;
    ready();
  } catch { return; }
  function unlock(e) {
    if (e.isTrusted && context.state === 'suspended') context.resume().then(ready).catch(()=>{});
  }
  for (const type of ['pointerdown','keydown']) document.addEventListener(type,unlock,true);
  get('listen').onclick = () => cue('inicio');
  function move(event) {
    const target = event.target.closest('button,summary');
    if (!target || prior===target || (get('session').open && get('overlay').hidden)) return;
    prior = target;
    if (performance.now()-last>85) cue('mover');
  }
  for (const type of ['pointerover','focusin']) document.addEventListener(type,move);
  document.addEventListener('click',event=>{
    const btn = event.target.closest('button');
    if (!btn || btn.id==='listen' || (get('session').open && get('overlay').hidden)) return;
    cue(btn.matches('.heart')?'favorito':btn.matches('.system')?'consola':
      btn.matches('#resume,.launch')?'jugar':btn.matches('#back,#up,#close-controls,#progress-close')?'volver':'abrir');
  },true);
}

export function startUI() {
  for (const mark of document.querySelectorAll('.brand .mark')) {
    mark.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"></svg>';
    for (const angle of [0,90,180,270]) {
      const arm = icon('play').firstChild;
      arm.setAttribute('d','M41 1H59Q67 1 67 9V26L53 40Q50 43 47 40L33 26V9Q33 1 41 1Z');
      arm.setAttribute('transform','rotate('+angle+' 50 50)');
      mark.firstChild.append(arm);
    }
  }
  for (const el of document.querySelectorAll('[data-icon]')) el.prepend(icon(el.dataset.icon));
  for (const [id,name] of Object.entries({'pause-controls':'pad','save-state':'save','load-state':'load',back:'back'}))
    get(id).prepend(icon(name));
  const motion = get('motion');
  motion.checked = readPref('motion',matchMedia('(prefers-reduced-motion: reduce)').matches);
  motion.onchange = () => {
    document.body.classList.toggle('still',motion.checked);
    pref('motion',motion.checked);
  };
  document.body.classList.toggle('still',motion.checked);
  sounds();
  const boot = get('boot');
  if (!motion.checked) {
    boot.hidden = false;
    const finish = () => { boot.hidden = true; };
    setTimeout(finish,1600);
    for (const type of ['pointerdown','keydown','click']) document.addEventListener(type,finish,{once:true,capture:true});
  }
  get('show-help').onclick = () => { get('controls').close(); get('help').click(); };
}
