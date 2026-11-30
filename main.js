// Turns the long page into a window manager: one workspace on screen, project windows, a contact
// scratchpad, a launcher and an overview. Without this file the page is one long scroll with the same content.
'use strict';

const WS = { '~': 'ws1', home: 'ws1', projects: 'ws2', research: 'ws3', history: 'ws4' };
const FILES = { 'about.md': 'about', 'method.txt': 'method', 'skills.txt': 'skills', 'certs.txt': 'certs', 'now.md': 'now' };
const THEMES = ['inkypinky', 'light', 'arc-blueberry', 'event-horizon'];
const COMMANDS = ['help', 'ls', 'cat', 'cd', 'open', 'find', 'overview', 'contact', 'cv', 'theme', 'clear', 'whoami', 'chess', 'sudo'];
const HELP = 'ls [dir]   cat <project|file>   cd <workspace>   find   overview   contact   cv   theme [name]   clear';

const clean = s => (s || '').replace(/^~\//, '').replace(/\/$/, '').replace(/^(projects|research|history)\/(?=.)/, '');

// Pure: one command line in, one action out. ctx = { projects: {name: '#id'}, theme }.
function run(line, ctx) {
  const [cmd, ...rest] = line.trim().split(/\s+/);
  const arg = rest.join(' ');
  switch (cmd) {
    case '': case undefined: return {};
    case 'help': return { out: HELP };
    case 'whoami': return { out: 'Sayed Qutob, AI and full-stack developer from Nablus' };
    case 'clear': return { out: '' };
    case 'contact': return { go: 'contact' };
    case 'overview': return { go: 'overview' };
    case 'find': case 'search': return { find: true };
    case 'cv': return { out: 'downloading sayed-qutob-cv.pdf (the web version is at /cv/)', download: true };
    case 'chess': return { out: 'I play rapid on Chess.com, and built chess-overlay to play while a video runs. Try: cat chess-overlay' };
    case 'sudo':
      if (/^hire( sayed)?$/.test(arg)) return { out: '[sudo] password for recruiter: ********\naccess granted. Opening contact.', go: 'contact' };
      return { out: 'sayed is not in the sudoers file. This incident will be reported. (Try: sudo hire sayed)' };
    case 'ls': {
      const d = clean(arg);
      if (!d || d === '~') return { out: 'projects/  research/  history/  about.md  cv.pdf' };
      if (d === 'projects') return { out: Object.keys(ctx.projects).join('  ') };
      if (d === 'research') return { out: 'mirofish-benchmark.md  method.txt  cluezip.md' };
      if (d === 'history') return { out: 'skills.txt  certs.txt  now.md' };
      return { out: `ls: cannot access '${arg}': No such file or directory` };
    }
    case 'cat': case 'open': {
      if (!arg) return { out: `${cmd}: missing name. Try ls projects.` };
      const f = clean(arg);
      if (FILES[f]) return { go: FILES[f] };
      const href = ctx.projects[f.replace(/\.md$/, '')];
      return href ? { go: href.slice(1) } : { out: `${cmd}: ${arg}: No such file or directory` };
    }
    case 'cd': {
      const w = clean(arg) || '~';
      const id = WS[w] || (/^[1-4]$/.test(w) ? 'ws' + w : w === '0' ? 'overview' : null);
      return id ? { go: id } : { out: `cd: no such workspace: ${arg}. Try 1 to 4.` };
    }
    case 'theme':
      if (!arg) return { out: `themes: ${THEMES.join('  ')}   (now: ${ctx.theme})` };
      return THEMES.includes(arg) ? { theme: arg, out: `theme set to ${arg}` } : { out: `theme: unknown theme ${arg}` };
    default: return { out: `command not found: ${cmd}. Try help.` };
  }
}

// Pure: Tab completion of the last word. Returns the new line, or the choices when there are several.
function complete(line, ctx) {
  const parts = line.split(' ');
  const last = parts.pop();
  const pool = parts.length ? [...Object.keys(ctx.projects), ...Object.keys(FILES), ...Object.keys(WS), ...THEMES] : COMMANDS;
  const hits = [...new Set(pool.filter(w => w.startsWith(last)))];
  if (hits.length === 1) return { line: [...parts, hits[0]].join(' ') + ' ' };
  return { line, choices: hits };
}

// Pure: the launcher's ranking. items: [{label, extra?}]. Best matches first, ties keep their order.
function rank(items, q) {
  q = q.trim().toLowerCase();
  if (!q) return items;
  const score = it => {
    const l = it.label.toLowerCase(), x = (it.extra || '').toLowerCase();
    if (l.startsWith(q)) return 4;
    if (l.split(/[\s/.:,-]+/).some(w => w.startsWith(q))) return 3;
    if (l.includes(q)) return 2;
    if (x.includes(q)) return 1;
    let i = 0;
    for (const c of l) if (c === q[i]) i++;   // letters in order, like a fuzzy finder
    return i === q.length ? 0.5 : 0;
  };
  return items.map((it, i) => [score(it), i, it]).filter(s => s[0] > 0)
    .sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(s => s[2]);
}

if (typeof module === 'object') module.exports = { run, complete, rank };

if (typeof document === 'object') {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const root = document.documentElement;
  root.classList.add('wm');

  // the visitor's theme, kept between visits (storage can be off in private windows)
  const setTheme = t => { root.dataset.theme = t; try { localStorage.setItem('theme', t); } catch {} };
  try { const t = localStorage.getItem('theme'); if (THEMES.includes(t)) root.dataset.theme = t; } catch {}

  const wide = matchMedia('(min-width: 861px)');
  const spaces = $$('.ws'), wins = $$('.win'), rows = $$('.projects a');
  const ws2 = $('#ws2'), out = $('#out'), input = $('#cmd');
  const projects = {};
  rows.forEach(a => { projects[a.querySelector('.nm').textContent.replace(/\/$/, '')] = a.getAttribute('href'); });
  let current = null;
  let win = wide.matches ? 'kokoro' : null;   // the open project window; on phones the list comes first
  let slide = null;

  spaces.forEach(s => { s.tabIndex = -1; });
  $$('.tile').forEach(t => { t.tabIndex = -1; });

  // bar: overview after the workspaces, find before contact
  $('.bar nav ul').append(el('li', { className: 'ov' }, el('a', { href: '#overview' }, el('span', { className: 'k', textContent: '0' }), ' overview')));
  const findBtn = el('button', { type: 'button', className: 'find' }, 'find', el('kbd', { textContent: '/' }));
  $('.status a[href="#contact"]').before(findBtn);
  const tabs = $$('.bar nav a');

  // the scratchpad: contact moves into a modal dialog (Esc, backdrop click and focus return come built in)
  const scratch = el('dialog', { className: 'scratch' });
  scratch.setAttribute('aria-labelledby', 'h-contact');
  scratch.append($('#contact'));
  document.body.append(scratch);
  const openScratch = () => { if (!scratch.open) { closeDialogs(); scratch.showModal(); pop(scratch.firstElementChild); } };

  // a close button on each project window and on the scratchpad
  [...wins, $('#contact')].forEach(t => {
    const b = el('button', { type: 'button', className: 'close', textContent: '×' });
    b.setAttribute('aria-label', 'Close ' + (t.querySelector('h2:not(.cmd), .sr') || t).textContent);
    b.addEventListener('click', () => t.id === 'contact' ? scratch.close() : closeWin());
    t.prepend(b);
  });

  function pop(e) { e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); }

  // Show whatever the id points at: a workspace, a tile in one, a project window, or the overview.
  // user: the visitor asked for it, so focus moves there.
  function show(id, user) {
    if (id === 'contact') { if (!current) show('ws1'); openScratch(); return; }
    if (id === 'overview') {
      root.classList.add('overview');
      spaces.forEach(s => { s.hidden = false; s.tabIndex = 0; s.classList.toggle('here', s === current); });
      tabs.forEach(a => a.hash === '#overview' ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
      if (user) (current || spaces[0]).focus({ preventScroll: true });
      if (!current) current = spaces[0];
      return;
    }
    root.classList.remove('overview');
    const t = (id && document.getElementById(id)) || $('#ws1');
    const ws = t.closest('.ws') || $('#ws1');
    if (t.classList.contains('win')) win = t.id;
    else if (t === ws2 && !wide.matches) win = null;   // phones: going "back" to the list closes the window
    const moved = ws !== current;
    spaces.forEach(s => { s.hidden = s !== ws; s.tabIndex = -1; s.classList.remove('here'); });
    wins.forEach(w => { w.hidden = w.id !== win; });
    ws2.classList.toggle('empty', !win);
    rows.forEach(a => a.hash === '#' + win ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
    tabs.forEach(a => a.hash === '#' + ws.id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    if (slide && moved) {
      ws.classList.add('slide-' + slide);
      ws.addEventListener('animationend', () => ws.classList.remove('slide-l', 'slide-r'), { once: true });
    }
    slide = null;
    if (user && t.classList.contains('win')) pop(t);
    current = ws;
    // a window that scrolls must be reachable with Tab, so keyboard users can scroll it
    $$('main .tile').forEach(e => { if (!e.hidden) e.tabIndex = e.scrollHeight > e.clientHeight + 1 ? 0 : -1; });
    if (user) (t === ws ? ws : t.closest('.tile') || ws).focus({ preventScroll: true });
  }

  function go(id) {
    if (id === 'contact') return openScratch();
    closeDialogs();
    if (location.hash === '#' + id) show(id, true); else location.hash = id;
  }
  function closeWin() { win = null; go('ws2'); }

  addEventListener('hashchange', () => show(location.hash.slice(1), true));
  show(location.hash.slice(1), false);

  // overview: a workspace is a big button
  spaces.forEach(s => {
    s.addEventListener('click', e => { if (root.classList.contains('overview')) { e.preventDefault(); go(s.id); } });
    s.addEventListener('keydown', e => { if (root.classList.contains('overview') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go(s.id); } });
  });

  // the launcher
  const finder = el('dialog', { className: 'launcher' });
  finder.setAttribute('aria-label', 'Find');
  const q = el('input', { id: 'find-q', type: 'text', autocomplete: 'off', spellcheck: false, autofocus: true, placeholder: 'projects, pages, files, themes' });
  const list = el('ul', { id: 'find-list' });
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Results');
  Object.entries({ role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'find-list', 'aria-autocomplete': 'list', 'aria-label': 'Find' })
    .forEach(([k, v]) => q.setAttribute(k, v));
  finder.append(el('div', { className: 'tile' }, el('label', { htmlFor: 'find-q' }, '$', q), list));
  document.body.append(finder);

  const titleOf = id => { const w = document.getElementById(id); return w ? (w.querySelector('h2:not(.cmd)')?.textContent || '') + ' ' + (w.dataset.keywords || '') : ''; };
  const items = [
    ...[['home', 'ws1'], ['projects', 'ws2'], ['research', 'ws3'], ['history', 'ws4'], ['overview', 'overview']]
      .map(([label, id]) => ({ label, kind: 'workspace', act: () => go(id) })),
    { label: 'contact', kind: 'email, LinkedIn', extra: 'email linkedin github hire', act: () => go('contact') },
    { label: 'cv', kind: 'web page', extra: 'resume curriculum', act: () => { location.href = 'cv/'; } },
    { label: 'cv.pdf', kind: 'download', extra: 'resume curriculum', act: () => $('a[download]').click() },
    ...rows.map(a => ({ label: a.querySelector('.nm').textContent.replace(/\/$/, ''), kind: 'project',
      extra: titleOf(a.hash.slice(1)) + ' ' + a.querySelector('.ds').textContent, act: () => go(a.hash.slice(1)) })),
    ...Object.entries(FILES).map(([label, id]) => ({ label, kind: 'file', act: () => go(id) })),
    ...THEMES.map(t => ({ label: 'theme: ' + t, kind: 'theme', extra: 'colours dark light', act: () => setTheme(t) })),
  ];
  let shown = [], sel = 0;
  const draw = () => {
    shown = rank(items, q.value);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    list.replaceChildren(...(shown.length ? shown.map((it, i) => {
      const li = el('li', { id: 'find-' + i }, el('span', { className: 'nm', textContent: it.label }), el('span', { className: 'ds', textContent: it.kind }));
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === sel));
      li.addEventListener('click', () => choose(i));
      return li;
    }) : [el('li', { className: 'none', textContent: `nothing matches "${q.value}"` })]));
    shown.length ? q.setAttribute('aria-activedescendant', 'find-' + sel) : q.removeAttribute('aria-activedescendant');
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  };
  const choose = i => { const it = shown[i]; if (!it) return; finder.close(); it.act(); };
  const openFinder = () => { closeDialogs(); q.value = ''; sel = 0; draw(); finder.showModal(); pop(finder.firstElementChild); };
  function closeDialogs() { if (finder.open) finder.close(); if (scratch.open) scratch.close(); }
  q.addEventListener('input', () => { sel = 0; draw(); });
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % Math.max(1, shown.length); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(sel); }
  });
  finder.addEventListener('click', e => { if (e.target === finder) finder.close(); });
  scratch.addEventListener('click', e => { if (e.target === scratch) scratch.close(); });
  findBtn.addEventListener('click', openFinder);

  document.addEventListener('click', e => {
    const a = e.target.closest('a[href="#contact"]');
    if (a) { e.preventDefault(); openScratch(); }
  });

  document.addEventListener('keydown', e => {
    if (finder.open || scratch.open || e.altKey || e.metaKey) return;
    if ((e.ctrlKey && e.key === 'k') || (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) { e.preventDefault(); return openFinder(); }
    if (e.ctrlKey) return;
    if (e.key === 'Escape' && root.classList.contains('overview')) return go(current.id);
    if (e.key === 'Escape' && win && current === ws2) return closeWin();
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (/^[0-4]$/.test(e.key)) go(e.key === '0' ? 'overview' : 'ws' + e.key);   // like Super+1-4 on the desktop
  });

  // phones: swipe sideways to the next or previous workspace, the way the touchpad gesture does
  let sx = null, sy = 0, dragging = false, swallow = false;
  const main = $('main');
  main.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !root.classList.contains('overview')) { sx = e.clientX; sy = e.clientY; dragging = false; } });
  main.addEventListener('pointermove', e => {
    if (sx === null) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (!dragging && Math.abs(dx) > 12 && Math.abs(dx) > 1.5 * Math.abs(dy)) dragging = true;
    if (dragging) current.style.transform = `translateX(${dx}px)`;
  });
  const endSwipe = e => {
    if (sx === null) return;
    const dx = e.clientX - sx;
    current.style.transform = '';
    if (dragging) {
      swallow = true;
      const n = +current.id.slice(2) + (dx < 0 ? 1 : -1);
      if (Math.abs(dx) > innerWidth / 5 && n >= 1 && n <= 4 && e.type === 'pointerup') { slide = dx < 0 ? 'r' : 'l'; go('ws' + n); }
    }
    sx = null;
  };
  main.addEventListener('pointerup', endSwipe);
  main.addEventListener('pointercancel', endSwipe);
  main.addEventListener('click', e => { if (swallow) { e.preventDefault(); e.stopPropagation(); swallow = false; } }, true);

  // the prompt
  const history = [];
  let back = 0;
  const exec = line => {
    const r = run(line, { projects, theme: root.dataset.theme });
    if (r.out !== undefined) out.textContent = r.out;
    if (r.theme) setTheme(r.theme);
    if (r.download) $('a[download]').click();
    if (r.find) openFinder();
    if (r.go) go(r.go);
  };
  $('#prompt').addEventListener('submit', e => {
    e.preventDefault();
    if (input.value.trim()) history.push(input.value);
    back = 0;
    exec(input.value);
    input.value = '';
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Tab' && input.value) {
      e.preventDefault();
      const c = complete(input.value, { projects });
      input.value = c.line;
      if (c.choices && c.choices.length) out.textContent = c.choices.join('  ');
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      back = Math.max(0, Math.min(history.length, back + (e.key === 'ArrowUp' ? 1 : -1)));
      input.value = back ? history[history.length - back] : '';
    }
  });
  $$('.chips button').forEach(b => b.addEventListener('click', () => exec(b.textContent)));

  const clock = $('#clock');
  const tick = () => { clock.textContent = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Hebron', hour: '2-digit', minute: '2-digit' }); };
  tick();
  setInterval(tick, 30000);
}
