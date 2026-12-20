const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { tmpdir } = require('node:os');

const root = path.resolve(__dirname, '..');
const chrome = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/lib/chromium/chromium']
  .find(binary => binary && fs.existsSync(binary));

// Serve the actual HTML, import map, controllers and artwork on loopback, with no login or remote game actions.
function serve(req, res) {
  const name = new URL(req.url, 'http://localhost').pathname;
  // A fixed-width frame also exercises phone breakpoints in Chrome with a minimum window width.
  if (name === '/') {
    const width=Number(new URL(req.url,'http://localhost').searchParams.get('width'));
    res.setHeader('Content-Type','text/html');
    res.end(`<!doctype html><body>Waiting for frame<iframe width="${width}" height="900" src="/index.html"></iframe></body>`);
    return;
  }
  const file = name.slice(1);
  const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp'};
  const mime = types[path.extname(file)];
  if (!mime || !/^(?:index\.html|(?:assets|css|src)\/[\w./-]+)$/.test(file) || !fs.existsSync(path.join(root,file))) {
    res.writeHead(404).end();
    return;
  }
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Security-Policy', "default-src 'self' data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'none'");
  let data = fs.readFileSync(path.join(root,file));
  if (file === 'index.html') {
    data = data.toString().replace(/<link[^>]+https:\/\/fonts\.[^>]+>/g,'')
      .replace(/<script type="module" src="src\/index\.js[^>]+><\/script>/,
        '<script type="module">('+exercise.toString()+')()</script>');
  }
  if (file.endsWith('/secure-game.js')) data += '\nexport {renderItemInventory, renderMoonEquipment};';
  res.end(data);
}

async function exercise() {
  const $ = sel => document.querySelector(sel);
  const all = sel => [...document.querySelectorAll(sel)];
  const check = (ok,what) => {if (!ok) throw Error(what);};
  const fits = sel => {
    const node=$(sel);
    check(node.clientWidth && node.scrollWidth <= node.clientWidth+1, sel+' overflow '+node.scrollWidth+'/'+node.clientWidth);
  };
  const grid = selector => {
    const cards=all(selector+' > button').map(el=>el.getBoundingClientRect());
    check(cards.length===10 && cards[0].width,selector+' card count');
    check(cards.every((r,i)=>Math.abs(r.x-cards[i===9 ? 1 : i%3].x)<1),selector+' columns');
    check(new Set(cards.map(r=>Math.round(r.y))).size===4,selector+' rows');
  };
  const finish = msg => {window.parent.document.body.textContent=msg;};
  try {
    localStorage.setItem('moon_season','winter');
    localStorage.setItem('moon_sky','off');
    const {state} = await import('./src/core/state.js');
    const {MOON_ORDER,ITEM_TYPES} = await import('./src/core/constants.js');
    const {db} = await import('./src/modules/network/supabase.js');
    const {uiScheduler} = await import('./src/utils/performance.js');
    const {initEvents} = await import('./src/modules/ui/events.js');
    const {gameEngine} = await import('./src/modules/game/game.js');
    const {renderItemInventory,renderMoonEquipment} = await import('./src/modules/game/secure-game.js');
    const {paintMoon} = await import('./src/modules/ui/moon-portraits.js');
    uiScheduler.schedule = fn => fn();
    db.getLeaders = async () => [
      {player_id:'local',username:'Tester',max_level:350,total_clicks:123456},
      {player_id:'second',username:'Second',max_level:340,total_clicks:9876}
    ];
    gameEngine.refreshInventory = () => { renderItemInventory();renderMoonEquipment(); };
    gameEngine.refreshLunarLuck = () => {};
    const moons=[...MOON_ORDER,'eclipse'];
    const items=Object.keys(ITEM_TYPES).map((type,i)=>({type,id:i+1,rarity:i+1}));
    Object.assign(state,{
      user:{id:'local',user_metadata:{username:'Tester'},app_metadata:{login_mode:'username'}},
      playerData:{username:'Tester',shards:1234,click_damage:7},currentLevel:350,runMaxLevel:500,
      activeMoon:'eclipse',activeMoons:['eclipse','fire'],maxSlots:2,ownedMoons:[...moons].reverse(),
      moonLevels:Object.fromEntries(moons.map(id=>[id,1])),prestige:{upgrades:{},eclipse:{phase:1}},
      inventory:{items,capacity:20,keepLimit:3},equipment:{fire:[{level:6,itemId:6}],normal:[{level:1,itemId:1}]}
    });
    $('#authScreen').classList.add('hidden');
    $('#app').classList.remove('hidden');
    initEvents();
    paintMoon($('#moonInner'),$('#app'),'eclipse');
    window.togglePanel('profilePanel');
    await Promise.resolve();
    for(const choice of all('#profileTabContent .obs-nav button')) {
      choice.click();
      fits('#profilePanel .panel-content');
      check(all('#profileContent [data-profile-group]:not([hidden])').length,choice.textContent);
      if(choice.textContent==='Луны'){
        grid('.owned-moons-grid');
        check(all('[data-owned-moon]').map(b=>b.dataset.ownedMoon).join()===moons.join(),'owned order');
      }
    }
    window.switchProfileTab('inventory');
    await Promise.resolve();
    fits('#inventoryTabContent');
    check($('.moon-inventory-slot:not(.obs-away) .profile-icon').dataset.icon==='moonstone','first item');
    $('.moon-inventory-slot:not(.obs-away)').click();
    await Promise.resolve();
    const search=$('.obs-search input');
    const filter=value=>{search.value=value;search.dispatchEvent(new Event('input',{bubbles:true}));};
    filter('no-matching-item');
    check(!$('.moon-inventory-details').offsetWidth && !$('.moon-inventory-info').offsetWidth,'hidden selection');
    filter('Обычная');
    fits('.moon-inventory-details');
    $('#inventoryTabContent .obs-nav button:last-child').click();
    check(all('.moon-equip-moon').map(x=>x.dataset.owner).join()===MOON_ORDER.slice(0,-1).join(),'equipment order');
    fits('#moonEquipmentMount');
    window.switchProfileTab('leaders');
    await Promise.resolve();
    fits('#leadersList .leader-item');
    check($('.leader-item.is-me .leader-name').textContent.includes('Tester'),'first highlight');
    state.user.id='second';
    window.updateProfileAndLeaders();
    await Promise.resolve();
    check($('.leader-item.is-me .leader-name').textContent.includes('Second'),'stale highlight');
    state.user.id='local';
    window.switchProfileTab('settings');
    fits('#settingsTabContent');
    window.togglePanel('shopPanel');
    window.switchShopTab('moons');
    grid('#moonShopItems');
    const sheet=id=>getComputedStyle($('[data-select-moon="'+id+'"] .moon-thumb')).backgroundImage;
    document.documentElement.classList.remove('low-power');
    const positions=new Set();
    for(const id of moons){
      const thumb=getComputedStyle($('[data-select-moon="'+id+'"] .moon-thumb'));
      check(thumb.backgroundSize.startsWith('500% 200%'),id+' framing');
      check(sheet(id).includes('/moons/portraits-hd.webp'),id+' atlas');
      positions.add(thumb.backgroundPosition.split(',')[0]);
    }
    check(positions.size===10,'shared tile');
    const toggle=$('#moonPortraits');
    toggle.click();check(!sheet('eclipse').includes('.webp'),'classic mode');
    toggle.click();
    check($('#eclipseDetails').offsetWidth,'Eclipse on first paint');
    for (const id of ['normal','eclipse','ice','eclipse']) {
      $('#moonShopItems [data-select-moon="'+id+'"]').click();
      check(all('.moon-tile[aria-pressed=true]').length===1,'multiple selections');
      check($('#moonDetails [data-portrait="'+id+'"]').offsetWidth,id+' header');
    }
    $('#eclipseDetails .moon-zoom').click();
    check($('#moonPortraitDialog').open,'portrait');
    const img=$('#moonPortraitDialog img');
    check(img.src.includes('/hd/eclipse.webp'),'classic');
    $('#portraitOutfits [data-outfit=swim]').click();
    check(img.src.includes('/swim/eclipse.webp') && $('.moon-character').src===img.src,'matching outfit');
    check(sheet('eclipse').includes('/swim/portraits-hd.webp') && !sheet('normal').includes('/swim/'),'independent outfits');
    document.documentElement.classList.add('low-power');
    check(sheet('normal').includes('/moons/thumbs.webp') && sheet('eclipse').includes('/swim/thumbs.webp'),'low power sheets');
    $('#moonPortraitDialog').close();
    $('#eclipseDetails .btn-moon-upgrade').click();
    check($('.eclipse-dialog').open,'runes');
    $('.eclipse-dialog').close();
    fits('#moonDetails');
    Object.assign(state,{currentLevel:350,bossTimerRunning:true,bossTimer:21,moonHP:100});
    gameEngine.combat._totalDuration=42;
    window.updateTimerBar();
    check($('#timerBar').style.transform==='scaleX(0.5)','boss bonus time');
    gameEngine.combat._totalDuration=24;
    state.bossTimer=12;
    window.updateTimerBar();
    check($('#timerBar').style.transform==='scaleX(0.5)','boss time penalty');
    finish('PASS '+innerWidth);
  } catch(e) { finish('FAIL '+e.message+' '+e.stack); }
}

test('winter profile tabs, inventory order and both 3+3+3+1 grids in Chrome', {skip:!chrome}, async t=>{
  const server=http.createServer(serve);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  for(const width of [320,375,900,1440]){
    const dir=fs.mkdtempSync(path.join(tmpdir(),'moon-browser-'));
    try {
      const {stdout}=await promisify(execFile)(chrome,[
        '--headless','--disable-gpu','--disable-background-networking','--no-first-run',
        '--user-data-dir='+dir,'--window-size=1500,1000','--virtual-time-budget=3500',
        '--dump-dom','http://127.0.0.1:'+server.address().port+'/?width='+width
      ],{timeout:25000,maxBuffer:2**21});
      const result=stdout.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1]?.trim().slice(0,480);
      assert.equal(result,'PASS '+width);
    } finally { fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}); }
  }
});
