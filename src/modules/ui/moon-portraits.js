import { MOON_TYPES, MOON_ORDER } from '../../core/constants.js';

// Positions in thumbs.webp are independent of object iteration and unlock order.
export const PORTRAITS = Object.freeze({
  normal:   { name: 'Селена', color: '#80e8ff', tile: 0 },
  blood:    { name: 'Руби',   color: '#ff788c', tile: 1 },
  ice:      { name: 'Юки',    color: '#a5dcff', tile: 2 },
  shadow:   { name: 'Нокс',   color: '#cc9aff', tile: 3 },
  electric: { name: 'Райка',  color: '#f5ec62', tile: 4 },
  fire:     { name: 'Аки',    color: '#ffa16d', tile: 5 },
  gold:     { name: 'Аурелия',color: '#ffdc85', tile: 6 },
  cosmic:   { name: 'Астра',  color: '#ff9ae3', tile: 7 },
  clone:    { name: 'Мира',   color: '#a0fff0', tile: 8 }
});

const preference = 'moon_show_portraits';
const imagePath = id => new URL('../../../assets/moons/' + id + '.webp', import.meta.url).href;

export function portraitStyle(id) {
  const { tile, color } = PORTRAITS[id];
  return `--tint:${color};--tile-x:${tile % 3 * 50}%;--tile-y:${Math.floor(tile / 3) * 50}%;--orb:${MOON_TYPES[id].gradient}`;
}

function syncCharacter(inner) {
  const img = inner.querySelector('.moon-character');
  const id = inner.dataset.moon;
  if (!img || !MOON_ORDER.includes(id)) return;
  if (document.documentElement.classList.contains('classic-moons')) {
    img.removeAttribute('src');
    return;
  }
  inner.classList.remove('art-error');
  img.onerror = () => { if (img.hasAttribute('src')) inner.classList.add('art-error'); };
  img.src = imagePath(id);
}

export function paintMoon(inner, app, id) {
  if (!MOON_ORDER.includes(id) || inner.dataset.moon === id) return;
  const moon = MOON_TYPES[id], art = PORTRAITS[id];
  if (inner.dataset.moon) app.classList.remove('moon-theme-' + inner.dataset.moon);
  app.classList.add('moon-theme-' + id);
  app.classList.toggle('blood-mode', id === 'blood');
  inner.style.backgroundImage = moon.gradient;
  inner.style.boxShadow = moon.shadow;
  inner.style.setProperty('--tint', art.color);
  inner.dataset.hero = art.name;
  inner.dataset.moon = id;
  inner.parentElement.setAttribute('aria-label', 'Ударить по луне · ' + moon.name);
  syncCharacter(inner);
}

export function initMoonPortraits(onSelect) {
  const toggle = document.getElementById('moonPortraits');
  if (toggle) {
    try { toggle.checked = localStorage.getItem(preference) !== 'off'; } catch {}
    const apply = () => document.documentElement.classList.toggle('classic-moons', !toggle.checked);
    apply();
    toggle.onchange = () => {
      apply();
      const inner = document.getElementById('moonInner');
      if (inner) syncCharacter(inner);
      try { localStorage.setItem(preference, toggle.checked ? 'on' : 'off'); } catch {}
    };
  }
  const roster = document.getElementById('moonShopItems');
  if (roster) roster.onclick = event => {
    const id = event.target.closest('[data-select-moon]')?.dataset.selectMoon;
    if (MOON_ORDER.includes(id)) onSelect(id);
  };
  const details = document.getElementById('moonDetails');
  const dialog = document.getElementById('moonPortraitDialog');
  if (!details || !dialog) return;
  const image = dialog.querySelector('img');
  dialog.onclose = () => image.removeAttribute('src');
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
  details.onclick = event => {
    const id = event.target.closest('[data-portrait]')?.dataset.portrait;
    if (!MOON_ORDER.includes(id)) return;
    const caption = PORTRAITS[id].name + ' · ' + MOON_TYPES[id].name;
    dialog.querySelector('figcaption').textContent = caption;
    dialog.style.setProperty('--tint', PORTRAITS[id].color);
    image.alt = caption;
    image.src = imagePath(id);
    dialog.showModal();
  };
}
