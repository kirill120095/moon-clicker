// Manual account recovery. Only authenticated game admins can issue requests.
// The recipient chooses a new password; recovery tokens never produce a game session.
const base=Deno.env.get('SUPABASE_URL')!;
const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const anon=Deno.env.get('SUPABASE_ANON_KEY')!;
const site='https://kirill120095.github.io/moon-clicker/';
const headers={apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'};
const cors={'Access-Control-Allow-Origin':'https://kirill120095.github.io','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
const call=(path:string,opts:RequestInit={})=>fetch(base+path,{...opts,signal:AbortSignal.timeout(10000)});
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const hash=async(v:string)=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))));
const keyPromise=crypto.subtle.importKey('raw',new TextEncoder().encode(service),{name:'HMAC',hash:'SHA-256'},false,['sign']);
const privateKey=async(v:string)=>hex(new Uint8Array(await crypto.subtle.sign('HMAC',await keyPromise,new TextEncoder().encode(v))));
async function rpc(name:string,body:unknown,authHeaders:Record<string,string>=headers){
 const r=await call('/rest/v1/rpc/'+name,{method:'POST',headers:authHeaders,body:JSON.stringify(body)});
 if(!r.ok)throw Error('recovery unavailable');return await r.json();
}
async function limit(k:string,n:number,s:number){return await rpc('take_player_recovery_limit',{p_key:await privateKey(k),p_max:n,p_seconds:s})===true;}
const loginEmail=(v:unknown)=>{if(typeof v!=='string')return '';const s=v.trim().toLowerCase();return /^[a-z0-9_-]{3,30}$/.test(s)?s+'@players.moon-clicker.invalid':s.length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s)?s:'';};
async function admin(req:Request){
 const token=req.headers.get('authorization')||'';
 if(!token.startsWith('Bearer '))return null;
 const r=await call('/auth/v1/user',{headers:{apikey:service,Authorization:token}});
 if(!r.ok)return null;
 const u=await r.json();if(!u.id||!u.email)return null;
 const allowed=await rpc('is_game_admin',{},{apikey:anon,Authorization:token,'Content-Type':'application/json'});
 return allowed===true?u:null;
}
async function passwordSession(email:string,password:string){
 const r=await call('/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:anon,'Content-Type':'application/json'},body:JSON.stringify({email,password})});
 if(!r.ok)return null;return await r.json();
}
async function logout(token:string,scope:'local'|'global'){
 const r=await call('/auth/v1/logout?scope='+scope,{method:'POST',headers:{apikey:anon,Authorization:'Bearer '+token}});return r.ok;
}
async function updateAudit(id:string,result:string){
 const r=await call('/rest/v1/admin_recovery_requests?id=eq.'+encodeURIComponent(id)+'&result=eq.processing',{method:'PATCH',headers,body:JSON.stringify({result})});
 return r.ok;
}
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return reply({ok:true});
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 try{
  const raw=await req.text();if(raw.length>4096)return reply({error:'Некорректный запрос'},400);
  let b;try{b=JSON.parse(raw);}catch{return reply({error:'Некорректный запрос'},400);}
  if(!b||typeof b!=='object')return reply({error:'Некорректный запрос'},400);
  if(b.action==='redeem'){
   const token=b.token,password=b.password;
   if(typeof token!=='string'||!/^[0-9a-f]{64}$/.test(token))return reply({error:'Ссылка недействительна.'},400);
   if(typeof password!=='string'||password.length<8||new TextEncoder().encode(password).length>72)return reply({error:'Пароль: минимум 8 символов, максимум 72 байта.'},400);
   const ip=(req.headers.get('x-forwarded-for')||'unknown').split(',')[0].trim();
   if(!await limit('manual-redeem-ip:'+ip,15,900))return reply({error:'Слишком много попыток. Попробуйте позже.'},429);
   const claimed=await rpc('claim_admin_recovery',{p_hash:await hash(token)});
   const row=Array.isArray(claimed)?claimed[0]:null;
   if(!row)return reply({error:'Ссылка истекла, была отменена или уже использована. Обратитесь к администратору.'},400);
   let updated=false;
   try{
    const r=await call('/auth/v1/admin/users/'+encodeURIComponent(row.user_id),{method:'PUT',headers,body:JSON.stringify({password})});
    if(!r.ok){await updateAudit(row.request_id,'failed');return reply({error:'Пароль не изменён. Запросите новую ссылку у администратора.'},400);}
    updated=true;
   }catch{
    try{await updateAudit(row.request_id,'failed');}catch{}
    return reply({error:'Не удалось подтвердить смену пароля. Попробуйте войти с новым паролем; при необходимости обратитесь к администратору.'},503);
   }
   let revoked=false;
   if(updated){
    try{const session=await passwordSession(row.login_email,password);if(session?.user?.id===row.user_id&&session.access_token)revoked=await logout(session.access_token,'global');}catch{}
    try{await updateAudit(row.request_id,'completed');}catch{}
   }
   return reply({ok:true,sessionsRevoked:revoked,message:revoked?'Пароль изменён. Войдите в игру с новым паролем.':'Пароль изменён. Завершение старых сеансов не удалось подтвердить.'});
  }
  const actor=await admin(req);
  if(!actor)return reply({error:'Действие доступно только администратору.'},403);
  if(b.action==='history'){
   const r=await call('/rest/v1/admin_recovery_requests?actor_id=eq.'+encodeURIComponent(actor.id)+'&select=id,login_label,created_at,expires_at,claimed_at,result&order=created_at.desc&limit=20',{headers});
   if(!r.ok)throw Error('history unavailable');return reply({ok:true,requests:await r.json()});
  }
  if(b.action!=='issue')return reply({error:'Неизвестное действие.'},400);
  const login=loginEmail(b.login);
  if(!login||b.confirmed!==true||typeof b.password!=='string'||b.password.length>128||!b.password)return reply({error:'Укажите логин, свой пароль и подтвердите проверку владельца.'},400);
  if(!await limit('manual-issue-admin:'+actor.id,8,900))return reply({error:'Слишком много попыток. Попробуйте позже.'},429);
  const session=await passwordSession(actor.email,b.password);
  if(!session?.access_token||session?.user?.id!==actor.id)return reply({error:'Не удалось подтвердить ваш пароль.'},403);
  if(!await logout(session.access_token,'local'))return reply({error:'Не удалось завершить проверочный сеанс. Повторите позже.'},503);
  const token=hex(crypto.getRandomValues(new Uint8Array(32)));
  const id=await rpc('issue_admin_recovery',{p_actor:actor.id,p_login:login,p_hash:await hash(token)});
  if(typeof id!=='string')return reply({error:'Аккаунт не найден, защищён или уже восстанавливается.'},400);
  return reply({ok:true,link:site+'recovery.html#manual='+token,expiresMinutes:30});
 }catch{return reply({error:'Сервис восстановления временно недоступен.'},503);}
});