// Server 1 / Server 2 chooser shown at the top of the one Buy Number page.
(function () {
  var two = location.pathname.indexOf('/buy-number-2') === 0;
  var css = document.createElement('style');
  css.textContent = '.ksh-service-tabs,#numTopBar{display:none!important}.wrap>#kshServers{order:0}' +
    '#kshServers{margin:0 0 14px;padding:14px;border-radius:18px;border:1px solid rgba(34,197,94,.3);background:#0b120e;color:#eafff1}' +
    '#kshServers h2{margin:0 0 10px;font-size:16px}#kshServers div{display:grid;grid-template-columns:1fr 1fr;gap:10px}' +
    '#kshServers a{display:block;padding:13px;border-radius:14px;border:2px solid #1e3a2a;color:#eafff1;text-decoration:none}' +
    '#kshServers a.on{border-color:#22c55e;background:rgba(34,197,94,.14)}#kshServers b{display:block;font-size:17px}#kshServers small{color:#86a894}';
  document.head.appendChild(css);
  var host = document.querySelector('main.rw, .wrap');
  if (!host) return;
  var box = document.createElement('section'); box.id = 'kshServers';
  var card = function (href, on, name, hint) { return '<a href="' + href + '"' + (on ? ' class="on" aria-current="page"' : '') + '><b>' + name + (on ? ' ✓' : '') + '</b><small>' + hint + '</small></a>'; };
  box.innerHTML = '<h2>Choose your server</h2><div>' + card('/buy-number-1', !two, 'Server 1', 'Keep a number for days') + card('/buy-number-2', two, 'Server 2', 'One-time SMS codes') + '</div>';
  // switching replaces the page, so Back does not bounce between servers
  box.addEventListener('click', function (e) { var a = e.target.closest('a'); if (a) { e.preventDefault(); location.replace(a.getAttribute('href')); } });
  host.insertBefore(box, host.firstChild);
})();
