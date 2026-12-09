// ══════════ MktRows: one shared marketplace layout for Marketplace 1, 2, 3 and 4 ══════════
//   • chip row:   All 4,833 · Facebook 48 · Instagram 30 …
//   • one gradient header per category (icon, name, count, "See less / See more")
//   • one row per product: icon, title, price "per item", quantity stepper, Buy
// Big categories render only the first rows and add the rest with "Show more", so the page stays fast.
//
// Items must look like: { id, title, price, stock, inStock, category, picture?, badge?, sold?, noQty? }
//   noQty:true hides the quantity stepper (Buy then opens that product's own page).
(function (w) {
  var CSS = [
    '.mr-chips{display:flex;gap:8px;overflow-x:auto;padding:4px 2px 10px;margin:0 0 6px;-webkit-overflow-scrolling:touch;scrollbar-width:none}',
    '.mr-chips::-webkit-scrollbar{display:none}',
    '.mr-chip{flex:0 0 auto;display:inline-flex;align-items:center;gap:8px;padding:9px 16px;border-radius:999px;border:2px solid var(--border,#d7deea);background:var(--card,#fff);color:var(--t1,#111827);font-weight:700;font-size:14px;cursor:pointer;white-space:nowrap}',
    '.mr-chip .mr-n{background:rgba(34,197,94,.16);color:var(--primary,#22c55e);border-radius:999px;padding:2px 8px;font-size:12px;font-weight:700}',
    '.mr-chip.active{border-color:var(--primary,#22c55e)}',
    '.mr-wrap{display:block!important;grid-column:1/-1;width:100%}',
    '.cards-grid>.mr-sec,.cards-grid>.mr-empty{grid-column:1/-1}',
    '.mr-sec{background:var(--card,#fff);border:1px solid var(--border,#e3e8f0);border-radius:18px;overflow:hidden;margin:0 0 16px}',
    '.mr-head{display:flex;align-items:center;gap:10px;padding:14px 16px;background:linear-gradient(90deg,#16a34a,#4ade80);color:#fff}',
    '.mr-ico{width:30px;height:30px;border-radius:50%;background:#fff;color:var(--primary,#22c55e);display:inline-flex;align-items:center;justify-content:center;font-weight:800;font-size:16px;flex:0 0 auto}',
    '.mr-name{font-weight:800;font-size:19px;line-height:1.1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.mr-cnt{background:rgba(255,255,255,.28);border-radius:999px;padding:2px 9px;font-size:13px;font-weight:700}',
    '.mr-toggle{margin-left:auto;border:0;border-radius:999px;background:rgba(255,255,255,.28);color:#fff;font-weight:700;font-size:13px;padding:7px 14px;cursor:pointer}',
    '.mr-closed .mr-list,.mr-closed .mr-more{display:none}',
    '.mr-row{display:flex;gap:12px;padding:16px;border-top:1px solid var(--border,#e9edf4);align-items:flex-start}',
    '.mr-row:first-child{border-top:0}',
    '.mr-pic{width:44px;height:44px;border-radius:12px;background:var(--primary,#22c55e);color:#fff;font-weight:800;font-size:20px;display:flex;align-items:center;justify-content:center;flex:0 0 auto;overflow:hidden}',
    '.mr-pic img{width:100%;height:100%;object-fit:cover}',
    '.mr-main{flex:1;min-width:0}',
    '.mr-title{font-weight:700;font-size:15px;line-height:1.4;color:var(--t1,#111827);word-break:break-word}',
    '.mr-badge{display:inline-block;margin-top:8px;background:#15803d;color:#fff;border-radius:6px;padding:3px 9px;font-size:11px;font-weight:800;letter-spacing:.3px;text-transform:uppercase}',
    '.mr-buy{display:flex;align-items:center;gap:10px;margin-top:12px;flex-wrap:wrap}',
    '.mr-price{flex:1 1 90px;min-width:90px;font-weight:800;font-size:18px;color:var(--primary,#22c55e);line-height:1.2}',
    '.mr-price small{display:block;font-weight:500;font-size:12px;color:var(--t2,#6b7280);margin-top:6px}',
    '.mr-out{color:#e74c3c}',
    '.mr-qty{display:inline-flex;align-items:center;background:rgba(34,197,94,.14);border-radius:12px;padding:2px}',
    '.mr-qty button{width:36px;height:40px;border:0;background:transparent;color:var(--primary,#22c55e);font-size:20px;font-weight:700;cursor:pointer}',
    '.mr-qty input{width:46px;height:40px;border:0;background:transparent;text-align:center;font-weight:700;font-size:16px;color:var(--t1,#111827);-moz-appearance:textfield}',
    '.mr-qty input::-webkit-outer-spin-button,.mr-qty input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}',
    '.mr-go{border:0;border-radius:12px;background:var(--primary,#22c55e);color:#fff;font-weight:800;font-size:16px;padding:0 24px;height:46px;cursor:pointer}',
    '.mr-go[disabled]{opacity:.5;cursor:not-allowed}',
    '.mr-more{display:block;width:calc(100% - 32px);margin:4px 16px 16px;padding:12px;border:1px solid var(--border,#d7deea);border-radius:12px;background:transparent;color:var(--primary,#22c55e);font-weight:700;cursor:pointer}',
    '.mr-empty{padding:40px 16px;text-align:center;color:var(--t2,#6b7280)}'
  ].join('');
  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  var S = { reg: {}, groups: {}, buy: null, money: null, step: 20 };
  var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var num = function (n) { return Number(n || 0).toLocaleString('en-US'); };
  var catName = function (i) { return String(i.category || 'Other').trim() || 'Other'; };
  var keyOf = function (n) { return String(n).trim().toLowerCase(); };
  var initial = function (n) { var c = String(n || '?').trim().charAt(0); return c ? c.toUpperCase() : '?'; };

  function groupItems(items) {
    var m = {}, order = [];
    items.forEach(function (it) {
      var k = keyOf(catName(it));
      if (!m[k]) { m[k] = { key: k, name: catName(it), items: [], score: 0 }; order.push(k); }
      m[k].items.push(it); m[k].score += Number(it.sold) || 0;
    });
    var arr = order.map(function (k) { return m[k]; });
    arr.forEach(function (g) {
      // In-stock first, then CHEAPEST at the top and the costliest at the bottom (unless the buyer picked "High to Low").
      var sel = document.getElementById('mktSortSelect');
      var dir = (sel && sel.value === 'price-desc') ? -1 : 1;
      var pr = function (x) { var n = Number(x.price); return (isFinite(n) && n > 0) ? n : Infinity; };
      g.items.sort(function (a, b) {
        var pa = pr(a), pb = pr(b);
        var byPrice = (pa === pb) ? 0 : (pa === Infinity ? 1 : (pb === Infinity ? -1 : (pa - pb) * dir));
        return (Number(!!b.inStock) - Number(!!a.inStock)) || byPrice || ((Number(b.sold) || 0) - (Number(a.sold) || 0));
      });
    });
    // Popular platforms always lead, in this order. Everything else keeps the usual popularity order.
    var PINNED = ['Facebook', 'TikTok', 'Instagram', 'Twitter'];
    var rank = function (g) { var i = PINNED.indexOf(g.name); return i === -1 ? PINNED.length : i; };
    arr.sort(function (a, b) {
      return (rank(a) - rank(b)) || (b.score - a.score) || (b.items.length - a.items.length) || a.name.localeCompare(b.name);
    });
    return arr;
  }

  // Chip row. `fn` is the NAME of a global function called with the category ('all' for everything).
  function chips(items, active, fn) {
    var one = function (val, label, n, on) {
      return '<button type="button" class="mr-chip' + (on ? ' active' : '') + '" data-chip="' + E(val) + '" onclick="' + fn + '(this.dataset.chip)">' + E(label) + ' <span class="mr-n">' + num(n) + '</span></button>';
    };
    var h = one('all', 'All', items.length, !active || active === 'all');
    groupItems(items).forEach(function (g) { h += one(g.name, g.name, g.items.length, active === g.name); });
    return h;
  }

  function row(it) {
    var out = !it.inStock;
    var max = Math.max(1, Math.min(Number(it.stock) || 1, 100));
    var pic = it.picture ? '<img src="' + E(it.picture) + '" alt="" loading="lazy" onerror="this.parentNode.textContent=\'' + E(initial(catName(it))) + '\'"/>' : E(initial(catName(it)));
    var act;
    if (out) act = '<button type="button" class="mr-go" disabled>Sold out</button>';
    else act = (it.noQty ? '' : '<div class="mr-qty"><button type="button" aria-label="Less" onclick="MktRows.step(this,-1)">\u2212</button>' +
      '<input type="number" inputmode="numeric" min="1" max="' + max + '" value="1" onchange="MktRows.clamp(this)"/>' +
      '<button type="button" aria-label="More" onclick="MktRows.step(this,1)">+</button></div>') +
      '<button type="button" class="mr-go" onclick="MktRows.buy(this)">Buy</button>';
    return '<div class="mr-row" data-id="' + E(it.id) + '"><span class="mr-pic">' + pic + '</span><div class="mr-main">' +
      '<div class="mr-title">' + E(it.title) + '</div>' + (it.badge ? '<span class="mr-badge">' + E(it.badge) + '</span>' : '') +
      '<div class="mr-buy"><div class="mr-price">' + (out ? '<span class="mr-out">Sold out</span>' : E(S.money(it.price))) + '<small>per item</small></div>' + act + '</div></div></div>';
  }

  function moreBtn(k, left) {
    return left > 0 ? '<button type="button" class="mr-more" data-k="' + E(k) + '" onclick="MktRows.more(this)">Show more (' + num(left) + ' left)</button>' : '';
  }

  // opts: { buy(item, qty), money(n), first }
  function sections(items, opts) {
    opts = opts || {};
    S.buy = opts.buy || null;
    S.money = opts.money || function (n) { return '\u20a6' + Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 2 }); };
    S.reg = {}; S.groups = {};
    var gs = groupItems(items);
    if (!gs.length) return '<div class="mr-empty">No products found</div>';
    var first = opts.first || (gs.length === 1 ? 30 : 10);
    return gs.map(function (g) {
      var n = Math.min(first, g.items.length);
      S.groups[g.key] = { items: g.items, shown: n };
      g.items.forEach(function (it) { S.reg[String(it.id)] = it; });
      return '<section class="mr-sec" data-k="' + E(g.key) + '"><header class="mr-head"><span class="mr-ico">' + E(initial(g.name)) + '</span>' +
        '<span class="mr-name">' + E(g.name) + '</span><span class="mr-cnt">' + num(g.items.length) + '</span>' +
        '<button type="button" class="mr-toggle" onclick="MktRows.toggle(this)">See less</button></header>' +
        '<div class="mr-list">' + g.items.slice(0, n).map(row).join('') + '</div>' + moreBtn(g.key, g.items.length - n) + '</section>';
    }).join('');
  }

  w.MktRows = {
    chips: chips, sections: sections,
    toggle: function (btn) {
      var sec = btn.closest('.mr-sec'); if (!sec) return;
      sec.classList.toggle('mr-closed');
      btn.textContent = sec.classList.contains('mr-closed') ? 'See more' : 'See less';
    },
    more: function (btn) {
      var g = S.groups[btn.getAttribute('data-k')]; if (!g) return;
      var next = g.items.slice(g.shown, g.shown + S.step);
      btn.parentNode.querySelector('.mr-list').insertAdjacentHTML('beforeend', next.map(row).join(''));
      g.shown += next.length;
      var left = g.items.length - g.shown;
      if (left > 0) btn.textContent = 'Show more (' + num(left) + ' left)'; else btn.remove();
    },
    clamp: function (inp) {
      var max = Number(inp.getAttribute('max')) || 100;
      inp.value = Math.max(1, Math.min(max, parseInt(inp.value, 10) || 1));
      return Number(inp.value);
    },
    step: function (btn, d) {
      var inp = btn.parentNode.querySelector('input'); if (!inp) return;
      inp.value = (parseInt(inp.value, 10) || 1) + d; MktRows.clamp(inp);
    },
    buy: function (btn) {
      var r = btn.closest('.mr-row'); if (!r) return;
      var it = S.reg[r.getAttribute('data-id')]; if (!it || !S.buy) return;
      var inp = r.querySelector('.mr-qty input');
      S.buy(it, inp ? MktRows.clamp(inp) : 1);
    }
  };
})(window);
