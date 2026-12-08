// Only import modules with no supabase dependency so the nav always renders
// even when the CDN is slow or unreachable on first load.
// cart.js / auth.js / api.js are loaded dynamically after the nav is visible.
// cookie-consent.js is loaded dynamically too — ad blockers commonly block any file
// named "cookie-consent", and a static import here would fail the whole nav.js module
// (and every page's script chain with it) if that one request gets blocked.
import { toggleTheme, getTheme, initTheme, formatRWF, debounce } from '../lib/utils.js';
import { getBasePath, pageUrl, assetUrl } from '../lib/paths.js';

export async function renderNav() {
  initTheme();
  import('./cookie-consent.js').then(({ initCookieConsent }) => initCookieConsent()).catch(() => {});

  const announcementBar = document.getElementById('announcement-bar');
  const navPlaceholder = document.getElementById('nav-placeholder');
  if (!navPlaceholder) return;

  loadAnnouncement(announcementBar);

  const currentPath = window.location.pathname;

  // 1. Dynamically find your repository base path
  // If on GitHub Pages, it yields '/cent-brand/', otherwise it safely defaults to '/' for local servers
  const basePath = getBasePath();

  navPlaceholder.innerHTML = `
    <nav class="navbar" role="navigation" aria-label="Main navigation">
      <div class="navbar-inner">

        <!-- Left links -->
        <ul class="nav-left nav-links" role="list">
          <li><a href="${basePath}" ${currentPath === basePath || currentPath === basePath + 'index.html' ? 'class="active"' : ''}>Home</a></li>
          <li><a href="${basePath}products/" ${currentPath.includes('/products') ? 'class="active"' : ''}>Shop</a></li>
          <li><a href="${basePath}#rack">Rack</a></li>
          <li><a href="${basePath}about/" ${currentPath.includes('/about') ? 'class="active"' : ''}>About</a></li>
        </ul>

        <!-- Center logo -->
        <a href="${basePath}" class="nav-logo" aria-label="CENT Home">
          <img src="${assetUrl('assets/images/black logo.png')}" alt="CENT" class="nav-logo-img nav-logo-dark">
          <img src="${assetUrl('assets/images/white logo.png')}" alt="CENT" class="nav-logo-img nav-logo-light">
        </a>

        <!-- Right links + actions -->
        <div class="nav-right">
          <ul class="nav-links" role="list">
            <li><a href="${basePath}contact/" ${currentPath.includes('/contact') ? 'class="active"' : ''}>Contact</a></li>
          </ul>

          <div class="nav-actions">
            <button class="nav-icon-btn" id="search-btn" aria-label="Search" title="Search (Ctrl+K)">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z"/>
              </svg>
            </button>

            <button class="nav-icon-btn" id="theme-btn" aria-label="Toggle theme">
              <svg id="theme-icon-sun" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" style="display:none">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z"/>
              </svg>
              <svg id="theme-icon-moon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" d="M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z"/>
              </svg>
            </button>

            <a href="${basePath}cart/" class="nav-icon-btn" id="cart-btn" aria-label="Cart">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 0 0-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 0 0-16.536-1.84M7.5 14.25 5.106 5.272M6 20.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm12.75 0a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z"/>
              </svg>
              <span class="cart-badge" aria-label="cart items" style="display:none">0</span>
            </a>

            <a href="${basePath}account/" class="nav-icon-btn" id="account-btn" aria-label="Account" style="position:relative">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z"/>
              </svg>
            </a>

            <button class="hamburger" id="hamburger-btn" aria-label="Open menu" aria-expanded="false">
              <span></span><span></span><span></span>
            </button>
          </div>
        </div>
      </div>
    </nav>

    <!-- Mobile nav overlay -->
    <div class="mobile-nav-overlay" id="mobile-nav-overlay"></div>

    <!-- Mobile drawer -->
    <nav class="mobile-nav" id="mobile-nav" aria-label="Mobile navigation">
      <div class="mobile-nav-header">
        <a href="${basePath}" class="nav-logo" aria-label="CENT Home">
          <img src="${assetUrl('assets/images/black logo.png')}" alt="CENT" class="nav-logo-img nav-logo-dark" height="44">
          <img src="${assetUrl('assets/images/white logo.png')}" alt="CENT" class="nav-logo-img nav-logo-light" height="44">
        </a>
        <button class="nav-icon-btn" id="mobile-nav-close" aria-label="Close menu">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12"/>
          </svg>
        </button>
      </div>
      <div class="mobile-nav-links">
        <!-- Note: Fixed a hanging quote error here from your previous code -->
        <a href="${basePath}" ${currentPath === basePath || currentPath === basePath + 'index.html' ? 'class="active"' : ''}>Home</a>
        <a href="${basePath}products/" ${currentPath.includes('/products') ? 'class="active"' : ''}>Shop</a>
        <a href="${basePath}#rack">The Rack</a>
        <a href="${basePath}about/" ${currentPath.includes('/about') ? 'class="active"' : ''}>About</a>
        <a href="${basePath}contact/" ${currentPath.includes('/contact') ? 'class="active"' : ''}>Contact</a>
        <div class="mobile-nav-divider"></div>
        <a href="${basePath}account/" ${currentPath.includes('/account') ? 'class="active"' : ''}>Account</a>
        <a href="${basePath}cart/" ${currentPath.includes('/cart') ? 'class="active"' : ''} style="display:flex;align-items:center;justify-content:space-between">
          <span>Cart</span>
          <span class="cart-badge" aria-label="cart items" style="display:none;position:static">0</span>
        </a>
        <div id="mobile-nav-admin-slot"></div>
      </div>
      <div class="mobile-nav-footer">
        <div class="mobile-nav-actions">
          <button class="btn btn-secondary btn-sm" id="mobile-theme-btn" style="flex:1">Toggle Theme</button>
        </div>
      </div>
    </nav>

    <!-- Search dropdown -->
    <div class="search-overlay hidden" id="search-overlay" role="dialog" aria-modal="true" aria-label="Search products">
      <button class="search-page-close" id="search-close" aria-label="Close search">✕</button>
      <div class="search-panel">
        <div class="search-input-wrap">
          <input type="search" id="search-input" placeholder="Search products..." autocomplete="off" aria-label="Search products">
        </div>
        <div class="search-results" id="search-results"></div>
      </div>
    </div>
  `;

  updateThemeIcon();
  updateCartBadgesAsync();
  loadAuthState();

  // Prefetch shop products on hover so the shop page loads instantly
  navPlaceholder.querySelectorAll('a[href*="products/"]').forEach(link => {
    link.addEventListener('mouseenter', () => {
      import('../lib/api.js').then(({ prefetchProducts }) => prefetchProducts()).catch(() => {});
    }, { once: true });
  });

  // Theme
  document.getElementById('theme-btn')?.addEventListener('click', () => { toggleTheme(); updateThemeIcon(); });
  document.getElementById('mobile-theme-btn')?.addEventListener('click', () => { toggleTheme(); updateThemeIcon(); });

  // Hamburger
  document.getElementById('hamburger-btn')?.addEventListener('click', openMobileNav);
  document.getElementById('mobile-nav-close')?.addEventListener('click', closeMobileNav);
  document.getElementById('mobile-nav-overlay')?.addEventListener('click', closeMobileNav);

  // Search
  document.getElementById('search-btn')?.addEventListener('click', (e) => { e.stopPropagation(); openSearch(); });
  document.getElementById('search-close')?.addEventListener('click', closeSearch);

  // Clicking anywhere outside the search panel closes it (but keeps whatever
  // was typed so it's still there next time it's opened).
  document.getElementById('search-overlay')?.addEventListener('mousedown', (e) => {
    if (e.target.id === 'search-overlay') closeSearch();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeMobileNav(); closeSearch(); }
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); openSearch(); }
  });

  initSearch();
}

async function updateCartBadgesAsync() {
  try {
    const { updateCartBadges } = await import('../lib/cart.js');
    updateCartBadges();
  } catch { /* supabase unavailable — cart badge stays hidden */ }
}

function updateThemeIcon() {
  const theme = getTheme();
  const sun = document.getElementById('theme-icon-sun');
  const moon = document.getElementById('theme-icon-moon');
  if (sun) sun.style.display = theme === 'dark' ? 'block' : 'none';
  if (moon) moon.style.display = theme === 'light' ? 'block' : 'none';
}

function openMobileNav() {
  const nav = document.getElementById('mobile-nav');
  const overlay = document.getElementById('mobile-nav-overlay');
  const btn = document.getElementById('hamburger-btn');
  nav?.classList.add('open');
  overlay?.classList.add('open');
  btn?.classList.add('open');
  btn?.setAttribute('aria-expanded', 'true');
  document.body.classList.add('nav-open');
  nav?.querySelector('a')?.focus();
}

function closeMobileNav() {
  const nav = document.getElementById('mobile-nav');
  const overlay = document.getElementById('mobile-nav-overlay');
  const btn = document.getElementById('hamburger-btn');
  nav?.classList.remove('open');
  overlay?.classList.remove('open');
  btn?.classList.remove('open');
  btn?.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('nav-open');
}

const SEARCH_HISTORY_KEY = 'cent_search_history';
const SEARCH_HISTORY_MAX = 8;
const SEARCH_HISTORY_SHOWN = 5;

function getSearchHistory() {
  try { return JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) || '[]'); }
  catch { return []; }
}

function addToSearchHistory(query) {
  const q = query.trim();
  if (!q) return;
  let history = getSearchHistory().filter(h => h.toLowerCase() !== q.toLowerCase());
  history.unshift(q);
  history = history.slice(0, SEARCH_HISTORY_MAX);
  try { localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(history)); } catch { /* storage unavailable */ }
}

function openSearch() {
  document.getElementById('search-overlay')?.classList.remove('hidden');
  const input = document.getElementById('search-input');
  input?.focus();
  // Re-show whatever state matches the current input value (typed text is
  // preserved across opens/closes, so this restores results or history).
  if (input && !input.value.trim()) renderSearchHistory();
}

function closeSearch() {
  document.getElementById('search-overlay')?.classList.add('hidden');
  // Deliberately don't clear the input or results — if the user was mid-type
  // and tapped outside by accident, reopening search should pick up right
  // where they left off.
}

function renderSearchHistory() {
  const results = document.getElementById('search-results');
  if (!results) return;
  const history = getSearchHistory().slice(0, SEARCH_HISTORY_SHOWN);
  if (!history.length) { results.innerHTML = ''; return; }
  results.innerHTML = `
    <div class="search-history-label">Recent Searches</div>
    ${history.map(q => `
      <button type="button" class="search-history-item" data-query="${q.replace(/"/g, '&quot;')}">
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M12 6v6l4 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/></svg>
        <span>${q}</span>
      </button>
    `).join('')}
  `;
  results.querySelectorAll('.search-history-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById('search-input');
      if (!input) return;
      input.value = btn.dataset.query;
      input.dispatchEvent(new Event('input'));
      input.focus();
    });
  });
}

function initSearch() {
  const input = document.getElementById('search-input');
  const results = document.getElementById('search-results');
  if (!input || !results) return;

  const doSearch = debounce(async (q) => {
    if (!q.trim()) { renderSearchHistory(); return; }
    results.innerHTML = '<p style="color:var(--text-muted);font-size:var(--text-sm)">Searching...</p>';
    try {
      const { searchProducts } = await import('../lib/api.js');
      const products = await searchProducts(q);
      if (!products.length) {
        results.innerHTML = '<p style="color:var(--text-muted);font-size:var(--text-sm)">No products found.</p>';
        return;
      }
      results.innerHTML = products.map(p => `
        <a href="${pageUrl(`product/?slug=${p.slug}`)}" class="search-result-item" data-query="${q.replace(/"/g, '&quot;')}">
          <img src="${p.primaryImage || ''}" alt="${p.name}" class="search-result-img" loading="lazy"
            onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2248%22 height=%2264%22%3E%3Crect width=%2248%22 height=%2264%22 fill=%22%23161616%22/%3E%3C/svg%3E'">
          <div>
            <div style="font-weight:600;font-size:var(--text-sm);color:var(--text-primary)">${p.name}</div>
            <div style="font-size:var(--text-xs);color:var(--text-muted)">${p.categories?.name || ''}</div>
            <div style="font-size:var(--text-sm);font-weight:700;margin-top:2px">${p.minPrice ? formatRWF(p.minPrice) : 'N/A'}</div>
          </div>
        </a>
      `).join('');
      results.querySelectorAll('.search-result-item').forEach(a => {
        a.addEventListener('click', () => addToSearchHistory(a.dataset.query));
      });
    } catch {
      results.innerHTML = '<p style="color:var(--text-muted);font-size:var(--text-sm)">Search failed.</p>';
    }
  }, 300);

  input.addEventListener('input', (e) => doSearch(e.target.value));
  input.addEventListener('focus', () => { if (!input.value.trim()) renderSearchHistory(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && input.value.trim()) addToSearchHistory(input.value);
  });

  if (!input.value.trim()) renderSearchHistory();
}

async function loadAuthState() {
  try {
    const { getCurrentProfile, getPendingOrderForUser, getSession, resendVerificationEmail } = await import('../lib/auth.js');
    const session = await getSession();
    if (session?.user && !session.user.email_confirmed_at && !sessionStorage.getItem('cent_verify_banner_dismissed')) {
      const navEl = document.getElementById('nav-placeholder');
      if (navEl && !document.getElementById('verify-email-banner')) {
        navEl.insertAdjacentHTML('afterend', `
          <div id="verify-email-banner" style="background:var(--warning);color:#1a1a0a;padding:var(--space-3) var(--space-4);display:flex;align-items:center;justify-content:center;gap:var(--space-3);flex-wrap:wrap;font-size:var(--text-sm);font-weight:600;text-align:center">
            <span>Verify your email to unlock checkout.</span>
            <a href="mailto:" style="color:inherit;text-decoration:underline">Open Email App</a>
            <button id="verify-banner-resend" style="background:none;border:none;color:inherit;text-decoration:underline;cursor:pointer;font:inherit;font-weight:600;padding:0">Resend Email</button>
            <button id="verify-banner-close" aria-label="Dismiss" style="background:none;border:none;color:inherit;cursor:pointer;font-size:16px;line-height:1;padding:0 0 0 var(--space-2)">✕</button>
          </div>
        `);
        document.getElementById('verify-banner-close')?.addEventListener('click', () => {
          document.getElementById('verify-email-banner')?.remove();
          sessionStorage.setItem('cent_verify_banner_dismissed', '1');
        });
        document.getElementById('verify-banner-resend')?.addEventListener('click', async () => {
          try {
            await resendVerificationEmail(session.user.email);
            const { toast } = await import('../lib/utils.js');
            toast.success('Verification email sent — check your inbox.');
          } catch (err) {
            const { toast } = await import('../lib/utils.js');
            toast.error(err.message || 'Could not resend email.');
          }
        });
      }
    }

    const profile = await getCurrentProfile();
    if (!profile) return;

    if (profile.role === 'admin') {
      const btn = document.getElementById('account-btn');
      if (btn) { btn.href = pageUrl('admin/'); btn.title = 'Admin Dashboard'; }
      const slot = document.getElementById('mobile-nav-admin-slot');
      if (slot) slot.innerHTML = `<a href="${pageUrl('admin/')}">Admin Dashboard</a>`;
    }

    // Swap the generic account icon for the user's initials once we know who they are
    const accountBtn = document.getElementById('account-btn');
    const name = profile.full_name || profile.email;
    if (accountBtn && name) {
      const initials = name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
      accountBtn.innerHTML = `<span class="nav-avatar">${initials}</span>`;
    }

    // Pending order pulse dot
    const { supabase: sb } = await import('../lib/supabase.js');
    const { data: customer } = await sb.from('customers').select('id').eq('profile_id', profile.id).maybeSingle();
    if (customer) {
      const pending = await getPendingOrderForUser(customer.id);
      if (pending) {
        const btn = document.getElementById('account-btn');
        if (btn) {
          const dot = document.createElement('span');
          dot.className = 'pulse-dot';
          btn.appendChild(dot);
        }
      }
    }
  } catch { /* not logged in or supabase unavailable */ }
}

async function loadAnnouncement(container) {
  if (!container || sessionStorage.getItem('cent_announcement_dismissed')) return;
  try {
    const { getSiteSection } = await import('../lib/api.js');
    const section = await getSiteSection('announcement_bar');
    if (!section?.body) return;
    container.innerHTML = `
      <div class="announcement-bar">
        <span>${section.body}</span>
        <button class="close-btn" aria-label="Dismiss">✕</button>
      </div>
    `;
    container.querySelector('.close-btn')?.addEventListener('click', () => {
      container.innerHTML = '';
      sessionStorage.setItem('cent_announcement_dismissed', '1');
    });
  } catch { /* no announcement — supabase unreachable */ }
}
