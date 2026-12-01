import { ownerMonitor } from './monitor.js';
import { initSupabase } from '../network/supabase.js';

export const RESET_PHRASE='СБРОСИТЬ ВЕСЬ ПРОГРЕСС';
class GameAdmin{
 constructor(){this.userId=null;this.client=null;this.allowed=false;this.bound=false;this.step=1;this.busy=false;this.generation=0;this.requestId=null;}
 async connect(user){
  if(this.userId===user?.id&&this.client)return;
  const generation=++this.generation;this.userId=user?.id;this.allowed=false;this.hide();
  if(!this.userId)return;this.bind();const client=await initSupabase();
  const {data,error}=await client.rpc('is_game_admin');
  if(generation!==this.generation)return;
  if(error)throw error;this.client=client;this.allowed=data===true;
  document.getElementById('gameAdminSettings')?.classList.toggle('hidden',!this.allowed);
  if(this.allowed){ownerMonitor.connect(client);this.refreshRecoveryHistory().catch(()=>{});}
 }
 disconnect(){ownerMonitor.disconnect();this.generation++;this.userId=null;this.allowed=false;this.client=null;this.requestId=null;this.hide();this.dialog()?.close();}
 hide(){document.getElementById('gameAdminSettings')?.classList.add('hidden');document.getElementById('adminRecoveryForm')?.reset();const link=document.getElementById('adminRecoveryLink');if(link)link.value='';const out=document.getElementById('adminRecoveryOutput');if(out)out.hidden=true;const status=document.getElementById('adminRecoveryStatus');if(status)status.textContent='';document.getElementById('adminRecoveryHistory')?.replaceChildren();}
 dialog(){return document.getElementById('globalResetDialog');}
 bind(){
  if(this.bound)return;this.bound=true;
  document.getElementById('adminRecoveryForm')?.addEventListener('submit',e=>{e.preventDefault();this.issueRecovery();});
  document.getElementById('adminRecoveryRefresh')?.addEventListener('click',()=>this.refreshRecoveryHistory());
  document.getElementById('adminRecoveryCopy')?.addEventListener('click',async()=>{const field=document.getElementById('adminRecoveryLink');if(!this.allowed||!field?.value)return;try{await navigator.clipboard.writeText(field.value);document.getElementById('adminRecoveryStatus').textContent='Ссылка скопирована. Передайте только проверенному владельцу.';}catch{field.focus();field.select();}});
  document.getElementById('resetAllProgressBtn')?.addEventListener('click',()=>this.open());
  document.getElementById('globalResetNext')?.addEventListener('click',()=>this.advance());
  document.getElementById('globalResetCancel')?.addEventListener('click',()=>{if(!this.busy)this.dialog()?.close();});
  document.getElementById('globalResetPhrase')?.addEventListener('input',()=>this.render());
  this.dialog()?.addEventListener('cancel',event=>{if(this.busy)event.preventDefault();});
 }
 async recoveryRequest(action,fields={}){
  if(!this.allowed||!this.client)throw Error('Нет доступа администратора.');
  const result=await this.client.functions.invoke('admin-account-recovery',{body:{action,...fields}});
  if(result.error){let message='Сервис восстановления недоступен.';try{message=(await result.error.context.json()).error||message;}catch{}throw Error(message);}
  if(result.data?.error)throw Error(result.data.error);
  return result.data;
 }
 async issueRecovery(){
  const form=document.getElementById('adminRecoveryForm'),status=document.getElementById('adminRecoveryStatus'),button=form?.querySelector('button[type=submit]');
  if(!this.allowed||!button||button.disabled)return;
  const gen=this.generation,login=document.getElementById('adminRecoveryLogin'),pass=document.getElementById('adminRecoveryPassword'),confirmed=document.getElementById('adminRecoveryVerified'),output=document.getElementById('adminRecoveryOutput'),link=document.getElementById('adminRecoveryLink');
  button.disabled=true;output.hidden=true;link.value='';status.textContent='Создаём одноразовую ссылку…';
  try{
   const data=await this.recoveryRequest('issue',{login:login.value,password:pass.value,confirmed:confirmed.checked});
   if(gen!==this.generation||!this.allowed)return;
   if(typeof data?.link!=='string')throw Error('Ссылка не получена.');
   link.value=data.link;output.hidden=false;status.textContent='Ссылка действует 30 минут. Старый пароль не изменится, пока владелец не установит новый.';
   form.reset();this.refreshRecoveryHistory().catch(()=>{});
  }catch(error){if(gen===this.generation)status.textContent=error.message;}
  finally{pass.value='';button.disabled=false;}
 }
 async refreshRecoveryHistory(){
  if(!this.allowed)return;
  const gen=this.generation,list=document.getElementById('adminRecoveryHistory');if(!list)return;
  try{
   const data=await this.recoveryRequest('history');
   if(gen!==this.generation||!this.allowed)return;
   list.replaceChildren();
   const labels={issued:'Выдана',revoked:'Отменена',processing:'Обрабатывается',completed:'Пароль изменён',failed:'Ошибка'};
   for(const item of data.requests||[]){
    const li=document.createElement('li');
    const label=String(item.login_label||'').replace('@players.moon-clicker.invalid','');
    const state=item.result==='issued'&&Date.parse(item.expires_at)<=Date.now()?'Истекла':labels[item.result]||'—';
    li.textContent=new Date(item.created_at).toLocaleString('ru-RU')+' · '+label+' · '+state;list.append(li);
   }
   if(!list.children.length){const li=document.createElement('li');li.textContent='Запросов пока нет.';list.append(li);}
  }catch(error){if(gen===this.generation){list.replaceChildren();const li=document.createElement('li');li.textContent='Не удалось загрузить журнал.';list.append(li);}}
 }
 open(){
  if(!this.allowed||this.busy||this.dialog()?.open)return;
  this.step=1;document.getElementById('globalResetPhrase').value='';
  document.getElementById('globalResetError').textContent='';this.render();this.dialog().showModal();document.getElementById('globalResetCancel').focus();
 }
 render(){
  const titles=['Предупреждение 1 из 3','Предупреждение 2 из 3','Последнее предупреждение · 3 из 3'];
  const messages=[
   'Это сброс прогресса ВСЕХ игроков, включая ваш аккаунт. Действие нельзя отменить через игру.',
   'Будут обнулены уровни, рекорды, кристаллы, луны, тарелки, задания, достижения, престиж, монеты престижа и вечные улучшения. Для продолжения введите фразу ниже.',
   'Вы собираетесь обнулить прогресс всех игроков. Аккаунты и пароли сохранятся. Игровые данные всех игроков будут удалены. Нажатие красной кнопки выполнит общий сброс.'
  ];
  document.getElementById('globalResetTitle').textContent=titles[this.step-1];
  document.getElementById('globalResetMessage').textContent=messages[this.step-1];
  document.getElementById('globalResetPhraseRow').classList.toggle('hidden',this.step!==2);
  const next=document.getElementById('globalResetNext'),phrase=document.getElementById('globalResetPhrase');
  next.textContent=this.busy?'Сбрасываем…':this.step===3?'Сбросить прогресс ВСЕХ игроков':'Продолжить';
  next.classList.toggle('reset-final',this.step===3);
  next.disabled=this.busy||this.step===2&&phrase.value!==RESET_PHRASE;
  phrase.disabled=this.busy;document.getElementById('globalResetCancel').disabled=this.busy;
 }
 async advance(){
  if(!this.allowed||this.busy||!this.dialog()?.open)return;
  if(this.step===1){this.step=2;this.render();document.getElementById('globalResetPhrase').focus();return;}
  if(document.getElementById('globalResetPhrase').value!==RESET_PHRASE)return;
  if(this.step===2){this.step=3;this.render();document.getElementById('globalResetCancel').focus();return;}
  const userId=this.userId,client=this.client,key='moon_global_reset_request_'+userId;
  this.busy=true;document.getElementById('globalResetError').textContent='';this.render();
  try{
   try{this.requestId=sessionStorage.getItem(key)||this.requestId;}catch{}
   this.requestId=this.requestId||crypto.randomUUID();
   try{sessionStorage.setItem(key,this.requestId);}catch{}
   const {error}=await client.rpc('admin_reset_all_progress',{p_request:this.requestId,p_confirmation:RESET_PHRASE});
   if(error)throw error;
   try{sessionStorage.removeItem(key);}catch{}
   this.requestId=null;
   if(this.userId===userId){this.dialog().close();window.location.reload();}
  }catch(error){
   if(this.userId===userId)document.getElementById('globalResetError').textContent='Не удалось подтвердить результат: '+error.message+'. Повтор запроса безопасен: тот же сброс не выполнится дважды.';
  }finally{this.busy=false;this.render();}
 }
}
export const gameAdmin=new GameAdmin();
