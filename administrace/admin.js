const $ = id => document.getElementById(id);
const units = [...window.ALEXANDRA_UNITS].sort((a, b) => a.id - b.id);
let parking = [];
let collection = 'units';
const parkingTypes = { outdoor:'Venkovní stání', covered:'Kryté stání', garage:'Garáž' };
const currentItems = () => collection === 'parking' ? parking : units;
const allItems = () => [...units, ...parking];
const states = { available: 'Volný', in_negotiation: 'V jednání', reserved: 'Rezervovaný', sold: 'Prodaný' };
const unitName = id => 'Byt ' + String(id).padStart(2, '0');
const itemName = id => typeof id === 'number' ? unitName(id) : parking.find(p=>p.id===id)?.label + ' (' + id + ')';
const meta = item => typeof item.id === 'number' ? [floorName(item.floor), item.layout] : [parkingTypes[item.type], new Intl.NumberFormat('cs-CZ').format(item.price) + ' Kč'];
const floorName = window.AlexandraFloorLabels.label;
const editDialog = $('edit');
let api, user, records, stopConnection, editor, timer, toastTimer;
let sessionVersion = 0, readVersion = 0;
let activeFilter = 'all', resetMode = false, signing = false, writing = false, connected = false, accessDeclined = false;
let awaitingConnection = false;

function message(element, value = '', kind = '') {
  element.textContent = value;
  element.dataset.kind = kind;
}
function busy(button, loading, text) {
  button.disabled = loading;
  button.setAttribute('aria-busy', String(loading));
  button.textContent = text;
}
function showView(view) {
  for (const id of ['boot', 'login', 'desk']) $(id).hidden = id !== view;
  $('session').hidden = !user || view === 'login';
}
function toast(value) {
  clearTimeout(toastTimer);
  $('toast').textContent = value;
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 4500);
}
function loginMode(reset) {
  resetMode = reset;
  $('password-field').hidden = reset;
  $('password').required = !reset;
  $('password').value = '';
  $('login-title').textContent = reset ? 'Nastavení hesla' : 'Přihlášení do správy';
  $('login-intro').textContent = reset ? 'Na e-mail správce pošleme odkaz pro nastavení nového hesla.' : 'Přehled bytů, parkování, rezervace a prodeje.';
  $('auth-mode').textContent = reset ? 'Zpět k přihlášení' : 'První přihlášení nebo zapomenuté heslo';
  busy($('auth-submit'), false, reset ? 'Poslat odkaz na e-mail' : 'Přihlásit se');
  message($('auth-message'));
}
$('auth-mode').onclick = () => { if (!signing) { loginMode(!resetMode); $('email').focus(); } };
$('auth-form').onsubmit = async event => {
  event.preventDefault();
  if (signing) return;
  signing = true;
  const reset = resetMode;
  const email = $('email').value.trim();
  message($('auth-message'));
  $('auth-mode').disabled = true;
  busy($('auth-submit'), true, reset ? 'Odesílání…' : 'Přihlašování…');
  try {
    if (reset) {
      await api.sendReset(email);
      message($('auth-message'), 'Pokud má tento e-mail přístup ke správě, dorazí na něj odkaz. Zkontrolujte také složku Spam.');
    } else {
      await api.login(email, $('password').value);
      $('password').value = '';
    }
  } catch (error) {
    const text = error.code === 'auth/too-many-requests' ? 'Příliš mnoho pokusů. Zkuste to za chvíli.' :
      error.code === 'auth/network-request-failed' ? 'Připojení se přerušilo. Zkuste to znovu.' :
      reset ? 'Odkaz se nepodařilo odeslat. Zkuste to znovu.' : 'Přihlášení se nezdařilo. Zkontrolujte e-mail a heslo.';
    message($('auth-message'), text, 'error');
  } finally {
    signing = false;
    $('auth-mode').disabled = false;
    busy($('auth-submit'), false, reset ? 'Poslat odkaz na e-mail' : 'Přihlásit se');
  }
};

function countText(n) { return collection === 'parking' ? n + ' míst' : n === 1 ? '1 byt' : n < 5 && n > 1 ? n + ' byty' : n + ' bytů'; }
function clearFilters() { activeFilter = 'all'; $('floor').value = ''; $('parking-type').value = ''; $('search').value = ''; }
function render() {
  if (!records) return;
  const items = currentItems();
  const counts = { all: items.length, available: 0, in_negotiation: 0, reserved: 0, sold: 0 };
  for (const item of items) counts[records[item.id].status]++;
  for (const button of $('counts').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.status === activeFilter));
    button.querySelector('strong').textContent = counts[button.dataset.status];
  }
  const query = $('search').value.trim().toLocaleLowerCase('cs').replace(/^byt\s*/u, '');
  const floor = Number($('floor').value);
  const type = $('parking-type').value;
  const visible = items.filter(unit =>
    (collection === 'parking' ? (!type || unit.type === type) : (!floor || unit.floor === floor)) &&
    (activeFilter === 'all' || records[unit.id].status === activeFilter) &&
    (typeof unit.id === 'number' ? String(unit.id).padStart(2, '0').includes(query) : (unit.id + ' ' + unit.label).toLocaleLowerCase('cs').includes(query))
  );
  const focused = document.activeElement?.dataset.edit;
  const rows = document.createDocumentFragment();
  for (const unit of visible) {
    const status = records[unit.id].status;
    const row = document.createElement('tr');
    const label = document.createElement('th'); label.scope = 'row'; label.textContent = itemName(unit.id); row.append(label);
    for (const value of meta(unit)) row.insertCell().textContent = value;
    const pill = document.createElement('span'); pill.className = 'pill ' + status;
    const dot = document.createElement('i'); dot.className = 'dot ' + status; dot.setAttribute('aria-hidden', 'true');
    pill.append(dot, states[status]); row.insertCell().append(pill);
    const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'edit-row'; edit.dataset.edit = unit.id;
    edit.textContent = 'Změnit'; edit.setAttribute('aria-label', 'Změnit stav: ' + itemName(unit.id));
    row.insertCell().append(edit); rows.append(row);
  }
  $('rows').replaceChildren(rows);
  $('table-wrap').hidden = !visible.length;
  $('empty').hidden = Boolean(visible.length);
  $('row-count').textContent = countText(visible.length);
  if (focused && !editDialog.open) $('rows').querySelector('[data-edit="' + focused + '"]')?.focus({ preventScroll: true });
}
$('counts').onclick = event => {
  const button = event.target.closest('[data-status]');
  if (button && records) { activeFilter = button.dataset.status; render(); }
};
$('search').oninput = render;
$('floor').onchange = render;
$('parking-type').onchange = render;
function switchCollection(next) {
  if (!['units','parking'].includes(next) || writing) return;
  collection = next; clearFilters();
  const park = next === 'parking';
  $('counts').dataset.collection = next;
  $('counts').querySelector('[data-status="in_negotiation"]').hidden = park;
  $('negotiation-choice').hidden = park;
  $('negotiation-choice').querySelector('input').disabled = park;
  document.querySelectorAll('[data-collection]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.collection === next)));
  $('desk-title').textContent = park ? 'Dostupnost parkování' : 'Dostupnost bytů';
  $('all-label').textContent = park ? 'Všechna místa' : 'Všechny byty';
  $('item-col').textContent = park ? 'Místo' : 'Byt'; $('location-col').textContent = park ? 'Typ' : 'Podlaží'; $('detail-col').textContent = park ? 'Cena' : 'Dispozice';
  $('floor-filter').hidden = park; $('parking-filter').hidden = !park;
  $('search').placeholder = park ? 'Hledat P1, G1…' : 'Hledat číslo bytu';
  $('empty-text').textContent = park ? 'Výběru neodpovídá žádné parkovací místo.' : 'Výběru neodpovídá žádný byt.';
  render();
}
document.querySelector('.collection-tabs').onclick = e => { const b=e.target.closest('[data-collection]'); if(b) switchCollection(b.dataset.collection); };
$('clear').onclick = () => { clearFilters(); render(); $('search').focus(); };
for (const floor of [...new Set(units.map(unit => unit.floor))].sort((a,b) => a-b)) {
  $('floor').add(new Option(floorName(floor), String(floor)));
}

function notice(text, retry = false) {
  $('list-message').textContent = text;
  $('list-message').hidden = !text;
  $('load-retry').hidden = !retry;
}
async function load() {
  if (!user || $('desk').hidden) return;
  const version = ++readVersion;
  if (!records) $('list-loading').hidden = false;
  try {
    const next = await api.read();
    if (version !== readVersion) return;
    if (!records || allItems().some(u => records[u.id].revision !== next[u.id].revision)) {
      records = next; render();
    }
    notice(connected ? '' : 'Připojování ke správě. Změny půjdou uložit po připojení.');
  } catch {
    if (version === readVersion) notice(records ? 'Aktualizace se nezdařila. Vidíte poslední načtené stavy.' : 'Přehled dostupnosti se nepodařilo načíst.', true);
  } finally {
    if (version === readVersion) $('list-loading').hidden = true;
  }
}
$('load-retry').onclick = load;
window.addEventListener('online', load);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });

function selectedStatus() { return $('edit-form').elements.status.value; }
function editControls() {
  $('choices').disabled = writing;
  $('cancel').disabled = $('edit-close').disabled = writing && !awaitingConnection;
  $('cancel').textContent = writing && awaitingConnection ? 'Zavřít' : 'Zrušit';
  busy($('save'), writing, writing ? 'Ukládání…' : 'Uložit změnu');
  $('save').disabled = writing || !connected || !editor || selectedStatus() === editor.previous.status;
}
function openEditor(id) {
  if (writing) { toast('Předchozí změna ještě čeká na potvrzení serveru.'); return; }
  const unit = currentItems().find(u => u.id === id);
  if (!unit || !records?.[id]) return;
  editor = { id, previous: records[id] };
  $('edit-title').textContent = itemName(id);
  $('edit-meta').textContent = meta(unit).join(' · ');
  $('edit-form').elements.status.value = editor.previous.status;
  message($('edit-message'), connected ? '' : 'Čekáme na připojení.');
  editControls(); editDialog.showModal();
  $('choices').querySelector(':checked').focus();
}
$('rows').onclick = event => { const button = event.target.closest('[data-edit]'); if (button) openEditor(collection === 'parking' ? button.dataset.edit : Number(button.dataset.edit)); };
$('choices').onchange = editControls;
$('cancel').onclick = $('edit-close').onclick = () => { if (!writing || awaitingConnection) editDialog.close(); };
editDialog.addEventListener('cancel', event => { if (writing && !awaitingConnection) event.preventDefault(); });
editDialog.addEventListener('close', () => {
  const id = editor?.id; editor = null;
  if (user && !$('desk').hidden) ($('rows').querySelector('[data-edit="' + id + '"]') || $('search')).focus({ preventScroll: true });
});
$('edit-form').onsubmit = async event => {
  event.preventDefault();
  if (!editor || writing || !connected) return;
  const { id, previous } = editor;
  const status = selectedStatus();
  if (status === previous.status || !Object.hasOwn(states, status) || (typeof id !== 'number' && status === 'in_negotiation')) return;
  const session = sessionVersion;
  writing = true; awaitingConnection = false; editControls(); message($('edit-message'), 'Čekáme na potvrzení uložení.');
  const slow = setTimeout(() => {
    if (session !== sessionVersion) return;
    awaitingConnection = true; editControls();
    message($('edit-message'), 'Uložení zatím není potvrzené. Okno můžete zavřít. Po obnovení spojení stav znovu ověříme.');
  }, 10000);
  try {
    const result = await api.saveStatus(id, status, previous);
    if (session !== sessionVersion) return;
    if (result.conflict) {
      if (editDialog.open && editor) {
        editor.previous = result.current;
        $('edit-form').elements.status.value = result.current.status;
        message($('edit-message'), 'Stav mezitím změnil jiný správce. Aktuální stav je „' + states[result.current.status] + '“. Vyberte znovu.', 'error');
      } else toast(itemName(id) + ' mezitím upravil jiný správce.');
    } else {
      // The server has acknowledged the update. A subsequent read supplies its timestamp.
      ++readVersion;
      records[id] = { ...previous, status, revision: previous.revision + 1 };
      render(); editDialog.close(); toast(itemName(id) + ' · ' + states[status] + '. Změna uložena.');
      try { localStorage.setItem('alexandra-availability-refresh', String(Date.now())); } catch { /* Optional cross-tab refresh. */ }
    }
    void load();
  } catch {
    if (session === sessionVersion) {
      const text = 'Změnu se nepodařilo potvrdit. Obnovte připojení a zkuste to znovu.';
      if (editDialog.open) message($('edit-message'), text, 'error');
      else toast(text);
    }
  } finally {
    clearTimeout(slow);
    if (session === sessionVersion) { writing = false; awaitingConnection = false; editControls(); }
  }
};

async function sessionChanged(account) {
  const current = ++sessionVersion;
  ++readVersion; clearInterval(timer); stopConnection?.(); stopConnection = null;
  records = null; editor = null; writing = false; awaitingConnection = false; connected = false;
  if (editDialog.open) editDialog.close();
  user = account;
  $('rows').replaceChildren(); clearFilters(); notice('');
  $('table-wrap').hidden = $('empty').hidden = true;
  $('row-count').textContent = '';
  $('counts').querySelectorAll('strong').forEach(e => { e.textContent = '–'; });
  if (!user) {
    loginMode(false); showView('login');
    if (accessDeclined) message($('auth-message'), 'Tento účet nemá přístup ke správě bytů.', 'error');
    accessDeclined = false; return;
  }
  $('session-name').textContent = user.displayName || user.email;
  $('boot-text').textContent = 'Ověřování přístupu…'; $('boot-retry').hidden = true; showView('boot');
  try {
    const allowed = await api.canEdit(account);
    if (current !== sessionVersion) return;
    if (!allowed) {
      accessDeclined = true;
      await api.logout();
      return;
    }
  } catch {
    if (current === sessionVersion) {
      $('boot-text').textContent = 'Přístup se nepodařilo ověřit. Zkontrolujte připojení.';
      $('boot-retry').hidden = false;
    }
    return;
  }
  showView('desk'); switchCollection('units'); $('desk-title').focus({ preventScroll: true });
  stopConnection = api.listenConnection(online => {
    if (current !== sessionVersion) return;
    connected = online;
    if (!online) {
      notice('Připojení je přerušeno. Čekáme na obnovení spojení.');
      if (editDialog.open) message($('edit-message'), writing ? 'Spojení je přerušeno. Čekáme na potvrzení změny.' : 'Změnu můžete uložit po obnovení připojení.');
    } else {
      if (editDialog.open && !writing && $('edit-message').dataset.kind !== 'error') message($('edit-message'));
      void load();
    }
    editControls();
  });
  void load();
  timer = setInterval(() => { if (!document.hidden) void load(); }, 30000);
}
$('logout').onclick = async () => {
  if (writing && !awaitingConnection) return;
  try { await api.logout(); } catch { toast('Odhlášení se nezdařilo. Zkuste to znovu.'); }
};
$('boot-retry').onclick = () => { if (api && user) void sessionChanged(user); else location.reload(); };
if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && !document.querySelector('meta[name="firebase-web-api-key"]')?.content) {
  location.replace('https://www.rezidencealexandra.cz/administrace/');
} else {
  try {
    const response = await fetch('../data/parking.json', {cache:'no-cache'});
    if (!response.ok) throw new Error('Parking catalog unavailable');
    parking = (await response.json()).spaces;
    if (!Array.isArray(parking) || parking.length !== 51 || new Set(parking.map(p=>p.id)).size !== 51 || !parking.every(p=>/^(P(?:[1-9]|[1-4][0-9])|G[12])$/.test(p.id) && Object.hasOwn(parkingTypes,p.type))) throw new Error('Invalid parking catalog');
    api = await import('./service.js?v=parking20261204');
    api.watchSession(sessionChanged);
  } catch {
    $('boot-text').textContent = 'Přihlášení se nepodařilo načíst.';
    $('boot-retry').hidden = false;
  }
}
