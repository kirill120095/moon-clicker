const {test}=require('node:test');
const assert=require('node:assert/strict');
const lib=import('../src/modules/ui/eclipse.js');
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
