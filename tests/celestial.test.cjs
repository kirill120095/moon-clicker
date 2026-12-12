const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../src/modules/ui/celestial.js'), 'utf8');

function fixture() {
  const timers = new Map(), idle = new Map(), classes = new Set(), layers = [];
  let counter = 0, textures = 0, paints = 0, observe;
  const node = () => ({
    dataset: {}, children: [], style: { setProperty() {} },
    setAttribute(name, value) { this[name] = value; },
    before(element) { layers.push(element); },
    append(element) { this.children.push(element); },
    prepend(element) { this.children.unshift(element); },
    replaceChildren(...items) { this.children = items; },
    remove() { this.removed = true; },
  });
  const doc = new EventTarget(), win = new EventTarget(), prefs = new EventTarget(), app = node();
  doc.documentElement = { dataset: {}, classList: { contains: value => classes.has(value) } };
  doc.getElementById = id => id === 'app' ? app : null;
  doc.createElement = tag => {
    const element = node();
    if (tag === 'canvas') {
      textures++;
      element.getContext = () => ({
        createImageData: (w,h) => ({ data: new Uint8ClampedArray(4*w*h) }),
        putImageData: () => paints++,
      });
    }
    return element;
  };
  win.matchMedia = () => prefs;
  win.requestIdleCallback = cb => (idle.set(++counter, cb), counter);
  win.cancelIdleCallback = id => idle.delete(id);
  const scope = {
    window: win, document: doc,
    setTimeout: cb => (timers.set(++counter, cb), counter),
    clearTimeout: id => timers.delete(id),
    MutationObserver: class {
      constructor(cb) { observe = cb; }
      observe() {}
      disconnect() { observe = null; }
    },
  };
  vm.runInNewContext(src.replace('export function', 'function'), scope);
  return {
    init: scope.initCelestial, layers, timers, idle,
    get draws() { return [textures, paints]; },
    look(sky, season = 'orbit') {
      doc.documentElement.dataset = { sky, season };
      win.dispatchEvent(new Event('moon-look-change'));
    },
    hidden(value) { doc.hidden = value; doc.dispatchEvent(new Event('visibilitychange')); },
    toggle(name) {
      if (classes.has(name)) classes.delete(name);
      else classes.add(name);
      if (name === 'low-power') win.dispatchEvent(new Event('moon-performance-change'));
      observe?.();
    },
    reduce(value) { prefs.matches = value; prefs.dispatchEvent(new Event('change')); },
    run(queue) {
      assert.equal(queue.size, 1);
      const [[id, fn]] = queue;
      queue.delete(id);
      fn();
    },
  };
}

test('one sky, one timer, and no work on hidden tabs or after cleanup', () => {
  const f = fixture();
  const dispose = f.init();
  assert.equal(f.init(), dispose);
  assert.equal(f.layers.length, 1);
  const [sky] = f.layers;
  assert.equal(sky['aria-hidden'], 'true');
  assert.equal(sky.dataset.scene, 'nebula');
  f.run(f.timers);
  assert.equal(sky.dataset.scene, 'meteors');
  f.hidden(true);
  assert.equal(sky.dataset.paused, 'true');
  assert.equal(f.timers.size + f.idle.size, 0);
  f.hidden(false);
  assert.equal(sky.dataset.paused, 'false');
  f.run(f.timers);
  assert.equal(sky.dataset.scene, 'eclipse');
  f.reduce(true);
  assert.equal(f.timers.size, 0);
  f.reduce(false);
  f.toggle('reduce-effects');
  assert.equal(f.timers.size, 0);
  f.toggle('reduce-effects');
  f.run(f.timers);
  assert.equal(sky.dataset.scene, 'nebula');
  dispose();
  f.look('cycle');
  assert.equal(sky.removed, true);
  assert.equal(f.timers.size + f.idle.size, 0);
});

test('manual sky, one deferred cloud texture, no repaint for unrelated settings', () => {
  const f = fixture();
  f.look('eclipse', 'winter');
  const stop = f.init();
  const [sky] = f.layers;
  assert.equal(f.timers.size, 0);
  assert.equal(sky.dataset.scene, 'eclipse');
  assert.deepEqual(f.draws, [0,0]);
  f.run(f.idle);
  const [canvas, scene] = sky.children;
  assert.ok(canvas.width * canvas.height < 90000);
  assert.ok(scene.children.some(el => el.className === 'cs-snow'));
  f.look('eclipse', 'winter');
  assert.equal(sky.children[1], scene);
  f.look('meteors', 'winter');
  assert.equal(sky.children[0], canvas);
  assert.deepEqual(f.draws, [1,1]);
  f.look('nebula', 'halloween');
  assert.deepEqual(f.draws, [1,2]);
  assert.ok(sky.children[1].children.some(el => el.className === 'cs-bat'));
  f.look('off');
  assert.equal(sky.hidden, true);
  assert.equal(sky.children.length, 0);
  assert.equal(f.timers.size + f.idle.size, 0);
  stop();
});

test('low power cancels pending raster work and limits particle count', () => {
  const f = fixture();
  const stop = f.init();
  f.toggle('low-power');
  f.look('meteors', 'winter');
  const [sky] = f.layers;
  assert.equal(f.idle.size, 0);
  assert.deepEqual(f.draws, [0,0]);
  assert.ok(sky.children[0].children.length <= 11);
  f.toggle('low-power');
  f.look('off');
  assert.equal(f.idle.size, 0);
  f.look('nebula', 'aurora');
  f.run(f.idle);
  assert.deepEqual(f.draws, [1,1]);
  f.toggle('low-power');
  assert.equal(sky.children.length, 1);
  stop();
});
