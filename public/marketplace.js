// ══════════════════════ MARKETPLACE PAGE ══════════════════════
// Standalone page logic (loaded after script.js, which provides req(), renderCard(), loadMarket(),
// loadMarketCategories(), openModal(), etc. — this file only adds search/sort on top of those).


// ── Friendly category URLs ────────────────────────────────────────────────
// /marketplace/whatsapp, /logs/gmail and /marketplace?category=Gmail all work.
function catSlug(name) {
  return String(name || '').toLowerCase().trim().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
function wantedCategoryFromUrl() {
  const q = new URLSearchParams(window.location.search).get('category');
  if (q) return q;
  const parts = window.location.pathname.split('/').filter(Boolean);
  // ['marketplace','whatsapp'] or ['logs','gmail']
  return parts.length > 1 ? decodeURIComponent(parts[1]) : '';
}
function syncCategoryUrl(cat) {
  const base = window.location.pathname.split('/').filter(Boolean)[0] || 'marketplace';
  const url = (!cat || cat === 'all') ? `/${base}` : `/${base}/${catSlug(cat)}`;
  try { history.replaceState(null, '', url); } catch (e) {}
}

// Layout for the category sections: each category gets its own block, and the grid inside it wraps like the old one.
(function () {
  var s = document.createElement('style');
  s.textContent = '.mkt-cat-block{grid-column:1/-1;display:block}' +
    '.mkt-cat-head{font-weight:700;font-size:18px;margin:18px 0 8px;display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}' +
    '.mkt-cat-head small{font-weight:400;opacity:.7;font-size:13px}' +
    '.mkt-cat-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}' +
    '.mkt-cat-cards .prod-card{padding:8px}' +
    '.mkt-cat-cards .prod-img,.mkt-cat-cards .prod-img-ph{height:120px;aspect-ratio:auto}' +
    '.mkt-cat-cards .prod-img img{width:100%;height:100%;object-fit:cover}' +
    '.mkt-cat-cards .prod-body{padding:8px 2px 0}' +
    '.mkt-cat-cards .prod-title{font-size:14px;line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}' +
    '.mkt-cat-cards .prod-desc{font-size:12px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}' +
    '.mkt-cat-cards .prod-price{font-size:15px}' +
    '.mkt-cat-cards .prod-select-btn{padding:8px 6px;font-size:13px}' +
    '.mkt-more{display:block;margin:14px auto 6px;padding:10px 18px;border-radius:10px;border:1px solid var(--border2,#2e2e42);background:var(--card,#131320);color:inherit;cursor:pointer}';
  document.head.appendChild(s);
})();

const MKT_PAGE = 12;          // listings shown per category before "View more"
let mktShown = {};            // category key -> how many are visible
let mktSig = '';              // last filter state, so "View more" resets when filters change

// Groups all listings by category, so Marketplace 1 and 2-4 items with the same category sit together.
function renderGroupedMarket(items) {
  const sig = [mktCategory, mktSearch, mktSort].join('|');
  if (sig !== mktSig) { mktShown = {}; mktSig = sig; }
  const groups = new Map();
  items.forEach(it => {
    const name = String(it.category || 'Other').trim() || 'Other';
    const key = name.toLowerCase();
    if (!groups.has(key)) groups.set(key, { key, name, items: [] });
    groups.get(key).items.push(it);
  });
  // Best-selling categories first (sum of purchases in each), then by name. Best sellers also lead inside each category.
  groups.forEach(g => { g.score = g.items.reduce((s, it) => s + (Number(it.soldCount) || 0), 0); });
  if (mktSort === 'default') groups.forEach(g => g.items.sort((a, b) => (Number(b.soldCount) || 0) - (Number(a.soldCount) || 0)));
  const ordered = [...groups.values()].sort((a, b) => (b.score - a.score) || a.name.localeCompare(b.name));
  return ordered.map(g => {
    const n = mktShown[g.key] || MKT_PAGE;
    const shown = g.items.slice(0, n);
    const left = g.items.length - shown.length;
    return `<div class="mkt-cat-block">
      <div class="mkt-cat-head">${esc(g.name)} <small>${g.items.length} listing${g.items.length === 1 ? '' : 's'}</small></div>
      <div class="mkt-cat-cards">${shown.map(renderCard).join('')}</div>
      ${left > 0 ? `<button type="button" class="mkt-more" data-mkt-key="${esc(g.key)}" onclick="mktShowMore(this.dataset.mktKey)">View more (${left} left)</button>` : ''}
    </div>`;
  }).join('');
}
function mktShowMore(key) {
  mktShown[key] = (mktShown[key] || MKT_PAGE) + MKT_PAGE;
  applyMarketFilters();
}

let mktCategory = 'all';
let mktSearch = '';
let mktSort = 'default';

async function initMarketplacePage() {
  // Marketplace 1 status and Marketplace 2-4 listings load at the same time, so every product shows in one grid.
  const extP = loadExternalMarket();
  const statusP = req('/api/market/status', 'GET', null, false).catch(() => null);
  const [s] = await Promise.all([statusP, extP]);
  if (s && s.market1Enabled === false) {
    if (typeof showMarket1Maintenance === 'function') showMarket1Maintenance(s.maintenanceMessage);
    appendExternalMarketCards();
    return;
  }

  const wanted = wantedCategoryFromUrl();
  const ok = await loadMarket('all');
  if (!ok) { appendExternalMarketCards(); return; } // Marketplace 1 disabled or failed: still show Marketplace 2-4

  if (wanted) {
    const match = [...new Set([...(allMarketLogs || []), ...extMarketItems].map(i => i.category).filter(Boolean))]
      .find(c => c.toLowerCase() === wanted.toLowerCase() || catSlug(c) === catSlug(wanted));
    if (match) {
      mktCategory = match;
      const label = document.getElementById('catDropdownLabel');
      if (label) label.textContent = match;
    }
  }
  renderMktChips();
  applyMarketFilters();
  const itemId = new URLSearchParams(window.location.search).get('item');
  if (itemId && (allMarketLogs || []).some(item => String(item._id) === itemId)) setTimeout(() => openModal(itemId), 80);
}

// Builds one-tap chips from the categories that actually have listings, so buyers can pick a
// market without opening the dropdown.
function renderMktChips() {
  const box = document.getElementById('mktChips');
  if (!box) return;
  const cats = [...new Set([...(allMarketLogs || []), ...extMarketItems].map(i => i.category).filter(Boolean))].sort();
  box.innerHTML = [['all', 'All'], ...cats.map(c => [c, c])]
    .map(([val, label]) =>
      `<button type="button" class="mkt-chip${val === mktCategory ? ' active' : ''}" data-chip="${esc(val)}" onclick="pickMktChip('${esc(String(val)).replace(/'/g, "\\'")}')">${esc(label)}</button>`)
    .join('');
}

function pickMktChip(cat) {
  mktCategory = cat;
  syncCategoryUrl(cat);
  document.querySelectorAll('.mkt-chip').forEach(b => b.classList.toggle('active', b.dataset.chip === cat));
  // keep the dropdown label in sync so the two controls never disagree
  const label = document.getElementById('catDropdownLabel');
  if (label) label.textContent = cat === 'all' ? 'All Categories' : cat;
  applyMarketFilters();
}


function onMktSearchInput() {
  mktSearch = document.getElementById('mktSearchInput').value.trim().toLowerCase();
  // Typing is a relevance question — switch the sort to Best Match automatically the first time
  // someone searches, so the closest matches come first instead of whatever "Featured" order was.
  const sel = document.getElementById('mktSortSelect');
  if (sel && mktSearch && mktSort === 'default') { mktSort = 'relevance'; sel.value = 'relevance'; }
  if (sel && !mktSearch && mktSort === 'relevance') { mktSort = 'default'; sel.value = 'default'; }
  applyMarketFilters();
}

function onMktSortChange() {
  mktSort = document.getElementById('mktSortSelect').value;
  applyMarketFilters();
}

// Overrides script.js's version: instead of re-fetching from the server on every category click,
// just re-filter the already-loaded list client-side — instant, and composes cleanly with the
// search box and sort dropdown instead of fighting them.
function filterMarket(cat, btn) {
  document.querySelectorAll('.cat-opt').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('catDropdownLabel').textContent = btn.textContent;
  closeCatDropdown();
  mktCategory = cat;
  syncCategoryUrl(cat);
  document.querySelectorAll('.mkt-chip').forEach(b => b.classList.toggle('active', b.dataset.chip === cat));
  applyMarketFilters();
}

// How well one listing matches the current search text: title beats category beats description,
// and an exact/prefix hit on the title ranks above a hit buried in the middle of it.
function mktRelevance(item) {
  if (!mktSearch) return 0;
  const q = mktSearch;
  const title = String(item.title || '').toLowerCase();
  const cat = String(item.category || '').toLowerCase();
  const desc = String(item.description || '').toLowerCase();
  let score = 0;
  if (title === q) score += 100;
  if (title.startsWith(q)) score += 60;
  if (title.includes(q)) score += 40;
  if (cat === q) score += 30; else if (cat.includes(q)) score += 15;
  if (desc.includes(q)) score += 8;
  // every word of a multi-word query that lands somewhere adds a little more
  q.split(/\s+/).filter(Boolean).forEach(w => {
    if (title.includes(w)) score += 6;
    if (cat.includes(w)) score += 3;
    if (desc.includes(w)) score += 1;
  });
  return score;
}

function applyMarketFilters() {
  // Marketplace 1 listings first, then Marketplace 2-4 listings, all in the same grid.
  let items = [...(allMarketLogs || []), ...(extMarketItems || [])];

  if (mktCategory !== 'all') items = items.filter(i => i.category === mktCategory);
  if (mktSearch) {
    items = items.filter(i => `${i.title} ${i.description} ${i.category}`.toLowerCase().includes(mktSearch));
  }
  if (mktSort === 'relevance') {
    items.sort((a, b) => mktRelevance(b) - mktRelevance(a)
      || new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  }
  else if (mktSort === 'price-asc') items.sort((a, b) => (a.priceFrom ?? a.price ?? 0) - (b.priceFrom ?? b.price ?? 0));
  else if (mktSort === 'price-desc') items.sort((a, b) => (b.priceFrom ?? b.price ?? 0) - (a.priceFrom ?? a.price ?? 0));
  else if (mktSort === 'newest') items.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

  const grid = document.getElementById('marketGrid');
  const total = (allMarketLogs || []).length + (extMarketItems || []).length;
  try {
    grid.innerHTML = items.length ? renderGroupedMarket(items) : '<div class="no-items">No listings match your search</div>';
  } catch (e) {
    // A bad field on one specific listing shouldn't take the whole grid down with it — this at
    // least shows something explicit instead of leaving whatever was on screen before, or an
    // uncaught error that breaks further clicks on the page.
    grid.innerHTML = '<div class="no-items">Something went wrong showing these listings — please refresh.</div>';
    reportClientError(`applyMarketFilters render failed: ${e.message}`, window.location.href, null, null);
  }
  const countEl = document.getElementById('mktResultCount');
  if (countEl) countEl.textContent = (mktSearch || mktCategory !== 'all')
    ? `Showing ${items.length} of ${total} listings`
    : `${total} listing${total === 1 ? '' : 's'} available`;
}
