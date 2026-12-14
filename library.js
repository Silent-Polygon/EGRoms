import { artwork, recent, like, liked, cardID, pref, readPref } from './gallery.js';
import { machine, icon } from './interface.js';
import { systems } from './formats.js';
import { engines } from './core-memory.js';
import { play, inGame } from './session.js';
import { compareCopies, uniqueGames } from './copies.js';
import { biosIssue } from './bios.js';
import { dateLabel, previewGame, manageProgress, readGame } from './progress.js';

const get = id => document.getElementById(id);
const results = get('games');
const search = get('search');
const select = get('systems');
const playable = get('playable');
const size = 36;
let view = 'home';
let initialView = true;
let listMode = readPref('list',false);
const front = get('front');
const order = get('order');
const history = [];
const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
let page = 0;
let items = [];
let scanning = false;
let choices = '';
let returning;
let generation = 0;
const favorite = item => item.keys ? item.keys.some(liked) : liked(item.key);

function gameRow(data, hero = false) {
  const { game, entry, location, available, key, bios } = data;
  const item = document.createElement('li');
  item.dataset.key = key;
  item.className = hero ? 'hero' : 'tile';
  item.append(artwork(data,hero));

  item.title = data.copies?.map(c=>c.location).join('\n') ?? location;
  const caption = document.createElement('section');
  const title = document.createElement('strong');
  title.textContent = game.title;
  const description = document.createElement('small');
  const count = game.count > 1 ? ' · ' + game.count + ' discos' : '';
  const probable = game.discs?.[0]?.probable ? ' (probable)' : '';
  description.textContent = systems[game.system] + probable + count + ' · ' + location;
  if (hero) {
    const label = document.createElement('div');
    label.className = 'system-label';
    label.append(machine(game.system),systems[game.system]);
    caption.append(label);
  }
  caption.append(title, description);
  item.append(caption);
  if (available) {
    const launch = { ...game, root: entry.handle, folderId: entry.id, bios,
      copies: data.keys, digest: data.digest };
    const button = document.createElement('button');
    button.className = 'launch';
    button.textContent = 'Jugar';
    button.setAttribute('aria-label', 'Jugar a ' + game.title);
    const start = fresh => {
      returning = key;
      play(launch, fresh);
    };
    button.onclick = () => start(false);
    const manage = document.createElement('button');
    manage.className = 'secondary manage-saves';
    manage.textContent = 'Partidas';
    manage.setAttribute('aria-label', 'Partidas de ' + game.title);
    manage.onclick = () => manageProgress(launch, start, () => showPage(true));
    const buttons = document.createElement('div');
    buttons.className = 'actions';
    buttons.append(button, manage);
    item.append(buttons);
    previewGame(launch, item, info => {
      const saved = document.createElement('small');
      saved.className = 'last-save';
      saved.textContent = 'Guardado · ' + dateLabel(info.date);
      caption.append(saved);
      if (info.resume) {
        button.textContent = 'Continuar';
        button.setAttribute('aria-label', 'Continuar ' + game.title);
      }
    });
  } else if (game.issue || game.system === 'disc') {
    const detail = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = game.issue ? 'Revisar archivos' : 'Consola pendiente';
    detail.append(summary, game.issue || 'No se pudo identificar la consola con los datos disponibles.');
    caption.append(detail);
  } else {
    const status = document.createElement('span');
    status.className = 'later';
    status.textContent = entry.state === 'read' ? 'Próximamente' : 'Sin acceso';
    item.append(status);
  }
  const heart = document.createElement('button');
  heart.className = 'heart';
  heart.title = 'Favorito';
  heart.setAttribute('aria-label','Favorito · '+game.title);
  function update() {
    heart.setAttribute('aria-pressed',String(favorite(data)));
    heart.textContent = favorite(data) ? '♥' : '♡';
  }
  update();
  heart.onclick = () => {
    like(key,data.keys);
    update();
    if (view === 'favorites') {
      const next = item.nextElementSibling ?? item.previousElementSibling;
      showPage();
      const replacement = [...results.children].find(row => row.dataset.key === next?.dataset.key);
      (replacement?.querySelector('button,summary') ?? get('up')).focus();
    }
  };
  (item.querySelector('.actions') ?? item).append(heart);
  return item;
}

function showPage(preserve = false) {
  const focus = preserve && (returning || document.activeElement.closest('li[data-key]')?.dataset.key);
  if (view === 'home' || view === 'machines') {
    drawFront(focus);
    returning = undefined;
    return;
  }
  const opened = new Set(Array.from(results.querySelectorAll('details[open]'), d => d.closest('li').dataset.key));
  returning = undefined;
  const terms = normalize(search.value).trim().split(/\s+/);
  const matches = items.filter(item => (view !== 'favorites' || favorite(item)) && (!playable.checked || item.available)
    && (!select.value || item.game.system === select.value)
    && terms.every(term => item.lookup.includes(term)));
  if (order.value === 'recent') {
    const ranks = new Map(recent.map((key,i)=>[key,i]));
    matches.sort((a,b)=>(ranks.get(a.key)??Infinity)-(ranks.get(b.key)??Infinity));
  }
  const total = matches.length;
  get('library-name').textContent = view === 'favorites' ? 'Favoritos' : systems[select.value] ?? 'Buscar';
  search.placeholder = select.value ? 'Buscar en '+systems[select.value] : 'Buscar juego…';
  get('machine').replaceChildren(...(select.value ? [machine(select.value)] : []));
  get('machine').hidden = !select.value;
  results.classList.toggle('rows',listMode);
  get('grid').setAttribute('aria-pressed',String(!listMode));
  get('list').setAttribute('aria-pressed',String(listMode));
  const pages = Math.ceil(total / size);
  const selected = focus ? matches.findIndex(item => item.key === focus || item.keys?.includes(focus)) : -1;
  if (selected >= 0) page = Math.floor(selected / size);
  page = Math.min(page, Math.max(0, pages - 1));
  get('pages').hidden = pages < 2;
  get('previous').disabled = !page;
  get('next').disabled = page + 1 >= pages;
  get('page').textContent = (page + 1) + ' de ' + pages;
  const label = total ? total + (total === 1 ? ' juego' : ' juegos')
    : view === 'favorites' && !items.some(favorite) ? 'Pulsa el corazón de un juego para añadirlo aquí.' : items.length ? 'Sin coincidencias. Prueba con otros filtros.'
    : scanning ? '' : 'No se encontraron juegos reconocibles. Revisa tus carpetas.';
  get('summary').textContent = [label, scanning ? 'Buscando juegos…' : ''].filter(Boolean).join(' · ');
  const offset = page * size;
  results.replaceChildren(...matches.slice(offset, offset + size).map(item => gameRow(item)));
  for (const detail of results.querySelectorAll('details')) {
    detail.open = opened.has(detail.closest('li').dataset.key);
  }
  if (selected >= 0) results.children[selected - offset]?.querySelector('button, summary')?.focus();
}

export function renderLibrary(entries) {
  const pass = ++generation;
  scanning = false;
  items = [];
  const found = new Set();
  const names = new Map();
  const bios = [];
  for (const entry of entries.values()) {
    if (entry.state === 'read') {
      for (const item of entry.bios ?? []) bios.push({ ...item, root: entry.handle });
    }
  }
  for (const entry of entries.values()) {
    scanning ||= entry.scanning;
    const name = entry.handle.name;
    const n = (names.get(name) ?? 0) + 1;
    names.set(name, n);
    for (const [id, original] of entry.games) {
      const game = original.system === 'ps1' && !original.issue
        ? { ...original, issue: biosIssue(original.region, bios) } : original;
      found.add(game.system);
      const location = name + (n > 1 ? ' (' + n + ')' : '') + '/' + game.path
        + (game.member ? ' › ' + game.member.name : '');
      const available = entry.state === 'read' && Object.hasOwn(engines, game.system) && !game.issue;
      items.push({ game, original, entry, location, available, key: game.card = cardID(entry.id,game), bios,
        lookup: normalize(game.title + ' ' + systems[game.system] + ' ' + location) });
    }
  }
  items.sort((a, b) => collator.compare(a.game.title, b.game.title) || collator.compare(a.location, b.location));
  const rows = items;
  const cancelled = () => pass !== generation || inGame();
  const comparing = !scanning && compareCopies(rows,readGame,cancelled);
  items = uniqueGames(rows,recent);
  if (comparing) {
    scanning = true;
    comparing.then(()=>{
      if (cancelled()) return;
      scanning = false;
      items = uniqueGames(rows,recent);
      showPage(true);
    });
  }
  const denied = [...entries.values()].some(entry=> !entry.scanning && entry.state !== 'read');
  get('access').hidden = !denied && (scanning || !!items.length);
  get('access-text').textContent = denied ? 'Hay carpetas sin acceso.' : 'No se encontraron juegos. Revisa tus carpetas.';
  const options = Object.keys(systems).filter(key => found.has(key));
  if (options.join() !== choices || !select.options.length) {
    const current = select.value;
    choices = options.join();
    select.replaceChildren(new Option('Todas las consolas', ''), ...options.map(key => new Option(systems[key], key)));
    if (found.has(current)) select.value = current;
  }
  if (!entries.size) {
    search.value = '';
    front.replaceChildren();
    results.replaceChildren();
    history.length = 0;
    view = 'home';
    initialView = true;
    playable.checked = false;
    page = 0;
  }
  sync();
  showPage(true);
}

function filter() { page = 0; showPage(); }
search.oninput = filter;
select.onchange = playable.onchange = order.onchange = filter;
function go(change) {
  page += change;
  showPage();
  get('filters').scrollIntoView({ block: 'start' });
  (results.querySelector('button, summary') || search).focus({ preventScroll: true });
}
get('previous').onclick = () => go(-1);
get('next').onclick = () => go(1);
get('manage').onclick = () => get('settings').click();

function sync() {
  const browsing = view !== 'home' && view !== 'machines';
  get('browse').hidden = !browsing;
  front.hidden = browsing;
  for (const el of document.querySelectorAll('[data-view]')) {
    el.setAttribute('aria-pressed',String(el.dataset.view === (view==='library'?'machines':view)));
  }
}
function drawFront(focus) {
  const oldMachine = document.activeElement.dataset?.system;
  const ids = new Map(items.map(item=>[item.key,item]));
  const played = recent.map(key=>ids.get(key)).filter(item=>item?.available);
  const counts = new Map();
  for (const {game} of items) counts.set(game.system,(counts.get(game.system)??0)+1);
  front.replaceChildren();
  if (!items.length) {
    if (scanning) front.textContent = 'Buscando juegos…';
    return;
  }
  const dashboard = view==='home' && played.length;
  if (initialView && view==='home' && !dashboard && counts.size===1 && !scanning && get('access').hidden && !history.length) {
    view='library';
    select.value=counts.keys().next().value;
    sync();
    showPage();
    if (document.activeElement===document.body) results.querySelector('button,summary')?.focus({preventScroll:true});
    return;
  }
  if (dashboard) {
    const banner = document.createElement('ul');
    banner.append(gameRow(played[0],true));
    front.append(banner);
  }
  const heading = document.createElement('div');
  heading.className = 'library-head';
  const title = document.createElement('h1');
  title.textContent = dashboard && played.length>1 ? 'Jugados recientemente' : 'Mis consolas';
  const all = document.createElement('button');
  const hasStrip = dashboard && played.length>1;
  all.append(icon('search'),hasStrip ? 'Buscar por consola' : 'Ver todos los juegos');
  all.onclick = () => openView(hasStrip?'machines':'search');
  heading.append(title,all);
  front.append(heading);
  if (dashboard && played.length>1) {
    const strip = document.createElement('ul');
    strip.className = 'strip';
    strip.append(...played.slice(1,21).map(item => gameRow(item)));
    front.append(strip);
  } else {
    const group = document.createElement('div');
    group.className = 'machines';
    for (const id of ['ps1','snes','n64','gba','genesis','arcade','nes','gb','gbc','sms','gg','saturn','disc']) {
      if (!counts.has(id)) continue;
      const btn = document.createElement('button');
      btn.className = 'system';
      btn.dataset.system = id;
      const count = counts.get(id);
      const label = document.createElement('strong');
      label.textContent = systems[id];
      const info = document.createElement('small');
      info.textContent = count + (count===1 ? ' juego':' juegos');
      btn.append(label,info,machine(id));
      btn.onclick = () => openView('library',id);
      group.append(btn);
    }
    front.append(group);
  }
  if (get('locations').hidden || document.querySelector('dialog[open]')) return;
  const target = [...front.querySelectorAll('li')].find(i=>i.dataset.key===focus)?.querySelector('.launch')
    ?? [...front.querySelectorAll('.system')].find(i=>i.dataset.system===oldMachine);
  if (target || document.activeElement === document.body) {
    (target ?? front.querySelector('.launch,.system'))?.focus({preventScroll:true});
  }
}
function openView(next,system='',restore) {
  // El acceso directo a la única consola se reserva al arranque. Inicio
  // debe seguir siendo alcanzable al recorrer la barra en ambos sentidos.
  initialView = false;
  if (!restore && next !== view) {
    if (next === 'home') history.length = 0;
    else {
      history.push({view,system:select.value,query:search.value,page,sort:order.value,
        play:playable.checked,scroll:scrollY,button:document.activeElement.dataset?.system});
      if (history.length>32) history.shift();
    }
  }
  view = next;
  select.value = system;
  search.value = restore?.query ?? '';
  playable.checked = restore?.play ?? false;
  page = restore?.page ?? 0;
  order.value = restore?.sort ?? 'title';
  sync();
  showPage();
  const prev = !front.hidden && [...front.querySelectorAll('.system')].find(el=>el.dataset.system===restore?.button);
  const target = prev || (view==='favorites' && !results.children.length ? get('up') :
    view==='search' && !restore && document.body.dataset.pad!=='true' ? search :
    (get('browse').hidden ? front.querySelector('.launch,.system') : results.querySelector('.launch,summary') ?? search));
  target?.focus({preventScroll:true});
  scrollTo(0,restore?.scroll??0);
}
for (const el of document.querySelectorAll('[data-view]')) el.onclick = () => openView(el.dataset.view);
get('up').onclick = () => {
  const back = history.pop();
  const fallback = view==='library' ? 'machines' : 'home';
  openView(back?.view ?? fallback, back?.system,back ?? {});
};
for (const id of ['list','grid']) get(id).onclick = () => {
  listMode = id==='list';
  pref('list',listMode);
  showPage();
};
document.addEventListener('keydown',e=>{
  if (document.querySelector('dialog[open]') || get('locations').hidden) return;
  if (e.code==='Escape' && !document.fullscreenElement) {
    if (search.value && !get('browse').hidden) {
      e.preventDefault();
      search.value='';
      filter();
      search.focus();
    } else get('up').click();
  }
  if (e.code==='Enter' && e.target===search) results.querySelector('.launch,summary')?.focus();
});
get('type-pad').onclick = () => {
  get('word').textContent = search.value;
  get('letters').showModal();
};
for (const letter of [...'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ0123456789','Espacio','Borrar','Listo']) {
  const key = document.createElement('button');
  key.textContent = letter;
  key.onclick = () => {
    if (letter==='Listo') {
      get('letters').close();
      results.querySelector('.launch,summary')?.focus();
      return;
    }
    search.value = letter==='Borrar' ? search.value.slice(0,-1) : search.value+(letter==='Espacio'?' ':letter);
    get('word').textContent = search.value;
    filter();
  };
  get('chars').append(key);
}
