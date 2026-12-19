import {appState,state} from '../../core/state.js';
import {MOON_TYPES, ITEM_TYPES, ITEM_MAX_LEVEL, getItemProperties, formatItemProperty, getEquippedItems} from '../../core/constants.js';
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
  const nav=el('nav','obs-nav');nav.ariaLabel='Разделы профиля';
  tab.prepend(nav);
  let group=0;
  ['Обзор','Эффекты','Луны','Статистика'].forEach((title,i)=>nav.append(button(title,()=>{
    group=i;render();nav.closest('.panel-content').scrollTop=0;
  })));
  function render(){
    [...nav.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===group)));
    const blocks=content.querySelectorAll(':scope > .profile-block');
    const sections=[0,0,0,1,2,2,2,3];
    blocks.forEach((b,i)=>b.classList.toggle('obs-away',blocks.length===sections.length&&i>0&&group!==sections[i]));
    $('profilePrestige').classList.toggle('obs-away',group!==3);
  }
  observe(content,render);render();
}

function inventory(){
  const mount=$('inventoryMount'),equipment=$('moonEquipmentMount');
  const controls=el('section','obs-tools');
  controls.innerHTML='<div class="obs-nav"><button type="button" aria-pressed="true">Предметы</button><button type="button" aria-pressed="false">Экипировка</button></div><div class="obs-search"><input type="search" aria-label="Найти предмет или эффект" placeholder="Поиск по названию или эффекту"><select aria-label="Фильтр"><option value="">Все предметы</option><option value="free">Свободные</option><option value="equipped">Надетые</option><option value="locked">Под защитой</option><option value="keep">Для вознесения</option></select><select aria-label="Сортировка"><option value="level">По уровню</option><option value="type">По типу</option><option value="new">Новые</option><option value="">По порядку</option></select></div>';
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
    const labels=new Map(items.map(item=>[item,desc(item)]));
    items.forEach((it,i)=>{
      const cell=cells[i],slot=slots.get(it.id);
      if(!cell)return;
      cell.dataset.rank=it.rarity;
      const status=active.includes(it)?'В бою':slot?'Надет':'';
      if(status)cell.append(el('span','obs-badge',status));
      cell.title=labels.get(it)+(slot?' · '+MOON_TYPES[slot.moon].name:'');
      cell.ariaLabel=cell.title;
    });
    updateGrid=()=>{
      const rows=sortBag(items,slots,filter.value,sort.value,query.value,it=>labels.get(it));
      count.textContent=items.length?(rows.length?'Показано '+rows.length+' из '+items.length:'Нет совпадений. Измени фильтр или запрос.'):'Купи предмет за 3 пыли в магазине или собери пыль трижды.';
      cells.forEach(c=>c.classList.add('obs-away'));
      rows.forEach(({i},order)=>{cells[i].classList.remove('obs-away');cells[i].style.order=order});
    };
    updateGrid();
    if(!item){info.classList.add('obs-away');host.querySelector('.moon-inventory-hint')?.classList.add('obs-away');return}
    grid.before(info,details);
    details.querySelector('strong')?.classList.add('obs-away');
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
    for(const [moon,row] of Object.entries(state.equipment||{})){
      if(!state.ownedMoons.includes(moon)||moon==='clone')continue;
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
  function dressEquipment(){
    const note=equipment.querySelector('p');if(!note)return;
    note.textContent='Работают предметы активных лун. Для каждого типа учитывается один предмет старшего уровня. При равенстве действует первый. Уровень слота должен быть не ниже уровня предмета.';
    const ids=Object.keys(MOON_TYPES).filter(id=>id!=='clone');
    equipment.querySelectorAll('.moon-equip-moon').forEach((block,i)=>{
      const id=ids[i],active=state.activeMoons.includes(id);
      block.dataset.owner=id;
      if(!state.ownedMoons.includes(id)){block.classList.add('obs-away');return}
      block.style.order=active?0:1;
      if(active)block.querySelector('h4').append(el('small','obs-count',' · Активна'));
      block.querySelectorAll('.moon-equip-slot').forEach((cell,j)=>{
        const slot=state.equipment?.[id]?.[j];
        if(slot?.level>=ITEM_MAX_LEVEL){
          for(const b of cell.querySelectorAll('button'))if(b.textContent.startsWith('Улучшить'))b.remove();
          cell.append(el('small','obs-count','Макс.'));
        }
      });
    });
  }
  observe(mount,decorate);
  let watched;
  function connect(){
    const host=$('moonInventory');
    if(watched===host)return;
    watched=host;
    if(host)observe(host,decorate);
  }
  observe(mount,connect);connect();observe(equipment,dressEquipment);
  if(watched)decorate();dressEquipment();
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
  const roster=$('moonShopItems'),details=$('moonDetails');
  const tile=button('',()=>select(true));
  tile.className='moon-tile eclipse-tile';
  tile.innerHTML='<span class="moon-thumb" style="--eclipse-art:1;--orb:radial-gradient(circle,#100c24 54%,#ed823b 64%,#170e21 68%)"></span><span class="moon-tile-state"></span><span class="moon-tile-label">Затмение</span>';
  tile.setAttribute('aria-controls','eclipseDetails');
  const card=el('section','eclipse-card eclipse-battle');card.id='eclipseDetails';
  roster.after(card);
  const title=el('h3','','Затмение');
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
  const stat=el('p','eclipse-stat');
  const hint=el('p','eclipse-explain','Работает в активном слоте, пока ты или тарелки атакуете. Чем меньше осталось HP, тем слабее импульс. Последний удар за вами.');
  card.append(title,stat,hint,launch,equip,status,note,list,aura);
  const dialog=el('dialog','eclipse-dialog');
  dialog.ariaLabel='Испытание Затмения';
  document.body.append(dialog);
  let key='',index=0,cosmetic=0,enabled=false,active=false,owned=false,busy=false,selected=false;
  let nextAttempt=0,inFlight=false,previousHit='',previousPulse=0;
  function save(){
    try{localStorage.setItem(key,JSON.stringify({index:cosmetic,enabled}))}catch{}
  }
  function select(show){
    selected=show;
    syncRoster();
    if(show)card.scrollIntoView({block:'nearest'});
  }
  function syncRoster(){
    if(roster.querySelectorAll('[data-select-moon]').length===9&&!tile.isConnected)roster.append(tile);
    const total=(state.ownedMoons?.length||0)+' / 10';
    if($('moonOwnedCount').textContent!==total)$('moonOwnedCount').textContent=total;
    tile.setAttribute('aria-pressed',String(selected));
    if(selected)for(const b of roster.querySelectorAll('[data-select-moon][aria-pressed=true]'))b.setAttribute('aria-pressed','false');
    card.hidden=!selected;details.classList.toggle('obs-away',selected);
  }
  roster.addEventListener('click',event=>{if(event.target.closest('[data-select-moon]'))select(false)},true);
  observe(roster,syncRoster,{attributes:true,attributeFilter:['data-key'],childList:true});
  function profileCount(){
    const count=$('profileContent').querySelector('.owned-moons-grid')?.parentElement.querySelector('.block-counter');
    if(count)count.textContent=state.ownedMoons.length+'/10';
  }
  observe($('profileContent'),profileCount);
  const cloneFields=$('cloneTargetFields');
  if(cloneFields)observe(cloneFields,()=>{
    cloneFields.querySelectorAll('option[value="eclipse"]').forEach(option=>option.remove());
  });
  function refresh(){
    const next=state.user?.id?'eclipse-v1:'+state.user.id:'';
    if(key!==next){
      dialog.close();key=next;cosmetic=0;enabled=false;busy=false;note.textContent='';
      selected=state.activeMoon==='eclipse';previousPulse=0;previousHit='';nextAttempt=0;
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
    title.textContent='Затмение · '+(index?'Ур. '+index:'Эйра');
    stat.textContent=(active?'В бою · ':'')+pct+'% текущего HP'+(index>=4?' · боссы '+(pct+6)+'%':'')+' · раз в '+(index>=9?4:index>=5?5:6)+' с';
    const unlock=recover?300:thresholds[index];
    status.textContent=recover?'Фазы сохранены. Верни луну после покупки Клона на 300-м уровне забега.':done?'Все фазы пройдены.':(ready?'Реши головоломку':('Нужны Клон и уровень '+unlock+' в этом забеге'))+' → '+(index?'Ур. '+(index+1)+' · '+skills[index]:'открытие Затмения')+(cosmetic>index?' Корона сохранена.':'');
    launch.textContent=index?'Улучшить · фаза '+(index+1):'Открыть · фаза 1';
    launch.disabled=busy||!ready;launch.hidden=done||recover;aura.hidden=!cosmetic;
    equip.hidden=!index;equip.disabled=busy||(recover&&!canEnter(state,0))||(active&&state.activeMoons.length===1);
    const full=state.activeMoons.length>=state.maxSlots;
    equip.textContent=recover?'Вернуть в коллекцию':active?'Снять':full?'Заменить · '+MOON_TYPES[state.activeMoons[0]]?.name:'Активировать';
    aura.textContent=enabled?'Снять корону':'Надеть корону';
    rows.forEach((row,i)=>row.classList.toggle('learned',i<index));
    $('moonInner').dataset.corona=enabled?String(cosmetic===10?5:Math.floor(cosmetic/3)+1):'';
    tile.classList.toggle('is-active',active);tile.classList.toggle('is-locked',!owned&&!canEnter(state,0));
    tile.querySelector('.moon-tile-state').textContent=owned?(active?'✓ ':'')+index:canEnter(state,0)?'✦':'🔒';
    tile.ariaLabel='Затмение · '+(owned?'уровень '+index:'открыть на 300 уровне');
    if(state.activeMoon==='eclipse'&&!roster.dataset.selected){
      roster.dataset.owner=state.user.id;roster.dataset.selected='normal';selected=true;
    }
    syncRoster();profileCount();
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
  if($('obs-style'))return;
  const css=document.createElement('link');css.id='obs-style';css.rel='stylesheet';
  css.href=new URL('../../../css/observatory.css?v=orbit2',import.meta.url);document.head.append(css);
  profile();inventory();eclipse();
}
