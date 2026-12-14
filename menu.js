// La navegación se limita al diálogo superior. Los controles del reproductor
// quedan fuera de la lista mientras el usuario está en pausa.
export function surface() {
  for (const id of ['letters', 'instructions', 'controls', 'progress', 'session']) {
    const dialog = document.getElementById(id);
    if (dialog.open) return id === 'session' ? document.getElementById('overlay') : dialog;
  }
  return document.body;
}

function visible(element) {
  return element && !element.disabled && !element.closest('[hidden], [inert]') && element.getClientRects().length;
}

export function changeSection(step) {
  if (surface() !== document.body) return;
  const tabs = [...document.querySelectorAll('#primary button[data-view]')].filter(visible);
  const current = tabs.findIndex(tab => tab.getAttribute('aria-pressed') === 'true');
  if (current < 0 || tabs.length < 2) return;
  tabs[(current + step + tabs.length) % tabs.length].click();
}

export function navigate(action) {
  const root = surface();
  const active = document.activeElement;
  const controls = [...root.querySelectorAll('button, input:not([type=file]), select, summary')].filter(visible);
  if (!controls.length) return;
  const current = controls.indexOf(active);
  const initial = controls.find(el => el.matches('.launch, #pick, #resume, .system')) || controls[0];
  if (action === 'back') {
    if (root === document.body) {
      if (!document.getElementById('locations').hidden) document.getElementById('up').click();
      else initial.focus();
    }
    else if (root.id === 'overlay') {
      const resume = document.getElementById('resume');
      (visible(resume) ? resume : document.getElementById('back')).click();
    } else if (root.id === 'progress') document.getElementById('progress-close').click();
    else root.close();
    return;
  }
  if (current < 0) {
    initial.focus();
    if (action === 'ok' && initial.matches('.launch, #resume')) initial.click();
    return;
  }
  if (action === 'ok') {
    if (active.matches('select')) navigate('ArrowRight');
    else if (active.id === 'search') document.getElementById('type-pad').click();
    else active.click();
    return;
  }
  const horizontal = action === 'ArrowLeft' || action === 'ArrowRight';
  const step = action === 'ArrowUp' || action === 'ArrowLeft' ? -1 : 1;
  if (horizontal && active.matches('select')) {
    const n = active.options.length;
    if (n) {
      active.selectedIndex = (active.selectedIndex + step + n) % n;
      active.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return;
  }
  if (horizontal && active.type === 'range') {
    active.stepUp(step);
    active.dispatchEvent(new Event('input'));
    return;
  }
  if (active.matches('[data-tab]')) {
    if (action==='ArrowRight' && getComputedStyle(active.parentElement).display!=='flex') {
      const first = controls.find(el=>el.closest('#panes'));
      if (first) return first.focus();
    }
  }
  if (!horizontal && active.closest('.hero')) {
    const next = step>0 ? root.querySelector('#front .library-head button') : root.querySelector('[data-view="home"]');
    if (next) return next.focus();
  }
  if (!horizontal && active.closest('#primary') && step>0) {
    const next = controls.find(el=>el.matches('.launch,.system,#search'));
    if (next) return next.focus();
  }
  if (!horizontal && step>0 && active.closest('#filters')) {
    const next = controls.find(el=>el.closest('#games'));
    if (next) return next.focus();
  }
  const grid = active.closest('#games:not(.rows), .strip, .machines, #chars');
  if (grid) {
    const cells = [...grid.children].map(child=>child.matches('button')?child:child.querySelector('button,summary'));
    const i = cells.indexOf(active);
    if (i>=0) {
      const width = grid.matches('.strip') ? cells.length :
        getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const target = i + step * (horizontal ? 1 : width);
      if (cells[target]) return cells[target].focus();
      if (!horizontal && step<0) {
        const before = controls[controls.indexOf(cells[0])-1];
        if (before) return before.focus();
      }
      if (!horizontal && step>0 && i+width>=cells.length && i<cells.length-1) {
        return (controls[controls.indexOf(controls.filter(el=>grid.contains(el)).at(-1))+1] ?? initial).focus();
      }
    }
  }
  const row = active.closest('#games li, #bindings tr');
  if (row) {
    const cells = controls.filter(el => row.contains(el));
    if (horizontal && cells.length > 1) {
      cells[(cells.indexOf(active) + step + cells.length) % cells.length].focus();
      return;
    }
    const adjacent = step < 0 ? row.previousElementSibling : row.nextElementSibling;
    if (adjacent && !horizontal) {
      const next = controls.filter(el => adjacent.contains(el));
      if (next.length) {
        (next[cells.indexOf(active)] || next[0]).focus();
        return;
      }
    }
    const edge = step < 0 ? cells[0] : cells.at(-1);
    controls[(controls.indexOf(edge) + step + controls.length) % controls.length].focus();
    return;
  }
  controls[(current + step + controls.length) % controls.length].focus();
}
