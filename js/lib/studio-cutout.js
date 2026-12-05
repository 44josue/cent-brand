// Cuts a studio product photo out of its backdrop into a transparent PNG —
// in the admin's browser, before upload — so every product on the rack and
// product pages gets clean edges with no grey shadow rim.
//
// Same method as scripts/cutout-images.py (keep the two in step):
//   1. Model the backdrop as a smooth gradient (quadratic fit to the border).
//   2. Decide what is garment:
//        dark/strong garments -> clearly different from the backdrop and not a
//                                soft neutral shadow;
//        light garments       -> brighter than the backdrop's glow, strongly
//                                coloured / dark print, or knit grain (shaded
//                                fabric has grain, backdrop and shadows don't).
//   3. Clean the mask: close gaps, fill holes, keep the main piece, cut below
//      the hem. Optional "flat-lay" pass trims the back hem + shadow that peek
//      out under the front hem of a flat-lay tee.
//   4. Smooth, anti-aliased edge at full resolution, cropped to the garment.
//
// All thresholds are tuned on a 700px working copy; the mask is scaled up.

const MASK_SIDE = 700;
const MAX_OUTPUT_SIDE = 1600;

/**
 * @param {File|Blob} file
 * @param {{ flatLay?: boolean }} [opts]
 * @returns {Promise<Blob|null>} transparent PNG, or null when the photo is
 *   already transparent or has no plain studio backdrop (upload it as is).
 */
export async function studioCutout(file, { flatLay = false } = {}) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_OUTPUT_SIDE / Math.max(bitmap.width, bitmap.height));
    const W = Math.round(bitmap.width * scale);
    const H = Math.round(bitmap.height * scale);
    const full = drawToCanvas(bitmap, W, H);
    const fullData = full.getContext('2d').getImageData(0, 0, W, H);
    if (isAlreadyCutOut(fullData.data, W, H)) return null;

    const s = MASK_SIDE / Math.max(W, H);
    const w = Math.round(W * s);
    const h = Math.round(H * s);
    const small = drawToCanvas(full, w, h).getContext('2d').getImageData(0, 0, w, h).data;
    if (!hasStudioBackdrop(small, w, h)) return null;

    const mask = garmentMask(small, w, h, flatLay);
    return await composite(fullData, mask, w, h);
  } finally {
    bitmap.close?.();
  }
}

// ── MASK (exported for testing) ──────────────────────────────────────────────

/** Garment mask (Uint8Array, 1 = garment) for RGBA pixels at working size. */
export function garmentMask(rgba, w, h, flatLay = false) {
  const N = w * h;
  const bg = fitBackdrop(rgba, w, h);
  const dist = new Float32Array(N);
  const lum = new Float32Array(N);
  const sat = new Float32Array(N);
  for (let p = 0; p < N; p++) {
    const r = rgba[p * 4], g = rgba[p * 4 + 1], b = rgba[p * 4 + 2];
    const dr = r - bg[0][p], dg = g - bg[1][p], db = b - bg[2][p];
    dist[p] = Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db));
    lum[p] = (dr + dg + db) / 3;
    sat[p] = Math.max(r, g, b) - Math.min(r, g, b);
  }
  const noise = percentile(dist.subarray(0, 8 * w), 95) + 2;

  // Garment colour from the middle of the shot, backdrop pixels left out.
  const garment = [[], [], []];
  const all = [[], [], []];
  for (let y = h >> 2; y < (3 * h) >> 2; y++) {
    for (let x = w >> 2; x < (3 * w) >> 2; x++) {
      const p = y * w + x;
      for (let c = 0; c < 3; c++) all[c].push(rgba[p * 4 + c]);
      if (dist[p] > noise + 6) for (let c = 0; c < 3; c++) garment[c].push(rgba[p * 4 + c]);
    }
  }
  const src = garment[0].length > 100 ? garment : all;
  const gCol = src.map(v => median(v));
  const mid = (h >> 1) * w + (w >> 1);
  const bgMid = [bg[0][mid], bg[1][mid], bg[2][mid]];
  const contrast = Math.max(...[0, 1, 2].map(c => Math.abs(gCol[c] - bgMid[c])));
  const mean3 = v => (v[0] + v[1] + v[2]) / 3;
  const light = !(mean3(gCol) < mean3(bgMid) && contrast >= 70);

  let fg = new Uint8Array(N);
  if (light) {
    const tex = texture(rgba, w, h);
    const borderTex = [];
    forBorderBand(w, h, 8, p => borderTex.push(tex[p]));
    const grainT = Math.max(0.22, percentile(borderTex, 99) * 1.5);
    const glow = Math.max(noise + 3, (mean3(gCol) - mean3(bgMid)) * 0.5);

    const grain = new Uint8Array(N), bright = new Uint8Array(N), core = new Uint8Array(N);
    for (let p = 0; p < N; p++) {
      grain[p] = tex[p] > grainT ? 1 : 0;
      bright[p] = lum[p] > glow || sat[p] > 40 || dist[p] > 130 ? 1 : 0;
      core[p] = bright[p] | grain[p];
    }
    const R = Math.max(6, Math.floor(Math.max(w, h) * 0.08));
    let hull = erode(dilate(core, w, h, R), w, h, R);
    hull = fillHoles(hull, w, h);
    const hullWide = dilate(hull, w, h, 2);
    for (let p = 0; p < N; p++) {
      const castShadow = lum[p] < -noise && sat[p] < 25 && tex[p] < 1.2;
      fg[p] = (dist[p] > noise || grain[p]) && !castShadow && hullWide[p] ? 1 : 0;
    }

    if (flatLay) {
      const outline = new Uint8Array(N), fabric = new Uint8Array(N);
      for (let p = 0; p < N; p++) {
        outline[p] = lum[p] < -40 && sat[p] < 25 ? 1 : 0;
        fabric[p] = lum[p] > noise ? 1 : 0;
      }
      const seed = new Uint8Array(N), allowed = new Uint8Array(N);
      for (let p = 0; p < N; p++) {
        seed[p] = bright[p] && !outline[p] && fg[p] ? 1 : 0;
        allowed[p] = fg[p] && !outline[p] ? 1 : 0;
      }
      const inner = fillHoles(growFrom(seed, allowed, w, h), w, h);
      const innerWide = dilate(inner, w, h, 2);
      for (let p = 0; p < N; p++) fg[p] = inner[p] || (outline[p] && fg[p] && innerWide[p]) ? 1 : 0;
      fg = trimUnderEdges(fg, outline, fabric, w, h);
      fg = trimBelowHem(fg, outline, fabric, w, h);
      fg = removeDrips(fg, w, h);
    }

    // Hem: from the fullest row down to the first row with no bright fabric
    // and almost no grain — the gap above the floor shadow. Cut below it.
    let y = 0, best = -1;
    for (let r = 0; r < h; r++) {
      let n = 0;
      for (let x = 0; x < w; x++) n += core[r * w + x];
      if (n > best) { best = n; y = r; }
    }
    const rowMean = (m, r) => { let n = 0; for (let x = 0; x < w; x++) n += m[r * w + x]; return n / w; };
    while (y < h - 1 && !(rowMean(bright, y) < 0.005 && rowMean(grain, y) < 0.05)) y++;
    if (y < h - 1) fg.fill(0, y * w);
  } else {
    for (let p = 0; p < N; p++) {
      const shadowish = lum[p] < 0 && sat[p] < 25 && dist[p] < contrast * 0.55;
      fg[p] = dist[p] > noise + 6 && !shadowish ? 1 : 0;
    }
  }

  const r = Math.max(2, Math.floor(Math.max(w, h) * 0.006));
  fg = erode(dilate(fg, w, h, r), w, h, r);       // close small gaps
  fg = fillHoles(fg, w, h);                        // folds, prints
  fg = dilate(erode(fg, w, h, 1), w, h, 1);        // drop 1px whiskers
  return largestComponent(fg, w, h);
}

// ── STEPS ────────────────────────────────────────────────────────────────────

/** Quadratic surface per channel, least-squares fit to a 3% border band. */
function fitBackdrop(rgba, w, h) {
  const band = Math.max(4, Math.floor(Math.min(w, h) * 0.03));
  const pts = [];
  forBorderBand(w, h, band, p => pts.push(p));
  const step = Math.max(1, Math.floor(pts.length / 20000));
  const terms = (x, y) => [1, x, y, x * x, y * y, x * y];
  const out = [];
  for (let c = 0; c < 3; c++) {
    const AtA = Array.from({ length: 6 }, () => new Float64Array(6));
    const Atb = new Float64Array(6);
    for (let i = 0; i < pts.length; i += step) {
      const p = pts[i];
      const t = terms((p % w) / w, Math.floor(p / w) / h);
      const v = rgba[p * 4 + c];
      for (let a = 0; a < 6; a++) {
        Atb[a] += t[a] * v;
        for (let b = 0; b < 6; b++) AtA[a][b] += t[a] * t[b];
      }
    }
    const k = solve(AtA, Atb);
    const plane = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const t = terms(x / w, y / h);
        plane[y * w + x] = k[0] + k[1] * t[1] + k[2] * t[2] + k[3] * t[3] + k[4] * t[4] + k[5] * t[5];
      }
    }
    out.push(plane);
  }
  return out;
}

/** Local knit/grain energy: fabric is textured, backdrop and shadows are smooth. */
function texture(rgba, w, h) {
  const N = w * h;
  const grey = new Float32Array(N);
  for (let p = 0; p < N; p++) grey[p] = Math.floor((rgba[p * 4] + rgba[p * 4 + 1] + rgba[p * 4 + 2]) / 3);
  const blurred = gaussian(grey, w, h, 1.5);
  const energy = new Float32Array(N);
  for (let p = 0; p < N; p++) {
    let f = Math.abs(grey[p] - Math.round(blurred[p]));
    if (f > 12) f = 0;                              // edges, not grain
    energy[p] = Math.min(255, Math.floor(f * 20));
  }
  const box = boxBlur(energy, w, h, 3);
  for (let p = 0; p < N; p++) box[p] = Math.round(box[p]) / 20;
  return box;
}

function trimUnderEdges(fg, outline, fabric, w, h) {
  fg = fg.slice();
  const maxRun = h * 0.05;
  for (let x = 0; x < w; x++) {
    let y = 0;
    while (y < h) {
      const p = y * w + x;
      const fabAbove = y >= 3 && (fabric[p - w] || fabric[p - 2 * w] || fabric[p - 3 * w]);
      if (!(fg[p] && outline[p] && fabAbove)) { y++; continue; }
      let end = y + 1;
      while (end < h && fg[end * w + x] && !fabric[end * w + x]) end++;
      if ((end >= h || !fg[end * w + x]) && end - y <= maxRun) {
        for (let k = y + 1; k < end; k++) fg[k * w + x] = 0;
      }
      y = end;
    }
  }
  return fg;
}

function trimBelowHem(fg, outline, fabric, w, h) {
  fg = fg.slice();
  let top = -1, bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) if (fg[y * w + x]) { if (top < 0) top = y; bottom = y; break; }
  }
  if (top < 0) return fg;
  const zone = bottom - Math.floor((bottom - top) * 0.15);
  for (let x = 0; x < w; x++) {
    let first = -1;
    for (let y = zone; y < h; y++) if (fg[y * w + x]) { first = y; break; }
    if (first < 0) continue;
    for (let y = first + 3; y <= bottom; y++) {
      const p = y * w + x;
      if (outline[p] && (fabric[p - w] || fabric[p - 2 * w] || fabric[p - 3 * w])) {
        for (let k = y + 2; k < h; k++) fg[k * w + x] = 0;
        break;
      }
    }
  }
  return fg;
}

function removeDrips(fg, w, h) {
  const k = Math.max(5, Math.floor(w * 0.016)) | 1;
  const r = k >> 1;
  const a = dilate(erode(fg, w, h, 1), w, h, 1);
  // horizontal opening: slivers narrower than k vanish
  const ero = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let ok = 1;
      for (let d = -r; d <= r && ok; d++) { const xx = x + d; if (xx >= 0 && xx < w && !a[y * w + xx]) ok = 0; }
      ero[y * w + x] = ok;
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let on = 0;
      for (let d = -r; d <= r && !on; d++) { const xx = x + d; if (xx >= 0 && xx < w && ero[y * w + xx]) on = 1; }
      out[y * w + x] = on && fg[y * w + x] ? 1 : 0;
    }
  }
  // clamp the hem so no column hangs below its neighbours' median
  const bottoms = new Int32Array(w).fill(-1);
  for (let x = 0; x < w; x++) for (let y = h - 1; y >= 0; y--) if (out[y * w + x]) { bottoms[x] = y; break; }
  for (let x = 0; x < w; x++) {
    if (bottoms[x] < 0) continue;
    const win = [];
    for (let i = Math.max(0, x - 2 * k); i <= Math.min(w - 1, x + 2 * k); i++) if (bottoms[i] >= 0) win.push(bottoms[i]);
    const med = Math.floor(median(win));
    if (bottoms[x] > med + 2) for (let y = med + 3; y < h; y++) out[y * w + x] = 0;
  }
  return out;
}

/** Keep the biggest 4-connected piece (plus anything within 4px of it). */
function largestComponent(m, w, h) {
  const label = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  let best = 0, bestSize = 0, id = 0;
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || label[s]) continue;
    id++;
    let top = 0, size = 0;
    stack[top++] = s;
    label[s] = id;
    while (top) {
      const p = stack[--top];
      size++;
      forNeighbours(p, w, h, q => { if (m[q] && !label[q]) { label[q] = id; stack[top++] = q; } });
    }
    if (size > bestSize) { best = id; bestSize = size; }
  }
  const keep = new Uint8Array(w * h);
  for (let p = 0; p < m.length; p++) keep[p] = label[p] === best ? 1 : 0;
  const near = dilate(keep, w, h, 4);
  for (let p = 0; p < m.length; p++) keep[p] = m[p] && near[p] ? 1 : 0;
  return keep;
}

/** Smooth edge, scaled to full size, cropped to the garment, encoded as PNG. */
async function composite(fullData, mask, w, h) {
  const W = fullData.width, H = fullData.height;
  const m = new Float32Array(w * h);
  for (let p = 0; p < m.length; p++) m[p] = mask[p] * 255;
  const soft = gaussian(m, w, h, 1.0);
  const mc = document.createElement('canvas');
  mc.width = w;
  mc.height = h;
  const md = mc.getContext('2d').createImageData(w, h);
  for (let p = 0; p < soft.length; p++) {
    md.data[p * 4] = md.data[p * 4 + 1] = md.data[p * 4 + 2] = soft[p];
    md.data[p * 4 + 3] = 255;
  }
  mc.getContext('2d').putImageData(md, 0, 0);
  const up = drawToCanvas(mc, W, H).getContext('2d').getImageData(0, 0, W, H).data;

  const px = fullData.data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const a = Math.max(0, Math.min(255, ((up[p * 4] - 64) * 255) / 128));
      px[p * 4 + 3] = a;
      if (a > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  if (x1 < 0) return null;
  const full = document.createElement('canvas');
  full.width = W;
  full.height = H;
  full.getContext('2d').putImageData(fullData, 0, 0);
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(full, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return new Promise(resolve => out.toBlob(resolve, 'image/png'));
}

// ── CHECKS ───────────────────────────────────────────────────────────────────

/** Already a transparent cut-out: most of its border is clear. */
function isAlreadyCutOut(d, w, h) {
  let clear = 0, n = 0;
  forBorderBand(w, h, 1, p => { n++; if (d[p * 4 + 3] < 20) clear++; });
  return clear > n * 0.5;
}

/** A plain studio backdrop: the border is close to one smooth colour. */
function hasStudioBackdrop(d, w, h) {
  const bg = fitBackdrop(d, w, h);
  let ok = 0, n = 0;
  forBorderBand(w, h, 2, p => {
    n++;
    const dd = Math.max(...[0, 1, 2].map(c => Math.abs(d[p * 4 + c] - bg[c][p])));
    if (dd <= 14) ok++;
  });
  return ok > n * 0.7;
}

// ── PRIMITIVES ───────────────────────────────────────────────────────────────

function drawToCanvas(source, w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  return c;
}

function forBorderBand(w, h, band, fn) {
  for (let y = 0; y < h; y++) {
    const edgeRow = y < band || y >= h - band;
    for (let x = 0; x < w; x++) {
      if (edgeRow || x < band || x >= w - band) fn(y * w + x);
    }
  }
}

function forNeighbours(p, w, h, fn) {
  const x = p % w;
  if (p >= w) fn(p - w);
  if (p < w * (h - 1)) fn(p + w);
  if (x > 0) fn(p - 1);
  if (x < w - 1) fn(p + 1);
}

/** Square max filter (radius r) on a 0/1 mask, via separable running counts. */
function dilate(m, w, h, r) { return squareFilter(m, w, h, r, true); }
/** Square min filter (radius r). Outside the image counts as "on", like PIL. */
function erode(m, w, h, r) { return squareFilter(m, w, h, r, false); }

function squareFilter(m, w, h, r, isMax) {
  const pass = (src, len, count, stride, lineStride) => {
    const out = new Uint8Array(src.length);
    for (let line = 0; line < count; line++) {
      const base = line * lineStride;
      // prefix sums of "on" (dilate) or "off" (erode) along the line
      const pre = new Int32Array(len + 1);
      for (let i = 0; i < len; i++) pre[i + 1] = pre[i] + ((src[base + i * stride] ? 1 : 0) === (isMax ? 1 : 0) ? 1 : 0);
      for (let i = 0; i < len; i++) {
        const lo = Math.max(0, i - r), hi = Math.min(len, i + r + 1);
        const hits = pre[hi] - pre[lo];
        out[base + i * stride] = isMax ? (hits > 0 ? 1 : 0) : (hits > 0 ? 0 : 1);
      }
    }
    return out;
  };
  const rows = pass(m, w, h, 1, w);
  return pass(rows, h, w, w, 1);
}

/** Pixels of `free` connected to the border. */
function floodFromBorder(free, w, h) {
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let top = 0;
  forBorderBand(w, h, 1, p => { if (free[p] && !seen[p]) { seen[p] = 1; stack[top++] = p; } });
  while (top) {
    const p = stack[--top];
    forNeighbours(p, w, h, q => { if (free[q] && !seen[q]) { seen[q] = 1; stack[top++] = q; } });
  }
  return seen;
}

/** Fill everything not reachable from the border through "off" pixels. */
function fillHoles(m, w, h) {
  const off = new Uint8Array(m.length);
  for (let p = 0; p < m.length; p++) off[p] = m[p] ? 0 : 1;
  const outside = floodFromBorder(off, w, h);
  const out = new Uint8Array(m.length);
  for (let p = 0; p < m.length; p++) out[p] = outside[p] ? 0 : 1;
  return out;
}

function growFrom(seed, allowed, w, h) {
  const region = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let top = 0;
  for (let p = 0; p < seed.length; p++) if (seed[p] && allowed[p]) { region[p] = 1; stack[top++] = p; }
  while (top) {
    const p = stack[--top];
    forNeighbours(p, w, h, q => { if (allowed[q] && !region[q]) { region[q] = 1; stack[top++] = q; } });
  }
  return region;
}

function gaussian(src, w, h, sigma) {
  const rad = Math.ceil(sigma * 3);
  const k = [];
  let sum = 0;
  for (let i = -rad; i <= rad; i++) { const v = Math.exp(-(i * i) / (2 * sigma * sigma)); k.push(v); sum += v; }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  return separable(src, w, h, k);
}

function boxBlur(src, w, h, r) {
  return separable(src, w, h, new Array(2 * r + 1).fill(1 / (2 * r + 1)));
}

/** Separable 1D convolution, edges extended. */
function separable(src, w, h, k) {
  const rad = (k.length - 1) >> 1;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let i = -rad; i <= rad; i++) v += src[y * w + Math.min(w - 1, Math.max(0, x + i))] * k[i + rad];
      tmp[y * w + x] = v;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let i = -rad; i <= rad; i++) v += tmp[Math.min(h - 1, Math.max(0, y + i)) * w + x] * k[i + rad];
      out[y * w + x] = v;
    }
  }
  return out;
}

function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c || !M[c][c]) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => (row[i] ? row[n] / row[i] : 0));
}

function percentile(values, q) {
  const v = Array.from(values).sort((a, b) => a - b);
  if (!v.length) return 0;
  const i = (v.length - 1) * (q / 100);
  const lo = Math.floor(i), hi = Math.ceil(i);
  return v[lo] + (v[hi] - v[lo]) * (i - lo);
}

function median(values) {
  const v = Array.from(values).sort((a, b) => a - b);
  if (!v.length) return 0;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
