(() => {
  'use strict';
  const statuses = {
    available: { key: 'available', label: 'Dostupný', shortLabel: 'Dostupný' },
    reserved: { key: 'reserved', label: 'Rezervovaný', shortLabel: 'Rezervovaný' },
    sold: { key: 'sold', label: 'Prodáno', shortLabel: 'Prodáno' },
    unknown: { key: 'unknown', label: 'Dostupnost se ověřuje', shortLabel: 'Neověřeno' }
  };
  const inventory = { units: {}, parking: {} };
  const dates = { units: null, parking: null };
  const signatures = { units: '', parking: '' };
  let pending = null;
  let refreshRequested = false;
  function statusFor(collection, id) {
    return { ...(statuses[inventory[collection][id]] || statuses.unknown) };
  }
  function cleanEntries(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([id]) => /^[A-Za-z0-9-]{1,12}$/.test(id)).map(([id, item]) => {
      const key = typeof item === 'string' ? item : item?.status;
      return [id, Object.prototype.hasOwnProperty.call(statuses, key) ? key : 'unknown'];
    }));
  }
  function updatedAt() {
    return [dates.units, dates.parking].filter(Boolean).sort().pop() || null;
  }
  function publish(collection, entries, date) {
    const signature = JSON.stringify([entries, date]);
    if (signatures[collection] === signature) return;
    inventory[collection] = entries;
    dates[collection] = date;
    signatures[collection] = signature;
    document.dispatchEvent(new CustomEvent('alexandra:inventory-change', { detail: { updatedAt: updatedAt() } }));
  }
  async function readUnits() {
    try {
      const entries = await window.AlexandraLiveUnits.read(window.ALEXANDRA_UNITS);
      const latest = Math.max(...Object.values(entries).map(entry => entry.updatedAt));
      publish('units', cleanEntries(entries), new Date(latest).toISOString());
      return true;
    } catch {
      publish('units', {}, null);
      return false;
    }
  }
  async function readParking() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch('data/availability.json', { cache: 'no-store', signal: controller.signal });
      if (!response.ok) return;
      const data = await response.json();
      if (data.parking && typeof data.parking === 'object' && !Array.isArray(data.parking)) publish('parking', cleanEntries(data.parking), data.updatedAt);
    } finally { clearTimeout(timeout); }
  }
  function refresh() {
    if (pending) {
      refreshRequested = true;
      return pending;
    }
    pending = Promise.all([readUnits(), readParking().catch(() => {})]).then(([ok]) => ok).finally(() => {
      pending = null;
      if (refreshRequested) { refreshRequested = false; refresh(); }
    });
    return pending;
  }
  window.AlexandraInventory = Object.freeze({ status: unit => statusFor('units', unit?.id), parkingStatus: id => statusFor('parking', id), updatedAt, refresh });
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 30000);
  window.addEventListener('online', refresh);
  window.addEventListener('storage', event => { if (event.key === 'alexandra-availability-refresh') refresh(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
})();
