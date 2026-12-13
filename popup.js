/* ================================================================
   PANTY & STOCKING YOUTUBE - popup script
   Enable/disable the theme + pick the ambient dim level.
   Preferences are saved in chrome.storage.local and pushed live
   to open YouTube tabs.
   License: MIT - see LICENSE (free to use, share, and remix!!)
   ================================================================ */
/* Floorp/Firefox compat: make sure the `chrome` namespace exists. */
if (typeof chrome === 'undefined' && typeof browser !== 'undefined') {
  globalThis.chrome = browser;
}
(() => {
  'use strict';

  const KEY = 'psw_enabled';
  const DIM_KEY = 'psw_ambient_dim';
  const DIM_LEVELS = ['off', 'soft', 'medium', 'strong'];

  const toggle = document.getElementById('psw-toggle');
  const ambient = document.getElementById('psw-ambient');
  const status = document.getElementById('psw-status');

  chrome.storage.local.get({ [KEY]: true, [DIM_KEY]: 'off' }, (res) => {
    toggle.checked = !!res[KEY];
    ambient.value = DIM_LEVELS.includes(res[DIM_KEY]) ? res[DIM_KEY] : 'off';
    render();
  });

  toggle.addEventListener('change', () => {
    chrome.storage.local.set({ [KEY]: toggle.checked });
    render();
  });

  ambient.addEventListener('change', () => {
    chrome.storage.local.set({ [DIM_KEY]: ambient.value });
    render();
  });

  function render() {
    if (toggle.checked) {
      status.textContent =
        'Theme is ON - halos deployed!! · ambient: ' + ambient.value;
    } else {
      status.textContent = 'Theme is OFF - the angels are napping.';
    }
  }
})();
