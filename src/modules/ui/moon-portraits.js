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
const eclipseArt={name:'Эйра',color:'#ffd580'};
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
  return new URL('../../../assets/moons/' + dir + id + '.webp', import.meta.url).href;
}

export function outfitControls(id) {
  const current = outfit(id);
  return `<div class="outfit-switch" data-dress-for="${id}" role="group" aria-label="Наряд · ${PORTRAITS[id].name}">
    <button type="button" data-outfit="classic" aria-pressed="${current === 'classic'}">Классика</button>
    <button type="button" data-outfit="swim" aria-pressed="${current === 'swim'}">Бикини</button>
  </div>`;
}

export function portraitStyle(id) {
  if(id==='eclipse')return '--tint:#ffd580;--eclipse-art:1;--orb:'+MOON_TYPES.eclipse.gradient;
  const { tile, color } = PORTRAITS[id];
  return `--tint:${color};--tile-x:${tile % 3 * 50}%;--tile-y:${Math.floor(tile / 3) * 50}%;--orb:${MOON_TYPES[id].gradient}`;
}

function syncCharacter(inner) {
  const img = inner.querySelector('.moon-character');
  const id = inner.dataset.moon;
  if (!img || (id!=='eclipse'&&!MOON_ORDER.includes(id))) return;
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
  if ((id!=='eclipse'&&!MOON_ORDER.includes(id)) || inner.dataset.moon === id) return;
  const moon = MOON_TYPES[id], art = id==='eclipse'?eclipseArt:PORTRAITS[id];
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
  const inner = document.getElementById('moonInner');
  const controls = document.getElementById('portraitOutfits');
  const preview = id => {
    if (!MOON_ORDER.includes(id)) return;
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
    if (!MOON_ORDER.includes(id) || !['classic', 'swim'].includes(value)) return;
    outfits.set(id, value);
    try { localStorage.setItem('moon_outfit_' + id, value); } catch {}
    for (const choice of document.querySelectorAll(`[data-dress-for="${id}"] [data-outfit]`)) {
      choice.setAttribute('aria-pressed', String(choice.dataset.outfit === value));
    }
    if (inner?.dataset.moon === id) syncCharacter(inner);
    if (dialog.open) image.src = imagePath(id);
    else if (inner?.dataset.moon !== id) preview(id);
  };
  dialog.onclose = () => {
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
