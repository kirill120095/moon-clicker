import { gameAdmin } from '../ui/admin.js';
import { recordDiagnostic } from '../../utils/diagnostics.js';
// ============================================================
// АВТОРИЗАЦИЯ
// ============================================================
import { db, handleDatabaseError } from '../network/supabase.js';
import { appState, state } from '../../core/state.js';
import { showToast } from '../ui/renderer.js';
import { gameEngine } from '../game/game.js';

let authBusy = false;
function setAuthBusy(busy) {
  authBusy = busy;
  for (const id of ['loginBtn', 'registerBtn']) {
    const button = document.getElementById(id);
    if (button) button.disabled = busy;
  }
}

// ============================================================
// ПРОВЕРКА АВТОРИЗАЦИИ
// ============================================================
export async function checkAuth() {
  initRecoveryUI();
  try {
    const { session } = await db.getSession();
    
    if (session && session.user) {
      console.log('[Auth] User is logged in:', session.user.email);
      await handleSuccessfulLogin(session.user);
    } else {
      console.log('[Auth] No active session');
      showAuthScreen();
    }
  } catch (error) {
    console.error('[Auth] Check auth error:', error);
    showAuthScreen();
    hideApp();
    recordDiagnostic('auth','restore',error.code||'LOAD_ERROR',error);
    showError('Не удалось загрузить сохранение: '+error.message);
  }
}

// ============================================================
// ВХОД
// ============================================================
export async function handleLogin() {
  if (authBusy) return;
  const emailInput = document.getElementById('authEmail');
  const passwordInput = document.getElementById('authPassword');
  const errorDiv = document.getElementById('authError');

  const email = emailInput?.value?.trim();
  const password = passwordInput?.value;

  if (!email || !password) {
    showError('Введите логин и пароль');
    return;
  }

  setAuthBusy(true);
  try {
    const { user, session } = await db.signInWithPassword(email, password);

    if (user) {
      await handleSuccessfulLogin(user);
      hideError();
    } else {
      showError('Не удалось войти');
    }
  } catch (error) {
    console.error('[Auth] Login error:', error);
    const errorMessage = handleDatabaseError(error);
    showError(errorMessage);
  } finally {
    setAuthBusy(false);
  }
}

// ============================================================
// РЕГИСТРАЦИЯ
// ============================================================
export async function handleRegister() {
  if (authBusy) return;
  const username = document.getElementById('authEmail')?.value?.trim();
  const password = document.getElementById('authPassword')?.value;
  if (username?.includes('@')) {
    showError('Для регистрации придумайте игровой логин без @, например moon_player. Email используется только для входа в старые аккаунты.');
    return;
  }
  if (!/^[a-zA-Z0-9_-]{3,30}$/.test(username || '')) {
    showError('Логин: 3–30 латинских букв, цифр, _ или -');
    return;
  }
  if (!password) {
    showError('Введите пароль');
    return;
  }

  if (password.length < 6 || password.length > 128) {
    showError('Пароль: от 6 до 128 символов');
    return;
  }

  setAuthBusy(true);
  try {
    const { user } = await db.register(username, password);

    if (user) {
      await handleSuccessfulLogin(user);
      hideError();
    } else {
      showError('Не удалось зарегистрироваться');
    }
  } catch (error) {
    console.error('[Auth] Register error:', error);
    const errorMessage = handleDatabaseError(error);
    showError(errorMessage);
  } finally {
    setAuthBusy(false);
  }
}

// ============================================================
// УСПЕШНЫЙ ВХОД
// ============================================================
async function handleSuccessfulLogin(user) {
  console.log('[Auth] Successful login:', user.email);
  
  appState.setUser(user);
  gameAdmin.connect(user).catch(error=>recordDiagnostic('admin','access',error.code||'UNAVAILABLE',error));
  // Secure init loads the full authoritative state once, without a second profile fetch.
  try{await gameEngine.init();}catch(error){if(error.code==='LOAD_CANCELLED')throw error;gameEngine.destroy();appState.setUser(null);gameAdmin.connect(user).catch(()=>{});throw error;}
  hideAuthScreen();
  showApp();
  refreshRecoveryStatus().catch(()=>{});

  showToast(`✅ Добро пожаловать, ${user.user_metadata?.username || 'Игрок'}!`, 'success');
}

// ============================================================
// ВЫХОД
// ============================================================
export async function handleLogout() {
  if (authBusy) return;
  setAuthBusy(true);
  try {
    await gameEngine._saveProgress();
    if (gameEngine._saveFailed) throw new Error('Сначала дождитесь сохранения прогресса');
    gameEngine.destroy();
    await db.signOut();
    
    // Очищаем state
    // Stop intervals before resetting the state that stores their handles.
    if (gameEngine && gameEngine.destroy) {
      gameEngine.destroy();
    }
    appState.clearUser();
    appState.reset();
    document.getElementById('recoveryBindForm')?.reset();
    const recoveryStatus=document.getElementById('recoveryBindStatus');if(recoveryStatus)recoveryStatus.textContent='';

    // Показываем экран авторизации
    showAuthScreen();
    hideApp();

    showToast('👋 Вы вышли из аккаунта', 'info');
  } catch (error) {
    console.error('[Auth] Logout error:', error);
    if (state.user && !gameEngine._isRunning) gameEngine.init();
    showToast('⚠️ Ошибка выхода. Проверьте соединение и сохранение.', 'warning');
  } finally {
    setAuthBusy(false);
  }
}

// ============================================================
// СБРОС ПРОГРЕССА
// ============================================================
let resetModalBusy=false;
export async function handleResetProgress() {
 if(!state.user){showToast('⚠️ Войдите в аккаунт','warning');return;}
 const modal=document.getElementById('resetProgressModal'),confirmButton=document.getElementById('resetProgressConfirm');
 if(!modal||!confirmButton){showToast('Окно подтверждения недоступно','warning');return;}
 if(!modal.dataset.bound){
  modal.dataset.bound='true';
  const cancel=()=>{if(resetModalBusy)return;modal.classList.add('hidden');document.removeEventListener('keydown',onKeyDown);document.getElementById('resetBtn')?.focus();};
  const onKeyDown=e=>{
   if(modal.classList.contains('hidden'))return;
   if(e.key==='Escape'){e.preventDefault();cancel();}
   if(e.key==='Tab'){
    const buttons=[...modal.querySelectorAll('button:not(:disabled)')];if(!buttons.length)return;
    if(e.shiftKey&&document.activeElement===buttons[0]){e.preventDefault();buttons.at(-1).focus();}
    else if(!e.shiftKey&&document.activeElement===buttons.at(-1)){e.preventDefault();buttons[0].focus();}
   }
  };
  modal.querySelectorAll('[data-reset-cancel]').forEach(button=>button.addEventListener('click',cancel));
  confirmButton.addEventListener('click',async()=>{
   if(resetModalBusy)return;
   resetModalBusy=true;confirmButton.disabled=true;confirmButton.textContent='Сбрасываем…';
   try{
    await gameEngine.resetProgress();
    modal.classList.add('hidden');document.removeEventListener('keydown',onKeyDown);
    showToast('Прогресс сброшен','success');
   }catch(error){console.error('[Auth] Reset progress error:',error);showToast('⚠️ Не удалось сбросить прогресс','warning');}
   finally{resetModalBusy=false;confirmButton.disabled=false;confirmButton.textContent='Сбросить';}
  });
  modal._openReset=()=>document.addEventListener('keydown',onKeyDown);
 }
 modal.classList.remove('hidden');modal._openReset();modal.querySelector('button[data-reset-cancel]')?.focus();
}

// ============================================================
// UI HELPERS
// ============================================================
function showAuthScreen() {
  const authScreen = document.getElementById('authScreen');
  if (authScreen) {
    authScreen.classList.remove('hidden');
  }
}

function hideAuthScreen() {
  const authScreen = document.getElementById('authScreen');
  if (authScreen) {
    authScreen.classList.add('hidden');
  }
}

function showApp() {
  const app = document.getElementById('app');
  if (app) {
    app.classList.remove('hidden');
  }
}

function hideApp() {
  const app = document.getElementById('app');
  if (app) {
    app.classList.add('hidden');
  }
}

function showError(message) {
  const errorDiv = document.getElementById('authError');
  if (errorDiv) {
    errorDiv.textContent = message;
    errorDiv.classList.add('show');
  }
}

function hideError() {
  const errorDiv = document.getElementById('authError');
  if (errorDiv) {
    errorDiv.textContent = '';
    errorDiv.classList.remove('show');
  }
}

let recoveryBound=false;
async function refreshRecoveryStatus(){
 const status=document.getElementById('recoveryBindStatus'),form=document.getElementById('recoveryBindForm');
 if(!status||!form||!state.user)return;
 const uid=state.user.id;
 try{
  const result=await db.recovery('status');
  if(state.user?.id!==uid)return;
  status.textContent=result.verifiedEmail?'Подтверждена: '+result.verifiedEmail:'Почта пока не подтверждена.';
  if(result.pendingEmail)status.textContent+=' Ожидает подтверждения: '+result.pendingEmail+'.';
  if(!result.available)status.textContent+=' Отправка писем ещё не настроена.';
  for(const input of form.elements)input.disabled=!result.available;
 }catch{
  if(state.user?.id===uid)status.textContent='Не удалось проверить статус почты. Нажмите «Обновить статус».';
 }
}
function initRecoveryUI(){
 if(recoveryBound)return;recoveryBound=true;
 const bind=document.getElementById('recoveryBindForm'),recover=document.getElementById('recoveryRequestForm');
 const bindStatus=document.getElementById('recoveryBindStatus'),recoverStatus=document.getElementById('recoveryRequestStatus');
 document.getElementById('recoveryRefresh')?.addEventListener('click',()=>refreshRecoveryStatus());
 document.getElementById('recoveryOpen')?.addEventListener('click',()=>{
  if(!recover)return;recover.hidden=!recover.hidden;
  if(!recover.hidden){
   const login=document.getElementById('recoveryLogin');if(login&&!login.value)login.value=document.getElementById('authEmail')?.value||'';
   login?.focus();
  }
 });
 bind?.addEventListener('submit',async e=>{
  e.preventDefault();if(!state.user)return;
  const uid=state.user.id,email=document.getElementById('recoveryBindEmail'),password=document.getElementById('recoveryBindPassword'),button=bind.querySelector('button[type=submit]');
  if(button.disabled)return;button.disabled=true;bindStatus.textContent='Отправляем письмо…';
  try{
   const result=await db.recovery('bind',{email:email.value,password:password.value});
   if(state.user?.id===uid){bind.reset();bindStatus.textContent=result.message;}
  }catch(error){if(state.user?.id===uid)bindStatus.textContent=error.message;}
  finally{password.value='';button.disabled=false;}
 });
 recover?.addEventListener('submit',async e=>{
  e.preventDefault();const button=recover.querySelector('button[type=submit]');
  if(button.disabled)return;button.disabled=true;recoverStatus.textContent='Обрабатываем запрос…';
  try{
   const result=await db.recovery('recover',{login:document.getElementById('recoveryLogin').value,email:document.getElementById('recoveryRequestEmail').value});
   recoverStatus.textContent=result.message;
  }catch(error){recoverStatus.textContent=error.message;}
  finally{button.disabled=false;}
 });
}
