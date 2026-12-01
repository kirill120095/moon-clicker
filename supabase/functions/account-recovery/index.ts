// Optional verified recovery contact, without replacing the username Auth email.
// No email or password is logged. The mail provider is deliberately fail-closed.
const base=Deno.env.get('SUPABASE_URL')!;
const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const anon=Deno.env.get('SUPABASE_ANON_KEY')!;
const mailKey=Deno.env.get('RECOVERY_RESEND_API_KEY')||'';
const sender=Deno.env.get('RECOVERY_FROM_EMAIL')||'';
const site='https://kirill120095.github.io/moon-clicker/';
const headers={apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'};
const cors={'Access-Control-Allow-Origin':'https://kirill120095.github.io','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
const ready=()=>!!(mailKey&&sender);
const emailValue=(v:unknown)=>typeof v==='string'?v.trim().toLowerCase():'';
const realEmail=(v:string)=>v.length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v)&&!v.split('@')[1].endsWith('.invalid');
const loginEmail=(v:unknown)=>{const s=emailValue(v);return /^[a-z0-9_-]{3,30}$/.test(s)?s+'@players.moon-clicker.invalid':s.includes('@')&&s.length<=254?s:'';};
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const hash=async(v:string)=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))));
const keyPromise=crypto.subtle.importKey('raw',new TextEncoder().encode(service),{name:'HMAC',hash:'SHA-256'},false,['sign']);
const privateKey=async(v:string)=>hex(new Uint8Array(await crypto.subtle.sign('HMAC',await keyPromise,new TextEncoder().encode(v))));
async function limit(key:string,max:number,seconds:number){
 const r=await fetch(base+'/rest/v1/rpc/take_player_recovery_limit',{method:'POST',headers,body:JSON.stringify({p_key:await privateKey(key),p_max:max,p_seconds:seconds})});
 if(!r.ok)throw Error('rate limit unavailable');
 return await r.json()===true;
}
async function rest(query:string,method='GET',body?:unknown,prefer?:string){
 const r=await fetch(base+'/rest/v1/player_recovery_emails?'+query,{method,headers:{...headers,...(prefer?{Prefer:prefer}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error('recovery storage unavailable');
 return method==='GET'||prefer?.includes('return=representation')?await r.json():null;
}
const eq=(k:string,v:string)=>k+'=eq.'+encodeURIComponent(v);
async function getUser(req:Request){
 const token=req.headers.get('Authorization')||'';
 if(!token.startsWith('Bearer '))return null;
 const r=await fetch(base+'/auth/v1/user',{headers:{apikey:service,Authorization:token}});
 if(!r.ok)return null;
 const u=await r.json();
 return typeof u.id==='string'&&typeof u.email==='string'?u:null;
}
async function verifyPassword(user:{id:string,email:string},password:unknown){
 if(typeof password!=='string'||password.length<1||password.length>128)return false;
 const r=await fetch(base+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:anon,'Content-Type':'application/json'},body:JSON.stringify({email:user.email,password})});
 if(!r.ok)return false;
 const data=await r.json();
 if(data.access_token){
  // Revoke only the extra session created by this password check.
  try{await fetch(base+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:anon,Authorization:'Bearer '+data.access_token}});}catch{}
 }
 return data.user?.id===user.id;
}
async function send(to:string,subject:string,body:string){
 const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+mailKey,'Content-Type':'application/json'},body:JSON.stringify({from:sender,to:[to],subject,text:body})});
 if(!r.ok)throw Error('delivery unavailable');
}
const generic={ok:true,message:'Если данные верны и почта подтверждена, письмо будет отправлено.'};
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return reply({ok:true});
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 try{
  const raw=await req.text();if(raw.length>4096)return reply({error:'Некорректный запрос'},400);
  let b;try{b=JSON.parse(raw);}catch{return reply({error:'Некорректный запрос'},400);}
  if(!b||typeof b!=='object')return reply({error:'Некорректный запрос'},400);
  const action=b.action;
  if(action==='recover'){
   if(!ready())return reply({error:'Отправка писем ещё не настроена. Обратитесь к администратору.'},503);
   const email=emailValue(b.email),login=loginEmail(b.login);
   if(!realEmail(email)||!login)return reply(generic);
   const ip=(req.headers.get('x-forwarded-for')||'unknown').split(',')[0].trim();
   if(!await limit('recover-ip:'+ip,8,900)||!await limit('recover-destination:'+email,3,3600)||!await limit('recover-global',60,3600)||!await limit('recover-account:'+login,3,3600))return reply(generic);
   const rows=await rest(eq('login_email',login)+'&'+eq('verified_email',email)+'&select=user_id,login_email&limit=1');
   const linked=rows[0];
   // Legacy email-login accounts can use their original email, not an arbitrary new one.
   if(!linked&&login!==email)return reply(generic);
   if(linked){
    const u=await fetch(base+'/auth/v1/admin/users/'+encodeURIComponent(linked.user_id),{headers});
    if(!u.ok||(await u.json()).email?.toLowerCase()!==login)return reply(generic);
   }
   const r=await fetch(base+'/auth/v1/admin/generate_link',{method:'POST',headers,body:JSON.stringify({type:'recovery',email:login})});
   if(!r.ok)return reply(generic);
   const data=await r.json(),token=data.hashed_token||data.properties?.hashed_token;
   if(typeof token!=='string'||!/^[a-zA-Z0-9_-]{32,256}$/.test(token))return reply(generic);
   try{await send(email,'Лунный кликер — восстановление пароля','Чтобы установить новый пароль, откройте ссылку: '+site+'recovery.html#reset='+encodeURIComponent(token)+'\n\nЕсли вы не запрашивали восстановление, проигнорируйте это письмо. Никому не передавайте ссылку.');}catch{}
   return reply(generic);
  }
  const user=await getUser(req);
  if(!user)return reply({error:'Войдите в свой аккаунт.'},401);
  const filter=eq('user_id',user.id);
  if(action==='status'){
   const rows=await rest(filter+'&select=verified_email,verified_at,pending_email,pending_until&limit=1');
   const row=rows[0]||{};
   return reply({ok:true,available:ready(),verifiedEmail:row.verified_email||null,pendingEmail:row.pending_until&&Date.parse(row.pending_until)>Date.now()?row.pending_email:null});
  }
  if(action==='bind'){
   if(!ready())return reply({error:'Отправка писем ещё не настроена.'},503);
   const email=emailValue(b.email);if(!realEmail(email))return reply({error:'Введите настоящий email.'},400);
   if(!await limit('bind-user:'+user.id,5,3600)||!await limit('bind-destination:'+email,3,3600)||!await limit('bind-global',60,3600))return reply({error:'Слишком много попыток. Попробуйте позже.'},429);
   if(!await verifyPassword(user,b.password))return reply({error:'Текущий пароль неверен.'},403);
   const token=hex(crypto.getRandomValues(new Uint8Array(32)));
   const pendingHash=await hash(token);
   await rest('on_conflict=user_id','POST',{user_id:user.id,login_email:user.email.toLowerCase(),pending_email:email,pending_hash:pendingHash,pending_until:new Date(Date.now()+30*60000).toISOString()},'resolution=merge-duplicates,return=minimal');
   try{
    await send(email,'Лунный кликер — подтверждение почты','Подтвердите адрес для восстановления своего игрового аккаунта: '+site+'recovery.html#confirm='+token+'\n\nСсылка действует 30 минут. Откройте её в браузере, где вы вошли в тот же аккаунт. Если вы ничего не запрашивали, проигнорируйте письмо.');
   }catch{
    await rest(filter+'&'+eq('pending_hash',pendingHash),'PATCH',{pending_email:null,pending_hash:null,pending_until:null});
    return reply({error:'Не удалось отправить письмо. Повторите позже.'},503);
   }
   return reply({ok:true,message:'Письмо отправлено. Подтвердите адрес в течение 30 минут.'});
  }
  if(action==='confirm'){
   if(typeof b.token!=='string'||!/^[0-9a-f]{64}$/.test(b.token))return reply({error:'Ссылка недействительна.'},400);
   if(!await limit('confirm-user:'+user.id,15,900))return reply({error:'Слишком много попыток.'},429);
   const pendingHash=await hash(b.token);
   const exact=filter+'&'+eq('pending_hash',pendingHash)+'&pending_until=gt.'+encodeURIComponent(new Date().toISOString());
   const rows=await rest(exact+'&select=pending_email&limit=1');
   if(!rows[0]?.pending_email)return reply({error:'Ссылка истекла, уже использована или относится к другому аккаунту.'},400);
   const updated=await rest(exact,'PATCH',{verified_email:rows[0].pending_email,verified_at:new Date().toISOString(),pending_email:null,pending_hash:null,pending_until:null},'return=representation');
   if(!updated.length)return reply({error:'Ссылка уже использована.'},400);
   return reply({ok:true,message:'Почта подтверждена. Теперь её можно использовать для восстановления.'});
  }
  return reply({error:'Неизвестное действие.'},400);
 }catch{return reply({error:'Сервис восстановления временно недоступен.'},503);}
});
