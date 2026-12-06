// Shared by every game: a × button on the top-left info box (#hud) and a button that brings it back.
(function () {
  'use strict';
  const hud = document.getElementById('hud');
  if (!hud) return;
  const css = document.createElement('style');
  css.textContent =
    '.hud-x{position:fixed;z-index:5;padding:0 4px;font-size:11px;line-height:14px}' +
    '.hud-show{position:fixed;z-index:5;padding:2px 8px;font-size:13px}';
  document.head.appendChild(css);

  const x = document.createElement('button');
  x.className = 'hud-x'; x.textContent = '×'; x.title = '情報を隠す';
  const show = document.createElement('button');
  show.className = 'hud-show'; show.textContent = '情報'; show.hidden = true;
  document.body.append(x, show);

  // the box stays in the layout while hidden (visibility), so its corner is always known
  function place() {
    const r = hud.getBoundingClientRect();
    x.style.left = Math.max(2, r.left - 8) + 'px'; x.style.top = Math.max(2, r.top - 8) + 'px';
    show.style.left = r.left + 'px'; show.style.top = r.top + 'px';
  }
  function set(on) { hud.style.visibility = on ? '' : 'hidden'; x.hidden = !on; show.hidden = on; place(); }
  // blur: Space must keep reaching the game, not re-press the button
  x.addEventListener('click', () => { set(false); x.blur(); });
  show.addEventListener('click', () => { set(true); show.blur(); });
  new ResizeObserver(place).observe(hud);
  window.addEventListener('resize', place);
  document.addEventListener('scroll', place, true);   // the box can sit in a scrolling area
  place();
})();
