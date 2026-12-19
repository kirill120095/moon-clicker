const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const art = import('../src/modules/ui/moon-portraits.js');
const rules = import('../src/core/constants.js');

test('the first nine portraits share an atlas and Eclipse uses separate art', async () => {
  const { MOON_ORDER } = await rules;
  const { PORTRAITS } = await art;
  assert.deepEqual(Object.keys(PORTRAITS), [...MOON_ORDER, 'eclipse']);
  assert.equal(PORTRAITS.eclipse.tile, undefined);
  assert.deepEqual(MOON_ORDER.map(id => PORTRAITS[id].tile).sort(), MOON_ORDER.map((_, i) => i));
  for (const id of [...MOON_ORDER, 'thumbs']) {
    const bytes = fs.readFileSync(path.join(root, 'assets/moons', id + '.webp'));
    assert.equal(bytes.toString('ascii', 8, 16), 'WEBPVP8X');
    assert.ok(bytes.length <= 128 * 1024, id);
    const size = [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
    if (id === 'thumbs') assert.deepEqual(size, [432, 432]);
    else {
      assert.ok(bytes[20] & 16, 'missing alpha in ' + id);
      assert.deepEqual(size, [456, 512]);
    }
  }
});

test('classic and beach art have independent transparent HD and lightweight variants', async () => {
  const { COLLECTION_ORDER } = await art;
  const ids = new Set();
  for (const id of COLLECTION_ORDER) {
    for (const folder of ['', 'hd', 'swim', 'swim-small']) {
      const file = path.join(root, 'assets/moons', folder, id + '.webp');
      const bytes = fs.readFileSync(file);
      const hd = folder === 'hd' || folder === 'swim';
      assert.equal(bytes.toString('ascii', 8, 16), 'WEBPVP8X');
      assert.ok(bytes[20] & 16, file);
      assert.ok(bytes.length <= (hd ? 480 : 128) * 1024, file);
      const size = [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
      const originalEclipse = id === 'eclipse' && folder.startsWith('swim');
      const dimensions = originalEclipse ? (hd ? [768, 960] : [352, 440]) : (hd ? [864, 1024] : [456, 512]);
      assert.deepEqual(size, dimensions, file);
      ids.add(require('node:crypto').createHash('sha256').update(bytes).digest('hex'));
    }
  }
  assert.equal(ids.size, 4 * COLLECTION_ORDER.length);
  const atlas = fs.readFileSync(path.join(root, 'assets/moons/portraits-hd.webp'));
  assert.equal(atlas.readUIntLE(24, 3) + 1, 3 * 384);
  assert.equal(atlas.readUIntLE(27, 3) + 1, 3 * 384);
  assert.ok(atlas.length < 750 * 1024);
});

test('one image per active moon, clean theme changes and local opt-out', async t => {
  const { paintMoon, initMoonPortraits } = await art;
  const classes = new Set();
  const classList = {
    add: name => classes.add(name), remove: name => classes.delete(name),
    contains: name => classes.has(name),
    toggle: (name, value) => value ? classes.add(name) : classes.delete(name)
  };
  const writes = [];
  const img = {
    set src(url) { writes.push(url); }, removeAttribute() {}, hasAttribute: () => true
  };
  const moonInner = { classList, dataset: {}, querySelector: () => img, style: { setProperty() {} }, parentElement: { setAttribute() {} } };
  const moonPortraits = {};
  const elements = { moonInner, moonPortraits };
  global.document = { documentElement: { classList }, getElementById: id => elements[id] };
  t.after(() => { delete global.document; });
  initMoonPortraits(() => {});
  moonPortraits.checked = true;
  moonPortraits.onchange();
  for (const id of ['clone', 'clone', 'blood', 'normal', 'invalid']) paintMoon(moonInner, { classList }, id);
  assert.deepEqual(writes.map(url => url.split('/').pop()), ['clone.webp', 'blood.webp', 'normal.webp']);
  assert.deepEqual([...classes], ['moon-theme-normal']);
  img.onerror();
  assert.ok(classes.has('art-error'));
  moonPortraits.checked = false;
  moonPortraits.onchange();
  paintMoon(moonInner, { classList }, 'ice');
  assert.equal(writes.length, 3);
  moonPortraits.checked = true;
  moonPortraits.onchange();
  assert.ok(!classes.has('art-error'));
  assert.ok(writes.at(-1).endsWith('/ice.webp'));
});

test('moon details keep fractional percentages and prestige reflections', async () => {
  const { getMoonMechanicParams, getCloneCopyLimit } = await rules;
  const source = fs.readFileSync(path.join(root, 'src/modules/ui/renderer.js'), 'utf8')
    .replace(/^import\s[\s\S]*?from\s+['"][^'"]+['"];?\s*/gm, '').replace(/^export\s+/gm, '');
  const state = { moonLevels: { clone: 15 }, prestige: { upgrades: { cloneCopies: 2 } } };
  const ctx = vm.createContext({ window: {}, state, formatNumber: String, getMoonMechanicParams, getCloneCopyLimit });
  vm.runInContext(source, ctx);
  const describe = (id, level) => ctx._getMechanicDescription(id, getMoonMechanicParams(id, level));
  assert.match(describe('normal', 3), /7,5%/);
  assert.match(describe('cosmic', 1), /0,25% осколков/);
  assert.match(describe('clone', 15), /Отражений: 3/);
  state.moonLevels.clone = 20;
  assert.match(describe('clone', 20), /Отражений: 4/);
});
