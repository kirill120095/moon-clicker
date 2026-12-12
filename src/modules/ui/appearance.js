import { initCelestial } from './celestial.js';
import { initSaucers } from './saucers.js';

const seasons = ['orbit', 'winter', 'halloween', 'aurora'];
const scenes = ['cycle', 'meteors', 'nebula', 'eclipse', 'off'];

function preference(key, options) {
  try {
    const value = localStorage.getItem(key);
    if (options.includes(value)) return value;
  } catch { /* Private browsing can disable storage. */ }
  return options[0];
}

export function initAppearance() {
  const panel = document.getElementById('appearance');
  if (!panel || panel.dataset.ready) return;
  const root = document.documentElement;
  const buttons = panel.querySelectorAll('[data-look]');
  const scene = document.getElementById('skyScene');
  const paint = () => {
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.look === root.dataset.season));
    }
    scene.value = root.dataset.sky;
  };
  const change = (key, value, options) => {
    if (!options.includes(value) || root.dataset[key] === value) return;
    root.dataset[key] = value;
    try { localStorage.setItem('moon_' + key, value); } catch {}
    paint();
    window.dispatchEvent(new CustomEvent('moon-look-change'));
  };

  root.dataset.season = preference('moon_season', seasons);
  root.dataset.sky = preference('moon_sky', scenes);
  paint();
  for (const button of buttons) {
    button.onclick = () => change('season', button.dataset.look, seasons);
  }
  scene.onchange = () => change('sky', scene.value, scenes);
  initSaucers();
  initCelestial();
  panel.dataset.ready = 'true';
}
