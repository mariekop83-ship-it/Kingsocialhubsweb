// Fund wallet: one box per payment method, then amount, then Continue.
(function () {
  var NAMES = { flutterwave: 'Flutterwave', paystack: 'Paystack', korapay: 'Korapay', bachs: 'Bachs' };
  var el = function (id) { return document.getElementById(id); };
  var shown = function (id) { var x = el(id); return x && x.style.display !== 'none'; };

  async function render(screen) {
    var host = document.createElement('div'); host.id = 'payBlocks'; screen.appendChild(host);
    host.textContent = 'Loading payment methods…';
    var m;
    try {
      var t = localStorage.getItem('ksl_token');
      var r = await fetch('/api/deposit/payment-methods', { headers: t ? { Authorization: 'Bearer ' + t } : {} });
      if (!r.ok) throw new Error();
      m = await r.json();
    } catch (e) { host.remove(); return; } // the old two cards stay usable
    window.KLS_PAY_CURRENCY = m.payCurrency; window.KLS_GATEWAYS = m.gateways; window.KLS_VA_GATEWAYS = m.vaGateways;
    var list = [];
    if (m.virtualaccount && m.virtualaccount.enabled) Object.keys(m.vaGateways || {}).forEach(function (g) {
      if (m.vaGateways[g]) list.push({ va: true, g: g, title: NAMES[g] + ' Virtual Account', tag: 'Permanent · use anytime',
        text: 'You get your own bank account number. Transfer to it from your bank app whenever you like and your wallet is credited. Save it and reuse it.' });
    });
    if (!m.paymentlink || m.paymentlink.enabled) Object.keys(m.gateways || {}).forEach(function (g) {
      if (m.gateways[g].enabled && m.gateways[g].available) list.push({ g: g, title: NAMES[g] || g, tag: 'One-time payment',
        text: 'Opens a secure ' + (NAMES[g] || g) + ' payment page for this payment only. Start again here for your next top-up.' });
    });
    if (!list.length) { host.remove(); return; }
    screen.classList.add('pb-on');
    host.textContent = '';
    var steps = document.createElement('ol'); steps.className = 'pb-steps';
    ['Tap a green box to choose how to pay', 'Enter the amount', 'Tap Continue'].forEach(function (s) { var li = document.createElement('li'); li.textContent = s; steps.appendChild(li); });
    host.appendChild(steps);
    list.forEach(function (x) {
      var card = document.createElement('div'); card.className = 'pb-card';
      card.innerHTML = '<button type="button" class="pb-head"><b></b><span></span><small></small><em>Tap here to pay &rarr;</em></button><div class="pb-body" hidden></div>';
      card.querySelector('b').textContent = x.title; card.querySelector('span').textContent = x.tag; card.querySelector('small').textContent = x.text;
      card.querySelector('.pb-head').onclick = function () { open(card, x, m.payCurrency === 'USD'); };
      host.appendChild(card);
    });
  }

  function open(card, x, usd) {
    document.querySelectorAll('.pb-body').forEach(function (b) { b.hidden = true; b.textContent = ''; b.parentNode.classList.remove('pb-open'); });
    card.classList.add('pb-open');
    var body = card.querySelector('.pb-body'), min = usd ? 1 : 100, sign = usd ? '$' : '₦';
    body.hidden = false;
    body.innerHTML = '<label>How much? (' + sign + ')</label><input type="number" inputmode="decimal" min="' + min + '"><p></p><button type="button" class="pb-go">Continue</button>';
    var input = body.querySelector('input'), note = body.querySelector('p');
    input.oninput = function () {
      var a = Number(input.value);
      if (x.va || usd || a < min) { note.textContent = ''; return; }
      var fee = a < 1000 ? 10 : a < 10000 ? 50 : 100;
      note.textContent = 'Fee ₦' + fee + ' · you pay ₦' + (a + fee).toLocaleString('en-NG');
    };
    body.querySelector('.pb-go').onclick = function () {
      var a = Number(input.value);
      if (!(a >= min)) { note.textContent = 'Enter at least ' + sign + min; return; }
      if (x.va) return virtualAccount(x.g);
      depGoPL(); selectedGateway = x.g; renderGatewayChooser(window.KLS_GATEWAYS, x.g);
      el('depPlAmountInput').value = a;
      startPaymentLinkCheckout();
      if (shown('depPlConfirmStep')) createPaymentLink();
    };
    input.focus();
  }

  function virtualAccount(g) {
    selectedVAGateway = g;
    depGoVAWithPoller();
    var tries = 0, timer = setInterval(function () {
      if (++tries > 40 || shown('vaAccountCard') || shown('vaDisabledCard')) return clearInterval(timer);
      if (shown('vaGenerateCard') && !shown('vaLoadingState')) { clearInterval(timer); generateVirtualAccount(); }
    }, 300);
  }

  var css = document.createElement('style');
  css.textContent = '.pb-on #depChooseVA,.pb-on #depChoosePL{display:none!important}#payBlocks{display:grid;gap:12px;margin:14px 0}' +
    '.pb-card{border:1px solid rgba(34,197,94,.35);border-radius:18px;background:var(--card,#0e1511);overflow:hidden}' +
    '.pb-head{display:block;width:100%;text-align:left;background:none;border:0;color:var(--t1,#eafff1);padding:16px}' +
    '.pb-head b{display:block;font-size:19px}.pb-head span{display:inline-block;margin:6px 0;padding:3px 9px;border-radius:99px;background:rgba(34,197,94,.16);color:#22c55e;font-size:12px;font-weight:800}.pb-head small{display:block;font-size:13px;opacity:.75;line-height:1.5}' +
    '.pb-body{padding:0 16px 16px}.pb-body input{width:100%;box-sizing:border-box;padding:13px;margin:6px 0;border-radius:12px;border:1px solid #16532f;background:transparent;color:inherit;font-size:18px}.pb-go{width:100%;padding:14px;border:0;border-radius:12px;background:#16a34a;color:#fff;font-weight:900}';
  css.textContent += '.pb-card{border:2px solid #22c55e;box-shadow:0 0 14px rgba(34,197,94,.3)}.pb-head{cursor:pointer}.pb-head:active{background:rgba(34,197,94,.15)}' +
    '.pb-head em{display:block;margin-top:12px;padding:12px;border-radius:12px;background:#16a34a;color:#fff;text-align:center;font-style:normal;font-weight:900}.pb-open .pb-head em{display:none}' +
    '.pb-steps{margin:0;padding:14px 14px 14px 34px;border-radius:14px;background:rgba(34,197,94,.12);color:var(--t1,#eafff1);font-weight:700;line-height:1.9}';
  document.head.appendChild(css);
  // the funding page is loaded into the site later, so watch for it
  function check() { var s = el('depScreen0'); if (s && !el('payBlocks')) render(s); }
  new MutationObserver(check).observe(document.documentElement, { childList: true, subtree: true });
  check();
})();
