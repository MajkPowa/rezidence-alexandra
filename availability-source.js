(() => {
  'use strict';
  const databaseURL = 'https://rezidence-alexandra-sprava-default-rtdb.europe-west1.firebasedatabase.app';
  const parkingStates = ['available', 'reserved', 'sold'];
  const unitStates = [...parkingStates, 'in_negotiation'];
  const key = id => typeof id === 'number' ? 'byt' + String(id).padStart(2, '0') : id;
  const parkingCatalog = [...Array.from({length:49}, (_, i) => ({id:'P'+(i+1)})), {id:'G1'}, {id:'G2'}];

  function parse(data, catalog, collection = 'units') {
    const states = collection === 'parking' ? parkingStates : unitStates;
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

  async function read(catalog, collection = 'units') {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch(databaseURL + '/' + collection + '.json', {
        cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal
      });
      if (!response.ok) throw new Error('Dostupnost se nepodařilo načíst.');
      return parse(await response.json(), catalog, collection);
    } finally {
      clearTimeout(timeout);
    }
  }

  window.AlexandraLiveUnits = Object.freeze({ databaseURL, key, parse, read, readParking: () => read(parkingCatalog, 'parking') });
})();
