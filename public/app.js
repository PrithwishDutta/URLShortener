const $ = (id) => document.getElementById(id);
let password = sessionStorage.getItem('password') || '';
let current = null;
let qrObjectUrl = null;

// textContent only: URLs and referrers are untrusted input.
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

async function api(path, options = {}) {
  const res = await fetch('/api' + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', 'x-admin-password': password },
  });
  if (res.ok) return res;
  const body = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 429) showLogin(password ? body.error : '');
  throw new Error(body.error || 'Request failed');
}

function showLogin(message) {
  $('app').hidden = true;
  $('login').hidden = false;
  $('login-error').textContent = message === 'Password required' ? 'Wrong password.' : message;
}

async function loadLinks() {
  const links = await (await api('/links')).json();
  $('login').hidden = true;
  $('app').hidden = false;
  $('empty').hidden = links.length > 0;
  $('links').replaceChildren(...links.map(renderLink));
}

function renderLink(link) {
  const expired = link.expiresAt && link.expiresAt < Date.now();
  const copy = el('button', { type: 'button', className: 'ghost', textContent: 'Copy' });
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(link.shortUrl); copy.textContent = 'Copied'; }
    catch { prompt('Copy this link:', link.shortUrl); }
  };
  const stats = el('button', { type: 'button', textContent: 'Stats & QR' });
  stats.onclick = async () => { await loadLinks(); await showStats(link.code, true); };
  const remove = el('button', { type: 'button', className: 'ghost', textContent: 'Delete' });
  remove.onclick = async () => {
    if (!confirm(`Delete ${link.shortUrl} and its analytics?`)) return;
    await api('/links/' + link.code, { method: 'DELETE' });
    if (current === link.code) $('detail').hidden = true;
    loadLinks();
  };
  return el('li', {},
    el('div', { className: 'info' },
      el('a', { href: link.shortUrl, target: '_blank', rel: 'noopener', textContent: link.shortUrl }),
      el('p', { className: 'muted truncate', textContent: link.url, title: link.url }),
      el('small', { className: 'muted', textContent:
        `${link.clicks} click${link.clicks === 1 ? '' : 's'}${expired ? ' · expired' : link.expiresAt ? ' · expires ' + new Date(link.expiresAt).toLocaleDateString() : ''}` })),
    el('div', { className: 'row' }, copy, stats, remove));
}

async function showStats(code, scroll) {
  current = code;
  const s = await (await api(`/links/${code}/stats?days=${$('range').value}`)).json();
  $('detail').hidden = false;
  $('detail-title').textContent = '/' + s.code;
  $('detail-url').textContent = s.url;
  $('total').textContent = s.total;
  $('total-label').textContent = `clicks in the last ${s.days} days` + (s.bots ? ` (plus ${s.bots} from bots)` : '');

  const max = Math.max(1, ...s.daily.map((d) => d.clicks));
  $('chart').replaceChildren(...s.daily.map((d) => {
    const bar = el('div', { title: `${d.date}: ${d.clicks}` });
    bar.style.height = d.clicks ? Math.max(3, (d.clicks / max) * 100) + '%' : '1px';
    return bar;
  }));
  $('chart').ariaLabel = `Daily clicks, peak ${max}`;
  $('from').textContent = s.daily[0].date;
  $('to').textContent = s.daily.at(-1).date + ' (UTC)';

  const groups = [['Referrers', s.referrers], ['Devices', s.devices], ['Browsers', s.browsers], ['Operating systems', s.systems], ['Link vs QR', s.sources]];
  $('breakdowns').replaceChildren(...groups.map(([title, rows]) => el('div', {},
    el('h3', { textContent: title }),
    el('ul', {}, ...(rows.length ? rows.map((r) => {
      const li = el('li', {}, el('span', { textContent: r.name }), el('b', { textContent: r.clicks }));
      const pct = (r.clicks / s.total) * 100;
      li.style.background = `linear-gradient(90deg, var(--soft) ${pct}%, transparent ${pct}%)`;
      return li;
    }) : [el('li', { className: 'muted', textContent: 'No data yet' })])))));

  // The QR endpoint needs the password header, so fetch it as a blob.
  const blob = await (await api(`/links/${code}/qr`)).blob();
  URL.revokeObjectURL(qrObjectUrl);
  qrObjectUrl = URL.createObjectURL(blob);
  $('qr').src = qrObjectUrl;
  if (scroll) $('detail').scrollIntoView({ behavior: 'smooth' });
}

async function download(format) {
  const blob = await (await api(`/links/${current}/qr?format=${format}`)).blob();
  const href = URL.createObjectURL(blob);
  el('a', { href, download: `qr-${current}.${format}` }).click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

$('login').onsubmit = async (e) => {
  e.preventDefault();
  password = $('password').value;
  sessionStorage.setItem('password', password);
  await loadLinks().catch(() => {});
};

$('create').onsubmit = async (e) => {
  e.preventDefault();
  $('create-error').textContent = '';
  $('created').textContent = '';
  try {
    const res = await api('/links', { method: 'POST', body: JSON.stringify({
      url: $('url').value, alias: $('alias').value, expiresInDays: $('expiry').value,
    }) });
    const link = await res.json();
    e.target.reset();
    $('created').replaceChildren('Created: ', el('a', { href: link.shortUrl, target: '_blank', rel: 'noopener', textContent: link.shortUrl }));
    await loadLinks();
    await showStats(link.code);
  } catch (err) {
    $('create-error').textContent = err.message;
  }
};

$('range').onchange = () => showStats(current);
$('png').onclick = () => download('png');
$('svg').onclick = () => download('svg');

loadLinks().catch(() => {});
