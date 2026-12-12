const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../src/modules/ui/saucers.js'), 'utf8');
const read = key => ({ getItem: () => key, setItem() {} });
const key = 'moon_saucer_skin';

function mount(storage) {
  function element() {
    return {
      dataset: {},
      style: { setProperty(name, value) { this[name] = value; } },
      setAttribute(name, value) { this[name] = value; },
      replaceChildren(...buttons) { this.children = buttons; }
    };
  }
  const orbit = element();
  const choices = element();
  const document = {
    createElement: element,
    getElementById: name => ({ ufoOrbit: orbit, saucerChoices: choices })[name]
  };
  const ctx = vm.createContext({ document, localStorage: storage });
  vm.runInContext(source.replace('export function ', 'function '), ctx);
  ctx.initSaucers();
  return { orbit, choices, ctx };
}

test('each saucer has a unique SVG preview, a name and a single pressed state', () => {
  const { orbit, choices } = mount(read('unknown'));
  assert.ok(choices.children.length >= 12);
  assert.equal(orbit.dataset.saucer, choices.children[0].dataset.saucer);
  const pictures = new Set(), labels = new Set();
  for (const button of choices.children) {
    assert.equal(button.type, 'button');
    assert.ok(button.textContent.trim());
    labels.add(button.textContent);
    button.onclick();
    assert.deepEqual(choices.children.filter(el => el['aria-pressed'] === 'true'), [button]);
    const art = button.style['--saucer-art'];
    assert.equal(orbit.style['--saucer-art'], art);
    const svg = decodeURIComponent(art.match(/^url\("data:image\/svg\+xml,(.+)"\)$/)[1]);
    assert.match(svg, /^<svg .*viewBox="0 0 80 50"/);
    assert.doesNotMatch(svg, /<script|href=|class="ufo-ship"|undefined|NaN/);
    pictures.add(svg.slice(svg.indexOf('</defs>')));
  }
  assert.equal(pictures.size, choices.children.length);
  assert.equal(labels.size, choices.children.length);
});

test('selection survives a fleet rebuild, an empty orbit and reload without changing shot targets', () => {
  const saved = new Map();
  const storage = { getItem: k => saved.get(k), setItem: (k,v) => saved.set(k,v) };
  const { orbit, choices, ctx } = mount(storage);
  // Exercise the real isolated renderer without loading networking or game state.
  const game = fs.readFileSync(path.join(__dirname, '../src/modules/game/secure-game.js'), 'utf8');
  vm.runInContext(game.match(/function renderFleet\(count\)\s*\{[\s\S]*?\n\}/)[0], ctx);
  ctx.gameEngine = {};
  orbit.classList = { toggle: (_, hidden) => { orbit.hidden = hidden; } };
  const ship = '<svg class="ufo-ship"></svg>';
  orbit.innerHTML = ship;
  orbit.querySelector = () => orbit.innerHTML ? { outerHTML: ship } : null;
  ctx.renderFleet(3);
  const previous = orbit.innerHTML;
  const choice = choices.children.at(-1);
  choice.onclick();
  assert.equal(saved.get(key), choice.dataset.saucer);
  assert.equal(previous, orbit.innerHTML);
  for (const count of [9, 0, 1, 5]) {
    ctx.renderFleet(count);
    assert.equal(orbit.hidden, count === 0);
    assert.equal(orbit.innerHTML.split(ship).length - 1, count);
    assert.equal(orbit.style['--saucer-art'], choice.style['--saucer-art']);
  }
  assert.equal(mount(storage).orbit.dataset.saucer, choice.dataset.saucer);
});

test('blocked browser storage leaves the selector usable', () => {
  const denied = () => { throw Error('Storage disabled'); };
  const { choices, orbit } = mount({ getItem: denied, setItem: denied });
  choices.children[1].onclick();
  assert.equal(orbit.dataset.saucer, choices.children[1].dataset.saucer);
});
