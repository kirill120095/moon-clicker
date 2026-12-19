import { MOON_ORDER } from '../../core/constants.js';

// Each move toggles a rune and its two neighbours on the ring.
export const thresholds = [300,350,400,450,500,550,600,650,700,750];
export function toggle(mask,i,n) {
  return mask ^ (1<<i) ^ (1<<((i+n-1)%n)) ^ (1<<((i+1)%n));
}
export function phase(index, types) {
  const size=[5,5,7,7,7,8,8,8,10,10][index];
  const solution=[5,11,21,51,93,147,181,219,683,887][index];
  let mask=0, moves=0;
  for(let i=0;i<size;i++) if(solution&(1<<i)){mask=toggle(mask,i,size);moves++}
  return {size,mask,moves:moves+Math.min(2,Math.floor(types/2))};
}
export function canEnter(state,index){
  return state.ownedMoons?.includes('clone') &&
    Math.max(state.runMaxLevel||0,state.currentLevel||0)>=thresholds[index];
}
export function slotMap(state){
  const slots=new Map();
  for(const [moon,row] of Object.entries(state.equipment||{})){
    row.forEach((s,i)=>{if(s.itemId!=null)slots.set(s.itemId,{moon,i})});
  }
  return slots;
}
export function sortBag(items,slots,filter,sort,query,describe){
  return items.map((item,i)=>({item,i})).filter(({item})=>{
    if(filter==='free' && slots.has(item.id))return false;
    if(filter==='equipped' && !slots.has(item.id))return false;
    if(filter==='keep' && !item.keep)return false;
    if(filter==='locked' && !item.locked)return false;
    return !query || describe(item).toLowerCase().includes(query.trim().toLowerCase());
  }).sort((a,b)=>{
    if (sort === 'moon') {
      const left = slots.get(a.item.id), right = slots.get(b.item.id);
      if (!left || !right) return Number(!!right) - Number(!!left) || b.item.rarity - a.item.rarity;
      return MOON_ORDER.indexOf(left.moon) - MOON_ORDER.indexOf(right.moon) || left.i - right.i;
    }
    return sort==='level'?b.item.rarity-a.item.rarity:
    sort==='type'?a.item.type.localeCompare(b.item.type)||b.item.rarity-a.item.rarity:
    sort==='new'?b.item.id-a.item.id:a.i-b.i;
  });
}
