import {appState,state} from '../../core/state.js';
import {moonCardHeader, portraitStyle} from './moon-portraits.js';
import {MOON_TYPES, MOON_ORDER, RARITY_CONFIG, ITEM_TYPES, getItemProperties, formatItemProperty, getEquippedItems} from '../../core/constants.js';
import {thresholds,phase,toggle,canEnter,slotMap,sortBag} from './eclipse.js';

const $=id=>document.getElementById(id);
function el(tag,cls,text){
  const node=document.createElement(tag);node.className=cls;
  if(text!=null)node.textContent=text;
  return node;
}
function button(label,fn){
  const b=el('button','obs-btn',label);b.type='button';b.onclick=fn;return b;
}
function observe(node,fn,opts={childList:true}){
  new MutationObserver(fn).observe(node,opts);
}
function profile(){
  const tab=$('profileTabContent'), content=$('profileContent');
  const nav=el('nav','obs-nav');
  nav.ariaLabel='Разделы профиля';
  tab.prepend(nav);
  let group='overview';
  function render(){
    for(const node of tab.querySelectorAll('[data-profile-group]')){
      node.hidden=node.dataset.profileGroup!==group;
    }
  }
  for(const [id,title,icon] of [
    ['overview','Обзор','book'],['effects','Эффекты','electric'],
    ['moons','Луны','moonstone'],['stats','Статистика','crown']
  ]){
    const choice=button(title,()=>{
      group=id;
      for(const b of nav.children)b.setAttribute('aria-pressed',String(b===choice));
      render();
      nav.closest('.panel-content').scrollTop=0;
    });
    const symbol=el('span','profile-icon');
    symbol.dataset.icon=icon;
    symbol.setAttribute('aria-hidden','true');
    choice.prepend(symbol);
    choice.setAttribute('aria-pressed',String(id===group));
    nav.append(choice);
  }
  observe(content,render);render();
}

function inventory(){
  const mount=$('inventoryMount'),equipment=$('moonEquipmentMount');
  const controls=el('section','obs-tools');
  controls.innerHTML='<div class="obs-nav"><button type="button" aria-pressed="true"><span class="profile-icon" data-icon="gift" aria-hidden="true"></span>Предметы</button><button type="button" aria-pressed="false"><span class="profile-icon" data-icon="sword" aria-hidden="true"></span>Экипировка</button></div><div class="obs-search"><input type="search" aria-label="Найти предмет, эффект или луну" placeholder="Предмет, эффект или луна"><select aria-label="Фильтр"><option value="">Все предметы</option><option value="free">Свободные</option><option value="equipped">Надетые</option><option value="locked">Под защитой</option><option value="keep">Для вознесения</option></select><select aria-label="Сортировка"><option value="moon">По лунам</option><option value="level">По уровню</option><option value="type">По типу</option><option value="new">Новые</option><option value="">По порядку</option></select></div>';
  mount.before(controls);
  const [query,filter,sort]=controls.querySelectorAll('input,select');
  const nav=controls.firstChild;
  function switchPage(equip){
    [...nav.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(Boolean(i)===equip)));
    mount.classList.toggle('obs-away',equip);equipment.classList.toggle('obs-away',!equip);
    controls.lastChild.classList.toggle('obs-away',equip);
    if(!equip)window.gameEngine?.closeEquipmentPicker?.();
    controls.closest('.panel-content').scrollTop=0;
  }
  nav.firstChild.onclick=()=>switchPage(false);nav.lastChild.onclick=()=>switchPage(true);
  equipment.classList.add('obs-away');
  let updateGrid=()=>{};
  controls.oninput=()=>updateGrid();
  let reveal=false;
  mount.addEventListener('click',e=>{reveal=!!e.target.closest('.moon-inventory-slot.occupied:not(.selected)')},true);
  function decorate(){
    const host=$('moonInventory'), grid=host?.querySelector('.moon-inventory-grid');
    if(!grid){updateGrid=()=>{};query.value='';filter.value='';switchPage(false);return}
    if(grid.dataset.ready)return;
    grid.dataset.ready="1";
    const items=state.inventory?.items||[],slots=slotMap(state),active=getEquippedItems(state);
    const cells=[...grid.children], chosen=cells.findIndex(c=>c.classList.contains('selected'));
    const item=items[chosen],info=host.querySelector('.moon-inventory-info'),details=host.querySelector('.moon-inventory-details');
    const count=el('p','obs-count');grid.before(count);
    const desc=it=>[ITEM_TYPES[it.type]?.name,...getItemProperties(it).map(formatItemProperty)].join(' ');
    const labels=new Map(items.map(item=>{
      const slot=slots.get(item.id);
      return [item,desc(item)+(slot?' · '+MOON_TYPES[slot.moon].name:'')];
    }));
    items.forEach((it,i)=>{
      const cell=cells[i],slot=slots.get(it.id);
      if(!cell)return;
      cell.dataset.rank=it.rarity;
      const status=active.includes(it)?'В бою':slot?'Надет':'';
      if(status)cell.append(el('span','obs-badge',status));
      cell.title=labels.get(it);
      cell.ariaLabel=cell.title;
    });
    updateGrid=()=>{
      const rows=sortBag(items,slots,filter.value,sort.value,query.value,it=>labels.get(it));
      count.textContent=items.length?(rows.length?'Показано '+rows.length+' из '+items.length:'Нет совпадений. Измени фильтр или запрос.'):'Купи предмет за 3 пыли в магазине или собери пыль трижды.';
      // A filtered-out item must not leave an actionable inspector on screen.
      const showSelection = rows.some(row => row.i === chosen);
      info.classList.toggle('obs-away', !showSelection);
      details?.classList.toggle('obs-away', !showSelection);
      cells.forEach(c=>c.classList.add('obs-away'));
      // Match keyboard navigation to the visible order. Keep the original cells and item indices.
      const visible=document.createDocumentFragment();
      for(const {i} of rows){
        cells[i].classList.remove('obs-away');
        visible.append(cells[i]);
      }
      grid.append(visible);
    };
    updateGrid();
    host.querySelector('.moon-inventory-hint')?.classList.add('obs-away');
    if(!item)return;
    grid.before(info,details);
    const slot=slots.get(item.id),winner=active.find(it=>it.type===item.type);
    const status=slot?MOON_TYPES[slot.moon].name+' · слот '+(slot.i+1)+(winner===item?' · в бою':state.activeMoons.includes(slot.moon)?' · перекрыт дубликатом':' · луна неактивна'):'В инвентаре';
    info.prepend(el('small','obs-count',status+' · №'+item.id));
    if(winner&&winner!==item){
      const compare=el('details','obs-compare');
      compare.append(el('summary','','Сравнить с надетым · ур. '+winner.rarity+' · №'+winner.id));
      for(const p of getItemProperties(winner))compare.append(el('p',p.value<0?'item-penalty':'',formatItemProperty(p)));
      info.append(compare);
    }
    const salvage=details.querySelector('.moon-inventory-actions')?.lastElementChild;
    if(salvage&&(item.keep||slot||item.locked)){
      salvage.disabled=true;salvage.textContent=slot?'Сними предмет для разбора':item.keep?'Убери отметку сохранения для разбора':'Сними защиту для разбора';
    }
    const select=details.querySelector('select');
    if(select){
      const saved=new Set(items.filter(i=>i.keep).map(i=>String(i.id)));
      for(const o of [...select.options])if(saved.has(o.value))o.remove();
      if(!select.options.length){
        select.parentElement.replaceChildren(el('p','','Все подходящие дубликаты отмечены для вознесения.'));
      }else select.dispatchEvent(new Event('change'));
    }
    const where=el('div','obs-actions');
    const fits=[];
    for(const moon of MOON_ORDER){
      const row=state.equipment?.[moon];
      if(!row||!state.ownedMoons.includes(moon)||moon==='clone')continue;
      row.forEach((s,i)=>{if(s.itemId==null&&s.level>=item.rarity)fits.push({moon,i})});
    }
    const best=slot||fits.find(s=>state.activeMoons.includes(s.moon))||fits[0];
    where.append(button(slot?'Показать слот':best?'К слоту · '+MOON_TYPES[best.moon].name:'Открыть экипировку',()=>{
      switchPage(true);
      const target=best&&equipment.querySelector('[data-owner="'+best.moon+'"] .moon-equip-slot:nth-child('+(best.i+1)+')');
      if(target){target.scrollIntoView({block:'nearest'});target.querySelector('button')?.focus({preventScroll:true})}
    }));
    info.append(where);
    if(reveal){reveal=false;info.scrollIntoView({block:'nearest'})}
  }
  observe(mount,decorate);
  let watched;
  function connect(){
    const host=$('moonInventory');
    if(watched===host)return;
    watched=host;
    if(host)observe(host,decorate);
  }
  observe(mount,connect);connect();
  if(watched)decorate();
}

const skills=[
  'Поглощение · 12% оставшегося HP каждые 6 с',
  'Полутень · 16% оставшегося HP',
  'Тень · 20% оставшегося HP',
  'Охота · ещё 6 п. п. против боссов',
  'Короткая ночь · интервал 5 с',
  'Остановка времени · +3 с при первом импульсе по боссу',
  'Гравитация · 24% оставшегося HP',
  'Чёрное солнце · 28% оставшегося HP',
  'Пульсар · интервал 4 с',
  'Полное затмение · 34% оставшегося HP, 40% у босса'
];

function eclipse(){
  const card=$('eclipseDetails');
  card.style.cssText=portraitStyle('eclipse');
  card.innerHTML=moonCardHeader('eclipse', '');
  const meta=card.querySelector('.moon-meta');
  const actions=el('div','moon-shop-actions');
  const mechanic=el('div','moon-shop-mechanic');
  const status=el('p',''),launch=button('Начать испытание',start);
  const aura=button('',()=>{enabled=!enabled;save();refresh()});
  const equip=button('',async()=>{
    if(!owned)return command('restore');
    equip.disabled=true;
    try{await window.gameEngine.toggleMoonActive('eclipse')}finally{refresh()}
  });
  const note=el('p','eclipse-note');note.setAttribute('role','status');
  const list=el('details','eclipse-skills'),summary=el('summary','','Все 10 уровней');
  list.append(summary);
  const rows=skills.map((skill,i)=>{const row=el('p','',(i+1)+' · '+skill);list.append(row);return row});
  const stat=el('div','moon-shop-mechanic-name');
  const hint=el('div','moon-shop-mechanic-desc','Работает в активном слоте, пока ты или тарелки атакуете. Чем меньше осталось HP, тем слабее импульс. Последний удар за вами.');
  actions.append(equip,launch,aura);
  mechanic.append(stat,hint);
  card.append(actions,status,note,mechanic,list);
  const dialog=el('dialog','eclipse-dialog');
  dialog.ariaLabel='Испытание Затмения';
  document.body.append(dialog);
  let key='',index=0,cosmetic=0,enabled=false,active=false,owned=false,busy=false;
  let nextAttempt=0,inFlight=false,previousHit='',previousPulse=0;
  function save(){
    try{localStorage.setItem(key,JSON.stringify({index:cosmetic,enabled}))}catch{}
  }
  function refresh(){
    const next=state.user?.id?'eclipse-v1:'+state.user.id:'';
    if(key!==next){
      dialog.close();key=next;cosmetic=0;enabled=false;busy=false;note.textContent='';
      previousPulse=0;previousHit='';nextAttempt=0;
      try{
        const data=JSON.parse(localStorage.getItem(key)||'{}');
        if(Number.isInteger(data.index)&&data.index>=0&&data.index<=10)cosmetic=data.index;
        enabled=!!data.enabled&&cosmetic>0;
      }catch{}
    }
    const e=key&&state.prestige?.eclipse;
    index=e?.phase||0;owned=!!index&&state.ownedMoons.includes('eclipse');
    active=owned&&state.activeMoons.includes('eclipse');
    if(index>cosmetic){if(!cosmetic)enabled=true;cosmetic=index;save()}
    const done=index===thresholds.length;
    const ready=!done&&canEnter(state,index),recover=index>0&&!owned;
    const pct=[12,12,16,20,20,20,20,24,28,28,34][index];
    meta.textContent=RARITY_CONFIG.mythic.name+' · '+(index?'Ур. '+index+' / '+thresholds.length:'Испытание · ур. 300');
    equip.className=active?'btn-moon-active':'btn-moon-activate';
    launch.className='btn-moon-upgrade '+(ready?'can-afford':'cannot-afford');
    stat.textContent='Поглощение · '+pct+'% текущего HP'+(index>=4?' · боссы '+(pct+6)+'%':'')+' · раз в '+(index>=9?4:index>=5?5:6)+' с';
    const unlock=recover?300:thresholds[index];
    status.textContent=recover?'Фазы сохранены. Верни луну после покупки Клона на 300-м уровне забега.':done?'Все фазы пройдены.':(ready?'Реши головоломку':('Нужны Клон и уровень '+unlock+' в этом забеге'))+' → '+(index?'Ур. '+(index+1)+' · '+skills[index]:'открытие Затмения')+(cosmetic>index?' Корона сохранена.':'');
    launch.textContent=index?'Улучшить · фаза '+(index+1):'Открыть · фаза 1';
    launch.disabled=busy||!ready;launch.hidden=done||recover;aura.hidden=!cosmetic;
    equip.hidden=!index;equip.disabled=busy||(recover&&!canEnter(state,0))||(active&&state.activeMoons.length===1);
    const full=state.activeMoons.length>=state.maxSlots;
    equip.textContent=recover?'Вернуть в коллекцию':active?'✓ Активна · снять':full?'Заменить · '+MOON_TYPES[state.activeMoons[0]]?.name:'Активировать';
    aura.textContent=enabled?'Снять корону':'Надеть корону';
    rows.forEach((row,i)=>row.classList.toggle('learned',i<index));
    $('moonInner').dataset.corona=enabled?String(cosmetic===10?5:Math.floor(cosmetic/3)+1):'';
  }
  async function command(op,moves=[]){
    const auto=op==='pulse';
    if(busy||!key||inFlight)return false;
    const owner=key,expected=index;
    inFlight=true;
    if(!auto){busy=true;note.textContent='';refresh()}
    try{
      const {initSupabase}=await import('../network/supabase.js');
      const client=await initSupabase();
      if(owner!==key||owner!=='eclipse-v1:'+state.user?.id)return false;
      const {data,error}=await client.rpc('eclipse_action',{op,expected,moves});
      if(error)throw error;
      if(owner!==key)return false;
      if(auto){
        if(!data?.readyAt||data.readyAt<=previousPulse)return false;
        nextAttempt=data.readyAt;
      }
      await window.gameEngine._saveProgress();
      if(owner!==key)return false;
      if(!auto)window.updateProfileAndLeaders?.();
      if(op==='solve')note.textContent='Открыто · '+skills[expected];
      return true;
    }catch(err){
      if(owner!==key)return false;
      if(auto){nextAttempt=Date.now()+(state.serverClockOffset||0)+8000;return false}
      note.textContent=err?.code==='P0001'?err.message:'Не удалось подтвердить действие. Проверь соединение.';
      try{await window.gameEngine._saveProgress()}catch{}
      return op==='solve'&&owner===key&&(state.prestige?.eclipse?.phase||0)>expected;
    }finally{
      inFlight=false;
      if(owner===key&&!auto){busy=false;refresh()}
    }
  }
  function start(){
    refresh();if(busy||!canEnter(state,index))return;
    const account=key,step=index,gear=getEquippedItems(state).length;
    const puzzle=phase(index,gear),path=[];
    let {mask,moves,size}=puzzle;
    const ring=el('div','eclipse-ring'),counter=el('p','');
    counter.ariaLive='polite';
    const retry=button('Сначала',()=>{path.length=0;mask=puzzle.mask;moves=puzzle.moves;draw()});
    const close=button('Закрыть',()=>dialog.close());
    dialog.replaceChildren(el('h2','','Затмение · '+(index+1)+'/10'),el('p','','Погаси все руны. Нажатие переключает выбранную руну и двух соседей. Каждые два типа предметов в бою дают дополнительный ход, максимум два.'),ring,counter,retry,close);
    for(let i=0;i<size;i++){
      const b=button(i+1,async()=>{
        if(!moves||!mask||busy||account!==key||step!==index)return;
        path.push(i);mask=toggle(mask,i,size);moves--;draw();
        if(!mask){
          retry.hidden=true;counter.textContent='Проверяем решение…';
          const ok=await command('solve',path);
          if(account!==key)return;
          counter.textContent=ok?'Открыто · '+skills[step]+(step===0?' Активируй луну в коллекции.':''):note.textContent;
          retry.hidden=ok;close.focus();
        }
      });
      const angle=2*Math.PI*i/size;
      b.style.left=(50+40*Math.sin(angle))+'%';b.style.top=(50-40*Math.cos(angle))+'%';
      ring.append(b);
    }
    function draw(){
      [...ring.children].forEach((b,i)=>{
        const lit=!!(mask&(1<<i));b.setAttribute('aria-pressed',String(lit));
        b.ariaLabel='Руна '+(i+1)+(lit?' горит':' погашена');b.disabled=!moves||!mask;
      });
      counter.textContent=moves?'Осталось ходов · '+moves+'   /   В бою · '+gear+' из 6':'Ходы закончились. Попробуй другую последовательность.';
    }
    draw();dialog.showModal();
  }
  let signature;
  function changed(){
    const e=state.prestige?.eclipse;
    const id=[state.user?.id,e?.phase,state.activeMoons?.join(),state.maxSlots,state.ownedMoons?.length,canEnter(state,0),canEnter(state,e?.phase||0)].join('|');
    if(signature!==id){signature=id;refresh()}
    if(!active){previousHit='';previousPulse=e?.readyAt||0;return}
    const hit=state.clickCount+':'+(state.ufoNextShotAt||0);
    if(e.readyAt&&e.readyAt!==previousPulse&&previousHit&&e.lastDamage>0&&!document.hidden){
      const pop=el('span','eclipse-impact','◐ −'+Number(e.lastDamage).toLocaleString('ru-RU',{notation:'compact',maximumFractionDigits:2}));
      $('moonContainer').append(pop);setTimeout(()=>pop.remove(),1150);
    }
    previousPulse=e.readyAt||0;
    if(previousHit&&hit!==previousHit&&!busy&&!inFlight&&!dialog.open&&!document.hidden&&state.moonHP>1){
      const now=Date.now()+(state.serverClockOffset||0);
      if(now>=Math.max(nextAttempt,previousPulse)){
        nextAttempt=now+4000;command('pulse');
      }
    }
    previousHit=hit;
  }
  appState.subscribeMany(['user','prestige','runMaxLevel','activeMoons','ownedMoons'],changed);
  changed();
}

export function initObservatory(){
  if ($('profileTabContent').querySelector('.obs-nav')) return;
  profile();inventory();eclipse();
}
