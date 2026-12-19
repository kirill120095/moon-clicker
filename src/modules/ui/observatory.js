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
  'Сумеречный залп · 3 удара по 150% урона клика каждые 20 с',
  'Чёрное солнце · каждый удар наносит 200%',
  'Раскол · 5 ударов за залп',
  'Охота · ×1,5 к залпу, начатому на боссе',
  'Короткая ночь · перезарядка 16 с',
  'Остановка времени · +3 с при первом залпе по боссу',
  'Семь лучей · 7 ударов за залп',
  'Дожигание · ×1,5 при запуске на цели с 30% HP или меньше',
  'Пульсар · перезарядка 12 с',
  'Полное затмение · каждый удар критический, ×2'
];

function eclipse(){
  const card=el('section','eclipse-card eclipse-battle');
  $('moonShopItems').after(card);
  const title=el('h3','','Луна Затмения');
  const status=el('p',''),launch=button('Начать испытание',start);
  const aura=button('',()=>{enabled=!enabled;save();refresh()});
  const equip=button('',()=>command(active?'off':'on'));
  const cast=button('',()=>command('cast'));
  cast.className='eclipse-cast';
  $('moonContainer').append(cast);
  const note=el('p','eclipse-note');note.setAttribute('role','status');
  const list=el('details','eclipse-skills'),summary=el('summary','','Способности по фазам');
  list.append(summary);
  const rows=skills.map((skill,i)=>{
    const row=el('p','',(i+1)+' · '+skill);list.append(row);return row;
  });
  const stat=el('p','eclipse-stat');
  card.append(title,stat,status,launch,equip,aura,note,list);
  const dialog=el('dialog','eclipse-dialog');
  dialog.ariaLabel='Испытание Затмения';
  document.body.append(dialog);
  let key='',index=0,cosmetic=0,enabled=false,active=false,busy=false,readyAt=0,timer;
  function save(){
    try{localStorage.setItem(key,JSON.stringify({index:cosmetic,enabled}))}catch{}
  }
  function tick(){
    clearTimeout(timer);
    cast.hidden=!active;
    if(!active||document.hidden)return;
    const left=Math.max(0,Math.ceil((readyAt-Date.now()-(state.serverClockOffset||0))/1000));
    cast.disabled=busy||left>0;
    cast.textContent=busy?'Затмение…':left?'Залп · '+left+' с':'Залп';
    cast.title='Затмение · '+stat.textContent;
    if(left)timer=setTimeout(tick,1000);
  }
  function refresh(){
    const next=state.user?.id?'eclipse-v1:'+state.user.id:'';
    if(key!==next){
      dialog.close();key=next;cosmetic=0;enabled=false;busy=false;note.textContent='';
      try{
        const data=JSON.parse(localStorage.getItem(key)||'{}');
        if(Number.isInteger(data.index)&&data.index>=0&&data.index<=10)cosmetic=data.index;
        enabled=!!data.enabled&&cosmetic>0;
      }catch{}
    }
    const e=key&&state.prestige?.eclipse;
    index=e?.phase||0;active=!!(index&&e.active);readyAt=e?.readyAt||0;
    if(index>cosmetic){if(!cosmetic)enabled=true;cosmetic=index;save()}
    const done=index===thresholds.length;
    const ready=!done&&canEnter(state,index);
    stat.textContent=index?(active?'В бою':'В резерве')+' · '+index+'/10 · '+(index>=7?7:index>=3?5:3)+' × '+(index===10?400:index>=2?200:150)+'% · '+(index>=9?12:index>=5?16:20)+' с':'Отдельный боевой слот · сохраняется при вознесении';
    status.textContent=done?'Все способности открыты.':(ready?'Фаза '+(index+1):'Нужны Клон и уровень '+thresholds[index]+' в этом забеге')+' · '+skills[index]+(cosmetic>index?' Корона сохранена. Для боевой награды пройди фазу заново.':'');
    launch.disabled=busy||!ready;launch.hidden=done;aura.hidden=!cosmetic;
    equip.hidden=!index;equip.disabled=busy;equip.textContent=active?'В резерв':'В бой';
    aura.textContent=enabled?'Снять корону':'Надеть корону';
    rows.forEach((row,i)=>row.classList.toggle('learned',i<index));
    $('moonInner').dataset.corona=enabled?String(cosmetic===10?5:Math.floor(cosmetic/3)+1):'';
    tick();
  }
  async function command(op,moves=[]){
    if(busy||!key)return false;
    const owner=key,expected=index;
    busy=true;note.textContent='';refresh();
    try{
      const {initSupabase}=await import('../network/supabase.js');
      const client=await initSupabase();
      if(owner!==key||owner!=='eclipse-v1:'+state.user?.id)return false;
      const {error}=await client.rpc('eclipse_action',{op,expected,moves});
      if(error)throw error;
      if(owner!==key)return false;
      await window.gameEngine._saveProgress();
      if(owner!==key)return false;
      if(op==='cast'&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
        cast.animate([{transform:'scale(1.16)'},{transform:'scale(1)'}],{duration:320});
      if(op==='solve')note.textContent='Открыто · '+skills[expected];
      return true;
    }catch(err){
      if(owner!==key)return false;
      note.textContent=err?.code==='P0001'?err.message:'Не удалось подтвердить действие. Проверь соединение.';
      if(op==='cast'){
        const notice=el('span','eclipse-error',note.textContent);
        notice.setAttribute('role','alert');cast.after(notice);
        setTimeout(()=>notice.remove(),3200);
      }
      try{await window.gameEngine._saveProgress()}catch{}
      return op==='solve'&&owner===key&&(state.prestige?.eclipse?.phase||0)>expected;
    }finally{
      if(owner===key){busy=false;refresh()}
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
          counter.textContent=ok?'Открыто · '+skills[step]+(step===0?' Нажми «Залп» у луны.':''):note.textContent;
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
    const id=[state.user?.id,e?.phase,e?.active,e?.readyAt,canEnter(state,e?.phase||0)].join('|');
    if(signature!==id){signature=id;refresh()}
  }
  appState.subscribeMany(['user','prestige','runMaxLevel','ownedMoons'],changed);
  document.addEventListener('visibilitychange',tick);
  changed();
}

export function initObservatory(){
  if($('obs-style'))return;
  const css=document.createElement('link');css.id='obs-style';css.rel='stylesheet';
  css.href=new URL('../../../css/observatory.css?v=eclipse1',import.meta.url);document.head.append(css);
  profile();inventory();eclipse();
}
