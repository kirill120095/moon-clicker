import { MOON_TYPES, MOON_ORDER } from '../../core/constants.js';
import { escapeHTML } from '../../utils/security.js';

// The collection also includes the rune unlock, which has no shop price or equipment.
export const COLLECTION_ORDER = Object.freeze([...MOON_ORDER, 'eclipse']);

// Both outfit sheets are packed in COLLECTION_ORDER by tools/pack-portraits.cjs.
export const PORTRAITS = Object.freeze({
  normal:   { name: 'Селена', color: '#80e8ff' },
  blood:    { name: 'Руби',   color: '#ff788c' },
  ice:      { name: 'Юки',    color: '#a5dcff' },
  shadow:   { name: 'Нокс',   color: '#cc9aff' },
  electric: { name: 'Райка',  color: '#f5ec62' },
  fire:     { name: 'Аки',    color: '#ffa16d' },
  gold:     { name: 'Аурелия',color: '#ffdc85' },
  cosmic:   { name: 'Астра',  color: '#ff9ae3' },
  clone:    { name: 'Мира',   color: '#a0fff0' },
  eclipse:  { name: 'Эйра',   color: '#ffd580' }
});

const preference = 'moon_show_portraits';
// Eclipse has its own rune progression. Keep it outside the priced moon/equipment lists.
if(!MOON_TYPES.eclipse)Object.defineProperty(MOON_TYPES,'eclipse',{value:{
  id:'eclipse',emoji:'🌑',name:'Затмение',rarity:'mythic',specialName:'Поглощение',
  baseStats:{},mechanicParams:{},milestones:{},unlockLevel:300,
  gradient:'radial-gradient(circle at 54% 50%, #100c24 60%, #ffc981 63%, #e86425 68%, #260d1a 72%)',
  shadow:'0 0 34px #ffae5d75'
}});
const outfits = new Map();
function outfit(id) {
  if (!outfits.has(id)) {
    let value;
    try { value = localStorage.getItem('moon_outfit_' + id); } catch {}
    outfits.set(id, value === 'swim' ? 'swim' : 'classic');
  }
  return outfits.get(id);
}

function imagePath(id) {
  const low = document.documentElement.classList.contains('low-power');
  const dir = outfit(id) === 'swim' ? (low ? 'swim-small/' : 'swim/') : (low ? '' : 'hd/');
  const url = new URL('../../../assets/moons/' + dir + id + '.webp', import.meta.url);
  if (id === 'eclipse' && outfit(id) === 'classic') url.search = 'v=frost-1';
  return url.href;
}

export function outfitControls(id) {
  const current = outfit(id);
  return `<div class="outfit-switch" data-dress-for="${id}" role="group" aria-label="Наряд · ${PORTRAITS[id].name}">
    <button type="button" data-outfit="classic" aria-pressed="${current === 'classic'}">Классика</button>
    <button type="button" data-outfit="swim" aria-pressed="${current === 'swim'}">Бикини</button>
  </div>`;
}

export function moonCardHeader(id, meta) {
  const name = PORTRAITS[id].name;
  return `<div class="moon-shop-header">
    <button type="button" class="moon-zoom" data-portrait="${id}" aria-label="Открыть портрет · ${name}"><span class="moon-thumb"></span></button>
    <div class="moon-heading">
      <span class="moon-persona">${name}</span>
      <h4 class="moon-shop-name">${escapeHTML(MOON_TYPES[id].name)}</h4>
      <div class="moon-meta">${escapeHTML(meta)}</div>
    </div>
  </div>${outfitControls(id)}`;
}

export function portraitStyle(id) {
  const tile = COLLECTION_ORDER.indexOf(id);
  const x = tile % 5 * 25;
  const y = Math.floor(tile / 5) * 100;
  return `--tint:${PORTRAITS[id].color};--portrait-atlas:var(--thumb-${id},var(--classic-atlas));--tile-x:${x}%;--tile-y:${y}%;--orb:${MOON_TYPES[id].gradient}`;
}

// All visible instances, including inventory slots, follow the same outfit without rebuilding cards.
function syncThumbnail(id) {
  const style = document.documentElement.style;
  if (outfit(id) === 'swim') style?.setProperty('--thumb-' + id, 'var(--swim-atlas)');
  else style?.removeProperty('--thumb-' + id);
}

function syncCharacter(inner) {
  const img = inner.querySelector('.moon-character');
  const id = inner.dataset.moon;
  if (!img || !COLLECTION_ORDER.includes(id)) return;
  if (document.documentElement.classList.contains('classic-moons')) {
    img.removeAttribute('src');
    return;
  }
  inner.classList.remove('art-error');
  img.onerror = () => { if (img.hasAttribute('src')) inner.classList.add('art-error'); };
  const src = imagePath(id);
  if (img.src !== src) img.src = src;
}

export function paintMoon(inner, app, id) {
  if (!COLLECTION_ORDER.includes(id) || inner.dataset.moon === id) return;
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
  for (const id of COLLECTION_ORDER) syncThumbnail(id);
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
    if (COLLECTION_ORDER.includes(id)) onSelect(id);
  };
  const details = document.getElementById('moonDetails');
  const dialog = document.getElementById('moonPortraitDialog');
  if (!details || !dialog) return;
  const image = dialog.querySelector('img');
  const inner = document.getElementById('moonInner');
  const controls = document.getElementById('portraitOutfits');
  const preview = id => {
    if (!COLLECTION_ORDER.includes(id)) return;
    const caption = PORTRAITS[id].name + ' · ' + MOON_TYPES[id].name;
    dialog.dataset.preview = id;
    dialog.querySelector('figcaption').textContent = caption;
    dialog.style.setProperty('--tint', PORTRAITS[id].color);
    controls.innerHTML = outfitControls(id);
    image.alt = caption;
    image.src = imagePath(id);
    dialog.showModal();
  };
  const dress = button => {
    const id = button.closest('[data-dress-for]')?.dataset.dressFor;
    const value = button.dataset.outfit;
    if (!COLLECTION_ORDER.includes(id) || !['classic', 'swim'].includes(value)) return;
    outfits.set(id, value);
    syncThumbnail(id);
    try { localStorage.setItem('moon_outfit_' + id, value); } catch {}
    for (const choice of document.querySelectorAll(`[data-dress-for="${id}"] [data-outfit]`)) {
      choice.setAttribute('aria-pressed', String(choice.dataset.outfit === value));
    }
    if (inner?.dataset.moon === id) syncCharacter(inner);
    if (dialog.open) image.src = imagePath(id);
    else if (inner?.dataset.moon !== id) preview(id);
  };
  dialog.onclose = () => {
    if (dialog.open) return;
    image.removeAttribute('src');
    controls.replaceChildren();
    delete dialog.dataset.preview;
  };
  dialog.onclick = event => {
    if (event.target === dialog) dialog.close();
    const button = event.target.closest('[data-outfit]');
    if (button) dress(button);
  };
  details.onclick = event => {
    const button = event.target.closest('[data-outfit]');
    if (button) dress(button);
    else preview(event.target.closest('[data-portrait]')?.dataset.portrait);
  };
  window.addEventListener('moon-performance-change', () => {
    if (inner) syncCharacter(inner);
    if (dialog.open) image.src = imagePath(dialog.dataset.preview);
  });
}
