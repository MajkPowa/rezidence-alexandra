(() => {
  'use strict';
  const databaseURL = 'https://rezidence-alexandra-sprava-default-rtdb.europe-west1.firebasedatabase.app';
  const states = ['available', 'reserved', 'sold'];
  const key = id => 'byt' + String(id).padStart(2, '0');

  function parse(data, catalog) {
    if (!data || !catalog?.length) throw new Error('Byty nejsou k dispozici.');
    const records = {};
    for (const { id } of catalog) {
      const entry = data[key(id)];
      if (!entry || !states.includes(entry.status) || !Number.isSafeInteger(entry.revision) ||
          entry.revision < 1 || !Number.isSafeInteger(entry.updatedAt) || entry.updatedAt < 1) {
        throw new Error('Přehled bytů je neúplný.');
      }
      records[id] = { status: entry.status, revision: entry.revision, updatedAt: entry.updatedAt };
    }
    return records;
  }

  async function read(catalog) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch(databaseURL + '/units.json', {
        cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal
      });
      if (!response.ok) throw new Error('Dostupnost se nepodařilo načíst.');
      return parse(await response.json(), catalog);
    } finally {
      clearTimeout(timeout);
    }
  }

  window.AlexandraLiveUnits = Object.freeze({ databaseURL, key, parse, read });
})();
