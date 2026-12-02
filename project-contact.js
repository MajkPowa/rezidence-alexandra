/* Persistent developer identity and a native, user-initiated contact dialog. */
(() => {
  'use strict';
  if (document.querySelector('#project-contact-widget')) return;
  const arrow = window.AlexandraIcons?.svg('arrow-up-right') || '<svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 19 19 5M5 5h14v14"/></svg>';
  const widget = document.createElement('aside');
  widget.id = 'project-contact-widget';
  widget.className = 'project-contact-widget';
  widget.setAttribute('aria-label', 'Dům realit — kontakt k Rezidenci Alexandra');
  widget.innerHTML = `<button type="button" class="project-contact-trigger viewing-cta" aria-haspopup="dialog" aria-controls="project-contact-dialog" aria-expanded="false">Domluvit prohlídku</button>`;
  const trigger = widget.querySelector('button');
  const dialog = document.createElement('dialog');
  dialog.id = 'project-contact-dialog';
  dialog.className = 'project-contact-dialog';
  dialog.setAttribute('aria-labelledby', 'project-contact-title');
  const contactHref = document.querySelector('#kontakt') ? '#kontakt' : 'index.html#kontakt';
  const mail = 'mailto:dvorak@dumrealit.cz?subject=' + encodeURIComponent('Prohlídka bytu — Rezidence Alexandra');
  dialog.innerHTML = `<button type="button" class="project-contact-close" aria-label="Zavřít kontakt" autofocus><svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m6 6 12 12M18 6 6 18"/></svg></button><img class="project-contact-logo" src="assets/dumrealit/dumrealit-logo.svg" alt="Dům realit" width="112" height="98"/><p class="project-contact-project">Rezidence Alexandra</p><h2 id="project-contact-title">Domluvit prohlídku</h2><p class="project-contact-intro">Zavolejte nebo napište a domluvte si termín prohlídky.</p><div class="project-contact-person"><strong>Pavel Dvořák</strong><span>Informace k bytům a prohlídky</span><a href="tel:+420734358581">734 358 581</a><a href="mailto:dvorak@dumrealit.cz">dvorak@dumrealit.cz</a></div><a class="button viewing-cta project-contact-mail" href="${mail}">Napsat ohledně prohlídky ${arrow}</a><p class="contact-privacy-note">Odesláním potvrzujete, že jste se seznámili s <a href="ochrana-osobnich-udaju.html" target="_blank" rel="noopener">informacemi o zpracování osobních údajů</a>.</p><a class="project-contact-details" href="${contactHref}">Kontaktní formulář ${arrow}</a>`;
  document.body.append(widget, dialog);
  document.body.classList.add('has-project-contact');
  let frame = 0;
  function externalBlock() {
    if (document.querySelector('dialog[open]:not(#project-contact-dialog)')) return 'other-dialog';
    if (document.body.classList.contains('menu-is-open')) return 'menu';
    if (document.fullscreenElement || document.body.classList.contains('tour-expanded')) return 'full-screen';
    return '';
  }
  const bannerResize = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
  let observedBanner;
  const playerTools = [...document.querySelectorAll('#stage .view-controls, #stage .stage-actions, #stage .tour-mode')];
  function liftAboveNotices() {
    const banner = document.querySelector('.cookie-panel');
    if (observedBanner !== banner) {
      if (observedBanner) bannerResize?.unobserve(observedBanner);
      if (banner) bannerResize?.observe(banner);
      observedBanner = banner;
    }
    const widgetBox = widget.getBoundingClientRect();
    const edge = widgetBox.left;
    let lift = 0;
    for (const notice of [banner, document.getElementById('toast')]) {
      if (!notice || notice.hidden || !notice.getClientRects().length) continue;
      const box = notice.getBoundingClientRect();
      if (box.right + 8 > edge && box.bottom > innerHeight / 2) {
        lift = Math.max(lift, innerHeight - box.top + 8);
      }
    }
    // Keep the reservation action in reach without covering the panorama controls.
    const controls = playerTools.map(control => control.getBoundingClientRect())
      .filter(box => box.width && box.right > edge && box.left < widgetBox.right)
      .sort((a,b) => b.bottom - a.bottom);
    for (const box of controls) {
      const bottom = innerHeight - Math.max(lift, 12);
      if (box.top < bottom && box.bottom > bottom - widgetBox.height) {
        lift = Math.max(lift, innerHeight - box.top + 8);
      }
    }
    widget.style.setProperty('--contact-notice-offset', lift + 'px');
  }
  function sync() {
    frame = 0;
    const blocked = externalBlock();
    if (blocked && dialog.open) dialog.close();
    const reason = blocked || (dialog.open ? 'contact-dialog' : '');
    if (widget.inert !== Boolean(reason)) widget.inert = Boolean(reason);
    if (widget.dataset.hiddenReason !== reason) widget.dataset.hiddenReason = reason;
    trigger.setAttribute('aria-expanded', String(dialog.open));
    liftAboveNotices();
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(sync); }
  function close() { if (dialog.open) dialog.close(); }
  trigger.addEventListener('click', () => {
    if (externalBlock()) return;
    if (typeof dialog.showModal !== 'function') { location.href = contactHref; return; }
    if (!dialog.open) dialog.showModal();
    sync();
    dialog.querySelector('.project-contact-close').focus({preventScroll:true});
  });
  dialog.querySelector('.project-contact-close').addEventListener('click', close);
  dialog.querySelector('.project-contact-details').addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('close', () => {
    sync();
    if (!externalBlock() && !widget.inert) trigger.focus({preventScroll:true});
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close();
  });
  document.addEventListener('keydown', event => {
    if (!dialog.open) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key !== 'Tab') return;
    event.stopPropagation();
    const controls = [...dialog.querySelectorAll('button:not(:disabled),a[href]')];
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first?.focus(); }
  }, true);
  new MutationObserver(records => {
    if (records.some(record => !widget.contains(record.target))) schedule();
  }).observe(document.body, {subtree:true,childList:true,attributes:true,attributeFilter:['open','class','hidden','inert']});
  window.addEventListener('resize', schedule);
  if (playerTools.length) window.addEventListener('scroll', schedule, {passive:true});
  document.addEventListener('fullscreenchange', schedule);
  function applyDeveloperContact(value) {
    const developer = value?.developer;
    if (!developer || typeof developer.portrait !== 'string' || !/^assets\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:webp|jpe?g|png)$/i.test(developer.portrait)) return;
    const portrait = document.createElement('img');
    portrait.className = 'project-contact-portrait';
    portrait.alt = typeof developer.portraitAlt === 'string' && developer.portraitAlt.trim() ? developer.portraitAlt.trim().slice(0,160) : 'Pan Dvořák';
    portrait.width = 96;
    portrait.height = 112;
    portrait.decoding = 'async';
    portrait.addEventListener('load', () => {
      if (!portrait.naturalWidth || dialog.querySelector('.project-contact-identity')) return;
      const logo = dialog.querySelector('.project-contact-logo');
      const identity = document.createElement('div');
      identity.className = 'project-contact-identity';
      logo.replaceWith(identity);
      identity.append(logo,portrait);
      schedule();
    }, {once:true});
    // Missing images leave the existing logo-only contact completely intact.
    portrait.src = developer.portrait;
  }
  if (typeof fetch === 'function') {
    fetch('data/project-contacts.json?v=podklady20261126', {cache:'no-cache'})
      .then(response => response.ok ? response.json() : null)
      .then(applyDeveloperContact)
      .catch(() => { /* The verified logo and current sales contact remain usable. */ });
  }
  sync();
})();
