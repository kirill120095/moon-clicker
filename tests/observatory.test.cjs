const {test}=require('node:test');
const assert=require('node:assert/strict');
const lib=import('../src/modules/ui/eclipse.js');
test('Eclipse uses a regular slot and retains rune levels after ascension',async()=>{
 const {freshState,applyAction}=await import('../supabase/functions/game-actions/rules.js');
 let s=freshState();
 s.prestige.eclipse={phase:1,readyAt:120000};
 s.ownedMoons.push('eclipse');
 s.moonLevels.eclipse=1;
 s=applyAction(s,'toggleMoon',{id:'eclipse'},100000);
 assert.deepEqual(s.activeMoons,['eclipse']);
 assert.equal(s.activeMoon,'eclipse');
 assert.equal(s.maxSlots,1);
 s=applyAction(s,'sync',{},100500);
 assert.throws(()=>applyAction(structuredClone(s),'toggleMoon',{id:'eclipse'},101000),/хотя бы одна/);
 s=applyAction(s,'toggleMoon',{id:'normal'},101500);
 assert.deepEqual(s.activeMoons,['normal']);
 s.runMaxLevel=s.maxLevel=s.currentLevel=300;
 const next=applyAction(s,'ascend',{},102000);
 assert.deepEqual(next.prestige.eclipse,{phase:1,readyAt:120000});
 assert.equal(next.ownedMoons.includes('eclipse'),false);
});
test('Eclipse gates follow run and Clone ownership',async()=>{
 const {thresholds,canEnter}=await lib;
 thresholds.forEach((level,i)=>{
  const s={currentLevel:1,maxLevel:9999,runMaxLevel:level-1,ownedMoons:['clone']};
  assert.equal(canEnter(s,i),false);
  s.runMaxLevel++;assert.equal(canEnter(s,i),true);
  s.ownedMoons=[];assert.equal(canEnter(s,i),false);
 });
});
test('Every phase is winnable without equipment, extra moves cap at two',async()=>{
 const {phase,thresholds,toggle}=await lib;
 const seen=new Set();
 thresholds.forEach((_,i)=>{
  const {size,mask,moves}=phase(i,0);
  assert.ok(mask);seen.add(size+'-'+mask);
  assert.equal(phase(i,6).moves,moves+2);
  assert.equal(phase(i,2).moves,moves+1);
  let current=new Set([mask]);
  for(let n=0;n<moves;n++){
   assert.ok(!current.has(0));
   const next=new Set();
   for(const bits of current)for(let k=0;k<size;k++)next.add(toggle(bits,k,size));
   current=next;
  }
  assert.ok(current.has(0));
 });
 assert.equal(seen.size,10);
});
test('Bag filters preserve item indices and do not mutate inventory',async()=>{
 const {slotMap,sortBag}=await lib;
 const items=[{id:2,type:'orbit',rarity:1,keep:true},{id:5,type:'comet',rarity:3,locked:true}];
 const slots=slotMap({equipment:{normal:[{itemId:2}]}});
 const get=(filter,query='')=>sortBag(items,slots,filter,'level',query,it=>it.type).map(row=>row.i);
 assert.deepEqual(get(''),[1,0]);
 assert.deepEqual(get('keep'),[0]);assert.deepEqual(get('free'),[1]);
 assert.deepEqual(get('equipped'),[0]);assert.deepEqual(get('locked'),[1]);
 assert.deepEqual(get('','ORb'),[0]);assert.equal(items[0].id,2);
});

test('moon sort follows progression and slot order, then free items by level', async () => {
  const {slotMap,sortBag}=await lib;
  const items=[1,2,3,4,5,6].map(id=>({id,rarity:id}));
  const slots=slotMap({equipment:{
    fire:[{itemId:3}],normal:[{itemId:5},{itemId:1}],electric:[{itemId:4}]
  }});
  const sorted=filter=>sortBag(items,slots,filter,'moon','',String).map(({i})=>i);
  assert.deepEqual(sorted(''),[4,0,3,2,5,1]);
  assert.deepEqual(sorted('equipped'),[4,0,3,2]);
  assert.deepEqual(sorted('free'),[5,1]);
  assert.deepEqual(items.map(item=>item.id),[1,2,3,4,5,6]);
});
