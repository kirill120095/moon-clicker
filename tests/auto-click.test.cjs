const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const strip=s=>s.replace(/^import\s[\s\S]*?from\s+['"][^'"]+['"];?\s*/gm,'').replace(/\bexport\s+/g,'');
function server(){const c={structuredClone,console,Date,Math:Object.create(Math)};vm.createContext(c);vm.runInContext(['constants.js','config.js','rules.js'].map(p=>strip(read('supabase/functions/game-actions/'+p))).join('\n'),c);return code=>vm.runInContext(code,c);}
test('auto-click prestige upgrade is defined identically on client and server',()=>{const c=read('src/core/constants.js'),s=read('supabase/functions/game-actions/constants.js');const entry=/autoclick:\{[^\n]+/;assert.equal(c.match(entry)?.[0],s.match(entry)?.[0]);assert.match(c,/baseCost:1,maxLevel:Infinity,seconds:15/);});
test('auto-click duration upgrade can be purchased and persists in prestige',()=>{const run=server();const level=run("var s=freshState();s.prestige.coins=10;s=applyAction(s,'buyPrestige',{id:'autoclick'},100000);s.prestige.upgrades.autoclick");assert.equal(level,1);});
test('auto-click control is beside the shard counter',()=>{const html=read('index.html');assert.match(html,/<div id="counter"[^>]*>[^<]*<\/div>\s*<div class="auto-click-control">/);assert.match(html,/id="autoClickBtn"/);assert.match(html,/id="autoClickTimer"/);});
test('auto-click uses a timed internal click queue, not synthetic mouse or key events',()=>{const s=read('src/modules/game/secure-game.js');assert.match(s,/autoClickUntil=Date\.now\(\)\+autoClickDuration\(\)/);assert.match(s,/autoClickTicker=setInterval\(autoClickStep,\d+\)/);assert.match(s,/gameEngine\.handleClick\(\{clientX:rect\.left\+rect\.width\/2,clientY:rect\.top\+rect\.height\/2\},true\)/);assert.match(s,/flushTimer=setTimeout\(\(\)=>flush\(\)\.catch\(\(\)=>\{\}\),automatic\?AUTO_CLICK_BATCH_MS:MANUAL_CLICK_BATCH_MS\)/);assert.match(s,/if\(pendingClicks>=CONSTANTS\.CLICK_BURST\)return/);assert.ok(s.includes('gameEngine.destroy=()=>{db.leaderboardPresence?.stop();stopAutoClick(false);'));});
test('the shoot shortcut is local to the moon and Space stops shooting during auto-click',()=>{
 const source=read('src/modules/game/secure-game.js');
 const clicks=[], bindings=[];
 const context={autoClickUntil:0, gameEngine:{handleClick:p=>clicks.push(p)}, document:{
  getElementById:id=>({addEventListener:(event,fn)=>bindings.push({id,event,fn}),getBoundingClientRect:()=>({x:1,y:2,width:4,height:6})})
 }};
 assert.doesNotMatch(source,/document\.addEventListener(?:\?\.)?\(['"]keydown['"][^\n]+autoClickUntil/);
 vm.runInNewContext(source.slice(source.indexOf("const moonButton=")),context);
 assert.equal(bindings[0].id,'moonWrapper');
 const press=code=>bindings[0].fn({code,preventDefault(){}});
 press('Space');press('KeyA');
 assert.equal(clicks.length,1);
 context.autoClickUntil=Date.now()+10000;
 press('Space');assert.equal(clicks.length,1);
});

test('autoclick prestige price stays exactly one coin at every level',()=>{const run=server();for(const level of [0,1,2,10,100,1000])assert.equal(run("getPrestigeUpgradeCost('autoclick',"+level+")"),1);const levels=run("var s=freshState();s.prestige.coins=5;s=applyAction(s,'buyPrestige',{id:'autoclick',max:true},100000);[s.prestige.upgrades.autoclick,s.prestige.coins]");assert.equal(JSON.stringify(levels),'[5,0]');});
test('each upgrade adds fifteen seconds',()=>{const src=read('src/modules/game/secure-game.js');assert.match(src,/return 15000\+15000\*Math\.max/);});

test('stop control is placed directly beside the extend button with a red square',()=>{const html=read('index.html');assert.ok(html.includes('id="autoClickStopBtn"'));assert.ok(html.indexOf('id="autoClickStopBtn"')>html.indexOf('id="autoClickBtn"'));assert.ok(html.includes('class="auto-click-stop-square"'));assert.match(read('css/game.css'),/#ff4c58/);});
test('stop control ends the timer and is disabled when inactive',()=>{const src=read('src/modules/game/secure-game.js');assert.ok(src.includes('stopButton.disabled=!running'));assert.ok(src.includes("autoStopButton?.addEventListener('click',()=>{if(autoClickUntil>Date.now())stopAutoClick();});"));assert.ok(src.includes('function stopAutoClick(flushPending=true){autoClickUntil=0'));});

test('timer refreshes after server state applies purchased prestige upgrades',()=>{const src=read('src/modules/game/secure-game.js');const begin=src.indexOf('function apply(result,');const end=src.indexOf('function ',begin+10);const apply=src.slice(begin,end>begin?end:undefined);assert.match(apply,/prestige:s\.prestige/);assert.match(apply,/renderAutoClick\(\)/);assert.ok(apply.indexOf('prestige:s.prestige')<apply.indexOf('renderAutoClick()'));assert.match(src,/return 15000\+15000\*Math\.max/);});

test('every accepted automatic hit refreshes HP preview just like Space',()=>{const src=read('src/modules/game/secure-game.js');const handler=src.slice(src.indexOf('gameEngine.handleClick=(e,automatic=false)=>'),src.indexOf('gameEngine._saveProgress=',src.indexOf('gameEngine.handleClick=(e,automatic=false)=>')));assert.match(handler,/pendingClicks\+\+;previewHits\.push/);assert.match(handler,/refreshPreview\(\)/);assert.doesNotMatch(handler,/autoClickLastPreview|performance\.now\(\)-autoClickLastPreview/);assert.ok(handler.indexOf('refreshPreview()')<handler.indexOf('if(!clickFlight&&!flushTimer)'));});
