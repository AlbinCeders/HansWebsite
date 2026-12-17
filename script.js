document.getElementById('year').textContent = new Date().getFullYear();

const $ = (selector) => document.querySelector(selector);
const body = document.body;
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const list = $('.columns');
const stage = $('.stage');
const screen_ = $('.screen');
const film = $('.film');
const line = $('.line');
const controls = $('.controls');
const about = $('.about');
const playButton = $('[data-play]');

/* ---------- Projects (read from the list in index.html) ---------- */
const items = [...list.children];
const projects = items.map((item, i) => {
  const button = item.firstElementChild;
  button.dataset.i = i;
  const { file, slug, ratio, note = '' } = button.dataset;
  return {
    button, slug, ratio, note,
    name: button.querySelector('b').textContent,
    role: button.querySelector('span').textContent,
    film: `assets/work/${file}.mp4`,
    loop: `assets/loops/${file}.mp4`,
    still: `assets/stills/${file}.jpg`,
  };
});

/* ---------- Columns: neighbours drift in opposite directions, endlessly.
   Each column scrolls on its own; the others keep drifting. ---------- */
const DRIFT = 11; // pixels per second
let columns = [];
let pointed = null;  // the column under the mouse (or with keyboard focus): it waits
let colCount = 0;

const layout = () => {
  const count = Number(getComputedStyle(document.documentElement).getPropertyValue('--cols'));
  if (count !== colCount) {
    colCount = count;
    const focused = document.activeElement;
    columns = Array.from({ length: count }, (_, c) => {
      const el = document.createElement('li');
      const strip = document.createElement('ul');
      strip.className = 'strip';
      strip.append(...items.filter((_, i) => i % count === c));
      el.append(strip);
      return { el, strip, own: strip.children.length, pos: 0, push: 0, dir: c % 2 ? -1 : 1, height: 1 };
    });
    list.replaceChildren(...columns.map((column) => column.el));
    if (items.some((item) => item.contains(focused))) focused.focus({ preventScroll: true });
  }
  columns.forEach((column) => {
    const { strip, own } = column;
    while (strip.children.length > own) strip.lastChild.remove();
    column.height = strip.offsetHeight || 1;
    // Repeat the column until it always covers the window, whatever the offset.
    const copies = Math.ceil(window.innerHeight / column.height);
    const originals = [...strip.children];
    for (let n = 0; n < copies; n++) {
      originals.forEach((item) => {
        const copy = item.cloneNode(true);
        copy.setAttribute('aria-hidden', 'true');
        copy.firstElementChild.tabIndex = -1;
        strip.append(copy);
      });
    }
  });
};

const mouse = { x: 0, y: 0 };
let lastCheck = 0;
const moveColumns = (dt, now) => {
  columns.forEach((column) => {
    const drift = column === pointed || calm.matches || drag?.column === column ? 0 : DRIFT * column.dir;
    column.pos += (drift + column.push) * dt;
    column.push *= Math.exp(-dt * 6); // push = extra speed from wheel, touch and arrow keys
    if (Math.abs(column.push) < 2) column.push = 0;
    column.pos = ((column.pos % column.height) + column.height) % column.height;
    column.strip.style.transform = `translate3d(0, ${-column.pos}px, 0)`;
  });
  // Scrolling moves a new project in under a mouse that stands still.
  if (pointed?.push && Math.abs(pointed.push) < 500 && now - lastCheck > 80) {
    lastCheck = now;
    const button = document.elementFromPoint(mouse.x, mouse.y)?.closest('button[data-i]');
    if (button) show(Number(button.dataset.i));
  }
};
const columnAt = (event) => columns.find((column) => column.el.contains(event.target)) || null;

list.addEventListener('wheel', (event) => {
  const column = columnAt(event);
  if (!column || event.ctrlKey) return;
  event.preventDefault();
  mouse.x = event.clientX;
  mouse.y = event.clientY;
  column.push += event.deltaY * (event.deltaMode ? 96 : 6); // 6 matches the slowdown above: 1 px of wheel = 1 px
}, { passive: false });

let drag = null;
let dragged = false;
list.addEventListener('pointerdown', (event) => {
  dragged = false;
  if (event.pointerType !== 'mouse') drag = { column: columnAt(event), y: event.clientY, t: event.timeStamp, start: event.clientY };
});
window.addEventListener('pointermove', (event) => {
  if (!drag?.column) return;
  const dy = drag.y - event.clientY;
  if (Math.abs(event.clientY - drag.start) > 8) dragged = true;
  if (!dragged) return;
  drag.column.pos += dy;
  drag.column.push = (dy / Math.max(event.timeStamp - drag.t, 1)) * 1000;
  drag.y = event.clientY;
  drag.t = event.timeStamp;
});
['pointerup', 'pointercancel'].forEach((type) => window.addEventListener(type, () => { drag = null; }));

/* ---------- Pointing at a project: its film appears on the canvas ---------- */
let view = 'work';
let shown = -1;
let current = -1;
let hideTimer;

/* Every project gets its own frame on the canvas. The new one fades in while the old one
   fades out. The speed is --fade in style.css; FADE only has to be at least as long. */
const FADE = 1400;
const canvasBox = $('.show');
let live = null;

const dropFrame = () => {
  if (!live) return;
  const old = live;
  live = null;
  old.el.classList.remove('is-on');
  old.gone = setTimeout(() => { old.video.pause(); old.video.removeAttribute('src'); old.el.remove(); frames.delete(old); }, FADE);
};
const frames = new Set();
const raiseFrame = (i) => {
  if (live?.i === i) return;
  dropFrame();
  // Back on a project that is still fading out: turn it around instead of starting over.
  const again = [...frames].find((frame) => frame.i === i);
  if (again) {
    clearTimeout(again.gone);
    live = again;
    again.el.classList.add('is-on');
    if (!calm.matches) again.video.play().catch(() => {});
    return;
  }
  const p = projects[i];
  const el = document.createElement('div');
  const video = document.createElement('video');
  el.className = 'frame';
  el.style.setProperty('--ratio', p.ratio);
  el.style.backgroundImage = `url("${p.still}")`;
  Object.assign(video, { muted: true, loop: true, playsInline: true, src: p.loop });
  video.setAttribute('aria-hidden', 'true');
  el.append(video);
  screen_.before(el);
  const frame = { i, el, video };
  frames.add(frame);
  live = frame;
  // Start the fade once the film is moving, or on the still image if it is slow to load.
  const start = () => { el.offsetWidth; if (live === frame) el.classList.add('is-on'); };
  if (calm.matches) return start();
  video.addEventListener('playing', () => { el.classList.add('has-video'); start(); }, { once: true });
  setTimeout(start, 400);
  video.play().catch(() => {});
};

const show = (i) => {
  clearTimeout(hideTimer);
  if (view === 'film' || shown === i) return;
  shown = i;
  raiseFrame(i);
  body.classList.add('is-showing');
  list.querySelectorAll('.item').forEach((item) => item.classList.toggle('is-on', Number(item.firstElementChild.dataset.i) === i));
};
const hide = () => {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    shown = -1;
    body.classList.remove('is-showing');
    list.querySelectorAll('.is-on').forEach((item) => item.classList.remove('is-on'));
    if (view !== 'film') dropFrame();
  }, 120);
};
const buttonAt = (event) => event.target.closest('button[data-i]');
list.addEventListener('pointerover', (event) => {
  if (event.pointerType !== 'mouse') return;
  mouse.x = event.clientX;
  mouse.y = event.clientY;
  pointed = columnAt(event);
  const button = buttonAt(event);
  if (button) show(Number(button.dataset.i)); else hide();
});
list.addEventListener('pointermove', (event) => { mouse.x = event.clientX; mouse.y = event.clientY; });
list.addEventListener('pointerleave', () => { pointed = null; hide(); });
list.addEventListener('focusin', (event) => {
  const button = buttonAt(event);
  if (!button?.matches(':focus-visible')) return;
  // Bring a project reached with the keyboard up to the line.
  const column = columns.find((c) => c.strip.contains(button));
  pointed = column;
  column.push = 0;
  column.pos = button.parentElement.offsetTop;
  show(Number(button.dataset.i));
});
list.addEventListener('focusout', () => { pointed = null; hide(); });
list.addEventListener('click', (event) => {
  const button = buttonAt(event);
  if (button && !dragged) go(projects[button.dataset.i].slug);
});

/* ---------- Views: work, about, or an open film. Each has its own address. ---------- */
const go = (name) => {
  const hash = name === 'work' ? '' : `#${name}`;
  if (location.hash !== hash) {
    if (hash) location.hash = name;
    else { try { history.pushState(null, '', location.pathname + location.search); } catch { location.hash = ''; } }
  }
  render(name);
};
const render = (name) => {
  const index = projects.findIndex((p) => p.slug === name);
  const next = index >= 0 ? 'film' : name === 'about' || name === 'info' ? 'about' : 'work';
  if (next === view && index === current) return;
  const cameFrom = current;
  const previous = view;
  view = next;
  current = index;
  body.dataset.view = view;
  list.inert = view === 'film';
  controls.inert = view !== 'film';
  about.inert = view !== 'about';
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const on = a.dataset.nav === (view === 'film' ? 'work' : view);
    on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
  });

  film.pause();
  film.classList.remove('is-ready');
  shown = -1;
  pointed = null;
  columns.forEach((column) => { column.push = 0; });
  body.classList.remove('is-showing');
  list.querySelectorAll('.is-on').forEach((item) => item.classList.remove('is-on'));

  if (view === 'film') {
    const p = projects[index];
    raiseFrame(index);
    screen_.style.setProperty('--ratio', p.ratio);
    $('[data-name]').textContent = p.name;
    $('[data-role]').textContent = p.role;
    document.querySelectorAll('[data-note].controls-note, .controls i').forEach((el) => { el.textContent = p.note; });
    document.title = `${p.name} – HANS`;
    line.setAttribute('role', 'slider');
    line.setAttribute('aria-label', 'Position in the film');
    line.setAttribute('aria-valuemin', '0');
    line.tabIndex = 0;
    film.src = p.film;
    film.play().catch(() => {});
    if (previous !== 'film') playButton.focus({ preventScroll: true });
  } else {
    film.removeAttribute('src');
    film.load();
    dropFrame();
    document.title = 'HANS';
    line.removeAttribute('role');
    line.removeAttribute('aria-label');
    line.removeAttribute('tabindex');
    if (previous === 'film' && view === 'work') projects[cameFrom].button.focus({ preventScroll: true });
  }
  updatePlayer();
};
const fromAddress = () => render(location.hash.slice(1) || 'work');
window.addEventListener('hashchange', fromAddress);
window.addEventListener('popstate', fromAddress);
document.querySelectorAll('[data-nav]').forEach((a) => a.addEventListener('click', (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  go(a.getAttribute('href').slice(1));
}));

/* ---------- Film player: the line is the timeline ---------- */
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const updatePlayer = () => {
  const total = film.duration || 0;
  playButton.textContent = film.paused ? 'Play' : 'Pause';
  $('[data-time]').textContent = `${clock(film.currentTime)} / ${clock(total)}`;
  line.style.setProperty('--played', view === 'film' && total ? film.currentTime / total : 1);
  if (view === 'film') {
    line.setAttribute('aria-valuemax', Math.round(total));
    line.setAttribute('aria-valuenow', Math.round(film.currentTime));
    line.setAttribute('aria-valuetext', `${clock(film.currentTime)} of ${clock(total)}`);
  }
};
const toggle = () => { film.paused ? film.play().catch(() => {}) : film.pause(); };
const seek = (time) => { if (film.duration) film.currentTime = Math.min(Math.max(time, 0), film.duration - .05); };
['play', 'pause', 'timeupdate', 'loadedmetadata'].forEach((type) => film.addEventListener(type, updatePlayer));
film.addEventListener('playing', () => { film.classList.add('is-ready'); live?.video.pause(); });
playButton.addEventListener('click', toggle);
screen_.addEventListener('click', toggle);
$('[data-close]').addEventListener('click', () => go('work'));
$('[data-next]').addEventListener('click', () => go(projects[(current + 1) % projects.length].slug));

let scrubbing = false;
const seekTo = (event) => {
  const box = line.getBoundingClientRect();
  seek(((event.clientX - box.left) / box.width) * film.duration);
};
line.addEventListener('pointerdown', (event) => {
  if (view !== 'film') return;
  scrubbing = true;
  line.setPointerCapture(event.pointerId);
  seekTo(event);
});
line.addEventListener('pointermove', (event) => { if (scrubbing) seekTo(event); });
['pointerup', 'pointercancel'].forEach((type) => line.addEventListener(type, () => { scrubbing = false; }));

document.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const { key } = event;
  if (key === 'Escape' && view !== 'work') return go('work');
  if (view === 'film') {
    if (key === 'ArrowRight') seek(film.currentTime + 2);
    else if (key === 'ArrowLeft') seek(film.currentTime - 2);
    else if (key === ' ' && !event.target.closest('button, a')) { event.preventDefault(); toggle(); }
  } else {
    if (key === 'ArrowDown' && pointed) pointed.push += 600;
    else if (key === 'ArrowUp' && pointed) pointed.push -= 600;
  }
});

/* ---------- Start ---------- */
let last = performance.now();
const frame = (now) => {
  const dt = Math.min((now - last) / 1000, .05);
  last = now;
  if (view !== 'film') moveColumns(dt, now);
  // Smoother than the film's own time events, which come four times a second.
  if (view === 'film' && film.duration) line.style.setProperty('--played', film.currentTime / film.duration);
  requestAnimationFrame(frame);
};
layout();
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(layout, 120);
});
document.fonts?.ready.then(layout);
render(location.hash.slice(1) || 'work');
if (view === 'work') $('[data-nav="work"]').setAttribute('aria-current', 'true');
requestAnimationFrame(() => requestAnimationFrame(() => body.classList.remove('is-intro')));
requestAnimationFrame(frame);
