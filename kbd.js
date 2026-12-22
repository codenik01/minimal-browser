// Shared by every UI page: shows the shortcut key the way the user's setting works ("Ctrl", "⌘", "Win", "Super").
(() => {
  let mod = 'auto'; const plat = (window.api && api.platform) || 'linux', mac = plat === 'darwin';
  const label = () => (mod === 'super' ? (mac ? '⌘' : plat === 'win32' ? 'Win' : 'Super') : mod === 'ctrl' ? (mac ? '⌃' : 'Ctrl') : (mac ? '⌘' : 'Ctrl'));
  window.K = s => String(s).replace(/Ctrl/g, label()).replace(/\bAlt(?=[+ )]|$)/g, mac ? 'Option' : 'Alt');
  window.modLabel = label;
  window.setMod = m => {
    mod = m || 'auto';
    document.querySelectorAll('[data-k]').forEach(e => { e.textContent = K(e.dataset.k); });
    document.querySelectorAll('[data-kt]').forEach(e => { const t = K(e.dataset.kt); e.title = t; e.setAttribute('aria-label', t); });
  };
})();
