// Where a product shows on the storefront. Three switches on the products row:
//   is_active     master switch: off = hidden everywhere, still kept in the system
//   show_in_shop  listed on the Shop (shop grid, home carousel, search, related)
//   show_on_rack  hung on The Rack
// Admin screens pick one of the four combinations below; the product page
// itself only needs is_active, so a rack-only piece still opens from the rack.

export const VISIBILITY = [
  { value: 'both',   label: 'Shop & Rack', badge: 'badge-verified', flags: { is_active: true,  show_in_shop: true,  show_on_rack: true  } },
  { value: 'shop',   label: 'Shop only',   badge: 'badge-packed',   flags: { is_active: true,  show_in_shop: true,  show_on_rack: false } },
  { value: 'rack',   label: 'Rack only',   badge: 'badge-delivery', flags: { is_active: true,  show_in_shop: false, show_on_rack: true  } },
  { value: 'hidden', label: 'Hidden',      badge: 'badge-draft',    flags: { is_active: false } },
];

const byValue = Object.fromEntries(VISIBILITY.map(v => [v.value, v]));

/** The visibility value ('both' | 'shop' | 'rack' | 'hidden') of a product row. */
export function visibilityOf(p) {
  if (!p?.is_active) return 'hidden';
  const shop = p.show_in_shop !== false;
  const rack = p.show_on_rack !== false;
  if (shop && rack) return 'both';
  if (shop) return 'shop';
  if (rack) return 'rack';
  return 'hidden'; // active but on neither channel = effectively hidden
}

/** Column values to write for a visibility value. Hidden keeps the shop/rack choice for when it is unhidden. */
export function visibilityFlags(value) {
  return { ...(byValue[value] || byValue.both).flags };
}

export function visibilityBadge(p) {
  const v = byValue[visibilityOf(p)];
  return `<span class="badge ${v.badge}">${v.label}</span>`;
}

/** A <select> that changes a product's visibility; wire it up with bindVisibilitySelects. */
export function visibilitySelect(p) {
  const current = visibilityOf(p);
  return `
    <select class="input input-sm visibility-select" data-id="${p.id}" data-name="${String(p.name).replace(/"/g, '&quot;')}" data-current="${current}" aria-label="Where ${String(p.name).replace(/"/g, '&quot;')} shows">
      ${VISIBILITY.map(v => `<option value="${v.value}" ${v.value === current ? 'selected' : ''}>${v.label}</option>`).join('')}
    </select>`;
}

/**
 * Saves visibility changes made in any .visibility-select inside root.
 * @param {(id: string, value: string) => Promise<any>} save  api.setProductVisibility
 * @param {{ success: Function, error: Function }} toast
 * @param {() => void} [onChange]  called after a successful save
 */
export function bindVisibilitySelects(root, save, toast, onChange) {
  root.querySelectorAll('.visibility-select').forEach(sel => {
    sel.addEventListener('change', async () => {
      const value = sel.value;
      sel.disabled = true;
      try {
        await save(sel.dataset.id, value);
        sel.dataset.current = value;
        toast.success(value === 'hidden'
          ? `"${sel.dataset.name}" is hidden from the Shop and the Rack.`
          : `"${sel.dataset.name}" now shows on: ${byValue[value].label}.`);
        onChange?.();
      } catch (err) {
        sel.value = sel.dataset.current;
        toast.error(err.message || 'Could not update visibility.');
      } finally {
        sel.disabled = false;
      }
    });
  });
}
