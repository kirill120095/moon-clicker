// The sky is decorative. It never uses the combat clock, game state or #stars.
const scenes = ['nebula', 'meteors', 'eclipse'];
const colors = {
  orbit:     [[65, 155, 255], [168, 92, 250]],
  winter:    [[87, 255, 215], [65, 146, 255]],
  halloween: [[255, 126, 40], [168, 74, 249]],
  aurora:    [[75, 255, 237], [253, 97, 193]],
};
let stopSky;

function layer(parent, name, tag = 'div') {
  const node = document.createElement(tag);
  node.className = 'cs-' + name;
  parent.append(node);
  return node;
}

// A small field of turbulent filaments, calculated once, reused in every scene.
// Keep luminance and hue separate so changing a theme only recolors the pixels.
function makeClouds() {
  const width = 384, height = 216;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const image = context.createImageData(width, height);
  const hue = new Uint8Array(width * height);
  const noise = new Float32Array(128 * 128);
  let seed = 1931;
  for (let i = 0; i < noise.length; i++) {
    seed = (1664525 * seed + 1013904223) >>> 0;
    noise[i] = seed / 4294967296 - 0.5;
  }
  function sample(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let u = x - ix, v = y - iy;
    u *= u * (3 - 2 * u);
    v *= v * (3 - 2 * v);
    const a = ix & 127, b = (ix + 1) & 127;
    const c = (iy & 127) * 128, d = ((iy + 1) & 127) * 128;
    return (noise[c+a] * (1-u) + noise[c+b] * u) * (1-v)
         + (noise[d+a] * (1-u) + noise[d+b] * u) * v;
  }
  for (let row = 0; row < height; row++) {
    const y = row / height;
    for (let col = 0; col < width; col++) {
      const x = col / width, i = row * width + col;
      const eddy = sample(x*6, y*4) + sample(x*13, y*10)*0.45;
      const u = x*20 + eddy, v = y*12 + eddy*1.6;
      const dust = sample(u, v) + sample(u*2, v*2)*0.55
        + sample(u*4, v*4)*0.34 + sample(u*9, v*9)*0.22;
      const billow = eddy*0.2 + dust*0.055;
      const upper = Math.abs(y - 0.39 + 0.48*x + billow);
      const lower = Math.abs(y - 1.12 + 0.54*x - billow);
      const distance = Math.min(upper, lower);
      const density = Math.max(0, 1 - distance*3.1);
      const ridge = Math.max(0, 1 - Math.abs(distance - 0.045)*19);
      const opacity = 80*density*density + 35*ridge;
      image.data[i*4+3] = opacity * (0.73 + dust*0.62 + eddy*0.33);
      hue[i] = Math.min(255, Math.max(0, 128 + (x-0.5)*230 + eddy*170 + dust*65
        + (upper < lower ? 1 : -1)*53));
    }
  }
  return { canvas, paint([a, b]) {
    const pixels = image.data;
    for (let i = 0; i < hue.length; i++) {
      const t = hue[i] / 255;
      pixels[i*4]   = a[0] + (b[0]-a[0])*t;
      pixels[i*4+1] = a[1] + (b[1]-a[1])*t;
      pixels[i*4+2] = a[2] + (b[2]-a[2])*t;
    }
    context.putImageData(image, 0, 0);
  }};
}

function scatter(parent, kind, count) {
  // Fixed offsets distribute highlights through the exposed central third, too.
  for (let i = 0; i < count; i++) {
    const node = layer(parent, kind, 'i');
    node.style.left = (43 + 37*i) % 97 + '%';
    node.style.top = (14 + 53*i) % 93 + '%';
    node.style.setProperty('--delay', (-0.83 - i * 1.67) + 's');
    node.style.setProperty('--size', (i*3 % 5 + 2) + 'px');
  }
}

// Put several trails inside the band still visible with both side panels open.
const shower = [
  [52, 18, .45], [64, 30, .98], [45, 70, 2.8], [28, 54, .62],
  [83, 23, 1.13], [50, 25, 4], [91, 62, 3.6], [60, 82, 2], [15, 11, 5],
];

function decorate(scene, season, low) {
  const root = document.createElement('div');
  root.className = 'cs-scene';
  scatter(root, 'star', low ? 4 : 11);
  if (scene === 'eclipse') {
    const hole = layer(root, 'hole');
    layer(hole, 'ring');
    layer(hole, 'umbra');
    const disk = layer(hole, 'disk');
    layer(disk, 'spiral');
    layer(hole, 'glint');
  } else if (scene === 'meteors') {
    for (const [x, y, delay] of (low ? shower.slice(0, 3) : shower)) {
      const meteor = layer(root, 'meteor', 'i');
      meteor.style.left = x + '%';
      meteor.style.top = y + '%';
      meteor.style.setProperty('--delay', -delay + 's');
    }
  } else {
    layer(root, 'veil');
    if (!low) layer(root, 'plume');
  }
  if (season === 'winter') scatter(root, 'snow', low ? 4 : 14);
  if (season === 'halloween') {
    scatter(root, 'ember', low ? 3 : 9);
    layer(root, 'bat');
    if (!low) layer(root, 'bat');
  }
  if (season === 'aurora') layer(root, 'curtain');
  return root;
}

export function initCelestial() {
  if (stopSky) return stopSky;
  const app = document.getElementById('app');
  if (!app) return;
  const html = document.documentElement;
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const sky = document.createElement('div');
  sky.id = 'celestialSky';
  sky.setAttribute('aria-hidden', 'true');
  app.before(sky);

  let timer = null, idle = null, clouds, lastPalette, key, index = 0;
  function cancel() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }
  function cancelClouds() {
    if (idle !== null) window.cancelIdleCallback(idle);
    idle = null;
  }
  function buildClouds() {
    idle = null;
    clouds = makeClouds();
    if (!clouds) return;
    clouds.paint(lastPalette);
    sky.prepend(clouds.canvas);
  }
  function sync() {
    const { sky: mode, season } = html.dataset;
    const low = html.classList.contains('low-power');
    const reduced = motion?.matches || html.classList.contains('reduce-effects');
    const cycle = !scenes.includes(mode) && mode !== 'off';
    if (!cycle || reduced || document.hidden) cancel();
    sky.dataset.paused = String(document.hidden);
    sky.hidden = mode === 'off';
    if (sky.hidden || low || document.hidden) cancelClouds();
    if (sky.hidden || low) {
      clouds?.canvas.remove();
      clouds = undefined;
    }
    if (sky.hidden) {
      sky.replaceChildren();
      key = undefined;
      return;
    }
    if (document.hidden) return;
    const palette = Object.hasOwn(colors, season) ? colors[season] : colors.orbit;
    const scene = cycle ? scenes[index] : mode;
    const nextKey = [scene, season, low].join('/');
    if (key !== nextKey) {
      key = nextKey;
      sky.dataset.scene = scene;
      sky.style.setProperty('--cs-a', palette[0].join(','));
      sky.style.setProperty('--cs-b', palette[1].join(','));
      if (clouds && lastPalette !== palette) clouds.paint(palette);
      lastPalette = palette;
      const view = decorate(scene, season, low);
      if (clouds) sky.replaceChildren(clouds.canvas, view);
      else sky.replaceChildren(view);
    }
    // Let the first paint and input handlers run before the optional texture.
    if (!low && clouds === undefined && idle === null) {
      if (window.requestIdleCallback && window.cancelIdleCallback) {
        idle = window.requestIdleCallback(buildClouds, { timeout: 800 });
      } else {
        buildClouds();
      }
    }
    if (cycle && !reduced && timer === null) {
      timer = setTimeout(() => {
        timer = null;
        index = (index + 1) % scenes.length;
        sync();
      }, 30000);
    }
  }
  const observer = new MutationObserver(sync);
  observer.observe(html, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('moon-look-change', sync);
  window.addEventListener('moon-performance-change', sync);
  motion?.addEventListener?.('change', sync);
  stopSky = () => {
    cancel();
    cancelClouds();
    observer.disconnect();
    document.removeEventListener('visibilitychange', sync);
    window.removeEventListener('moon-look-change', sync);
    window.removeEventListener('moon-performance-change', sync);
    motion?.removeEventListener?.('change', sync);
    sky.remove();
    stopSky = undefined;
  };
  sync();
  return stopSky;
}
