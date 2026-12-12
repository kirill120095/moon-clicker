// The fleet renderer clones its original .ufo-ship SVG. Keep that geometry for
// shot origins and inherit a single artwork URL from the orbit on every respawn.
const KEY = 'moon_saucer_skin';
const METAL = 'url(#metal)', GLASS = 'url(#glass)', INK = '#10142f';
const path = (d, fill = METAL, stroke = INK, width = 1.4) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
const line = (d, color = '#fff', width = 1.8) => path(d, 'none', color, width);
const oval = (cx, cy, rx, ry, fill = GLASS, stroke = INK) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}"/>`;
const pair = shapes => shapes + `<g transform="translate(80 0) scale(-1 1)">${shapes}</g>`;
const lamps = color => pair(oval(19, 32, 3.4, 1.9, color) + oval(29, 34, 2.8, 2, '#fff')) +
  oval(40, 35, 4, 2.1, color);
const dome = path('M23 27C23 1 57 1 57 27Q40 34 23 27Z', GLASS) +
  line('M28 19Q30 13 38 12', '#fff', 2.6);
const disc = path('M5 26Q40 6 75 26C82 46 -2 46 5 26Z') +
  path('M5 26C16 33 64 33 75 26C76 42 4 42 5 26Z', '#262245') +
  line('M6 26C19 33 61 33 74 26');
const crystal = path('M40 3L57 23 40 46 23 23Z', GLASS, '#ddfaff') +
  path('M40 4V45L30 22Z', '#fff', 'none') + line('M25 23H55', '#ecfcff', 1.2);

// Every design is a standalone SVG. Gradients are local to the image, so
// multiple previews and ships can share it without collisions in the page DOM.
function design(id, name, light, body, shade, cabin, shapes) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 50" stroke-linejoin="round" stroke-linecap="round">
    <defs>
      <linearGradient id="metal" x2="0" y2="1">
        <stop stop-color="#fff"/><stop offset=".23" stop-color="${light}"/>
        <stop offset=".48" stop-color="${body}"/><stop offset=".79" stop-color="${shade}"/>
        <stop offset="1" stop-color="${light}"/>
      </linearGradient>
      <radialGradient id="glass" cx=".35" cy=".2" r=".86">
        <stop stop-color="#fff"/><stop offset=".45" stop-color="${cabin}"/>
        <stop offset=".91" stop-color="${shade}"/><stop offset="1" stop-color="${body}"/>
      </radialGradient>
    </defs>${shapes}</svg>`;
  return { id, name, image: `url("data:image/svg+xml,${encodeURIComponent(svg)}")` };
}

const designs = [
  design('vega', 'Вега', '#a7faff', '#6ee6ff', '#2246a7', '#8efffa',
    oval(40, 39, 13, 4, '#47f6ff') + disc + dome + lamps('#75feff')),

  design('swift', 'Стриж', '#fff5b2', '#ff5943', '#ae0947', '#ffbe37',
    pair(path('M39 17L4 5 14 29 32 41 41 28Z') +
      path('M29 24L10 12 20 27 31 32Z', '#ffe6ad', 'none') +
      line('M12 32L26 42', '#ff734d', 2.8)) +
    path('M40 5L53 24 48 38 40 46 32 38 27 24Z') +
    path('M40 11Q57 33 40 33Q23 33 40 11Z', GLASS) + line('M37 24L40 18')),

  design('manta', 'Манта', '#bcfffa', '#15e4b7', '#096080', '#b6ff6a',
    pair(path('M41 16Q17 19 3 6Q5 35 33 36L40 46Z') +
      line('M8 16Q18 27 30 25', '#b0ffef', 2.3) +
      line('M16 33L27 40', '#4dfed1')) +
    path('M40 8L56 25Q41 58 24 25Z', GLASS) +
    path('M33 18L40 25 47 18 40 12Z', '#f1ffda', 'none')),

  design('crown', 'Корона', '#fff9bd', '#ffba34', '#94410d', '#fff06f',
    path('M8 13L28 23 40 4 52 23 72 13 63 35 40 45 17 35Z') +
    pair(oval(8, 12, 3.5, 3.5) + path('M16 21L26 28 24 34Z', '#fff7b2', 'none')) +
    path('M40 13L52 28 40 40 28 28Z', '#9c164e', '#fff6ad', 2) +
    path('M40 15L40 34 33 27Z', '#ff89af', 'none') + line('M21 36L40 43 59 36', '#ffe468')),

  design('lotus', 'Лотос', '#ffe7fc', '#ff75c7', '#7737b6', '#ffe069',
    pair(path('M41 38Q21 39 15 9Q41 13 41 38Z') +
      path('M41 42Q17 46 4 24Q35 20 41 42Z')) +
    path('M40 4Q64 26 40 41Q16 26 40 4Z') +
    oval(40, 27, 8, 10) + line('M13 30Q40 49 67 30', '#fff9cc', 2.8)),

  design('prism', 'Призма', '#edddff', '#a784ff', '#5620ae', '#74fffb',
    pair(path('M7 25L24 9 21 24 24 40Z', METAL, '#ede9ff') +
      path('M9 25H21L23 36Z', '#6b5fff', 'none')) + crystal),

  design('halo', 'Ореол', '#fee3ff', '#eb60fd', '#5334da', '#4dfff3',
    oval(40, 25, 19, 19) + line('M28 17Q31 11 39 10', '#fff', 3) +
    line('M21 21C-31 63 112 26 60 14', '#f75aff', 6) +
    line('M21 21C-31 63 112 26 60 14', '#fff3ff', 2) +
    line('M65 34V44M60 39H70', '#ffe8af', 2.4)),

  design('luna', 'Селена', '#fffbd0', '#f7be44', '#9d4a20', '#baa2ff',
    path('M6 11C23 41 57 41 74 11C70 51 10 51 6 11Z', METAL, '#fff1aa') +
    path('M40 3L45 13 57 14 48 22 51 33 40 27 29 33 32 22 23 14 35 13Z', GLASS, '#ffefaf') +
    oval(40, 41, 5, 5, GLASS, '#ffec9f') + line('M14 24Q19 33 31 36', '#fff7ca')),

  design('cat', 'Котик', '#fffbfc', '#e3dcff', '#9966bd', '#97efff',
    path('M18 29L19 5 31 13Q40 10 49 13L61 5 62 29Z') +
    pair(path('M22 11L29 16 22 21Z', '#ff72ba', 'none')) +
    disc + oval(40, 23, 19, 11, '#211c44', '#ebeeff') +
    pair(line('M32 20V24', '#83fff8', 3.8) + line('M21 26L14 24M21 29H14', '#fff', 1.4)) +
    line('M37 26Q39 29 40 26Q41 29 43 26', '#ffc0eb')),

  design('bee', 'Пчёлка', '#fff4bd', '#ffc328', '#b2540b', '#a5ffff',
    pair(oval(20, 17, 15, 11, GLASS, '#b8faff') +
      line('M30 17L24 6', '#ffeac5') + oval(24, 6, 3, 3, '#ffe06b')) +
    oval(40, 30, 25, 15, METAL) +
    pair(line('M26 20Q20 29 27 40', INK, 5.5) + oval(34, 28, 2.7, 4, INK)) +
    line('M37 35Q40 38 43 35', INK, 2.3)),

  design('nautilus', 'Наутилус', '#ffe9d0', '#fc916c', '#af3850', '#7feaff',
    pair(path('M42 37Q13 40 8 15L20 12 25 6 41 6Z') +
      line('M21 13L35 33M30 9L38 30', '#ffebc9')) +
    oval(40, 26, 12, 12) + line('M33 22L37 19', '#fff', 2.5) +
    path('M6 31Q40 41 74 31Q40 59 6 31Z', METAL, '#fff3d4')),

  design('aurora', 'Аврора', '#cffdff', '#37abff', '#3f2bae', '#90fcff',
    pair(path('M40 25L5 7 11 28 39 39Z') +
      path('M39 32L9 29 23 41 40 45Z', GLASS) + line('M11 16L28 25', '#e6feff', 2.5)) +
    path('M40 3L53 28 40 44 27 28Z', GLASS, '#dbebff') +
    line('M40 12V34M35 23H45', '#fff', 2.4)),

  design('pumpkin', 'Тыква', '#fff799', '#ff9224', '#b53709', '#fee51f',
    path('M36 15Q34 7 47 2L50 7Q41 9 44 16Z', '#9ae567') +
    pair(oval(28, 26, 14, 15, METAL)) + oval(40, 26, 15, 17, METAL) +
    pair(path('M25 19L37 24 29 27Z', '#fff855', '#5c2018', 2)) +
    path('M27 31L36 33 38 30 42 33 53 31Q40 46 27 31Z', '#fff552', '#5c2018', 2) +
    line('M10 31Q6 42 40 44Q74 42 70 31', '#d2a0ff', 2.5)),

  design('bat', 'Ноктюрн', '#ecd8ff', '#9e58e4', '#4c1780', '#ff70bf',
    pair(path('M39 28Q23 4 3 9Q13 15 6 25Q21 21 20 34Q30 29 33 41Z', METAL, '#d7a3ff') +
      line('M14 15L28 26', '#d2a3ff') + path('M40 24L25 9 29 30Z', '#4c217c', '#d7a3ff')) +
    path('M27 26Q40 10 53 26L40 44Z', '#29134c', '#b376ff') +
    pair(line('M32 26L37 29', '#ff87db', 3.4))),

  design('ice', 'Иней', '#fbffff', '#9fe9ff', '#4575cf', '#aaffec',
    pair(path('M40 20L19 4 21 20 4 25 21 30 19 46 40 30Z', METAL, '#e1fbff') +
      line('M10 25H33M23 12L33 23M23 38L33 27', '#fff', 2)) +
    path('M40 3L52 25 40 47 28 25Z', GLASS, '#efffff') +
    path('M33 25L40 13 47 25 40 37Z', '#fff', 'none')),

  design('santa', 'Морозко', '#ffe8ec', '#ff4c53', '#94143c', '#c6ffff',
    disc + lamps('#ffee82') +
    path('M20 24Q25 2 47 4Q58 4 66 15L55 13 58 24Z') +
    line('M30 14Q36 8 45 8', '#ffd6da', 2.8) +
    path('M19 21Q40 17 59 21Q65 26 59 29Q40 26 19 29Q14 26 19 21Z', '#f2fbff') +
    oval(66, 15, 6, 6, '#fff'))
];

export function initSaucers() {
  const orbit = document.getElementById('ufoOrbit');
  const choices = document.getElementById('saucerChoices');
  if (!orbit || !choices) return;
  let saved;
  try { saved = localStorage.getItem(KEY); } catch { /* Per-session choices still work. */ }

  function select(skin) {
    orbit.style.setProperty('--saucer-art', skin.image);
    orbit.dataset.saucer = skin.id;
    for (const button of choices.children) {
      button.setAttribute('aria-pressed', String(button.dataset.saucer === skin.id));
    }
  }

  choices.replaceChildren(...designs.map(skin => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'saucer-choice';
    button.dataset.saucer = skin.id;
    button.style.setProperty('--saucer-art', skin.image);
    button.textContent = skin.name;
    button.onclick = () => {
      if (orbit.dataset.saucer === skin.id) return;
      select(skin);
      try { localStorage.setItem(KEY, skin.id); } catch { /* Storage may be disabled. */ }
    };
    return button;
  }));
  select(designs.find(skin => skin.id === saved) || designs[0]);
}
