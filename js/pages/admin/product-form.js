import { renderAdminShell } from '../../components/admin-shell.js';
import { getProductById, upsertProduct, upsertVariant, deleteVariant, deleteProductMedia, setPrimaryMedia, insertProductMedia, getVariantMedia, getCategories, getCollections, getAdminCollaborators, getRestockSubscriberCount, updateMediaRole, uploadNamedFile, renameMediaFile, replaceMediaFile, getProductLevelMedia } from '../../lib/api.js';
import { roleOf, nextRole, roleOptionsHtml, isVideoUrl, ROLE_HELP, parseMediaName, slugPart, storagePathFromUrl, mediaFileName, ROLE_ORDER } from '../../lib/media-roles.js';
import { studioCutout } from '../../lib/studio-cutout.js';
import { formatRWF, getParam, toast, slugify, initTheme } from '../../lib/utils.js';
import { VISIBILITY, visibilityOf, visibilityFlags } from '../../lib/product-visibility.js';
import { pageUrl } from '../../lib/paths.js';

initTheme();
renderAdminShell('Product Form', renderPage);

const productId = getParam('id');

async function renderPage(container) {
  container.innerHTML = `
    <div class="admin-content">
      <div class="page-header">
        <div>
          <a href="${pageUrl('admin/products/')}" style="font-size:var(--text-sm);color:var(--text-muted);text-decoration:none">← Products</a>
          <h1>${productId ? 'Edit Product' : 'New Product'}</h1>
        </div>
        <div style="display:flex;gap:var(--space-2)">
          <button class="btn btn-secondary btn-sm" id="preview-btn">Preview</button>
          <button class="btn btn-primary btn-sm" id="save-btn">Save Product</button>
        </div>
      </div>
      <div id="form-body"><div class="skeleton skeleton-rows"></div></div>
    </div>
  `;

  const [categories, collections, collaborators] = await Promise.all([getCategories(), getCollections(), getAdminCollaborators()]);
  let product = null;
  if (productId) {
    try { product = await getProductById(productId); } catch {}
  }

  renderForm(container, product, categories, collections, collaborators);
}

function renderForm(container, product, categories, collections, collaborators = []) {
  const p = product || {};
  const variants = p.product_variants || [];
  const media = p.product_media || [];

  document.getElementById('form-body').innerHTML = `
    <div class="product-form-grid">
      <!-- Left: main fields -->
      <div>
        <div class="card" style="margin-bottom:var(--space-6)">
          <h3 style="margin-bottom:var(--space-4)">Basic Info</h3>
          <div class="input-group">
            <label class="input-label">Product Name *</label>
            <input type="text" class="input" id="pf-name" value="${p.name || ''}" placeholder="e.g. Cent Hoodie">
          </div>
          <div class="input-group" style="margin-top:var(--space-4)">
            <label class="input-label">Slug</label>
            <input type="text" class="input" id="pf-slug" value="${p.slug || ''}" placeholder="auto-generated from name">
          </div>
          <div class="input-group" style="margin-top:var(--space-4)">
            <label class="input-label">Description</label>
            <textarea class="input" id="pf-description" rows="5" placeholder="Product description...">${p.description || ''}</textarea>
          </div>
        </div>

        <!-- Product Images -->
        <div class="card" style="margin-bottom:var(--space-6)">
          <h3 style="margin-bottom:var(--space-2)">Product Images</h3>
          <p style="font-size:var(--text-xs);color:var(--text-muted);margin-bottom:var(--space-3)">
            ${!productId ? 'Save the product first to add images.' : 'Shown on the product card and as the default product photo. The starred image is primary.'}
          </p>
          ${productId ? `<p class="media-role-help">${ROLE_HELP} <a href="${pageUrl('assets/docs/cent-rack-guide.pdf')}" download target="_blank" rel="noopener">Download the Rack guide (PDF)</a></p>
          <div class="media-clean-opts">
            <label><input type="checkbox" id="pf-clean-bg" checked> Remove background automatically <span>(Front / Back / Side photos — like the rack's current pieces)</span></label>
            <label><input type="checkbox" id="pf-flatlay"> Flat-lay white tee <span>(trims the back hem + shadow peeking out under the front hem)</span></label>
          </div>` : ''}
          <div id="pf-images-grid" style="display:flex;flex-wrap:wrap;gap:var(--space-2);margin-bottom:var(--space-3)"></div>
          ${productId ? `
            <div class="media-upload-row">
              <label class="media-role-label">Upload as
                <select class="input input-sm media-role-select" id="pf-upload-role" aria-label="Image type for the next upload">${roleOptionsHtml('front')}</select>
              </label>
              <label class="btn btn-secondary btn-sm" style="cursor:pointer;display:inline-flex;align-items:center;gap:6px">
                <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
                Add Image
                <input type="file" id="pf-image-input" accept="image/*,video/mp4,video/webm,video/quicktime" multiple style="display:none">
              </label>
            </div>
          ` : ''}
        </div>

        <!-- Variants -->
        <div class="card">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:var(--space-4)">
            <h3>Variants</h3>
            <button class="btn btn-secondary btn-sm" id="add-variant-btn">+ Add Variant</button>
          </div>
          <p style="font-size:var(--text-xs);color:var(--text-muted);margin-bottom:var(--space-3)">
            ${!productId ? 'Save the product first to add variants.' : ''}
          </p>
          <div id="variants-list" style="display:flex;flex-direction:column;gap:var(--space-3)">
            ${variants.map(v => variantRow(v)).join('')}
          </div>
        </div>
      </div>

      <!-- Right: meta -->
      <div>
        <div class="card" style="margin-bottom:var(--space-6)">
          <h3 style="margin-bottom:var(--space-4)">Categorisation</h3>
          <div class="input-group">
            <label class="input-label">Category</label>
            <select class="input" id="pf-category">
              <option value="">— None —</option>
              ${categories.map(c => `<option value="${c.id}" ${p.category_id === c.id ? 'selected' : ''}>${c.name}</option>`).join('')}
            </select>
          </div>
          <div class="input-group" style="margin-top:var(--space-4)">
            <label class="input-label">Collection</label>
            <select class="input" id="pf-collection">
              <option value="">— None —</option>
              ${collections.map(c => `<option value="${c.id}" ${p.collection_id === c.id ? 'selected' : ''}>${c.name}</option>`).join('')}
            </select>
          </div>
          ${collaborators.length ? `
          <div class="input-group" style="margin-top:var(--space-4)">
            <label class="input-label">Collaboration</label>
            <select class="input" id="pf-collaborator">
              <option value="">— None —</option>
              ${collaborators.map(c => `<option value="${c.id}" ${p.collaborator_id === c.id ? 'selected' : ''}>${c.name}${c.brand_name ? ` × ${c.brand_name}` : ''}</option>`).join('')}
            </select>
          </div>` : ''}
        </div>

        <div class="card">
          <h3 style="margin-bottom:var(--space-4)">Settings</h3>
          <div class="input-group" style="margin-bottom:var(--space-4)">
            <label class="input-label" for="pf-visibility">Shows on</label>
            <select class="input" id="pf-visibility">
              ${VISIBILITY.map(v => `<option value="${v.value}" ${v.value === visibilityOf(productId ? p : { is_active: true }) ? 'selected' : ''}>${v.label}</option>`).join('')}
            </select>
            <p style="font-size:var(--text-xs);color:var(--text-muted);margin-top:var(--space-1)">Hidden keeps the product in the system without showing it to customers.</p>
          </div>
          <label style="display:flex;align-items:center;gap:var(--space-3);cursor:pointer">
            <label class="toggle">
              <input type="checkbox" id="pf-featured-check" ${p.is_featured ? 'checked' : ''}>
              <div class="toggle-track"><div class="toggle-thumb"></div></div>
            </label>
            <span style="font-size:var(--text-sm)">Featured on home page</span>
          </label>
        </div>
      </div>
    </div>
  `;

  // Auto-slug from name
  document.getElementById('pf-name')?.addEventListener('input', (e) => {
    if (!product) document.getElementById('pf-slug').value = slugify(e.target.value);
  });

  // Add variant
  document.getElementById('add-variant-btn')?.addEventListener('click', () => {
    if (!getParam('id')) { toast.error('Save the product first before adding variants.'); return; }
    const list = document.getElementById('variants-list');
    const tempId = 'new-' + Date.now();
    const div = document.createElement('div');
    div.innerHTML = variantRow({ id: tempId, size: '', color: '', price_cents: '', stock: 0, is_active: true });
    const row = div.firstElementChild;
    list.appendChild(row);
    bindVariantRow(row);
  });

  // Bind existing variant rows
  document.querySelectorAll('.variant-row').forEach(row => bindVariantRow(row));

  // Product-level images
  if (productId) {
    loadProductImages(productId);
    document.getElementById('pf-image-input')?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      await uploadFiles(files, { roleSel: document.getElementById('pf-upload-role') });
    });
  }

  // Save button
  document.getElementById('save-btn')?.addEventListener('click', saveProduct);

  // Preview
  document.getElementById('preview-btn')?.addEventListener('click', () => {
    if (product?.slug) window.open(`${pageUrl('product/')}?slug=${product.slug}`, '_blank');
    else toast.info('Save the product first to preview it.');
  });
}



function variantRow(v) {
  const isNew = String(v.id).startsWith('new-');
  return `
    <div class="variant-row" data-id="${v.id}" style="display:flex;flex-direction:column;gap:0;padding:0;border:1px solid var(--border);border-radius:var(--radius-lg);overflow:hidden;background:var(--bg-card)">

      <!-- Fields row -->
      <div style="display:grid;grid-template-columns:1fr 1fr 1.2fr 0.7fr auto;gap:0;border-bottom:1px solid var(--border)">
        <input type="text" class="input vr-size" placeholder="Size" value="${v.size || ''}"
          style="border:none;border-right:1px solid var(--border);border-radius:0;font-size:var(--text-sm)">
        <input type="text" class="input vr-color" placeholder="Color" value="${v.color || ''}"
          style="border:none;border-right:1px solid var(--border);border-radius:0;font-size:var(--text-sm)">
        <input type="number" class="input vr-price" placeholder="Price (RWF)" value="${v.price_cents ? Math.round(v.price_cents / 100) : ''}"
          style="border:none;border-right:1px solid var(--border);border-radius:0;font-size:var(--text-sm)">
        <input type="number" class="input vr-stock" placeholder="Qty" value="${v.stock ?? 0}" min="0"
          style="border:none;border-right:1px solid var(--border);border-radius:0;font-size:var(--text-sm)">
        <label style="display:flex;align-items:center;gap:6px;padding:0 var(--space-3);font-size:var(--text-xs);white-space:nowrap;cursor:pointer">
          <input type="checkbox" class="vr-active" ${v.is_active !== false ? 'checked' : ''}> Active
        </label>
      </div>

      <!-- Actions row -->
      <div style="display:flex;align-items:center;gap:var(--space-2);padding:var(--space-2) var(--space-3);background:var(--bg-surface)">
        <button class="btn btn-primary btn-sm vr-save-btn" style="min-width:64px">Save</button>
        ${!isNew ? `
          <button class="btn btn-secondary btn-sm vr-media-btn" style="gap:4px;display:flex;align-items:center">
            <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
            Images
          </button>
        ` : ''}
        <span class="vr-notify-badge" style="font-size:10px;color:var(--warning);flex:1"></span>
        ${!isNew ? `<button class="btn btn-ghost btn-sm vr-delete-btn" style="color:var(--error);margin-left:auto">Delete</button>` : ''}
      </div>

      <!-- Media panel (hidden by default) -->
      ${!isNew ? `
        <div class="vr-media-panel" style="display:none;padding:var(--space-3);border-top:1px solid var(--border);background:var(--bg-base)">
          <div style="font-size:var(--text-xs);color:var(--text-muted);margin-bottom:var(--space-3)">
            Variant photos — up to 5 images + 1 video. Selecting this variant on the product page will show these images.
            On the Rack, a colour’s Front/Back photos power its colour tag and the front/back flip.
          </div>
          <div class="vr-media-grid" style="display:flex;flex-wrap:wrap;gap:var(--space-2);margin-bottom:var(--space-3)"></div>
          <div class="media-upload-row">
            <label class="media-role-label">Upload as
              <select class="input input-sm media-role-select vr-upload-role" aria-label="Image type for the next upload">${roleOptionsHtml('front')}</select>
            </label>
            <label class="btn btn-secondary btn-sm" style="cursor:pointer;display:inline-flex;align-items:center;gap:6px">
              <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
              Add Media
              <input type="file" class="vr-file-input" accept="image/*,video/mp4,video/webm,video/quicktime" multiple style="display:none">
            </label>
          </div>
        </div>
      ` : ''}

    </div>
  `;
}

function bindVariantRow(row) {
  if (!row) return;
  row.querySelector('.vr-save-btn')?.addEventListener('click', async () => {
    const id = row.dataset.id;
    const isNew = id.startsWith('new-');
    const pid = getParam('id');
    if (!pid) { toast.error('Save the product first.'); return; }

    const saveBtn = row.querySelector('.vr-save-btn');
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<span class="spinner"></span>';

    const data = {
      product_id: pid,
      size: row.querySelector('.vr-size').value.trim() || null,
      color: row.querySelector('.vr-color').value.trim() || null,
      price_cents: Math.round((parseFloat(row.querySelector('.vr-price').value) || 0) * 100),
      stock: parseInt(row.querySelector('.vr-stock').value) || 0,
      is_active: row.querySelector('.vr-active').checked,
    };
    if (!isNew) data.id = id;

    try {
      const saved = await upsertVariant(data);
      let activeRow = row;
      if (isNew && saved?.id) {
        // Re-render the row fully persisted so the Images button + media panel
        // (hidden for brand-new, unsaved variants) appear without a page reload.
        const wrapper = document.createElement('div');
        wrapper.innerHTML = variantRow(saved).trim();
        activeRow = wrapper.firstElementChild;
        row.replaceWith(activeRow);
        bindVariantRow(activeRow);
      }
      toast.success('Variant saved.');
      if (data.stock === 0) {
        const count = await getRestockSubscriberCount(activeRow.dataset.id).catch(() => 0);
        const badge = activeRow.querySelector('.vr-notify-badge');
        if (badge && count > 0) badge.textContent = `${count} waiting`;
      }
      if (activeRow !== row) return; // freshly bound row already has default button state
    } catch (err) {
      toast.error(err.message || 'Could not save variant.');
    }
    saveBtn.disabled = false;
    saveBtn.textContent = 'Save';
  });

  row.querySelector('.vr-delete-btn')?.addEventListener('click', async () => {
    if (!confirm('Delete this variant?')) return;
    try { await deleteVariant(row.dataset.id); row.remove(); toast.success('Deleted.'); }
    catch (err) { toast.error(err.message || 'Could not delete.'); }
  });

  // Media panel toggle
  const mediaBtn = row.querySelector('.vr-media-btn');
  const mediaPanel = row.querySelector('.vr-media-panel');
  if (mediaBtn && mediaPanel) {
    mediaBtn.addEventListener('click', async () => {
      const open = mediaPanel.style.display !== 'none';
      mediaPanel.style.display = open ? 'none' : 'block';
      if (!open) await loadVariantMedia(row, mediaPanel);
    });

    row.querySelector('.vr-file-input')?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files);
      if (!files.length) return;
      const variantId = row.dataset.id;
      const grid = mediaPanel.querySelector('.vr-media-grid');

      const existingCount = grid.querySelectorAll('.image-thumb').length;
      const existingVideos = grid.querySelectorAll('[data-type="video"]').length;
      let imgCount = existingCount - existingVideos;
      let vidCount = existingVideos;

      const allowed = [];
      for (const file of files) {
        const isVideo = file.type.startsWith('video/');
        if (isVideo && vidCount >= 1) { toast.error('Max 1 video per variant.'); continue; }
        if (!isVideo && imgCount >= 5) { toast.error('Max 5 images per variant.'); continue; }
        if (isVideo) vidCount++; else imgCount++;
        allowed.push(file);
      }
      await uploadFiles(allowed, {
        roleSel: row.querySelector('.vr-upload-role'),
        variant: { id: variantId, color: row.querySelector('.vr-color')?.value.trim() || null },
      });
      e.target.value = '';
      await loadVariantMedia(row, mediaPanel);
    });
  }
}

async function loadVariantMedia(row, panel) {
  const grid = panel.querySelector('.vr-media-grid');
  if (!grid) return;
  try {
    const media = await getVariantMedia(row.dataset.id);
    media.forEach(m => mediaById.set(m.id, m));
    grid.innerHTML = media.length ? media.map(m => {
      const isVideo = m.url?.match(/\.(mp4|webm|mov)$/i);
      return `
        <div class="media-tile">
        <div class="image-thumb" data-id="${m.id}" ${isVideo ? 'data-type="video"' : ''} style="position:relative;width:72px;height:96px;border-radius:var(--radius);overflow:hidden;background:var(--bg-card)">
          ${isVideo
            ? `<video src="${m.url}" style="width:100%;height:100%;object-fit:cover" muted></video>
               <div style="position:absolute;top:2px;left:2px;background:rgba(0,0,0,.7);color:#fff;font-size:9px;padding:1px 4px;border-radius:3px">VIDEO</div>`
            : `<img src="${m.url}" style="width:100%;height:100%;object-fit:cover" loading="lazy">`}
          <button class="vr-media-del" data-id="${m.id}" style="position:absolute;top:2px;right:2px;background:rgba(0,0,0,.6);color:#fff;border:none;border-radius:50%;width:18px;height:18px;font-size:10px;cursor:pointer;display:flex;align-items:center;justify-content:center">✕</button>
        </div>
        ${roleTileSelect(m, isVideo)}
        ${tileFileControls(m)}
        </div>`;
    }).join('') : '<span style="font-size:var(--text-xs);color:var(--text-muted)">No media yet</span>';

    bindRoleSelects(grid);
    bindTileFileControls(grid, () => loadVariantMedia(row, panel));
    const nextSel = row.querySelector('.vr-upload-role');
    if (nextSel) nextSel.value = nextRole(media);

    grid.querySelectorAll('.vr-media-del').forEach(btn => {
      btn.addEventListener('click', async () => {
        try { await deleteProductMedia(btn.dataset.id); await loadVariantMedia(row, panel); }
        catch (err) { toast.error(err.message || 'Could not delete.'); }
      });
    });
  } catch (err) {
    grid.innerHTML = '<span style="font-size:var(--text-xs);color:var(--error)">Could not load media.</span>';
  }
}


// ── RACK IMAGE ROLES ─────────────────────────────────────────────────────────
// Each photo says what it is (Front / Back / Side / Detail) so the storefront
// rack can flip front↔back, show side profiles and swap colourways correctly.
// Older photos with no role show an "— Choose —" prompt.
function roleTileSelect(m, isVideo) {
  if (isVideo) return '<div class="media-role-video">Video</div>';
  const role = roleOf(m);
  return `<select class="input input-sm media-role-select media-tile-role ${role ? '' : 'is-unset'}" data-id="${m.id}" aria-label="Image type">
    ${role ? '' : '<option value="" selected disabled>— Choose —</option>'}${roleOptionsHtml(role)}
  </select>`;
}

function bindRoleSelects(grid) {
  grid.querySelectorAll('.media-tile-role').forEach(sel => {
    sel.addEventListener('change', async () => {
      sel.disabled = true;
      try {
        await updateMediaRole(sel.dataset.id, sel.value);
        sel.classList.remove('is-unset');
        sel.querySelector('option[value=""]')?.remove();
        toast.success(`Marked as ${sel.options[sel.selectedIndex].text}`);
      } catch (err) {
        toast.error(err.message || 'Could not save image type.');
      }
      sel.disabled = false;
    });
  });
}

// ── NAMED UPLOADS ────────────────────────────────────────────────────────────
// Files are stored as "<product>-<colour>-<view>.ext". A file already named that
// way (e.g. bow-cent-tee-black-side.png) picks its own view and colour:
//   • the product's main colour (first variant colour) → Product Images
//   • any other colour → that colour's variant → Images
// Unnamed files use the "Upload as" picker, which then advances front→back→side.

const mediaById = new Map();
const NEXT_ROLE = { front: 'back', back: 'side', side: 'detail', detail: 'detail' };

/** Saved variants' colours in list order, first = main colour. */
function savedColours() {
  const seen = new Map();
  document.querySelectorAll('.variant-row').forEach(row => {
    const color = row.querySelector('.vr-color')?.value.trim();
    if (!color || row.dataset.id.startsWith('new-') || seen.has(color.toLowerCase())) return;
    seen.set(color.toLowerCase(), { color, variantId: row.dataset.id });
  });
  return [...seen.values()];
}

function productBaseName() {
  return slugPart(document.getElementById('pf-name')?.value) || slugPart(document.getElementById('pf-slug')?.value) || 'product';
}

const titleCase = s => s ? s[0].toUpperCase() + s.slice(1) : s;

async function uploadFiles(files, { roleSel = null, variant = null } = {}) {
  if (!files.length) return;
  const pid = getParam('id');
  const colours = savedColours();
  const main = colours[0]?.color || null;
  let pickerRole = roleSel?.value || 'front';
  const touched = new Set();

  for (let file of files) {
    const isVideo = file.type.startsWith('video');
    const parsed = parseMediaName(file.name, colours.map(c => c.color));
    const role = isVideo ? null : (parsed.role || pickerRole);
    if (!isVideo && !parsed.role) pickerRole = NEXT_ROLE[pickerRole];

    // Where does it go? A variant panel pins the colour; otherwise the name decides.
    let target = variant;
    const colour = variant ? variant.color : parsed.color;
    if (!variant && parsed.color && main && parsed.color.toLowerCase() !== main.toLowerCase()) {
      target = { id: colours.find(c => c.color === parsed.color).variantId, color: parsed.color };
    }

    const folder = `products/${pid}${target ? `/variants/${target.id}` : ''}/${isVideo ? 'videos' : 'images'}`;
    const base = [productBaseName(), colour && slugPart(colour), role || 'video'].filter(Boolean).join('-');
    file = await cleanForRack(file, role);
    const ext = (file.name.split('.').pop() || 'png').toLowerCase();
    const where = [colour || (target ? null : 'Main'), role && titleCase(role)].filter(Boolean).join(' · ');

    try {
      // Same colour + same view already there? Offer to replace instead of piling up.
      const existing = role && role !== 'detail'
        ? (target ? await getVariantMedia(target.id) : await getProductLevelMedia(pid)).find(m => roleOf(m) === role)
        : null;
      const oldPath = existing && storagePathFromUrl(existing.url);
      if (existing && oldPath && confirm(`There is already a ${where} photo (${mediaFileName(existing.url)}).\n\nReplace it with ${file.name}?`)) {
        await replaceMediaFile(existing, oldPath, file);
        toast.success(`${file.name} → replaced ${where}`);
      } else {
        const { url } = await uploadNamedFile(file, folder, base, ext);
        await insertProductMedia({
          product_id: pid, url, is_primary: false,
          sort_order: ROLE_ORDER[role] ?? 99,
          ...(target ? { variant_id: target.id } : {}),
          ...(role ? { alt: role } : {}),
        });
        toast.success(`${file.name} → ${where}`);
      }
      touched.add(target ? target.id : 'product');
    } catch (err) {
      toast.error(`${file.name}: ${err.message || 'upload failed'}`);
    }
  }

  if (roleSel) roleSel.value = pickerRole;
  if (touched.has('product')) {
    await ensurePrimary(pid);
    loadProductImages(pid);
  }
  document.querySelectorAll('.variant-row').forEach(row => {
    const panel = row.querySelector('.vr-media-panel');
    if (touched.has(row.dataset.id) && panel && panel.style.display !== 'none') loadVariantMedia(row, panel);
  });
}

/**
 * Front / Back / Side photos are cut out of their studio backdrop before
 * upload (js/lib/studio-cutout.js), so every product hangs on the rack with
 * clean edges. Detail shots, videos, already-transparent PNGs and photos with
 * a busy background are uploaded unchanged.
 */
async function cleanForRack(file, role) {
  if (!['front', 'back', 'side'].includes(role) || !file.type.startsWith('image/')) return file;
  if (!document.getElementById('pf-clean-bg')?.checked) return file;
  try {
    const blob = await studioCutout(file, { flatLay: !!document.getElementById('pf-flatlay')?.checked });
    if (!blob) return file;
    toast.info(`${file.name}: background removed`);
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.png', { type: 'image/png' });
  } catch (err) {
    console.warn('cut-out failed, uploading the original', err);
    return file;
  }
}

/** Keep the product card on the Front photo once there is one. */
async function ensurePrimary(pid) {
  const media = (await getProductLevelMedia(pid)).filter(m => !isVideoUrl(m.url));
  const primary = media.find(m => m.is_primary);
  const front = media.find(m => roleOf(m) === 'front');
  const want = front && (!primary || roleOf(primary) !== 'front') ? front : (!primary ? media[0] : null);
  if (want) await setPrimaryMedia(pid, want.id);
}

/** File name + Rename / Replace under each photo tile. */
function tileFileControls(m) {
  const name = mediaFileName(m.url);
  const managed = !!storagePathFromUrl(m.url);
  return `
    <div class="media-tile-name" title="${escHtml(name)}">${escHtml(name)}</div>
    ${managed ? `<div class="media-tile-actions">
      <button type="button" class="media-tile-btn" data-act="rename" data-id="${m.id}" title="Rename this file">Rename</button>
      <label class="media-tile-btn" title="Upload a new file in its place">Replace
        <input type="file" data-act="replace" data-id="${m.id}" accept="${isVideoUrl(m.url) ? 'video/mp4,video/webm,video/quicktime' : 'image/*'}" hidden>
      </label>
    </div>` : ''}`;
}

function bindTileFileControls(grid, reload) {
  grid.querySelectorAll('[data-act="rename"]').forEach(btn => btn.addEventListener('click', async () => {
    const m = mediaById.get(btn.dataset.id);
    const path = m && storagePathFromUrl(m.url);
    if (!path) return;
    const current = mediaFileName(m.url).replace(/\.[^.]+$/, '');
    const input = prompt('New file name (letters, numbers and dashes — the extension stays):', current);
    const base = slugPart(input);
    if (!input || !base || base === current) return;
    btn.disabled = true;
    try {
      await renameMediaFile(m, path, base);
      // A name ending in "-back" etc. also sets the view, so name and type agree.
      const role = parseMediaName(base).role;
      if (role && role !== roleOf(m) && !isVideoUrl(m.url)) await updateMediaRole(m.id, role);
      toast.success('Renamed.');
    } catch (err) {
      toast.error(err.message || 'Could not rename.');
    }
    reload();
  }));
  grid.querySelectorAll('input[data-act="replace"]').forEach(inp => inp.addEventListener('change', async () => {
    const file = inp.files?.[0];
    inp.value = '';
    const m = mediaById.get(inp.dataset.id);
    const path = m && storagePathFromUrl(m.url);
    if (!file || !path) return;
    toast.info(`Replacing with ${file.name}…`);
    try {
      await replaceMediaFile(m, path, await cleanForRack(file, roleOf(m)));
      toast.success('Image replaced.');
    } catch (err) {
      toast.error(err.message || 'Could not replace.');
    }
    reload();
  }));
}

const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function loadProductImages(productId) {
  const grid = document.getElementById('pf-images-grid');
  if (!grid) return;
  grid.innerHTML = '<div class="skeleton" style="width:72px;height:96px"></div>';
  try {
    const media = await getProductLevelMedia(productId);
    media.forEach(m => mediaById.set(m.id, m));

    grid.innerHTML = media.length ? media.map(m => {
      const isVideo = m.url?.match(/\.(mp4|webm|mov)$/i);
      return `
        <div class="media-tile">
        <div class="image-thumb" data-id="${m.id}" style="position:relative;width:72px;height:96px;border-radius:var(--radius);overflow:hidden;background:var(--bg-card);border:2px solid ${m.is_primary ? 'var(--accent)' : 'transparent'}">
          ${isVideo
            ? `<video src="${m.url}" style="width:100%;height:100%;object-fit:cover"></video>`
            : `<img src="${m.url}" style="width:100%;height:100%;object-fit:cover">`}
          ${!m.is_primary ? `<button class="pf-img-primary-btn" data-id="${m.id}" title="Set as primary" style="position:absolute;bottom:2px;left:2px;background:rgba(0,0,0,.6);color:#fff;border:none;border-radius:50%;width:18px;height:18px;font-size:10px;cursor:pointer">★</button>` : ''}
          <button class="pf-img-del-btn" data-id="${m.id}" style="position:absolute;top:2px;right:2px;background:rgba(0,0,0,.6);color:#fff;border:none;border-radius:50%;width:18px;height:18px;font-size:10px;cursor:pointer;display:flex;align-items:center;justify-content:center">✕</button>
        </div>
        ${roleTileSelect(m, isVideo)}
        ${tileFileControls(m)}
        </div>
      `;
    }).join('') : '<span style="font-size:var(--text-xs);color:var(--text-muted)">No images yet</span>';

    bindRoleSelects(grid);
    bindTileFileControls(grid, () => loadProductImages(productId));
    const nextSel = document.getElementById('pf-upload-role');
    if (nextSel) nextSel.value = nextRole(media);

    grid.querySelectorAll('.pf-img-primary-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        await setPrimaryMedia(productId, btn.dataset.id);
        loadProductImages(productId);
      });
    });
    grid.querySelectorAll('.pf-img-del-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this image?')) return;
        await deleteProductMedia(btn.dataset.id);
        loadProductImages(productId);
      });
    });
  } catch (err) {
    grid.innerHTML = '<span style="font-size:var(--text-xs);color:var(--error)">Could not load images.</span>';
  }
}

async function saveProduct() {
  const name = document.getElementById('pf-name').value.trim();
  const slug = document.getElementById('pf-slug').value.trim() || slugify(name);
  const description = document.getElementById('pf-description').value.trim();
  const category_id = document.getElementById('pf-category').value || null;
  const collection_id = document.getElementById('pf-collection').value || null;
  const collaborator_id = document.getElementById('pf-collaborator')?.value || null;
  const visibility = visibilityFlags(document.getElementById('pf-visibility')?.value || 'both');
  const is_featured = document.getElementById('pf-featured-check')?.checked ?? false;

  if (!name) { toast.error('Product name is required.'); return; }

  const btn = document.getElementById('save-btn');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>';

  try {
    const data = { name, slug, description, category_id, collection_id, collaborator_id, ...visibility, is_featured };
    if (productId) data.id = productId;
    const saved = await upsertProduct(data);
    const savedId = saved?.id || productId;

    toast.success('Product saved!');
    if (!productId && savedId) {
      window.location.href = `${pageUrl('admin/product-form/')}?id=${savedId}`;
    } else {
      btn.disabled = false;
      btn.textContent = 'Save Product';
    }
  } catch (err) {
    toast.error(err.message || 'Could not save product.');
    btn.disabled = false;
    btn.textContent = 'Save Product';
  }
}
