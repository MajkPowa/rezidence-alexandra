(() => {
  'use strict';
  const catalog = window.AlexandraCatalog;
  if (!catalog) return;
  const list = document.querySelector('#cenik');
  const model = document.querySelector('#building-purchase-panel');
  const buttons = [...document.querySelectorAll('[data-purchase-view]')];
  const summary = document.querySelector('#active-filter-summary');
  const clear = document.querySelector('#clear-all-filters');
  const filters = document.querySelector('#byty .unit-filters');
  const selection = window.AlexandraSelectionURL;
  let restoring = false;
  function scrollCatalog() {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (list.hidden) return;
      // This navigation names the start of the price list explicitly. Jump after
      // its layout has settled so a long animated scroll cannot leave it offscreen.
      filters.scrollIntoView({block:'start', behavior:'instant'});
    }));
  }
  function setView(view) {
    document.querySelector('#byty').dataset.purchaseMode = view;
    list.hidden = view === 'model';
    model.hidden = view !== 'model';
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.purchaseView === view)));
    filters.hidden = view !== 'catalog';
    describeFilters();
  }
  function fromURL({scroll = true} = {}) {
    const moved = {'#projekt':'#byty', '#architektura':'#vyber-v-dome', '#interiery':'#vybaveni', '#prohlidka':'#byty'};
    if (Object.hasOwn(moved, location.hash)) {
      const url = new URL(location.href);
      url.hash = moved[location.hash];
      selection.commit(url, 'replaceState');
      requestAnimationFrame(() => document.getElementById(url.hash.slice(1))?.scrollIntoView({block:'start'}));
    }
    const state = selection.read();
    restoring = true;
    try {
      setView(state.view);
      if (state.view === 'catalog') {
        const current = catalog.snapshot().filters;
        if (current.floor !== state.floor || current.layout !== state.layout) {
          catalog.setFilters({floor:state.floor, layout:state.layout});
        }
      }
      document.dispatchEvent(new Event('alexandra:purchase-url'));
    } finally { restoring = false; }
    if (scroll && state.view === 'catalog' && (!location.hash || location.hash === '#cenik' || selection.modelAnchors.includes(location.hash))) scrollCatalog();
  }
  function switchView(view, hash) {
    const url = new URL(location.href);
    if (view === 'catalog' && selection.read(url).view !== 'catalog') url.searchParams.delete('byt');
    selection.writeView(url, view);
    url.hash = hash;
    selection.commit(url);
    fromURL();
    if (view === 'model') requestAnimationFrame(() => document.getElementById(url.hash.slice(1))?.scrollIntoView({block:'start'}));
  }
  buttons.forEach(button => button.addEventListener('click', () => {
    const view = button.dataset.purchaseView;
    switchView(view, view === 'model' ? 'vyber-v-dome' : 'cenik');
  }));
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (selection.modelAnchors.includes(link.hash) || link.hash === '#cenik') {
      event.preventDefault();
      switchView(link.hash === '#cenik' ? 'catalog' : 'model', link.hash);
    }
  });
  function describeFilters() {
    const {filters: state} = catalog.snapshot();
    const labels = [];
    if (state.layout !== 'all') labels.push(state.layout);
    if (state.floor !== 'all') labels.push(window.AlexandraFloorLabels.label(state.floor));
    for (const [key,id] of [['status','status-filter'],['area','area-filter']]) {
      if (state[key] !== 'all') labels.push(document.getElementById(id).selectedOptions[0].textContent);
    }
    if (state.favorites) labels.push('Jen uložené');
    summary.textContent = labels.length ? `Výběr: ${labels.join(' · ')}` : '';
    clear.hidden = !labels.length && state.sort === 'floor';
    const advanced = Number(state.status !== 'all') + Number(state.area !== 'all') + Number(document.querySelector('#byty').dataset.purchaseMode !== 'model' && state.sort !== 'floor');
    document.querySelector('#advanced-filter-count').textContent = advanced ? `(${advanced})` : '';
  }
  clear.addEventListener('click', () => {
    catalog.setFilters({layout:'all',floor:'all',area:'all',status:'all',sort:'floor',favorites:false,all:false});
    document.querySelector('[data-layout="all"]').focus({preventScroll:true});
  });
  document.addEventListener('alexandra:show-picker', () => setView('model'));
  window.addEventListener('hashchange', () => fromURL());
  window.addEventListener('popstate', () => fromURL());
  document.addEventListener('alexandra:catalog-change', () => {
    describeFilters();
    if (restoring || document.querySelector('#byty').dataset.purchaseMode !== 'catalog') return;
    const state = catalog.snapshot().filters;
    const previous = selection.read();
    if (previous.floor === state.floor && previous.layout === state.layout) return;
    const url = new URL(location.href);
    selection.writeView(url,'catalog');
    selection.writeFilters(url,state);
    url.searchParams.delete('byt');
    url.hash = 'cenik';
    selection.commit(url);
  });
  fromURL();
})();
