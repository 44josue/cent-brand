// Turns a normalized product (from api.getProducts / getProductBySlug) into the
// shape the virtual rack needs: front/back/side images per colourway, plus the
// variants behind each colour.
//
// Image resolution order, so admins can control it without schema changes:
//   1. Media whose alt text contains "front", "back" or "side"
//   2. Otherwise: primary/first image = front, the next image = back
//   3. Variant media (product_media.variant_id) overrides per colourway
//   4. Missing front → neutral placeholder; missing back → BACK toggle disabled

import { roleOf, isVideoUrl } from './media-roles.js';

export const PLACEHOLDER_IMG = 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
    <path d="M150 70 L110 82 L58 130 L88 170 L118 150 L118 340 L282 340 L282 150 L312 170 L342 130 L290 82 L250 70 Q200 104 150 70 Z"
      fill="#8a8a8a" fill-opacity="0.18" stroke="#8a8a8a" stroke-opacity="0.45" stroke-width="3" stroke-linejoin="round"/>
    <text x="200" y="250" text-anchor="middle" font-family="Arial Black, sans-serif" font-size="30"
      letter-spacing="6" fill="#8a8a8a" fill-opacity="0.6">CENT</text>
  </svg>`
);

const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', '3XL', 'OS', 'ONE SIZE'];

// Colour names CENT uses that aren't valid CSS colour keywords.
const COLOR_MAP = {
  'cream': '#f2ead8',
  'off white': '#f4f1ea',
  'off-white': '#f4f1ea',
  'ecru': '#e9e2cf',
  'sand': '#d8c8a8',
  'stone': '#c8c2b4',
  'charcoal': '#36454f',
  'washed black': '#2b2b2b',
  'vintage black': '#2b2b2b',
  'heather grey': '#b6b6b6',
  'heather gray': '#b6b6b6',
  'burgundy': '#7a1f2b',
  'forest': '#1f4d2e',
  'forest green': '#1f4d2e',
  'mocha': '#6f4e37',
  'baby blue': '#a7c7e7',
  'baby pink': '#f4c2c2',
};

const hasCssSupports = typeof CSS !== 'undefined' && typeof CSS.supports === 'function';

/** Best-effort CSS colour for a variant colour name. Returns null if unknown. */
export function colorToCss(name) {
  if (!name) return null;
  const key = String(name).trim().toLowerCase();
  if (COLOR_MAP[key]) return COLOR_MAP[key];
  const compact = key.replace(/[\s-]+/g, '');
  if (hasCssSupports && CSS.supports('color', compact)) return compact;
  if (hasCssSupports && CSS.supports('color', key)) return key;
  return null;
}

let probe;
/** Picks black or white text for legibility on a given CSS colour. */
export function readableInk(css) {
  if (!css || typeof document === 'undefined') return null;
  probe ||= Object.assign(document.createElement('span'), { hidden: true });
  if (!probe.isConnected) document.body.appendChild(probe);
  probe.style.color = '';
  probe.style.color = css;
  const m = getComputedStyle(probe).color.match(/\d+(\.\d+)?/g);
  if (!m) return null;
  const [r, g, b] = m.map(Number);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6 ? '#0a0a0a' : '#f5f5f5';
}

export function sortSizes(sizes) {
  return [...sizes].sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(String(a).toUpperCase());
    const ib = SIZE_ORDER.indexOf(String(b).toUpperCase());
    if (ia === -1 && ib === -1) return String(a).localeCompare(String(b));
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
}

export const isInStock = v => !!v && (v.stock === null || v.stock === undefined || v.stock > 0);

const tagged = (list, role) => list.find(m => roleOf(m) === role)?.url;
// Untagged photos (older uploads) can still stand in for front/back;
// Detail-tagged ones never go on the rack.
const untagged = (list, exclude) => list.find(m => !roleOf(m) && !exclude.includes(m.url))?.url;

export function toRackItem(p) {
  const productMedia = (p.media || []).filter(m => !isVideoUrl(m.url));
  const primary = productMedia.find(m => m.is_primary && roleOf(m) !== 'detail')?.url;
  const frontImg = tagged(productMedia, 'front') || primary || untagged(productMedia, []) || productMedia[0]?.url || PLACEHOLDER_IMG;
  const sideImg = tagged(productMedia, 'side') || null;
  const backImg = tagged(productMedia, 'back') || untagged(productMedia, [frontImg, sideImg]) || null;

  const variants = p.variants || [];
  const colorNames = [...new Set(variants.map(v => v.color).filter(Boolean))];
  const allMedia = p.allMedia || [];

  const colors = (colorNames.length ? colorNames : [null]).map(name => {
    const vs = name ? variants.filter(v => v.color === name) : variants;
    const ids = new Set(vs.map(v => v.id));
    const vm = allMedia.filter(m => m.variant_id && ids.has(m.variant_id) && !isVideoUrl(m.url) && roleOf(m) !== 'detail');
    const vFront = tagged(vm, 'front') || untagged(vm, []) || null;
    const vBack = tagged(vm, 'back') || untagged(vm, [vFront]) || null;
    const vSide = tagged(vm, 'side') || null;
    const css = colorToCss(name);
    const prices = vs.map(v => v.price_cents).filter(Boolean);
    return {
      name,
      css,
      ink: readableInk(css),
      frontImg: vFront || frontImg,
      // A colour with its own front shot but no back shot shouldn't borrow
      // another colourway's back — disable BACK for it instead.
      backImg: vFront ? vBack : backImg,
      // Same for the side shot: no own side → profile is drawn from its front.
      sideImg: vSide || (vFront ? null : sideImg),
      variants: vs,
      minPrice: prices.length ? Math.min(...prices) : p.minPrice,
      inStock: vs.some(isInStock),
    };
  });

  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    description: p.description || '',
    category: p.categories?.name || null,
    collection: p.collections?.name || null,
    collaborator: p.collaborator?.brand_name || p.collaborator?.name || null,
    minPrice: p.minPrice,
    inStock: p.inStock,
    frontImg,
    backImg,
    sideImg,
    colors,
    sizes: sortSizes([...new Set(variants.map(v => v.size).filter(Boolean))]),
    isPlaceholder: frontImg === PLACEHOLDER_IMG,
  };
}
