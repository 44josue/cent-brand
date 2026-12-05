// Turns product photos into transparent garment silhouettes, in the browser.
//
//  1. If the photo is already transparent at its border (PNG cut-out), keep it.
//  2. Otherwise, if the border is one solid studio colour (white, grey, black…),
//     flood-fill that colour inward from the edges — only *connected* background
//     is removed, so a white tee on a white-ish backdrop keeps its interior.
//  3. Feather a 2px edge band by un-mixing the background colour, so there is
//     no dark/light fringe on the opposite theme.
//  4. Crop to the garment's bounding box so every collar sits at the top edge —
//     that is what lets hangers line up at the neckline.
//
// Busy/photographic backgrounds are left alone (returned with keyed:false) and the
// rack applies a soft CSS mask instead. Results are cached per URL for the session.

const MAX_SIDE = 900;
const cache = new Map();   // url → Promise<{ url, keyed }>
const ready = new Map();   // url → processed url (sync lookup for thumbnails)

// Each result: { url, keyed, aspect, shoulder, neck }
//   aspect   = width / height of the cropped garment
//   shoulder = how far down (fraction of height) the shoulder line sits at
//              ±21% of the garment's width — where the hanger bar's tips rest.
//   neck     = where the collar is across the width (0 = left, 1 = right).
//              Side photos rarely have it centred; the hook lines up with it.
export function cutout(src) {
  if (!src) return Promise.resolve({ url: src, keyed: false });
  // Built-in placeholder: an uncropped 400×400 SVG with shoulders ~21% down.
  if (src.startsWith('data:')) return Promise.resolve({ url: src, keyed: true, aspect: 1, shoulder: 0.21 });
  if (!cache.has(src)) {
    cache.set(src, process(src)
      .then(res => { ready.set(src, res.url); return res; })
      .catch(() => ({ url: src, keyed: false })));
  }
  return cache.get(src);
}

// ── SIDE PROFILE ─────────────────────────────────────────────────────────────
// What a garment looks like turned 90° on the rail when the admin hasn't
// uploaded a Side photo. Drawn from the front cut-out's own measurements:
// a narrow body (≈34% of the front's body width — its depth when hanging) in
// the garment's fabric colour, with the sleeve hanging DOWN over it (short and
// flared for tees, tapered with a ribbed cuff for long sleeves), sleeve prints
// unwrapped from the front photo, cylindrical shading and drape folds.
// The image's top edge is the shoulder line.
const profiles = new Map();

export function profileCutout(src) {
  if (!profiles.has(src)) {
    profiles.set(src, cutout(src).then(async res => {
      if (!res.keyed || src.startsWith('data:')) return { url: res.url, keyed: false };
      return buildProfile(res.url);
    }).catch(() => ({ url: src, keyed: false })));
  }
  return profiles.get(src);
}

async function buildProfile(cutUrl) {
  const bmp = await createImageBitmap(await (await fetch(cutUrl)).blob());
  const W = bmp.width;
  const H = bmp.height;
  const src = document.createElement('canvas');
  src.width = W;
  src.height = H;
  const sctx = src.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(bmp, 0, 0);
  bmp.close?.();
  const sd = sctx.getImageData(0, 0, W, H).data;
  const opaque = (x, y) => sd[(y * W + x) * 4 + 3] > 128;

  // ── Measure the front garment ──────────────────────────────────────────
  const colTop = x => { for (let y = 0; y < H; y++) if (opaque(x, y)) return y; return H; };
  const colBottom = x => { for (let y = H - 1; y >= 0; y--) if (opaque(x, y)) return y; return -1; };
  const shoulderY = Math.round((colTop(Math.round(W * 0.29)) + colTop(Math.round(W * 0.71))) / 2);
  const hemY = Math.max(shoulderY + 10, colBottom(Math.round(W / 2)));
  // Body width: opaque run through the centre, 60% down (excludes hanging sleeves
  // when there is a gap; clamped either way).
  const midY = Math.round(shoulderY + (hemY - shoulderY) * 0.6);
  let l = Math.round(W / 2), r = l;
  while (l > 0 && opaque(l - 1, midY)) l--;
  while (r < W - 1 && opaque(r + 1, midY)) r++;
  const bodyW = Math.min(r - l, W * 0.78);
  // Sleeve: how far down the outermost part of the garment reaches.
  const sleeveBottom = Math.max(colBottom(Math.round(W * 0.04)), colBottom(Math.round(W * 0.96)));
  const span = hemY - shoulderY;
  const isLong = sleeveBottom > shoulderY + span * 0.7;

  // Garment's own fabric colour (median of opaque pixels).
  const fabric = [0, 1, 2].map(c => {
    const v = [];
    for (let i = 0; i < sd.length; i += 4 * 9) if (sd[i + 3] > 128) v.push(sd[i + c]);
    v.sort((a, b) => a - b);
    return v[v.length >> 1] ?? 200;
  });
  const tone = k => `rgb(${fabric.map(c => Math.max(0, Math.min(255, Math.round(c * k)))).join(',')})`;

  // ── Side-view geometry (output px; top = collar) ───────────────────────
  // Hanging garment seen from the side: narrow at the collar, shoulders
  // sloping out to the armpit, straight/slightly flared body to the hem, and
  // the sleeve as its own flap hanging down and flaring forward past the body.
  const D = Math.max(22, bodyW * 0.3);            // garment depth when hanging
  const Wc = Math.ceil(D * 1.35);
  const Hs = Math.ceil(span);
  const cx = D * 0.62;
  const y0 = 2;
  const yh = Hs - 1;
  const ya = y0 + Math.max(D * 0.3, span * 0.2);  // armpit

  const out = document.createElement('canvas');
  out.width = Wc;
  out.height = Hs;
  const ctx = out.getContext('2d');

  // Body
  const body = new Path2D();
  body.moveTo(cx - 0.17 * D, y0 + 0.05 * D);
  body.quadraticCurveTo(cx, y0, cx + 0.17 * D, y0 + 0.05 * D);
  body.lineTo(cx + 0.36 * D, y0 + 0.16 * D);
  body.quadraticCurveTo(cx + 0.47 * D, y0 + 0.22 * D, cx + 0.48 * D, ya);
  body.lineTo(cx + 0.53 * D, yh - 0.02 * D);
  body.quadraticCurveTo(cx, yh + 0.025 * D, cx - 0.53 * D, yh - 0.02 * D);
  body.lineTo(cx - 0.48 * D, ya);
  body.quadraticCurveTo(cx - 0.47 * D, y0 + 0.22 * D, cx - 0.36 * D, y0 + 0.16 * D);
  body.closePath();
  ctx.fillStyle = tone(0.95);
  ctx.fill(body);

  ctx.save();
  ctx.clip(body);
  let g = ctx.createLinearGradient(cx - 0.53 * D, 0, cx + 0.53 * D, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.14)');           // back edge turns away
  g.addColorStop(0.3, 'rgba(0,0,0,0)');
  g.addColorStop(0.85, 'rgba(255,255,255,0.04)');
  g.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, Wc, Hs);
  ctx.filter = `blur(${Math.max(1, D * 0.03)}px)`;
  ctx.strokeStyle = 'rgba(0,0,0,0.08)';
  ctx.lineWidth = Math.max(1.5, D * 0.03);
  for (const fx of [-0.18, 0.16]) {                // drape folds below the sleeve
    ctx.beginPath();
    ctx.moveTo(cx + fx * D, y0 + span * 0.45);
    ctx.quadraticCurveTo(cx + (fx + 0.04) * D, y0 + span * 0.75, cx + (fx - 0.02) * D, yh);
    ctx.stroke();
  }
  ctx.filter = 'none';
  ctx.restore();

  // Collar band, slightly darker, with the neck opening's shadow
  ctx.fillStyle = tone(0.9);
  ctx.beginPath();
  ctx.ellipse(cx, y0 + 0.045 * D, 0.19 * D, 0.05 * D, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(cx + 0.02 * D, y0 + 0.04 * D, 0.11 * D, 0.022 * D, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sleeve flap
  const L = isLong
    ? Math.min(yh - y0, (sleeveBottom - shoulderY) * 0.97)
    : Math.max(span * 0.2, Math.min(span * 0.32, (sleeveBottom - shoulderY) * 0.75));
  const sy1 = y0 + L;
  const sleeve = new Path2D();
  sleeve.moveTo(cx - 0.27 * D, y0 + 0.12 * D);
  sleeve.quadraticCurveTo(cx + 0.05 * D, y0 + 0.05 * D, cx + 0.36 * D, y0 + 0.16 * D);
  if (isLong) {
    sleeve.quadraticCurveTo(cx + 0.52 * D, y0 + 0.5 * L, cx + 0.42 * D, sy1);
    sleeve.lineTo(cx - 0.1 * D, sy1);
    sleeve.quadraticCurveTo(cx - 0.4 * D, y0 + 0.45 * L, cx - 0.27 * D, y0 + 0.12 * D);
  } else {
    sleeve.lineTo(cx + 0.52 * D, sy1);
    sleeve.quadraticCurveTo(cx + 0.08 * D, sy1 + 0.05 * D, cx - 0.36 * D, sy1 - 0.05 * D);
    sleeve.closePath();
  }
  sleeve.closePath();
  const botW = isLong ? 0.52 * D : 0.88 * D;
  const skew = isLong ? 0.16 * D : 0.11 * D;

  const sc = document.createElement('canvas');
  sc.width = Wc;
  sc.height = Hs;
  const sx = sc.getContext('2d', { willReadFrequently: true });
  sx.fillStyle = tone(0.985);
  sx.fill(sleeve);

  // Sleeve prints: unwrap the front's outer sleeve row by row onto the sleeve.
  const sImg = sx.getImageData(0, 0, Wc, Hs);
  const s = sImg.data;
  const srcSpan = Math.max(1, sleeveBottom - shoulderY);
  for (let oy = Math.ceil(y0 + 0.08 * D); oy < Math.min(Hs, sy1); oy++) {
    const t = (oy - y0) / Math.max(1, L);
    const syy = Math.min(H - 1, Math.round(shoulderY + t * srcSpan));
    let x1 = 0;
    while (x1 < W * 0.4 && !opaque(x1, syy)) x1++;
    let x2 = x1;
    while (x2 < Math.min(W - 1, x1 + W * 0.22) && opaque(x2 + 1, syy)) x2++;
    if (x2 - x1 < 3) continue;
    let xa = -1, xb = -1;
    for (let x = 0; x < Wc; x++) if (s[(oy * Wc + x) * 4 + 3] > 200) { if (xa < 0) xa = x; xb = x; }
    if (xa < 0 || xb <= xa) continue;
    const edge = Math.max(2, Math.round((x2 - x1) * 0.1));
    for (let x = xa; x <= xb; x++) {
      const sxp = Math.round(x1 + ((x - xa) / (xb - xa)) * (x2 - x1));
      if (sxp < x1 + edge || sxp > x2 - edge) continue; // skip the sleeve's outline
      const si = (syy * W + sxp) * 4;
      if (sd[si + 3] < 128) continue;
      const dist = Math.max(Math.abs(sd[si] - fabric[0]), Math.abs(sd[si + 1] - fabric[1]), Math.abs(sd[si + 2] - fabric[2]));
      if (dist < 60) continue; // plain fabric/shading — keep the clean base
      const di = (oy * Wc + x) * 4;
      s[di] = sd[si]; s[di + 1] = sd[si + 1]; s[di + 2] = sd[si + 2];
    }
  }
  sx.putImageData(sImg, 0, 0);

  // Sleeve shading: defined back edge, soft light on the front edge
  sx.globalCompositeOperation = 'source-atop';
  g = sx.createLinearGradient(cx - botW / 2 + skew, 0, cx + botW / 2 + skew, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.2)');
  g.addColorStop(0.18, 'rgba(0,0,0,0.04)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.05)');
  g.addColorStop(1, 'rgba(0,0,0,0.1)');
  sx.fillStyle = g;
  sx.fillRect(0, 0, Wc, Hs);
  if (isLong) {
    const cuffH = Math.max(6, span * 0.07);
    sx.fillStyle = 'rgba(0,0,0,0.07)';
    sx.fillRect(0, sy1 - cuffH, Wc, cuffH + 4);
    sx.strokeStyle = 'rgba(0,0,0,0.06)';
    sx.lineWidth = 1;
    for (let x = 0; x < Wc; x += 3) { sx.beginPath(); sx.moveTo(x, sy1 - cuffH); sx.lineTo(x, sy1 + 4); sx.stroke(); }
  } else {
    g = sx.createLinearGradient(0, sy1 - 0.12 * D, 0, sy1 + 0.04 * D);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.22)');
    sx.fillStyle = g;
    sx.fillRect(0, 0, Wc, Hs);
  }
  sx.globalCompositeOperation = 'source-over';

  // Sleeve onto body with a soft contact shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.2)';
  ctx.shadowBlur = D * 0.09;
  ctx.shadowOffsetY = D * 0.03;
  ctx.drawImage(sc, 0, 0);
  ctx.restore();

  const data = ctx.getImageData(0, 0, Wc, Hs).data;
  const box = alphaBounds(data, Wc, Hs);
  if (!box) throw new Error('empty profile');
  const fin = document.createElement('canvas');
  fin.width = box.w;
  fin.height = Hs;
  fin.getContext('2d').drawImage(out, box.x, 0, box.w, Hs, 0, 0, box.w, Hs);
  const blob = await new Promise((resolve, reject) =>
    fin.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
  // aspect is w/h of the image; its top edge IS the shoulder line.
  return { url: URL.createObjectURL(blob), keyed: true, aspect: box.w / Hs, shoulder: 0, neck: (cx - box.x) / box.w };
}

/** Processed URL if already done, otherwise the original. */
export function cutoutSync(src) {
  return ready.get(src) || src;
}

async function fetchReadable(src) {
  try {
    const res = await fetch(src, { mode: 'cors', credentials: 'omit' });
    if (res.ok && res.type !== 'opaque') return res;
  } catch { /* fall through to the cache-busted retry */ }
  // A stale cached (opaque) copy can't be read as pixels — ask for a fresh one.
  const busted = src + (src.includes('?') ? '&' : '?') + 'cutout=1';
  const res = await fetch(busted, { mode: 'cors', credentials: 'omit', cache: 'reload' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

async function process(src) {
  const res = await fetchReadable(src);
  const bitmap = await createImageBitmap(await res.blob());

  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();

  const image = ctx.getImageData(0, 0, w, h);
  const result = keyBackground(image.data, w, h);
  if (result === 'busy') throw new Error('busy background');

  const box = alphaBounds(image.data, w, h);
  if (!box) throw new Error('nothing left after keying');
  ctx.putImageData(image, 0, 0);

  const out = document.createElement('canvas');
  out.width = box.w;
  out.height = box.h;
  out.getContext('2d').drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
  const blob = await new Promise((resolve, reject) =>
    out.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
  return {
    url: URL.createObjectURL(blob),
    keyed: true,
    aspect: box.w / box.h,
    shoulder: shoulderLine(image.data, w, box),
    neck: neckLine(image.data, w, box),
  };
}

/** Centre of the collar: mean x of the top 4% of the garment, as a fraction of width. */
function neckLine(d, w, box) {
  const rows = Math.max(2, Math.round(box.h * 0.04));
  let sum = 0, count = 0;
  for (let y = box.y; y < box.y + rows; y++) {
    for (let x = box.x; x < box.x + box.w; x++) {
      if (d[(y * w + x) * 4 + 3] > 128) { sum += x - box.x; count++; }
    }
  }
  return count ? Math.min(0.9, Math.max(0.1, sum / count / box.w)) : 0.5;
}

/** Average topmost opaque row at ±21% of garment width, as a fraction of height. */
function shoulderLine(d, w, box) {
  const firstOpaqueRow = fx => {
    const x = box.x + Math.round(box.w * fx);
    for (let y = box.y; y < box.y + box.h; y++) if (d[(y * w + x) * 4 + 3] > 128) return y - box.y;
    return 0;
  };
  const rows = (firstOpaqueRow(0.29) + firstOpaqueRow(0.71)) / 2;
  return Math.min(0.3, Math.max(0, rows / box.h));
}

const chebyshev = (d, i, bg) =>
  Math.max(Math.abs(d[i] - bg[0]), Math.abs(d[i + 1] - bg[1]), Math.abs(d[i + 2] - bg[2]));

/** Mutates RGBA data in place. Returns 'transparent' | 'keyed' | 'busy'. */
function keyBackground(d, w, h) {
  // Sample the full border.
  const border = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) border.push(y * w, y * w + w - 1);

  let clear = 0;
  for (const p of border) if (d[p * 4 + 3] < 20) clear++;
  if (clear > border.length * 0.5) return 'transparent';

  // Median border colour = backdrop.
  const bg = [0, 1, 2].map(c => {
    const vals = border.map(p => d[p * 4 + c]).sort((a, b) => a - b);
    return vals[vals.length >> 1];
  });
  const dists = border.map(p => chebyshev(d, p * 4, bg)).sort((a, b) => a - b);
  const within = dists.filter(v => v <= 12).length;
  if (within < border.length * 0.6) return 'busy';

  // Tolerance follows the backdrop's own noise: perfectly flat studio colour
  // gets a very tight tolerance so near-white garments survive.
  const noise = dists[Math.floor(dists.length * 0.9)];
  const tol = Math.max(3, Math.min(28, noise * 2 + 3));

  const N = w * h;
  const bgLike = new Uint8Array(N);
  for (let p = 0; p < N; p++) bgLike[p] = chebyshev(d, p * 4, bg) <= tol ? 1 : 0;

  // Leak guard: flood only through backdrop that is a few px wide, then grow
  // back to the true edge. Stops the fill from seeping into a white garment
  // through folds whose shade happens to match a grey backdrop.
  const R = Math.max(2, Math.round(Math.max(w, h) / 225));
  let open = bgLike;
  for (let i = 0; i < R; i++) open = erode(open, w, h);
  for (const p of border) if (bgLike[p]) open[p] = 1;

  const removed = new Uint8Array(N);
  const stack = new Int32Array(N);
  let top = 0;
  for (const p of border) {
    if (!removed[p] && open[p]) { removed[p] = 1; stack[top++] = p; }
  }
  while (top) {
    const p = stack[--top];
    const x = p % w;
    const n = [p - w, p + w, x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1];
    for (const q of n) {
      if (q < 0 || q >= N || removed[q] || !open[q]) continue;
      removed[q] = 1; stack[top++] = q;
    }
  }
  for (let i = 0; i < R; i++) grow(removed, bgLike, w, h);
  peelShadowHalo(d, w, h, removed, bg, bgLike);
  for (let p = 0; p < N; p++) if (removed[p]) d[p * 4 + 3] = 0;

  feather(d, w, h, removed, bg);
  cleanSubject(d, w, h, bg, tol);
  return 'keyed';
}

/**
 * Studio shots put a soft grey shadow around a garment. On a dark or strongly
 * coloured garment it survives keying (it's darker than the backdrop) and
 * shows as a grey rim on the site. Peel it: from the keyed edge inwards (up
 * to ~2.5% of the image), remove neutral-grey pixels that are closer to the
 * backdrop than to the garment's own colour. Light garments are skipped —
 * their folds look just like that shadow.
 */
function peelShadowHalo(d, w, h, removed, bg, bgLike) {
  const N = w * h;
  // Garment colour = per-channel median of a sample of kept pixels.
  const ch = [[], [], []];
  for (let p = 0; p < N; p += 5) {
    if (removed[p]) continue;
    for (let c = 0; c < 3; c++) ch[c].push(d[p * 4 + c]);
  }
  if (!ch[0].length) return;
  const garment = ch.map(v => v.sort((a, b) => a - b)[v.length >> 1]);
  const contrast = Math.max(...[0, 1, 2].map(c => Math.abs(garment[c] - bg[c])));
  const bgL = bg[0] + bg[1] + bg[2];

  // Light garment (lighter than the backdrop): its shadow is the only thing
  // at the edge that is *darker* than the backdrop, so peel that — shallowly,
  // so shaded folds deeper in are never touched.
  if (contrast < 60) {
    if (garment[0] + garment[1] + garment[2] <= bgL + 12) return;
    const isShadow = p => {
      const i = p * 4, r = d[i], g = d[i + 1], b = d[i + 2];
      // clearly darker than the backdrop (shaded fabric is at most a touch darker)
      return Math.max(r, g, b) - Math.min(r, g, b) <= 18 && r + g + b <= bgL - 45;
    };
    peelFromEdge(removed, w, h, isShadow, Math.max(4, Math.round(Math.max(w, h) * 0.025)));
    return;
  }

  // Nothing in a dark/strong garment matches the backdrop, so the leak guard
  // isn't needed: let the fill reach backdrop pockets (e.g. under the arms).
  const stack = new Int32Array(N);
  let top = 0;
  for (let p = 0; p < N; p++) if (removed[p]) stack[top++] = p;
  while (top) {
    const p = stack[--top];
    const x = p % w;
    for (const q of [p - w, p + w, x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1]) {
      if (q < 0 || q >= N || removed[q] || !bgLike[q]) continue;
      removed[q] = 1;
      stack[top++] = q;
    }
  }

  const isHalo = p => {
    const i = p * 4, r = d[i], g = d[i + 1], b = d[i + 2];
    if (Math.max(r, g, b) - Math.min(r, g, b) > 18) return false;     // coloured print/fabric
    if (r + g + b >= bgL + 6) return false;                            // lighter than the backdrop
    const toBg = chebyshev(d, i, bg);
    const toGarment = Math.max(Math.abs(r - garment[0]), Math.abs(g - garment[1]), Math.abs(b - garment[2]));
    return toBg < toGarment;
  };

  peelFromEdge(removed, w, h, isHalo, Math.max(4, Math.round(Math.max(w, h) * 0.025)));
}

/** Removes pixels matching `test`, ring by ring from the keyed edge inwards, up to `depth` px. */
function peelFromEdge(removed, w, h, test, depth) {
  const N = w * h;
  let frontier = [];
  for (let p = 0; p < N; p++) {
    if (removed[p]) continue;
    const x = p % w;
    if ((p >= w && removed[p - w]) || (p < N - w && removed[p + w]) ||
        (x > 0 && removed[p - 1]) || (x < w - 1 && removed[p + 1])) frontier.push(p);
  }
  for (let ring = 0; ring < depth && frontier.length; ring++) {
    const next = [];
    for (const p of frontier) {
      if (removed[p] || !test(p)) continue;
      removed[p] = 1;
      const x = p % w;
      if (p >= w && !removed[p - w]) next.push(p - w);
      if (p < N - w && !removed[p + w]) next.push(p + w);
      if (x > 0 && !removed[p - 1]) next.push(p - 1);
      if (x < w - 1 && !removed[p + 1]) next.push(p + 1);
    }
    frontier = next;
  }
}

/** One 4-neighbour erosion step of a 0/1 mask. */
function erode(m, w, h) {
  const out = new Uint8Array(m.length);
  for (let p = 0; p < m.length; p++) {
    if (!m[p]) continue;
    const x = p % w;
    out[p] = (p < w || m[p - w]) && (p >= m.length - w || m[p + w]) &&
      (x === 0 || m[p - 1]) && (x === w - 1 || m[p + 1]) ? 1 : 0;
  }
  return out;
}

/** One 4-neighbour dilation step of `m` (in place), limited to `limit`. */
function grow(m, limit, w, h) {
  const add = [];
  for (let p = 0; p < m.length; p++) {
    if (m[p] || !limit[p]) continue;
    const x = p % w;
    if ((p >= w && m[p - w]) || (p < m.length - w && m[p + w]) ||
        (x > 0 && m[p - 1]) || (x < w - 1 && m[p + 1])) add.push(p);
  }
  for (const p of add) m[p] = 1;
}

/** Connected components (4-neighbour) of a 0/1 mask → { label, comps[] }. */
function components(mask, w, h) {
  const N = w * h;
  const label = new Int32Array(N);
  const stack = new Int32Array(N);
  const comps = [];
  for (let s = 0; s < N; s++) {
    if (!mask[s] || label[s]) continue;
    const id = comps.length + 1;
    const c = { id, size: 0, minY: h, maxY: -1 };
    let top = 0;
    stack[top++] = s;
    label[s] = id;
    while (top) {
      const p = stack[--top];
      const x = p % w;
      const y = (p - x) / w;
      c.size++;
      if (y < c.minY) c.minY = y;
      if (y > c.maxY) c.maxY = y;
      if (p >= w && mask[p - w] && !label[p - w]) { label[p - w] = id; stack[top++] = p - w; }
      if (p < N - w && mask[p + w] && !label[p + w]) { label[p + w] = id; stack[top++] = p + w; }
      if (x > 0 && mask[p - 1] && !label[p - 1]) { label[p - 1] = id; stack[top++] = p - 1; }
      if (x < w - 1 && mask[p + 1] && !label[p + 1]) { label[p + 1] = id; stack[top++] = p + 1; }
    }
    comps.push(c);
  }
  return { label, comps };
}

/**
 * Tidies the keyed subject so the crop box hugs the garment:
 *  • drops specks/dust that aren't attached to the garment, and
 *  • drops the soft floor shadow under "floating" studio shots — neutral grey,
 *    darker than the backdrop, sitting below the garment's own hem.
 */
function cleanSubject(d, w, h, bg, tol) {
  const N = w * h;
  const kept = new Uint8Array(N);
  for (let p = 0; p < N; p++) if (d[p * 4 + 3] > 24) kept[p] = 1;

  // 1. Specks: keep the main piece and anything at least 0.5% of its size.
  const { label, comps } = components(kept, w, h);
  if (!comps.length) return;
  const main = comps.reduce((a, b) => (b.size > a.size ? b : a));
  const keepId = new Uint8Array(comps.length + 1);
  for (const c of comps) keepId[c.id] = c.size >= main.size * 0.005 ? 1 : 0;
  for (let p = 0; p < N; p++) if (kept[p] && !keepId[label[p]]) { kept[p] = 0; d[p * 4 + 3] = 0; }

  // 2. Floor shadow: a wide, flat, neutral-grey blob darker than the backdrop
  //    in the lower part of the shot. Garment folds are tall/narrow or barely
  //    darker than the backdrop, so they never match.
  let top = h, bottom = -1;
  for (let p = 0; p < N; p++) if (kept[p]) { const y = (p / w) | 0; if (y < top) top = y; if (y > bottom) bottom = y; }
  if (bottom < 0) return;
  const bgL = bg[0] + bg[1] + bg[2];
  const greyish = p => {
    const i = p * 4, r = d[i], g = d[i + 1], b = d[i + 2];
    return r + g + b < bgL - 6 && Math.max(r, g, b) - Math.min(r, g, b) < 14 && chebyshev(d, i, bg) < 110;
  };
  const dark = new Uint8Array(N);
  for (let p = 0; p < N; p++) if (kept[p] && greyish(p) && chebyshev(d, p * 4, bg) >= 25) dark[p] = 1;
  const sc = components(dark, w, h);
  const box = new Map();
  for (let p = 0; p < N; p++) {
    const id = sc.label[p];
    if (!id) continue;
    const y = (p / w) | 0, x = p - y * w;
    const bx = box.get(id) || { minX: w, maxX: -1, minY: h, maxY: -1, size: 0 };
    if (x < bx.minX) bx.minX = x; if (x > bx.maxX) bx.maxX = x;
    if (y < bx.minY) bx.minY = y; if (y > bx.maxY) bx.maxY = y;
    bx.size++;
    box.set(id, bx);
  }
  const span = bottom - top;
  const blobs = [...box.entries()].filter(([, bx]) =>
    bx.size >= N * 0.002 &&
    bx.maxX - bx.minX >= 2.5 * (bx.maxY - bx.minY + 1) &&
    bx.minY >= top + span * 0.6);
  if (!blobs.length) return;

  // Remove each blob and its soft grey fringe (only from the blob's top down,
  // so the hem above it is never touched).
  const stack = new Int32Array(N);
  const gone = new Uint8Array(N);
  for (const [id, bx] of blobs) {
    const minY = Math.max(0, bx.minY - Math.max(2, Math.round(h / 300)));
    let sp = 0;
    for (let p = 0; p < N; p++) if (sc.label[p] === id && !gone[p]) { gone[p] = 1; stack[sp++] = p; }
    while (sp) {
      const p = stack[--sp];
      const x = p % w;
      for (const q of [p - w, p + w, x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1]) {
        if (q < 0 || q >= N || gone[q] || !kept[q] || (q / w | 0) < minY || !greyish(q)) continue;
        gone[q] = 1; stack[sp++] = q;
      }
    }
  }
  for (let p = 0; p < N; p++) if (gone[p]) { kept[p] = 0; d[p * 4 + 3] = 0; }

  // 3. Whatever fringe the shadow leaves behind is now detached — drop it.
  const rc = components(kept, w, h);
  if (!rc.comps.length) return;
  const rmain = rc.comps.reduce((x, y) => (y.size > x.size ? y : x));
  const rkeep = new Uint8Array(rc.comps.length + 1);
  // …including bigger leftovers lying under the body (the rest of the shadow).
  const low = rmain.maxY - (rmain.maxY - rmain.minY) * 0.04;
  for (const c of rc.comps) rkeep[c.id] = c === rmain || (c.size >= rmain.size * 0.005 && c.minY < low) ? 1 : 0;
  for (let p = 0; p < N; p++) if (kept[p] && !rkeep[rc.label[p]]) { kept[p] = 0; d[p * 4 + 3] = 0; }

  // 4. Shadow still touching the hem: grey pixels in the bottom fifth whose
  //    column has nothing above them. Fabric always hangs from above.
  const colTop = new Int32Array(w).fill(h);
  for (let p = 0; p < N; p++) if (kept[p]) { const x = p % w; const y = (p - x) / w; if (y < colTop[x]) colTop[x] = y; }
  const floorY = top + span * 0.8;
  for (let p = 0; p < N; p++) {
    if (!kept[p]) continue;
    const x = p % w;
    if (colTop[x] >= floorY && greyish(p)) d[p * 4 + 3] = 0;
  }
}

/** Soft 2px edge: alpha from distance to the backdrop, colour un-mixed from it. */
function feather(d, w, h, removed, bg) {
  // Typical garment distance from the backdrop (median over kept pixels, sampled).
  const samples = [];
  for (let p = 0; p < w * h; p += 7) if (!removed[p]) samples.push(chebyshev(d, p * 4, bg));
  samples.sort((a, b) => a - b);
  const gdist = Math.max(8, samples[samples.length >> 1] || 8);

  let frontier = removed;
  const band = new Uint8Array(w * h);
  for (let ring = 0; ring < 2; ring++) {
    const next = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) {
      if (removed[p] || band[p]) continue;
      const x = p % w;
      if ((p >= w && frontier[p - w]) || (p < w * (h - 1) && frontier[p + w]) ||
          (x > 0 && frontier[p - 1]) || (x < w - 1 && frontier[p + 1])) next[p] = 1;
    }
    for (let p = 0; p < w * h; p++) if (next[p]) band[p] = 1;
    frontier = next;
  }

  for (let p = 0; p < w * h; p++) {
    if (!band[p]) continue;
    const i = p * 4;
    const a = Math.min(1, chebyshev(d, i, bg) / gdist);
    const s = Math.max(a, 0.05);
    for (let c = 0; c < 3; c++) d[i + c] = Math.max(0, Math.min(255, (d[i + c] - bg[c] * (1 - s)) / s));
    d[i + 3] = Math.round(d[i + 3] * a);
  }
}

function alphaBounds(d, w, h) {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  const pad = 2;
  const x = Math.max(0, minX - pad);
  const y = Math.max(0, minY - pad);
  return { x, y, w: Math.min(w, maxX + pad + 1) - x, h: Math.min(h, maxY + pad + 1) - y };
}
