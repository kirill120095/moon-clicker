// Recovery sessions are isolated from the player's existing saved session.
const url='https://zllnsmztaakdwjpnijsk.supabase.co';
const key='sb_publishable_AHp63XmOZhgE2xYmhxFvsw_cB1urGrt';
const params=new URLSearchParams(location.hash.slice(1));
let confirmToken=params.get('confirm'),resetToken=params.get('reset'),manualToken=params.get('manual');
history.replaceState(null,'',location.pathname);
const byId=id=>document.getElementById(id);
const title=byId('recoveryTitle'),intro=byId('recoveryIntro'),status=byId('recoveryPageStatus');
const confirmForm=byId('confirmForm'),passwordForm=byId('passwordForm');
let isolated=null;
if(manualToken&&/^[0-9a-f]{64}$/.test(manualToken)&&!confirmToken&&!resetToken){
 title.textContent='Восстановление аккаунта';
 intro.textContent='Установите новый пароль по одноразовой ссылке администратора. Игровой прогресс сохранится.';
 passwordForm.hidden=false;
 passwordForm.addEventListener('submit',async e=>{
  e.preventDefault();const button=passwordForm.querySelector('button');if(button.disabled)return;
  const password=byId('newPassword').value;
  if(password!==byId('repeatPassword').value){status.textContent='Пароли не совпадают.';return;}
  if(password.length<8||new TextEncoder().encode(password).length>72){status.textContent='Пароль: минимум 8 символов, максимум 72 байта.';return;}
  button.disabled=true;status.textContent='Устанавливаем новый пароль…';
  try{
   const r=await fetch(url+'/functions/v1/admin-account-recovery',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({action:'redeem',token:manualToken,password}),cache:'no-store'});
   const data=await r.json();if(!r.ok||!data.ok){status.textContent=data.error||'Восстановление не удалось. Обратитесь к администратору.';return;}
   manualToken=null;passwordForm.reset();passwordForm.hidden=true;status.textContent=data.message;
  }catch{status.textContent='Не удалось подтвердить результат. Попробуйте войти с новым паролем или обратитесь к администратору.';}
  finally{button.disabled=false;}
 });
}else if(confirmToken&&/^[0-9a-f]{64}$/.test(confirmToken)&&!resetToken&&!manualToken){
 title.textContent='Подтверждение почты';
 intro.textContent='Откройте ссылку в том же браузере, в котором вы вошли в аккаунт и запросили привязку.';
 confirmForm.hidden=false;
 confirmForm.addEventListener('submit',async e=>{
  e.preventDefault();const button=confirmForm.querySelector('button');if(button.disabled)return;button.disabled=true;
  try{
   const client=window.supabase.createClient(url,key,{auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true}});
   const {data}=await client.auth.getSession();
   if(!data.session){status.textContent='Сначала войдите в свой аккаунт в игре, затем снова откройте ссылку из письма.';return;}
   const result=await client.functions.invoke('account-recovery',{body:{action:'confirm',token:confirmToken}});
   if(result.error){let msg='Подтверждение не удалось.';try{msg=(await result.error.context.json()).error||msg;}catch{}throw Error(msg);}
   confirmToken=null;confirmForm.hidden=true;status.textContent=result.data.message||'Почта подтверждена.';
  }catch(error){status.textContent=error.message||'Не удалось подтвердить адрес.';}
  finally{button.disabled=false;}
 });
}else if(resetToken&&/^[a-zA-Z0-9_-]{32,256}$/.test(resetToken)&&!confirmToken&&!manualToken){
 title.textContent='Новый пароль';
 intro.textContent='Придумайте новый пароль (не менее 8 символов). Ваш игровой прогресс сохранится.';
 passwordForm.hidden=false;
 passwordForm.addEventListener('submit',async e=>{
  e.preventDefault();const button=passwordForm.querySelector('button');
  if(button.disabled)return;
  const password=byId('newPassword').value;
  if(password!==byId('repeatPassword').value){status.textContent='Пароли не совпадают.';return;}
  if(password.length<8||password.length>128){status.textContent='Пароль: от 8 до 128 символов.';return;}
  button.disabled=true;status.textContent='Проверяем ссылку…';
  try{
   if(!isolated)isolated=window.supabase.createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'moon-recovery-isolated'}});
   if(resetToken){
    const {data,error}=await isolated.auth.verifyOtp({token_hash:resetToken,type:'recovery'});
    if(error||!data.session){status.textContent='Ссылка недействительна или истекла. Запросите новое письмо.';return;}
    resetToken=null;
   }
   const {error}=await isolated.auth.updateUser({password});
   if(error){status.textContent='Не удалось установить пароль. Попробуйте другой пароль или запросите новое письмо.';return;}
   const {error:logoutError}=await isolated.auth.signOut({scope:'global'});
   passwordForm.reset();passwordForm.hidden=true;
   status.textContent=logoutError?'Пароль изменён. Выйдите из старых сеансов вручную.':'Пароль изменён. Войдите в игру с новым паролем.';
  }catch{status.textContent='Не удалось завершить восстановление. Повторите попытку.';}
  finally{button.disabled=false;}
 });
}else{intro.textContent='Ссылка недействительна. Обратитесь к администратору.';}
