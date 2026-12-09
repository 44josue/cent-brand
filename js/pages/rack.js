// THE RACK — lives on the home page, right under the hero. Three connected views:
//   rack    → horizontal clothing rack, active piece faces forward
//   inspect → isolated garment, FRONT/BACK flip, hanging colour tags
//   detail  → 50/50 split product view wired to the real cart
// The view + active piece live in the URL (?item=<slug>&view=inspect|detail),
// so links are shareable and the browser Back button steps out one level.

import { formatRWF, getParam, toast, renderMarkdown, debounce } from '../lib/utils.js';
import { pageUrl } from '../lib/paths.js';
import { toRackItem, isInStock, PLACEHOLDER_IMG } from '../lib/rack-adapter.js';
import { cutout, cutoutSync, profileCutout } from '../lib/garment-cutout.js';

const MAX_ITEMS = 10;
const MARQUEE = ['CENT', 'New drops', 'Made in Rwanda', 'Worn everywhere', 'Kigali', 'Every cent matters'];
const TAG_DROPS = [54, 84, 68, 96, 60];
// Like the reference rack: un-selected pieces hang turned a full 90° (shoulder
// toward the viewer), all the same way, with air between them. Front = 0°.
// The side face is a real 3D plane perpendicular to the front, so turning a
// piece forward is a genuine rotation, not a swap.
const SIDE_ANGLE = 90;
const FALLBACK_ANGLE = 75;  // when no profile could be made (un-keyable photo)
const TURN_PERSPECTIVE = 1600;
const SIDE_SCALE = 0.80;       // side pieces hang a little smaller than the centre one
const SIDE_PHOTO_MIN_H = 0.95; // × garment box — keep in sync with .has-side-photo in rack.css
const RAIL_FILL = 0.85;        // share of the stage width the pieces may use when browsing
const MIN_RACK_SCALE = 0.42;   // never shrink pieces below 42% (very long rails scroll instead)
// Spacing uses each piece's real visible width (measured from its cut-out),
// so pieces sit shoulder to shoulder like the reference rail.
const SIDE_GAP = 0.015;      // × garment width between neighbouring side pieces
const CENTRE_GAP = 0.03;     // × garment width either side of the selected piece
const DEFAULT_SIDE_W = 0.26; // until a piece's profile has loaded
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const $ = id => document.getElementById(id);
const stage = $('rack-stage');
const track = $('rack-track');
const tagsEl = $('rack-tags');
const detailEl = $('rack-detail');

const state = { items: [], active: 0, view: 'loading', face: 'front', colorIdx: 0 };
const detail = { colorIdx: 0, size: null, qty: 1, face: 'front' };
let itemEls = [];
let api, cart;
let navDepth = 0;          // how many history entries this page pushed
let suppressClick = false; // set after a swipe so it doesn't also count as a tap

const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const activeItem = () => state.items[state.active];
const isBrowsing = () => state.active < 0;
const activeColor = () => activeItem().colors[state.colorIdx];

renderMarquee();

Promise.all([import('../lib/api.js'), import('../lib/cart.js')])
  .then(([a, c]) => {
    api = a;
    cart = c;
    cart.updateCartBadges();
    return load();
  })
  .catch(err => {
    console.error('rack:', err);
    showMessage('Could not load the rack', 'Check your connection and try again.', true);
  });

// ── LOAD ─────────────────────────────────────────────────────────────────────

const RACK_CACHE_KEY = 'cent_rack_v2';
const RACK_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

function getRackCache() {
  try {
    const s = localStorage.getItem(RACK_CACHE_KEY);
    if (!s) return null;
    const { ts, data } = JSON.parse(s);
    return Date.now() - ts < RACK_CACHE_TTL ? data : null;
  } catch { return null; }
}

function setRackCache(data) {
  try { localStorage.setItem(RACK_CACHE_KEY, JSON.stringify({ ts: Date.now(), data })); }
  catch {}
}

async function load() {
  const cached = getRackCache();

  if (cached) {
    // Render immediately from cache; refresh in background without blocking.
    renderRack(cached);
    api.getProducts({ channel: 'rack', sort: 'featured', limit: MAX_ITEMS })
      .then(fresh => setRackCache(fresh))
      .catch(() => {});
    return;
  }

  const products = await api.getProducts({ channel: 'rack', sort: 'featured', limit: MAX_ITEMS });
  setRackCache(products);
  renderRack(products);
}

function renderRack(products) {
  state.items = products.map(toRackItem);
  if (!state.items.length) {
    showMessage('The rack is empty', 'New pieces are on their way — check back soon.', false);
    return;
  }

  // Opens with every piece turned to the side; one only faces front once picked
  // (or when a shared link names it).
  state.active = state.items.findIndex(i => i.slug === getParam('item'));

  buildRack();
  bindEvents();

  const v = state.active >= 0 ? getParam('view') : null;
  applyView(v === 'inspect' || v === 'detail' ? v : 'rack');
  history.replaceState({ rack: true }, '', urlFor(state.view));
  // A shared link to a piece (…/?item=bow#rack) lands on the rack, not the hero.
  if (state.active >= 0) stage.scrollIntoView({ block: 'start' });
}

/** True when the rack fills at least half the screen — only then do the
 *  arrow keys browse it, so they still scroll the rest of the home page. */
function rackInView() {
  const r = stage.getBoundingClientRect();
  const visible = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
  return visible > window.innerHeight * 0.5 || stage.contains(document.activeElement);
}

function showMessage(title, body, retry) {
  stage.dataset.view = 'empty';
  track.innerHTML = `
    <div class="rack-message">
      <h2>${esc(title)}</h2>
      <p>${esc(body)}</p>
      ${retry
        ? '<button class="btn btn-secondary" type="button" onclick="location.reload()">Retry</button>'
        : `<a class="btn btn-secondary" href="${pageUrl('products/')}">Browse all products</a>`}
    </div>`;
}

// ── RACK ─────────────────────────────────────────────────────────────────────

// Metal hook (loops over the rod; loop centre = rod centre) + contoured wooden
// shoulder bar that sits *behind* the garment, so only its crown shows inside
// the neckline — the shirt hangs from its shoulders, not from a wire.
const HOOK_HTML = `
  <svg class="rack-hook" viewBox="0 0 28 36" aria-hidden="true">
    <path d="M7 13 V10 A7 7 0 0 1 21 10 C21 16 14 17 14 23 V36"/>
  </svg>`;
const BAR_HTML = `
  <svg class="rack-bar" viewBox="0 0 180 34" preserveAspectRatio="none" aria-hidden="true">
    <path class="rack-bar-wood" d="M6 27 Q90 -1 174 27 Q178 31 172 33 Q90 9 8 33 Q2 31 6 27 Z"/>
    <path class="rack-bar-shine" d="M14 26 Q90 3 166 26" />
    <rect class="rack-bar-ferrule" x="85" y="4" width="10" height="9" rx="2"/>
  </svg>`;

function buildRack() {
  stage.classList.toggle('is-single', state.items.length < 2);
  track.innerHTML = state.items.map((it, i) => `
    <div class="rack-item" data-idx="${i}" role="button" tabindex="-1" aria-label="${esc(it.name)}">
      <div class="rack-swing">
        ${HOOK_HTML}
        <div class="rack-turn">
          ${BAR_HTML}
          <div class="rack-flip">
            <div class="rack-face rack-face--front" data-alt="${esc(it.name)} — front"></div>
            <div class="rack-face rack-face--back" data-alt="${esc(it.name)} — back"></div>
          </div>
          <div class="rack-face rack-face--side" data-alt="${esc(it.name)} — side"><span class="rack-side-neck" aria-hidden="true"></span></div>
        </div>
      </div>
    </div>`).join('');
  itemEls = [...track.querySelectorAll('.rack-item')];

  // Fill faces (each fades in once its cut-out is ready), centre piece first.
  const focus = state.active >= 0 ? state.active : (state.items.length - 1) / 2;
  const order = itemEls.map((_, i) => i).sort((a, b) => Math.abs(a - focus) - Math.abs(b - focus));
  for (const i of order) {
    const el = itemEls[i];
    const it = state.items[i];
    const c = it.colors[0];
    setFaceImage(el.querySelector('.rack-face--front'), c.frontImg, false);
    setFaceImage(el.querySelector('.rack-face--back'), c.backImg || c.frontImg, false);
    // Admin-uploaded Side photo if there is one, otherwise a profile built
    // from the front cut-out — so every product gets the 90° look.
    const sideKey = c.sideImg || `profile:${c.frontImg}`;
    el.classList.toggle('has-side-photo', !!c.sideImg);
    const resolve = c.sideImg ? cutout : () => profileCutout(c.frontImg);
    setFaceImage(el.querySelector('.rack-face--side'), sideKey, false, resolve).then(m => {
      if (!m) return;
      if (!m.keyed) el.classList.add('no-profile');
      else {
        el.dataset.sideAspect = String(m.aspect);
        el.dataset.sideNeck = String(m.neck ?? 0.5);
      }
      layout();
    });
  }
  // Warm the cache for every other colourway so tag clicks wipe instantly.
  state.items.forEach(it => it.colors.forEach(c => { cutout(c.frontImg); if (c.backImg) cutout(c.backImg); }));
}

/** Positions every garment relative to the active one. */
function layout() {
  const n = state.items.length;
  if (!n || !itemEls.length) return;
  const gw = itemEls[0].offsetWidth || 260;
  const stageW = stage.clientWidth;
  const isolated = state.view !== 'rack';
  // On narrow screens the isolated garment shifts left to make room for its tags.
  const narrow = stageW < 768;
  const activeX = isolated && narrow ? -gw * 0.24 : 0;
  const activeScale = isolated ? 1.04 : 1;

  const browsing = isBrowsing();

  // Pack pieces along the rail by their real visible widths.
  const widths = itemEls.map(pieceWidths);
  if (fitRail(widths, gw)) { requestAnimationFrame(layout); return; }
  const sideW = i => widths[i].sideW * SIDE_SCALE;
  const sideL = i => widths[i].sideL * SIDE_SCALE;
  const sideR = i => widths[i].sideR * SIDE_SCALE;
  const xs = new Array(n);
  if (browsing) {
    const total = widths.reduce((sum, _, i) => sum + sideW(i), 0) + SIDE_GAP * (n - 1);
    let cur = -total / 2;
    for (let i = 0; i < n; i++) { xs[i] = cur + sideL(i); cur += sideW(i) + SIDE_GAP; }
  } else {
    const k = state.active;
    const centreGap = isolated ? 0.4 : CENTRE_GAP;
    xs[k] = activeX / gw;
    let cur = xs[k] + (widths[k].frontW * activeScale) / 2 + centreGap;
    for (let i = k + 1; i < n; i++) { xs[i] = cur + sideL(i); cur += sideW(i) + SIDE_GAP; }
    cur = xs[k] - (widths[k].frontW * activeScale) / 2 - centreGap;
    for (let i = k - 1; i >= 0; i--) { xs[i] = cur - sideR(i); cur -= sideW(i) + SIDE_GAP; }
  }

  itemEls.forEach((el, i) => {
    const d = browsing ? NaN : i - state.active;
    const isActive = d === 0;
    const a = browsing ? Math.abs(i - (n - 1) / 2) : Math.abs(d);
    const x = xs[i] * gw;
    let ry, sc;

    if (isActive) {
      ry = 0;
      sc = activeScale;
    } else {
      // Same direction on both sides of the rail.
      ry = el.classList.contains('no-profile') ? FALLBACK_ANGLE : SIDE_ANGLE;
      sc = SIDE_SCALE;
    }

    // The item only moves along the rail and scales about the hook's loop
    // centre, so every hook stays on the rod at the same Y. The hook itself
    // never turns (it keeps facing you, like the reference); everything below
    // it lives in .rack-turn and rotates in 3D.
    el.style.transform = `translateX(${x.toFixed(1)}px) scale(${sc})`;
    const turn = el.querySelector('.rack-turn');
    if (turn) turn.style.transform = `perspective(${TURN_PERSPECTIVE}px) rotateY(${ry}deg)`;
    el.style.zIndex = String(isActive ? 200 : 100 - Math.round(a * 2));
    el.classList.toggle('is-active', isActive);
    el.classList.toggle('is-dimmed', isolated && !isActive);
    el.classList.toggle('is-side', !isActive);
    el.style.setProperty('--idle-delay', `${(-i * 1.37).toFixed(2)}s`);
    el.tabIndex = isActive || (browsing && i === 0) ? 0 : -1;
    el.setAttribute('aria-current', isActive ? 'true' : 'false');
  });

  // Colour tags hang just past the active garment's sleeve (the cut-out fills
  // the garment box's width, so the sleeve edge is gw/2 from centre).
  const tagsW = tagsEl.offsetWidth || 110;
  const sleeveEdge = stageW / 2 + activeX + (gw / 2) * activeScale;
  tagsEl.style.left = `${Math.max(8, Math.min(sleeveEdge + 16, stageW - tagsW - 10)).toFixed(1)}px`;

  $('rack-counter').textContent = browsing ? `${pad(n)} pieces` : `${pad(state.active + 1)} / ${pad(n)}`;
}

function swing(el) {
  const s = el?.querySelector('.rack-swing');
  if (!s) return;
  s.classList.remove('is-swinging');
  void s.offsetWidth; // restart the animation
  s.classList.add('is-swinging');
  // Clear it afterwards so the piece can pick up the idle sway once it moves aside.
  // (Child animations bubble here too, so match by name rather than using `once`.)
  const done = e => {
    if (e.target !== s || e.animationName !== 'rack-swing') return;
    s.classList.remove('is-swinging');
    s.removeEventListener('animationend', done);
  };
  s.addEventListener('animationend', done);
}

function setActive(i, { updateUrl = true } = {}) {
  const n = state.items.length;
  i = ((i % n) + n) % n;
  if (i === state.active) return;

  if (state.active >= 0) resetGarment(state.active);
  state.active = i;
  state.face = 'front';
  state.colorIdx = 0;

  if (state.view !== 'rack') renderTags(); // before layout(), which measures the tags
  layout();
  updateCaption(true);
  swing(itemEls[i]);
  if (updateUrl) history.replaceState(history.state, '', urlFor(state.view));
}

/** Prev/next. From the all-turned state, the first step picks the middle piece. */
function step(dir) {
  if (isBrowsing()) setActive(Math.floor((state.items.length - 1) / 2));
  else setActive(state.active + dir);
}

/** Back to the all-turned state: the selected piece swings back into line. */
function deselect({ updateUrl = true } = {}) {
  if (isBrowsing()) return;
  resetGarment(state.active);
  state.active = -1;
  state.face = 'front';
  state.colorIdx = 0;
  layout();
  updateCaption(true);
  if (updateUrl) history.replaceState(history.state, '', urlFor('rack'));
}

/** The garment leaving centre turns back to its profile, front side, first colourway. */
function resetGarment(idx) {
  const el = itemEls[idx];
  if (!el) return;
  el.querySelector('.rack-flip').classList.remove('is-flipped');
  if (state.colorIdx !== 0) {
    const c = state.items[idx].colors[0];
    setFaceImage(el.querySelector('.rack-face--front'), c.frontImg, false);
    setFaceImage(el.querySelector('.rack-face--back'), c.backImg || c.frontImg, false);
  }
}

// ── IMAGE SWAP / COLOUR WIPE ─────────────────────────────────────────────────

// --aspect / --shoulder let CSS size each cut-out and lift it so its shoulder
// line rests on the hanger bar's tips (see .rack-item .rack-layer in rack.css).
const fitVars = m => (m.keyed && m.aspect
  ? `--aspect:${m.aspect.toFixed(4)};--shoulder:${(m.shoulder || 0).toFixed(4)};--neck:${(m.neck ?? 0.5).toFixed(4)}` : '');

function layerHtml(src, alt, m) {
  return `<div class="rack-layer${m.keyed ? '' : ' is-raw'}" style="${fitVars(m)}"><img src="${esc(src)}" alt="${esc(alt)}" draggable="false" decoding="async"></div>`;
}

/** The hanger bar is sized from the front garment's measured shape. */
function syncItemBody(face, m) {
  const item = face.closest('.rack-item');
  if (!item || !face.classList.contains('rack-face--front')) return;
  item.classList.toggle('is-raw-item', !m.keyed);
  if (m.keyed && m.aspect) {
    item.style.setProperty('--item-aspect', m.aspect.toFixed(4));
    item.style.setProperty('--item-shoulder', (m.shoulder || 0).toFixed(4));
    item.dataset.aspect = String(m.aspect);
    item.dataset.shoulder = String(m.shoulder || 0);
    layout();
  }
}

/** Visible widths (× garment width) of a piece facing front / turned 90°. */
function pieceWidths(el) {
  const a = parseFloat(el.dataset.aspect) || 1.25;
  const sh = parseFloat(el.dataset.shoulder) || 0.06;
  const frontW = Math.min(1, a);                 // garment box is gw × gw
  const frontH = el.classList.contains('has-side-photo') ? Math.max(frontW / a, SIDE_PHOTO_MIN_H) : frontW / a;
  const sa = parseFloat(el.dataset.sideAspect);
  const sideW = el.classList.contains('no-profile') ? 0.32 : (sa ? frontH * (1 - sh) * sa : DEFAULT_SIDE_W);
  // The hook (piece centre) sits over the collar, so a side piece reaches
  // `neck` of its width to the left and the rest to the right.
  const neck = parseFloat(el.dataset.sideNeck) || 0.5;
  return { frontW, sideW, sideL: sideW * neck, sideR: sideW * (1 - neck) };
}

/**
 * Shrinks the whole rack (via --rack-scale) when the pieces wouldn't fit on
 * the rail at full size — a long rail of many products stays in view, a
 * short one keeps its full size. Returns true if the scale changed.
 */
function fitRail(widths, gw) {
  const current = parseFloat(stage.style.getPropertyValue('--rack-scale')) || 1;
  const baseGw = gw / current;
  const railPx = stage.clientWidth * RAIL_FILL;
  const total = widths.reduce((sum, w) => sum + w.sideW * SIDE_SCALE, 0) + SIDE_GAP * (widths.length - 1);
  const want = Math.max(MIN_RACK_SCALE, Math.min(1, railPx / (total * baseGw)));
  if (Math.abs(want - current) < 0.01) return false;
  stage.style.setProperty('--rack-scale', want.toFixed(3));
  return true;
}

/**
 * Shows a garment photo in a face as a transparent cut-out. Animated swaps stack
 * the new silhouette on top and reveal it collar → hem with
 * clip-path: inset(0 0 100% 0) → inset(0). The clip lives on .rack-layer, which
 * holds only the garment — the hanger and the stage are never touched.
 */
async function setFaceImage(face, url, animate, resolve = cutout) {
  if (!face || !url) return null;
  if (face.dataset.want === url) return null;
  face.dataset.want = url;

  const m = await resolve(url);
  const { url: src, keyed } = m;
  if (face.dataset.want !== url) return null; // a newer swap superseded this one

  const alt = face.dataset.alt || '';
  const holder = document.createElement('div');
  holder.innerHTML = layerHtml(src, alt, m);
  const layer = holder.firstElementChild;
  const img = layer.querySelector('img');

  // Only remove layers *beneath* this one, so overlapping rapid swaps don't
  // delete a newer layer that is still animating in.
  const dropOlder = () => {
    let p = layer.previousElementSibling;
    while (p) {
      const prev = p.previousElementSibling;
      if (p.classList.contains('rack-layer')) p.remove();
      p = prev;
    }
  };

  const hasPrevious = !!face.querySelector('.rack-layer');
  if (!animate || !hasPrevious || reduceMotion.matches) {
    if (!hasPrevious && !reduceMotion.matches) layer.classList.add('is-arriving');
    face.appendChild(layer);
    dropOlder();
    syncItemBody(face, m);
    return m;
  }

  layer.style.clipPath = 'inset(0 0 100% 0)';
  face.appendChild(layer);
  try { await img.decode(); } catch { /* reveal anyway */ }
  if (!layer.isConnected) return m;

  const timing = { duration: 780, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'forwards' };
  const wipe = layer.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)' }], timing);
  // The previous garment is wiped away along the same line, so the two never
  // overlap — garments differ in shape, and the old one must not show around
  // the edges of the new one.
  for (let p = layer.previousElementSibling; p; p = p.previousElementSibling) {
    if (p.classList.contains('rack-layer')) {
      p.animate([{ clipPath: 'inset(0% 0 0 0)' }, { clipPath: 'inset(100% 0 0 0)' }], timing);
    }
  }

  // Leading-edge sheen, masked to the garment's own silhouette so it never
  // draws across the background. Only possible for keyed (same-origin) cut-outs.
  let sheen = null;
  if (keyed) {
    sheen = document.createElement('span');
    sheen.className = 'rack-wipe-sheen';
    sheen.setAttribute('style', fitVars(m));
    sheen.style.setProperty('--sil', `url("${src}")`);
    face.appendChild(sheen);
    sheen.animate([{ backgroundPosition: '50% 75%' }, { backgroundPosition: '50% 25%' }], timing);
  }

  try { await wipe.finished; } catch { /* cancelled */ }
  layer.style.clipPath = '';
  wipe.cancel();
  sheen?.remove();
  dropOlder();
  syncItemBody(face, m);
  return m;
}

// ── INSPECT: FLIP + COLOUR TAGS ──────────────────────────────────────────────

function setFace(face) {
  const c = activeColor();
  if (face === 'back' && !c.backImg) return;
  state.face = face;
  itemEls[state.active].querySelector('.rack-flip').classList.toggle('is-flipped', face === 'back');
  updateCaption(false);
}

function setColor(idx) {
  const it = activeItem();
  if (idx === state.colorIdx || !it.colors[idx]) return;
  state.colorIdx = idx;
  const c = it.colors[idx];
  const el = itemEls[state.active];
  if (state.face === 'back' && !c.backImg) setFace('front');
  setFaceImage(el.querySelector('.rack-face--front'), c.frontImg, true);
  setFaceImage(el.querySelector('.rack-face--back'), c.backImg || c.frontImg, true);
  syncTags();
  updateCaption(false);
}

function renderTags() {
  const it = activeItem();
  const colors = it.colors.filter(c => c.name);
  tagsEl.style.setProperty('--tag-count', String(Math.max(colors.length, 1)));
  tagsEl.innerHTML = it.colors.map((c, i) => {
    if (!c.name) return '';
    const vars = [
      `--i:${i}`,
      `--drop:${TAG_DROPS[i % TAG_DROPS.length]}px`,
      c.css ? `--tag-bg:${c.css}` : '',
      c.ink ? `--tag-ink:${c.ink}` : '',
    ].filter(Boolean).join(';');
    return `
      <button type="button" class="rack-tag" data-color="${i}" style="${vars}"
        aria-label="${esc(c.name)}${c.inStock ? '' : ' (sold out)'}">
        <span class="rack-tag-string"></span>
        <span class="rack-tag-card">
          <span class="rack-tag-hole"></span>
          <span class="rack-tag-text">${esc(c.name)}</span>
        </span>
      </button>`;
  }).join('');
  syncTags();
}

function syncTags() {
  const it = activeItem();
  tagsEl.querySelectorAll('.rack-tag').forEach(t => {
    const i = Number(t.dataset.color);
    const on = i === state.colorIdx;
    t.classList.toggle('is-on', on);
    t.classList.toggle('is-oos', !it.colors[i].inStock);
    t.setAttribute('aria-pressed', String(on));
  });
}

function updateCaption(animateName) {
  const name = $('rack-name');
  const bump = () => {
    if (!animateName || reduceMotion.matches) return;
    name.classList.remove('is-changing');
    void name.offsetWidth;
    name.classList.add('is-changing');
  };

  stage.classList.toggle('is-browsing', isBrowsing());
  if (isBrowsing()) {
    name.textContent = 'The Rack';
    $('rack-sub').textContent = `${state.items.length} pieces · tap one to bring it forward`;
    $('rack-live').textContent = 'The Rack. Choose a piece.';
    bump();
    return;
  }

  const it = activeItem();
  const c = activeColor();
  name.textContent = it.name;
  bump();

  const price = c.minPrice ?? it.minPrice;
  const namedCount = it.colors.filter(x => x.name).length;
  const bits = [];
  if (state.view !== 'rack' && c.name) bits.push(c.name);
  else if (namedCount > 1) bits.push(`${namedCount} colourways`);
  if (price) bits.push(formatRWF(price));
  if (!it.inStock) bits.push('Sold out');
  $('rack-sub').textContent = bits.join(' · ') || ' ';

  document.querySelectorAll('.rack-segment-btn').forEach(b => {
    const on = b.dataset.face === state.face;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
    if (b.dataset.face === 'back') {
      b.disabled = !c.backImg;
      b.title = c.backImg ? '' : 'Back view not available yet';
    }
  });

  $('rack-live').textContent = `${it.name}${price ? ', ' + formatRWF(price) : ''}`;
}

// ── VIEWS + HISTORY ──────────────────────────────────────────────────────────

function urlFor(view) {
  const u = new URL(window.location.href);
  if (isBrowsing()) u.searchParams.delete('item');
  else u.searchParams.set('item', activeItem().slug);
  if (view === 'rack') u.searchParams.delete('view');
  else u.searchParams.set('view', view);
  return u.toString();
}

function applyView(view) {
  if (view !== 'rack' && isBrowsing()) view = 'rack'; // inspector/detail need a piece
  const prev = state.view;
  if (view === prev) return;

  // Tags must exist (hidden) before the view flips so their drop-in transition runs.
  if (view !== 'rack' && (prev === 'rack' || prev === 'loading')) {
    renderTags();
    void tagsEl.offsetWidth;
  }
  if (view === 'rack' && state.face === 'back' && !isBrowsing()) setFace('front');

  state.view = view;
  stage.dataset.view = view === 'detail' ? 'inspect' : view;
  layout();
  updateCaption(prev === 'loading');
  if (!isBrowsing() && (prev === 'loading' || (prev === 'rack' && view === 'inspect'))) swing(itemEls[state.active]);

  if (view === 'detail') openDetail();
  else closeDetail();
}

function go(view) {
  if (view === state.view) return;
  navDepth++;
  applyView(view);
  history.pushState({ rack: true }, '', urlFor(view));
}

function back() {
  const target = state.view === 'detail' ? 'inspect' : 'rack';
  if (navDepth > 0) {
    history.back(); // popstate applies the view
  } else {
    applyView(target);
    history.replaceState({ rack: true }, '', urlFor(target));
  }
}

function onPopState() {
  navDepth = Math.max(0, navDepth - 1);
  const idx = state.items.findIndex(i => i.slug === getParam('item'));
  if (idx >= 0) setActive(idx, { updateUrl: false });
  else deselect({ updateUrl: false });
  const v = getParam('view');
  applyView(v === 'inspect' || v === 'detail' ? v : 'rack');
}

// ── STAGE 3: SPLIT DETAIL ────────────────────────────────────────────────────

function defaultSize(it, colorIdx) {
  const c = it.colors[colorIdx];
  return it.sizes.find(sz => isInStock(c.variants.find(v => v.size === sz))) || it.sizes[0] || null;
}

function selectedVariant() {
  const it = activeItem();
  const c = it.colors[detail.colorIdx];
  if (!it.sizes.length) return c.variants.find(isInStock) || c.variants[0] || null;
  return c.variants.find(v => v.size === detail.size) || null;
}

function openDetail() {
  const it = activeItem();
  detail.colorIdx = state.colorIdx;
  detail.face = state.face === 'back' && it.colors[state.colorIdx].backImg ? 'back' : 'front';
  detail.size = defaultSize(it, detail.colorIdx);
  detail.qty = 1;

  renderDetail();
  detailEl.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => {
    detailEl.classList.add('is-open');
    const info = $('detail-info');
    info.scrollTop = 0;
    info.querySelector('.rack-back-link')?.focus({ preventScroll: true });
  });
}

function closeDetail() {
  if (!detailEl.classList.contains('is-open')) return;
  detailEl.classList.remove('is-open');
  detailEl.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  stage.focus({ preventScroll: true });
}

function renderDetail() {
  const it = activeItem();
  const named = it.colors.filter(c => c.name);
  const eyebrow = [it.collaborator ? `CENT × ${it.collaborator}` : null, it.category].filter(Boolean).join(' · ');
  const specs = [
    named.length ? `<li><strong>Colours:</strong> ${named.map(c => esc(c.name)).join(', ')}</li>` : '',
    it.sizes.length ? `<li><strong>Sizes:</strong> ${it.sizes.map(esc).join(', ')}</li>` : '',
    it.category ? `<li><strong>Category:</strong> ${esc(it.category)}</li>` : '',
    it.collection ? `<li><strong>Collection:</strong> ${esc(it.collection)}</li>` : '',
  ].join('');

  $('detail-info').innerHTML = `
    <button type="button" class="rack-back-link" data-action="back">&larr; Back to rack</button>
    ${eyebrow ? `<p class="rack-eyebrow">${esc(eyebrow)}</p>` : ''}
    <h2 class="rack-detail-title">${esc(it.name)}</h2>
    <div class="rack-detail-price" id="detail-price"></div>

    ${named.length ? `
      <div class="rack-picker">
        <div class="picker-label">Colour <span id="detail-color-label"></span></div>
        <div class="rack-color-blocks" id="detail-colors">
          ${it.colors.map((c, i) => c.name ? `
            <button type="button" class="size-btn" data-color="${i}">
              <span class="rack-dot"${c.css ? ` style="background:${c.css}"` : ''}></span>${esc(c.name)}
            </button>` : '').join('')}
        </div>
      </div>` : ''}

    ${it.sizes.length ? `
      <div class="rack-picker">
        <div class="picker-label">Size <span id="detail-size-label"></span></div>
        <div class="rack-size-grid" id="detail-sizes"></div>
      </div>` : ''}

    <div class="rack-stock" id="detail-stock" aria-live="polite"></div>

    <div class="rack-detail-actions">
      <div class="qty-stepper" aria-label="Quantity">
        <button type="button" id="detail-qty-minus" aria-label="Decrease quantity">&minus;</button>
        <input type="number" id="detail-qty" value="1" min="1" aria-label="Quantity">
        <button type="button" id="detail-qty-plus" aria-label="Increase quantity">+</button>
      </div>
      <button type="button" class="btn btn-secondary btn-lg" id="detail-add">Add to Cart</button>
    </div>
    <button type="button" class="btn btn-primary btn-lg w-full" id="detail-buy">Buy it now</button>

    <div class="rack-detail-desc">
      ${it.description ? renderMarkdown(esc(it.description)) : ''}
      ${specs ? `<ul class="rack-specs">${specs}</ul>` : ''}
    </div>
    <a class="rack-full-link" href="${pageUrl('product/')}?slug=${encodeURIComponent(it.slug)}">Full product page &rarr;</a>`;

  const face = $('detail-face');
  face.innerHTML = '';
  delete face.dataset.want;
  face.dataset.alt = it.name;
  updateDetail();
}

function updateDetail({ animateMedia = false } = {}) {
  const it = activeItem();
  const c = it.colors[detail.colorIdx];
  const v = selectedVariant();
  const inStock = isInStock(v);

  const price = v?.price_cents ?? c.minPrice ?? it.minPrice;
  $('detail-price').textContent = price ? formatRWF(price) : 'N/A';

  document.querySelectorAll('#detail-colors [data-color]').forEach(b => {
    b.classList.toggle('selected', Number(b.dataset.color) === detail.colorIdx);
    b.setAttribute('aria-pressed', String(Number(b.dataset.color) === detail.colorIdx));
  });
  const colorLabel = $('detail-color-label');
  if (colorLabel) colorLabel.textContent = c.name ? `${c.name}${c.inStock ? '' : ' — sold out'}` : '';

  const sizesEl = $('detail-sizes');
  if (sizesEl) {
    sizesEl.innerHTML = it.sizes.map(sz => {
      const sv = c.variants.find(x => x.size === sz);
      const oos = !isInStock(sv);
      const sel = sz === detail.size;
      return `<button type="button" class="size-btn ${oos ? 'oos' : ''} ${sel ? 'selected' : ''}" data-size="${esc(sz)}"
        ${oos ? 'disabled' : ''} aria-pressed="${sel}" title="${esc(sz)}${oos ? ' — out of stock' : ''}">${esc(sz)}</button>`;
    }).join('');
    $('detail-size-label').textContent = detail.size || '';
  }

  const stockEl = $('detail-stock');
  if (!v) stockEl.textContent = it.sizes.length ? 'Select a size' : 'Unavailable';
  else if (!inStock) stockEl.textContent = '✕ Out of stock';
  else if (v.stock != null && v.stock <= 5) stockEl.textContent = `⚠ Only ${v.stock} left in stock`;
  else stockEl.textContent = '✓ In stock';

  const max = v?.stock ?? 10;
  detail.qty = Math.max(1, Math.min(detail.qty, max || 1));
  $('detail-qty').value = detail.qty;
  $('detail-qty').max = max || 1;
  $('detail-qty-minus').disabled = detail.qty <= 1;
  $('detail-qty-plus').disabled = !inStock || detail.qty >= max;
  $('detail-add').disabled = !inStock;
  $('detail-buy').disabled = !inStock;

  if (detail.face === 'back' && !c.backImg) detail.face = 'front';
  setFaceImage($('detail-face'), detail.face === 'back' ? c.backImg : c.frontImg, animateMedia);

  const views = [{ face: 'front', url: c.frontImg }];
  if (c.backImg) views.push({ face: 'back', url: c.backImg });
  $('detail-views').innerHTML = views.length < 2 ? '' : views.map(vw => `
    <button type="button" class="rack-detail-thumb ${vw.face === detail.face ? 'is-on' : ''}" data-view-face="${vw.face}"
      aria-label="${vw.face === 'front' ? 'Front' : 'Back'} view" aria-pressed="${vw.face === detail.face}">
      <img src="${esc(cutoutSync(vw.url))}" alt="" draggable="false">
    </button>`).join('');
}

async function handleAdd(buyNow) {
  const it = activeItem();
  const c = it.colors[detail.colorIdx];
  const v = selectedVariant();
  if (!isInStock(v)) return;

  const btn = $(buyNow ? 'detail-buy' : 'detail-add');
  const label = btn.textContent;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>';

  try {
    await cart.addToCart({
      variantId: v.id,
      quantity: detail.qty,
      productName: it.name,
      size: v.size,
      color: v.color,
      priceCents: v.price_cents,
      imageUrl: c.frontImg === PLACEHOLDER_IMG ? null : c.frontImg,
    });
    if (buyNow) {
      window.location.href = pageUrl('checkout/');
      return;
    }
    toast.success(`${it.name} added to cart`);
  } catch {
    toast.error('Could not add to cart. Please try again.');
  }
  btn.textContent = label;
  updateDetail();
}

// ── EVENTS ───────────────────────────────────────────────────────────────────

function activateItem(i) {
  if (i !== state.active) setActive(i);
  else if (state.view === 'rack') go('inspect');
  else if (state.view === 'inspect') go('detail');
}

function bindEvents() {
  track.addEventListener('click', e => {
    const el = e.target.closest('.rack-item');
    if (!el || suppressClick) return;
    activateItem(Number(el.dataset.idx));
  });
  track.addEventListener('keydown', e => {
    const el = e.target.closest('.rack-item');
    if (el && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      activateItem(Number(el.dataset.idx));
    }
  });

  // Broken image URLs fall back to the placeholder instead of an empty hanger.
  const onImgError = e => {
    const img = e.target;
    if (img.tagName === 'IMG' && img.getAttribute('src') !== PLACEHOLDER_IMG) img.src = PLACEHOLDER_IMG;
  };
  track.addEventListener('error', onImgError, true);
  detailEl.addEventListener('error', onImgError, true);

  $('rack-see').addEventListener('click', () => go('inspect'));
  $('rack-buy').addEventListener('click', () => go('detail'));
  $('rack-close').addEventListener('click', back);
  $('rack-prev').addEventListener('click', () => step(-1));
  $('rack-next').addEventListener('click', () => step(1));

  // Tapping empty space on the rack puts the selected piece back in line.
  stage.addEventListener('click', e => {
    if (suppressClick || state.view !== 'rack' || isBrowsing()) return;
    if (e.target === stage || e.target === track || e.target.classList.contains('rack-rail')) deselect();
  });

  document.querySelectorAll('.rack-segment-btn').forEach(b =>
    b.addEventListener('click', () => setFace(b.dataset.face)));

  tagsEl.addEventListener('click', e => {
    const t = e.target.closest('.rack-tag');
    if (t) setColor(Number(t.dataset.color));
  });

  // Swipe / drag to browse (touch + mouse)
  let start = null;
  stage.addEventListener('pointerdown', e => {
    if (e.button !== 0 || state.view === 'detail') return;
    start = { x: e.clientX, y: e.clientY };
  });
  stage.addEventListener('pointerup', e => {
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    start = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      step(dx < 0 ? 1 : -1);
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
    }
  });
  stage.addEventListener('pointercancel', () => { start = null; });

  // Detail panel
  detailEl.addEventListener('click', e => {
    const it = activeItem();
    if (e.target.closest('[data-action="back"]')) { back(); return; }

    const colorBtn = e.target.closest('[data-color]');
    if (colorBtn) {
      const i = Number(colorBtn.dataset.color);
      if (i === detail.colorIdx) return;
      detail.colorIdx = i;
      const sv = it.colors[i].variants.find(x => x.size === detail.size);
      if (!isInStock(sv)) detail.size = defaultSize(it, i);
      setColor(i); // keep the garment on the rack in sync
      updateDetail({ animateMedia: true });
      return;
    }

    const sizeBtn = e.target.closest('[data-size]');
    if (sizeBtn && !sizeBtn.disabled) { detail.size = sizeBtn.dataset.size; updateDetail(); return; }

    const viewBtn = e.target.closest('[data-view-face]');
    if (viewBtn) { detail.face = viewBtn.dataset.viewFace; updateDetail({ animateMedia: true }); return; }

    if (e.target.closest('#detail-qty-minus')) { detail.qty--; updateDetail(); return; }
    if (e.target.closest('#detail-qty-plus')) { detail.qty++; updateDetail(); return; }
    if (e.target.closest('#detail-add')) { handleAdd(false); return; }
    if (e.target.closest('#detail-buy')) { handleAdd(true); }
  });
  detailEl.addEventListener('change', e => {
    if (e.target.id === 'detail-qty') {
      detail.qty = parseInt(e.target.value, 10) || 1;
      updateDetail();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (document.querySelector('.search-overlay:not(.hidden)')) return;
    if (state.view === 'detail') {
      if (e.key === 'Escape') back();
      return;
    }
    if (!rackInView()) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === 'Escape' && state.view === 'inspect') back();
    else if (e.key === 'Escape' && state.view === 'rack') deselect();
  });

  window.addEventListener('popstate', onPopState);
  window.addEventListener('resize', debounce(layout, 120));
}

// ── MARQUEE ──────────────────────────────────────────────────────────────────

function renderMarquee() {
  // Two identical halves; the track slides −50% and loops seamlessly.
  const half = Array.from({ length: 3 }, () => MARQUEE).flat()
    .map(t => `<span>${esc(t)}</span>`).join('');
  $('rack-marquee').innerHTML = half + half;
}
