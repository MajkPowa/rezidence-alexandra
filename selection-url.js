(() => {
  'use strict';
  const layouts = ['1+kk', '2+kk', '2,5+kk'];
  const modelAnchors = ['#byty','#vyber-v-dome','#map-unit-card','#floor-explorer'];
  function read(url = new URL(location.href)) {
    const params = url.searchParams;
    const rawLayout = (params.get('dispozice') || '').trim().replace(/\s+kk$/i, '+kk');
    const floor = params.get('podlazi');
    const mode = params.get('zobrazeni');
    return {
      layout: layouts.includes(rawLayout) ? rawLayout : 'all',
      floor: /^[1-6]$/.test(floor || '') ? floor : 'all',
      view: mode === 'prehled-cen' || (!mode && url.hash === '#cenik') ? 'catalog' : 'model'
    };
  }
  function writeFilters(url, {floor, layout}) {
    if (/^[1-6]$/.test(String(floor))) url.searchParams.set('podlazi', String(floor));
    else url.searchParams.delete('podlazi');
    if (layouts.includes(layout)) url.searchParams.set('dispozice', layout);
    else url.searchParams.delete('dispozice');
  }
  function writeView(url, view) {
    if (view === 'catalog') url.searchParams.set('zobrazeni', 'prehled-cen');
    else url.searchParams.delete('zobrazeni');
  }
  function commit(url, method = 'pushState') {
    if (url.href !== location.href) history[method](null, '', url);
  }
  window.AlexandraSelectionURL = Object.freeze({read, writeFilters, writeView, commit, modelAnchors});
})();
