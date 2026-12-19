const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function mount(saved = {}, date = new Date(2026, 9, 1)) {
  const localStorage = {
    getItem: key => saved[key],
    setItem: (key, value) => { saved[key] = value; }
  }; // Passing null simulates blocked reads and writes.
  const classes = new Set(), window = new EventTarget();
  const classList = {
    contains: key => classes.has(key), remove: key => classes.delete(key),
    toggle: (key, on) => on ? classes.add(key) : classes.delete(key)
  };
  const button = dataset => ({ dataset, setAttribute(key, value) { this[key] = value; } });
  const themes = ['orbit', 'winter', 'halloween', 'aurora', 'unknown'].map(look => button({ look }));
  const image = () => ({ removeAttribute(key) { delete this[key]; } });
  const active = image(), preview = image(), root = { dataset: {}, classList };
  const dialog = {
    dataset: {}, style: { setProperty() {} }, showModal() { this.open = true; },
    querySelector: name => name === 'img' ? preview : {}
  };
  const nodes = {
    appearance: { dataset: {}, querySelectorAll: () => themes }, skyScene: {},
    moonInner: { dataset: { moon: 'gold' }, classList, querySelector: () => active },
    moonPortraits: { checked: true }, moonDetails: {}, moonPortraitDialog: dialog,
    portraitOutfits: { replaceChildren() {} }
  };
  const document = { documentElement: root, getElementById: id => nodes[id], querySelectorAll: () => [] };
  const context = { window, document, localStorage, CustomEvent: Event, URL,
    Date: class extends Date { constructor() { super(date); } }
  };
  function load(name, stubs) {
    const source = fs.readFileSync(path.join(__dirname, '../src/modules/ui', name + '.js'), 'utf8');
    const scope = { ...context, ...stubs };
    vm.runInNewContext(source.replace(/^import .*$/gm, '').replace(/^export /gm, '')
      .replaceAll('import.meta.url', '"https://game.test/src/modules/ui/portraits.js"'), scope);
    return scope;
  }
  const appearance = load('appearance', { initCelestial() {}, initSaucers() {} });
  const portraits = load('moon-portraits', {
    MOON_ORDER: ['gold', 'ice'], MOON_TYPES: { gold: { name: 'Золотая' }, ice: { name: 'Ледяная' } }
  });
  appearance.initAppearance();
  portraits.initMoonPortraits(() => {});
  function dress(id, outfit) {
    const target = button({ outfit });
    target.closest = selector => selector === '[data-outfit]' ? target : { dataset: { dressFor: id } };
    (dialog.open ? dialog : nodes.moonDetails).onclick({ target });
  }
  return { ...nodes, root, classes, window, appearance, themes, active, preview, dialog, dress };
}

test('themes and skies restore valid values and only broadcast real changes', () => {
  const saved = { moon_season: 'winter', moon_sky: 'invalid' };
  const { root, themes, skyScene, window, appearance } = mount(saved);
  assert.deepEqual(root.dataset, { season: 'winter', sky: 'cycle' });
  assert.equal(skyScene.value, 'cycle');
  let updates = 0;
  window.addEventListener('moon-look-change', () => updates++);
  appearance.initAppearance();
  for (const i of [1, 4, 2, 2]) themes[i].onclick();
  for (const value of ['invalid', 'eclipse', 'eclipse']) {
    skyScene.value = value;
    skyScene.onchange();
  }
  assert.equal(updates, 2);
  assert.deepEqual(themes.filter(b => b['aria-pressed'] === 'true'), [themes[2]]);
  assert.deepEqual(saved, { moon_season: 'halloween', moon_sky: 'eclipse' });
  assert.deepEqual(mount(saved).root.dataset, { season: 'halloween', sky: 'eclipse' });
});

test('outfits belong to individual moons and follow performance and portrait settings', () => {
  const saved = { moon_outfit_gold: 'swim', moon_outfit_ice: 'invalid' };
  const { dress, active, preview, dialog, classes, window, moonPortraits, moonDetails } = mount(saved);
  moonPortraits.onchange();
  const gold = active.src;
  assert.match(gold, /\/swim\/gold\./);
  dress('unknown', 'swim');
  dress('gold', 'invalid');
  assert.equal(active.src, gold);
  assert.equal(saved.moon_outfit_gold, 'swim');
  moonDetails.onclick({ target: { closest: s => s === '[data-portrait]' && { dataset: { portrait: 'ice' } } } });
  assert.equal(dialog.dataset.preview, 'ice');
  assert.match(preview.src, /\/hd\/ice\./);
  dress('ice', 'swim');
  assert.equal(saved.moon_outfit_ice, 'swim');
  assert.equal(active.src, gold);
  assert.match(preview.src, /\/swim\/ice\./);
  classes.add('low-power');
  window.dispatchEvent(new Event('moon-performance-change'));
  assert.match(preview.src, /\/swim-small\/ice\./);
  assert.match(active.src, /\/swim-small\/gold\./);
  dialog.open = false;
  dialog.onclose();
  assert.equal(preview.src, undefined);
  moonPortraits.checked = false;
  moonPortraits.onchange();
  assert.equal(active.src, undefined);
  assert.ok(mount(saved).classes.has('classic-moons'));
  moonPortraits.checked = true;
  moonPortraits.onchange();
  assert.match(active.src, /\/swim-small\/gold\./);
});

test('blocked storage keeps defaults and allows session-only changes', () => {
  const { root, themes, dress, active, moonPortraits } = mount(null);
  assert.deepEqual(root.dataset, { season: 'orbit', sky: 'cycle' });
  themes[3].onclick();
  assert.equal(root.dataset.season, 'aurora');
  dress('gold', 'swim');
  moonPortraits.onchange();
  assert.match(active.src, /\/swim\/gold\./);
});

test('winter is the default from December through January 14, unless the player picked a theme', () => {
  for (const [month, day, season] of [[10,30,'orbit'], [11,1,'winter'], [0,14,'winter'], [0,15,'orbit']]) {
    const saved = {};
    assert.equal(mount(saved, new Date(2026, month, day)).root.dataset.season, season);
    assert.deepEqual(saved, {});
  }
  for(const look of ['orbit', 'aurora', 'halloween']) {
    assert.equal(mount({moon_season:look}, new Date(2026,11,31)).root.dataset.season, look);
  }
});

test('Eira shares the portrait dialog, saved outfits and low power mode', () => {
  const saved = {};
  const { moonDetails, moonInner, dress, active, preview, dialog, classes, window, moonPortraits } = mount(saved);
  moonDetails.onclick({ target: { closest: s => s === '[data-portrait]' && { dataset: { portrait: 'eclipse' } } } });
  assert.equal(dialog.dataset.preview, 'eclipse');
  assert.match(preview.src, /hd\/eclipse\.webp/);
  dress('eclipse', 'swim');
  assert.equal(saved.moon_outfit_eclipse, 'swim');
  assert.match(preview.src, /swim\/eclipse\.webp/);
  moonInner.dataset.moon = 'eclipse';
  moonPortraits.onchange();
  assert.equal(active.src, preview.src);
  classes.add('low-power');
  window.dispatchEvent(new Event('moon-performance-change'));
  assert.match(active.src, /swim-small\/eclipse\.webp/);
  dress('eclipse', 'classic');
  assert.match(active.src, /moons\/eclipse\.webp/);
  assert.equal(preview.src, active.src);
  assert.equal(saved.moon_outfit_gold, undefined);
});
