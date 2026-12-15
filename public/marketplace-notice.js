/* King Social Hub - marketplace entry notice ("Important Notice" box).
 *
 * Shown when a customer enters the marketplace (/marketplace and /logs).
 * Text comes from GET /api/marketplace-notice and is edited in Admin -> Marketplace notice.
 * All text is inserted with textContent (never HTML). Styled with the site's own CSS
 * variables, so it follows the dark / light themes.
 *
 * Frequency: 'session' = once per browser tab visit (re-shows if the admin changes the text),
 *            'every'   = each time the marketplace loads.
 */
(function () {
  'use strict';
  if (window.KSHMarketplaceNotice) return;

  var SESSION_KEY = 'ksh_mkt_notice_ack';
  var memoryAck = null;
  var openEl = null;
  var previousOverflow = '';

  function sessionAck() { try { return sessionStorage.getItem(SESSION_KEY); } catch (e) { return memoryAck; } }
  function setSessionAck(v) { memoryAck = v; try { sessionStorage.setItem(SESSION_KEY, v); } catch (e) { /* ignore */ } }

  function onMarketplace() { return /^\/(marketplace|logs)\/?$/.test(window.location.pathname); }

  // King Social Hub brand: green (#16a34a / #22c55e) on black. Fixed colours so the notice
  // always matches the brand, whichever theme the customer has chosen.
  var CSS = [
    '.kmn-overlay{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.72);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:18px;animation:kmnFade .2s ease}',
    '.kmn-card{width:100%;max-width:420px;max-height:calc(100vh - 36px);display:flex;flex-direction:column;background:#0b0d0c;color:#f1f5f9;border:1px solid rgba(34,197,94,.38);border-radius:22px;box-shadow:0 24px 60px rgba(0,0,0,.65),0 0 0 1px rgba(34,197,94,.10);overflow:hidden;font-family:inherit;animation:kmnPop .25s cubic-bezier(.2,.8,.2,1)}',
    '.kmn-head{flex-shrink:0;padding:22px 20px 18px;text-align:center;background:linear-gradient(135deg,#16a34a 0%,#15803d 100%);color:#fff;box-shadow:inset 0 -1px 0 rgba(255,255,255,.12)}',
    '.kmn-icon{font-size:40px;line-height:1;display:block;margin-bottom:8px}',
    '.kmn-title{margin:0;font-size:20px;font-weight:800;letter-spacing:.01em;color:#fff}',
    '.kmn-body{flex:1;overflow:auto;padding:18px 18px 4px;-webkit-overflow-scrolling:touch}',
    '.kmn-box{border:1px solid rgba(34,197,94,.22);background:#121614;border-radius:14px;padding:14px 15px;font-size:14.5px;line-height:1.6;color:#e5e7eb}',
    '.kmn-intro{margin:0 0 10px}',
    '.kmn-list{list-style:none;margin:0;padding:0}',
    '.kmn-list li{position:relative;padding-left:20px;margin:6px 0}',
    '.kmn-list li::before{content:"\\2022";position:absolute;left:4px;top:0;color:#22c55e;font-weight:900}',
    '.kmn-closing{margin:12px 0 0;font-weight:700;color:#4ade80}',
    '.kmn-foot{flex-shrink:0;padding:16px 18px 18px;display:flex;flex-direction:column;gap:10px}',
    '.kmn-accept{width:100%;border:none;border-radius:14px;padding:15px 16px;font:inherit;font-size:15.5px;font-weight:800;cursor:pointer;color:#fff;background:linear-gradient(135deg,#22c55e 0%,#16a34a 100%);box-shadow:0 8px 22px rgba(34,197,94,.35)}',
    '.kmn-accept:active{transform:scale(.985)}',
    '.kmn-back{background:none;border:none;font:inherit;font-size:14px;color:#9ca3af;cursor:pointer;padding:6px;text-align:center}',
    '.kmn-back:hover{color:#22c55e}',
    '.kmn-accept:focus-visible,.kmn-back:focus-visible{outline:2px solid #22c55e;outline-offset:2px}',
    '@keyframes kmnFade{from{opacity:0}to{opacity:1}}',
    '@keyframes kmnPop{from{opacity:0;transform:translateY(14px) scale(.97)}to{opacity:1;transform:none}}',
    '@media (prefers-reduced-motion:reduce){.kmn-overlay,.kmn-card{animation:none}}'
  ].join('\n');

  function injectCss() {
    if (document.getElementById('kmnStyle')) return;
    var st = document.createElement('style');
    st.id = 'kmnStyle';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  function close(afterClose) {
    if (openEl) { openEl.remove(); openEl = null; }
    document.body.style.overflow = previousOverflow;
    if (afterClose) afterClose();
  }

  // Builds and opens the box. `opts.preview` = true keeps the admin page in place (no navigation).
  function show(s, opts) {
    opts = opts || {};
    if (!document.body) return;
    injectCss();
    if (openEl) close();

    var overlay = el('div', 'kmn-overlay');
    overlay.setAttribute('role', 'presentation');
    var card = el('div', 'kmn-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'kmnTitle');

    var head = el('div', 'kmn-head');
    if (s.icon) head.appendChild(el('span', 'kmn-icon', s.icon));
    var title = el('h2', 'kmn-title', s.title || 'Important Notice');
    title.id = 'kmnTitle';
    head.appendChild(title);

    var body = el('div', 'kmn-body');
    var box = el('div', 'kmn-box');
    if (s.intro) box.appendChild(el('p', 'kmn-intro', s.intro));
    var bullets = Array.isArray(s.bullets) ? s.bullets.filter(Boolean) : [];
    if (bullets.length) {
      var ul = el('ul', 'kmn-list');
      bullets.forEach(function (b) { ul.appendChild(el('li', '', b)); });
      box.appendChild(ul);
    }
    if (s.closing) box.appendChild(el('p', 'kmn-closing', s.closing));
    body.appendChild(box);

    var foot = el('div', 'kmn-foot');
    var accept = el('button', 'kmn-accept', s.acceptButtonText || 'I Understand — Proceed');
    accept.type = 'button';
    accept.addEventListener('click', function () {
      if (!opts.preview) setSessionAck(String(s.version || 0));
      close();
    });
    var back = el('button', 'kmn-back', s.backButtonText || 'Go Back');
    back.type = 'button';
    back.addEventListener('click', function () {
      if (opts.preview) { close(); return; }
      close(function () {
        if (window.history.length > 1) window.history.back();
        else window.location.href = '/';
      });
    });

    foot.appendChild(accept);
    foot.appendChild(back);
    card.appendChild(head);
    card.appendChild(body);
    card.appendChild(foot);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    openEl = overlay;
    setTimeout(function () { accept.focus(); }, 50);
  }

  // Automatic showing on the marketplace only.
  function autoRun() {
    if (!onMarketplace()) return;
    fetch('/api/marketplace-notice', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (s) {
        if (!s || !s.enabled) return;
        var version = String(s.version || 0);
        if (s.displayFrequency !== 'every' && sessionAck() === version) return;
        show(s);
      })
      .catch(function () { /* notice is optional - never block the page */ });
  }

  window.KSHMarketplaceNotice = {
    show: show,
    preview: function (settings) { show(settings || {}, { preview: true }); },
    close: close
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(autoRun, 400); });
  else setTimeout(autoRun, 400);
})();
