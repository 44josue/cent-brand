// What each product photo IS, chosen by the admin when uploading. Stored in
// product_media.alt (a bare role keyword), so no schema change is needed and
// the storefront's virtual rack can tell front/back/side apart for every
// product and every colourway (variant images = that colour's photos).

export const MEDIA_ROLES = [
  { value: 'front',  label: 'Front',  hint: 'Garment facing forward — shown on the rack and as the main photo' },
  { value: 'back',   label: 'Back',   hint: 'Garment from behind — the rack’s FRONT/BACK flip' },
  { value: 'side',   label: 'Side',   hint: 'Garment turned 90° (shoulder to camera) — how it hangs on the rail' },
  { value: 'detail', label: 'Detail', hint: 'Close-up / lifestyle — product page only, never on the rack' },
];

const ROLE_SET = new Set(MEDIA_ROLES.map(r => r.value));
export const isVideoUrl = url => /\.(mp4|webm|mov)(\?|$)/i.test(url || '');

/** Role stored on a media row, or null if never set (older uploads). */
export function roleOf(media) {
  const word = String(media?.alt || '').trim().toLowerCase().match(/\b(front|back|side|detail)\b/);
  return word && ROLE_SET.has(word[1]) ? word[1] : null;
}

/** Sensible default for the next upload: whatever the set is still missing. */
export function nextRole(mediaList) {
  const have = new Set((mediaList || []).filter(m => !isVideoUrl(m.url)).map(roleOf));
  return ['front', 'back', 'side'].find(r => !have.has(r)) || 'detail';
}

export function roleOptionsHtml(selected) {
  return MEDIA_ROLES.map(r =>
    `<option value="${r.value}" ${r.value === selected ? 'selected' : ''} title="${r.hint}">${r.label}</option>`).join('');
}

export const ROLE_HELP =
  'For the Rack: upload a <strong>Front</strong> and a <strong>Back</strong> photo (and optionally a <strong>Side</strong> photo, ' +
  'garment turned 90°). Put each colour’s own Front/Back under that colour’s variant → Images. ' +
  'Transparent PNGs or a plain white/grey/black studio background work best — the background is removed automatically. ' +
  'Tip: name files <code>product-colour-view.png</code> (e.g. <code>bow-cent-tee-black-side.png</code>) and the view and colour are filled in for you.';

// ── FILE NAMES ───────────────────────────────────────────────────────────────
// Photos are stored as "<product>-<colour>-<view>.png" (e.g.
// bow-cent-tee-black-side.png). Uploading a file named that way fills in its
// view and colour automatically; the admin can rename or replace any photo.

const ROLE_WORDS = {
  front: 'front', back: 'back', rear: 'back', side: 'side', profile: 'side',
  detail: 'detail', closeup: 'detail', lifestyle: 'detail',
};

/** "Bow Cent Tee" → "bow-cent-tee" (storage-safe file name part). */
export const slugPart = s => String(s || '').toLowerCase().normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/**
 * Reads the view and colour out of a file name.
 * @param {string} fileName  e.g. "bow-cent-tee-black-side.png"
 * @param {string[]} colors  the product's variant colours, e.g. ["White","Black"]
 * @returns {{role: string|null, color: string|null}}
 */
export function parseMediaName(fileName, colors = []) {
  const base = String(fileName || '').replace(/\.[a-z0-9]+$/i, '');
  const words = slugPart(base).split('-').filter(Boolean);
  const roleWord = [...words].reverse().find(w => ROLE_WORDS[w]);
  const joined = `-${words.join('-')}-`;
  // Longest colour first so "off white" wins over "white".
  const color = [...new Set(colors.filter(Boolean))]
    .sort((a, b) => b.length - a.length)
    .find(c => joined.includes(`-${slugPart(c)}-`)) || null;
  return { role: roleWord ? ROLE_WORDS[roleWord] : null, color };
}

/** Storage path inside the bucket for a public object URL (query stripped). */
export function storagePathFromUrl(url, bucket = 'product-images') {
  const marker = `/object/public/${bucket}/`;
  const i = String(url || '').indexOf(marker);
  return i < 0 ? null : decodeURIComponent(url.slice(i + marker.length).split('?')[0]);
}

/** Just the file name of a media URL, e.g. "bow-cent-tee-black-side.png". */
export const mediaFileName = url =>
  decodeURIComponent(String(url || '').split('?')[0].split('/').pop() || '');

/** Gallery order: front, back, side, detail, then anything untagged. */
export const ROLE_ORDER = { front: 0, back: 1, side: 2, detail: 3 };
