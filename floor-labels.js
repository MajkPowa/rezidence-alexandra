(() => {
  'use strict';
  const label = value => `${Number(value)}. NP`;
  const location = value => `v ${label(value)}`;
  window.AlexandraFloorLabels = Object.freeze({ label, location, source: label });
})();
