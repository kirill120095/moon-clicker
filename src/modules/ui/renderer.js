import { getVisibleShards, getVisibleCasinoTotals } from './currency-display.js';
import { renderStarfield } from './starfield.js';
import { canEnter } from './eclipse.js';
import { COLLECTION_ORDER, paintMoon, portraitStyle, moonCardHeader } from './moon-portraits.js';
import { formatNumber, formatMoney, formatPrice, formatExact, formatBaseDamage } from '../../utils/numbers.js';
export { formatNumber };
// ============================================================
// РЕНДЕРИНГ UI - ОБНОВЛЁННАЯ СИСТЕМА ЛУН И ПРОКАЧКИ
// ============================================================
import { state, appState } from '../../core/state.js';
import { getEquippedItems, getItemProperties, formatItemProperty } from '../../core/constants.js';
import {
  CONSTANTS, MOON_TYPES, ACHIEVEMENTS, QUESTS, 
  QUEST_CATEGORIES, ACHIEVEMENT_CATEGORIES, 
  SYNERGY_BONUSES, RARITY_CONFIG,
  getMoonMechanicParams, getProgressReward, getQuestPayout, getEffectiveMoonParams, getCloneTargets, getCloneCopyLimit, getMoonPower, getSlotLimit, getClickCrystalCost, getMoonLevelLimit, getMoonUpgradeCostForLevel, getUfoMoonDescription, getPrestigeSummary, getPrestigeUpgradeCost, getMoonPurchaseAccess, MOON_ORDER, getCombatStats, PRESTIGE_UPGRADES
} from '../../core/constants.js';
import { getMaxHPForLevel, getTitle, getClickUpgradeCost } from '../../core/config.js';
import { escapeHTML } from '../../utils/security.js';
import { uiScheduler } from '../../utils/performance.js';
import { db } from '../network/supabase.js';

let toastContainer = null;
let currentQuestCategory = 'all';
let currentAchievementCategory = 'all';

export function initToastContainer(container) {
  toastContainer = container;
}

export function showToast(message, type = 'info', duration = 2000) {
  if(!toastContainer)toastContainer=document.getElementById('toastContainer');
  if (!toastContainer) {
    console.warn('[UI] Toast container not initialized');
    return;
  }

  while(toastContainer.children.length>=3)toastContainer.firstElementChild.remove();

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  toastContainer.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.add('show');
  });

  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, 300);
  }, duration);
}

export function formatTime(seconds) {
  if (seconds < 0) seconds = 0;
  const totalSec = Math.round(seconds);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  let parts = [];
  if (days > 0) { parts.push(`${days}д`); if (hours > 0) parts.push(`${hours}ч`); }
  else if (hours > 0) { parts.push(`${hours}ч`); if (minutes > 0) parts.push(`${minutes}м`); }
  else if (minutes > 0) { parts.push(`${minutes}м`); if (secs > 0) parts.push(`${secs}с`); }
  else { parts.push(`${secs}с`); }
  return parts.join(' ') || '0с';
}


const lockOpenSVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
const lockClosedSVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/><circle cx="12" cy="16" r="1"/></svg>`;

export function setLockIcon(btn, locked) {
  if (!btn) return;
  btn.innerHTML = locked ? lockClosedSVG : lockOpenSVG;
  btn.classList.toggle('locked', locked);
}

// ============================================================
// ОСНОВНОЕ ОБНОВЛЕНИЕ UI
// ============================================================
export function updateUI() {
  uiScheduler.schedule(() => {
    _updateCounter();
    _updateLevelTitle();
    _updateLevelControls();
    updateHPBar();
    updateTimerBar();
    _updateMoonStyle();
    _updateMoonAuras();
    if (typeof window.updateBuffsDisplay === 'function') {
      window.updateBuffsDisplay();
    }
  },0,'combat-hud');
}

function _updateCounter() {
  const counter = document.getElementById('counter');
  if (!counter) return;
  const shards = getVisibleShards(state.playerData?.shards);
  const label = `💎 ${formatMoney(shards)}`;
  if (counter.textContent !== label) counter.textContent = label;
  counter.title = formatExact(shards)+' 💎';
}

function _updateLevelTitle() {
  const title = document.getElementById('levelTitle');
  if (!title) return;
  const label = `Уровень ${state.currentLevel}`;
  if (title.textContent !== label) title.textContent = label;
}

// ============================================================
// НОВОЕ: ОБНОВЛЕНИЕ КНОПОК УПРАВЛЕНИЯ УРОВНЕМ
// ============================================================
function _updateLevelControls() {
  const controls = document.getElementById('levelTitle');
  const key = [state.currentLevel, state.runMaxLevel, state.levelLocked].join('/');
  if (controls?.dataset.controls === key) return;
  if (controls) controls.dataset.controls = key;
  const rollbackBtn = document.getElementById('rollbackLevelBtn');
  const lockBtn = document.getElementById('lockLevelBtn');
  const fiveBtn=document.getElementById('rollbackFiveBtn');
  const jumpInput=document.getElementById('jumpLevelInput');
  if(jumpInput){jumpInput.max=String(Math.max(1,state.runMaxLevel||state.currentLevel));jumpInput.title='Доступные уровни: 1–'+jumpInput.max;}
  fiveBtn?.classList.toggle('hidden',state.currentLevel<=1);
  const recordButton=document.getElementById('returnRecordBtn'),record=Math.max(state.currentLevel,state.runMaxLevel||state.currentLevel);
  if(recordButton){recordButton.classList.toggle('hidden',record<=state.currentLevel);recordButton.title='Вернуться на '+record+' уровень текущего забега';}
  
  if (rollbackBtn) {
    // Скрываем кнопку отката на 1 уровне
    if (state.currentLevel <= 1) {
      rollbackBtn.classList.add('hidden');
    } else {
      rollbackBtn.classList.remove('hidden');
    }
  }
  
  if (lockBtn) {
    const isLocked = state.levelLocked || false;
    lockBtn.classList.toggle('locked', isLocked);
    
    // Меняем иконку
    const iconOpen = lockBtn.querySelector('#lockIconOpen');
    const iconClosed = lockBtn.querySelector('#lockIconClosed');
    if (iconOpen && iconClosed) {
      iconOpen.style.display = isLocked ? 'none' : 'block';
      iconClosed.style.display = isLocked ? 'block' : 'none';
    }
    
    lockBtn.title = isLocked ? 'Открепить уровень' : 'Закрепить уровень';
  }
}

function gameEnginePreviewDamage() { return Math.max(0, Number(window.gameEngine?._previewDamage) || 0); }

let displayedMoonSerial, displayedMoonKills, hpDrain;

export function updateHPBar(reset = false) {
  // Pending hits affect rendering only; rewards and game state remain server-owned.
  const displayHP = Math.max(1, state.moonHP - (gameEnginePreviewDamage()));
  const hpBar = document.getElementById('hpBar');
  const hpPercent = document.getElementById('hpPercent');
  const reward=document.getElementById('moonReward');
  if(reward){
    const label='За луну: +'+formatMoney(state.moonReward||0)+' 💎'+(state.ufoMoonReward>state.moonReward?' · тарелка +'+formatMoney(state.ufoMoonReward)+' 💎':'');
    if(reward.textContent!==label)reward.textContent=label;
  }

  if (hpBar) {
    const newMoon = reset || displayedMoonSerial !== state.moonSerial;
    const defeated = newMoon && !reset && state.moonKills === displayedMoonKills + 1;
    if (newMoon) {
      const animate = defeated && hpDrain?.playState !== 'running' && hpBar.animate &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
        !document.querySelector('.reduce-effects');
      const from = animate ? getComputedStyle(hpBar).transform : null;
      hpDrain?.cancel();
      hpDrain = animate ? hpBar.animate([{transform:from},{transform:'scaleX(0)'}],
        {duration:160,easing:'ease-out'}) : null;
      displayedMoonSerial = state.moonSerial;
      displayedMoonKills = state.moonKills;
    }
    const target = 'scaleX('+Math.max(0,Math.min(1,displayHP/state.maxHP))+')';
    if (hpBar.style.transform !== target || newMoon) {
      hpBar.style.transitionDuration = newMoon || hpDrain?.playState === 'running' ? '0s' : '';
      hpBar.style.transform = target;
    }
  }

  if (hpPercent) {
    const label = `${formatNumber(displayHP)}/${formatNumber(state.maxHP)}`;
    if(hpPercent.textContent!==label)hpPercent.textContent=label;
  }

}

// ============================================================
// ТАЙМЕР БОССА (ЭКСПОРТИРУЕМЫЙ)
// ============================================================
export function updateTimerBar() {
  const container = document.getElementById('timerBarContainer');
  const bar = document.getElementById('timerBar');
  const percent = document.getElementById('timerPercent');

  if (!container || !bar || !percent) return;

  const isBoss = state.currentLevel % CONSTANTS.BOSS_INTERVAL === 0;
  const isActive = isBoss && state.moonHP > 0 && state.bossTimerRunning;

  container.classList.toggle('active', !!isActive);
  const duration = window.gameEngine?.combat?.getTotalDuration?.() || CONSTANTS.BOSS_TIMER;
  const ratio = isActive ? Math.max(0, Math.min(1, state.bossTimer / duration)) : 1;
  const transform = 'scaleX(' + ratio + ')';
  const label = (isActive ? Math.ceil(state.bossTimer) : CONSTANTS.BOSS_TIMER) + 'с';
  if (bar.style.transform !== transform) bar.style.transform = transform;
  if (percent.textContent !== label) percent.textContent = label;
}

function _updateMoonStyle() {
  const inner = document.getElementById('moonInner');
  const app = document.getElementById('app');
  if (inner && app) paintMoon(inner, app, state.activeMoon || 'normal');
}

function _updateMoonAuras() {
  const moonContainer = document.getElementById('moonContainer');
  if (!moonContainer) return;
  
  const auraKey=JSON.stringify((window._activeSynergies||[]).map(s=>s.key));
  if(moonContainer.dataset.auraKey===auraKey)return;moonContainer.dataset.auraKey=auraKey;
  const auraClasses = [
    'aura-normal', 'aura-blood', 'aura-ice', 'aura-shadow',
    'aura-fire', 'aura-electric', 'aura-gold', 'aura-cosmic',
    'has-synergy-aura', 'has-multi-aura'
  ];
  auraClasses.forEach(cls => moonContainer.classList.remove(cls));
  
  const synergies = window._activeSynergies || [];
  if (synergies.length === 0) return;
  
  const allAuraClasses = new Set();
  synergies.forEach(syn => {
    if (syn.auraCombo && Array.isArray(syn.auraCombo)) {
      syn.auraCombo.forEach(aura => allAuraClasses.add(aura));
    }
  });
  
  allAuraClasses.forEach(auraClass => moonContainer.classList.add(auraClass));
  
  if (allAuraClasses.size > 0) {
    moonContainer.classList.add('has-synergy-aura');
    if (allAuraClasses.size > 1) {
      moonContainer.classList.add('has-multi-aura');
    }
  }
}

// ============================================================
// ОБНОВЛЕНИЕ МАГАЗИНА
// ============================================================
export function updateShopUI() {
  uiScheduler.schedule(() => {
    if(document.getElementById('shopPanel')?.classList.contains('hidden'))return;
    updatePrestigeUI();
    if(document.getElementById('moonsTabContent')?.classList.contains('active')){_updateMoonShop();_updateCloneControls();_updateSynergiesDisplay();return;}
    if(!document.getElementById('shopTabContent')?.classList.contains('active'))return;
    _updateClickDamageShop();
    _updateUfoShop();
    _updateSlotShop();
    _updateClickCrystalShop();
  },0,'shop');
}

let prestigeShopKey='',prestigeProfileKey='';
export function updatePrestigeUI(){
 if (!document.getElementById('prestigeTabContent')?.classList.contains('active') &&
     (document.getElementById('profilePanel')?.classList.contains('hidden') ||
      !document.getElementById('profileTabContent')?.classList.contains('active'))) return;
 const p=getPrestigeSummary(state),container=document.getElementById('prestigeShop'),profile=document.getElementById('profilePrestige');
 const profileKey=JSON.stringify(p);
 if(profile&&(profileKey!==prestigeProfileKey||!profile.childElementCount)&&!document.getElementById('profilePanel')?.classList.contains('hidden'))profile.innerHTML='<div class="profile-block"><div class="profile-block-header"><span class="block-icon profile-icon" data-icon="crown" aria-hidden="true"></span><span class="block-title">Вечный престиж</span></div><div class="stats-grid">'+[
 ['starlight','Монеты',p.coins],['comet','Вознесения',p.ascensions],['sword','Урон','+'+Math.round(p.damageBonus*100)+'%'],['gem','Добыча','+'+Math.round(p.shardBonus*100)+'%'],['target','Шанс крита','+'+Math.round(p.critBonus*100)+'%'],['orbit','Урон тарелок','+'+Math.round(p.ufoDamage*100)+'%'],['clock','Сокращение интервала кликов тарелки',Math.round(p.ufoHaste*100)+'%'],['gift','Награды заданий','×'+p.rewardMultiplier.toLocaleString('ru-RU')],['resonance','Шанс эха',Math.round(p.echoChance*100)+'%'],['comet','Стартовый капитал',formatMoney(p.startShards)+' 💎'],['burst','Урон боссам','+'+Math.round(p.bossDamage*100)+'%'],['clock','Время босса','+'+p.bossTime+' с'],['book','Космос за убийство',(MOON_TYPES.cosmic.mechanicParams.baseDamagePerKill+p.archivePerKill).toLocaleString('ru-RU')],['eclipse','Вечные слоты',p.extraSlots],['crown','Рекорд прохождения',p.runRecord],['eclipse','При вознесении',p.pendingCoins+' 🌟']
 ].map(([icon,label,value])=>'<div class="stat-card"><div class="stat-card-icon profile-icon" data-icon="'+icon+'" aria-hidden="true"></div><div class="stat-card-label">'+label+'</div><div class="stat-card-value">'+value+'</div></div>').join('')+'</div></div>';
 prestigeProfileKey=profile&&!document.getElementById('profilePanel')?.classList.contains('hidden')?profileKey:prestigeProfileKey;
 if(!container||!document.getElementById('prestigeTabContent')?.classList.contains('active'))return;
 const shopKey=JSON.stringify([p,state.prestige?.upgrades]);if(shopKey===prestigeShopKey&&container.childElementCount)return;prestigeShopKey=shopKey;
 container.innerHTML='<div class="prestige-overview">'+
 '<div class="prestige-hero"><div class="prestige-hero-label">🌟 Вечный престиж</div><div class="prestige-hero-balance">🌟 '+p.coins+'</div><div class="prestige-hero-caption">Монеты престижа</div></div>'+
 '<section class="prestige-card"><h3>✨ Награды за прохождение</h3><div class="prestige-rewards">'+
 '<div class="prestige-reward"><span class="prestige-reward-icon">🌟</span><div><strong>Монеты престижа</strong><span>1 монета за каждые 20 достигнутых уровней</span></div></div>'+
 '<div class="prestige-reward"><span class="prestige-reward-icon">⚔️</span><div><strong>Вечный урон</strong><span>+1% к урону за каждые 100 уровней</span></div></div>'+
 '<div class="prestige-reward"><span class="prestige-reward-icon">💎</span><div><strong>Вечная награда</strong><span>+5% к осколкам за каждые 300 уровней</span></div></div>'+
 '<div class="prestige-reward"><span class="prestige-reward-icon">🎁</span><div><strong>Награды заданий</strong><span>+25% от базовой награды за каждое вознесение</span></div></div></div>'+
 '<p class="prestige-note">Вечные бонусы сохраняются между прохождениями и накапливаются.</p></section>'+
 '<div class="prestige-status-grid"><section class="prestige-card prestige-run"><h3>🚀 Текущее прохождение</h3>'+
 '<div class="prestige-metric"><span>Достигнутый уровень</span><strong>'+p.runRecord+'</strong></div>'+
 '<div class="prestige-metric"><span>При вознесении</span><strong>🌟 '+p.pendingCoins+'</strong></div>'+
 '<p class="prestige-note">Обычный прогресс сбросится. Вечные бонусы и покупки сохранятся, достижения и квесты обновятся.</p></section>'+
 '<section class="prestige-card prestige-limit"><h3>⏱️ Лимит вознесений</h3>'+
 '<div class="prestige-limit-count"><strong>'+p.dailyAscensionsLeft+'</strong><span>из '+p.dailyAscensionLimit+' осталось сегодня</span></div>'+
 '<div class="prestige-limit-pips">'+Array.from({length:p.dailyAscensionLimit},(_,i)=>'<span class="'+(i<p.dailyAscensionsLeft?'available':'used')+'"></span>').join('')+'</div>'+
 '<p class="prestige-note">Обновление каждый день ровно в <b>00:00 МСК</b>.</p></section></div>'+
 '<button class="btn-action ascend-button prestige-ascend-button" data-ascend '+(p.canAscend?'':'disabled')+'>'+(p.dailyAscensionsLeft===0?'Лимит исчерпан до 00:00 МСК':p.canAscend?'🌟 Вознестись · +'+p.pendingCoins+' 🌟':'Вознесение доступно с '+CONSTANTS.PRESTIGE.COIN_EVERY+' уровня')+'</button>'+
 '<h3 class="prestige-upgrade-heading">🛍️ Магазин вечных улучшений</h3></div>'+
 Object.entries(PRESTIGE_UPGRADES).map(([id,d])=>{const level=state.prestige?.upgrades?.[id]||0,cost=getPrestigeUpgradeCost(id,level),maxed=level>=d.maxLevel;return '<div class="prestige-item"><h4>'+d.icon+' '+d.name+'</h4><p>'+d.description+' · Ур. '+Math.min(level,d.maxLevel)+' / '+(d.maxLevel===Infinity?'∞':d.maxLevel)+'</p><div class="purchase-split"><button class="btn-buy-shop" data-prestige-upgrade="'+id+'" '+(maxed||p.coins<cost?'disabled':'')+'>'+(maxed?'Куплено':formatPrice(cost)+' 🌟')+'</button>'+(d.maxLevel===1?'':'<button class="btn-buy-shop btn-buy-max" data-prestige-upgrade="'+id+'" data-buy-max="true" title="Купить максимум уровней" '+(maxed||p.coins<cost?'disabled':'')+'>MAX</button>')+'</div></div>';}).join('');
}

function _updateUfoShop() {
  const button=document.getElementById('buyUfoBtn'),info=document.getElementById('ufoInfo'),price=document.getElementById('ufoPrice');
  if(!button||!info||!price)return;
  const c=CONSTANTS.UFO,level=state.ufoLevel||0,cost=Math.floor(c.BASE_COST*Math.pow(c.COST_MULTIPLIER,level));
  const fleet=document.getElementById('ufoFleetInfo'),unitButton=document.getElementById('buyUfoUnitBtn'),unitPrice=document.getElementById('ufoUnitPrice');
  const count=state.ufoCount||0,limit=state.ownedMoons?.length||1,unitCost=Math.floor(c.UNIT_BASE_COST*Math.pow(c.UNIT_COST_MULTIPLIER,Math.max(0,count-1)));
  if(fleet)fleet.textContent='Тарелки: '+count+' / '+limit+' · каждую новую луну можно сопровождать ещё одной тарелкой';
  if(unitPrice)unitPrice.textContent=count>=limit?'Купите ещё одну луну':!count?'Сначала купите первую тарелку':formatPrice(unitCost)+' 💎';
  if(unitButton)unitButton.disabled=!count||count>=limit||(getVisibleShards(state.playerData?.shards))<unitCost;
   const unitMax=document.getElementById('buyUfoUnitBtnMax');if(unitMax)unitMax.disabled=unitButton?.disabled??true;
  const relay=document.getElementById('buyUfoComboRelayBtn'),relayPrice=document.getElementById('ufoComboRelayPrice');
  const relayUnlocked=(state.ownedMoons||[]).includes('electric')&&level>0;
  if(relay){relay.disabled=!!state.ufoComboRelay||!relayUnlocked||(getVisibleShards(state.playerData?.shards))<c.COMBO_RELAY_COST;relay.textContent=state.ufoComboRelay?'Куплено':'Купить';}
  if(relayPrice)relayPrice.textContent=state.ufoComboRelay?'Выстрел даёт 2 шага комбо, жара и тени':!relayUnlocked?'После покупки Электрической луны и тарелки':formatPrice(c.COMBO_RELAY_COST)+' 💎';
  const interval=state.ufoInterval||(c.BASE_INTERVAL-Math.max(0,level-1)*c.INTERVAL_REDUCTION);
  const buffs=document.getElementById('ufoBuffs');if(buffs)buffs.textContent=(state.activeMoons||[]).slice(0,state.maxSlots||1).map(id=>getUfoMoonDescription(id,state.moonLevels?.[id]||1)).join(' · ');
  info.textContent=level?'Ур. '+level+'/'+c.MAX_LEVEL+' · '+formatNumber(state.ufoDamage)+' урона раз в '+(interval/1000).toLocaleString('ru-RU')+' с':'50% финального урона раз в '+(c.BASE_INTERVAL/1000)+' с';
  price.textContent=level>=c.MAX_LEVEL?'Улучшена полностью':state.currentLevel<c.UNLOCK_LEVEL?'Откроется с '+c.UNLOCK_LEVEL+' уровня':formatPrice(cost)+' 💎';
  price.title=formatExact(cost)+' 💎';if(unitPrice)unitPrice.title=formatExact(unitCost)+' 💎';if(relayPrice)relayPrice.title=formatExact(c.COMBO_RELAY_COST)+' 💎';
  button.disabled=level>=c.MAX_LEVEL||state.currentLevel<c.UNLOCK_LEVEL||(getVisibleShards(state.playerData?.shards))<cost;
   const ufoMax=document.getElementById('buyUfoBtnMax');if(ufoMax)ufoMax.disabled=button.disabled;
  button.textContent=level>=c.MAX_LEVEL?'MAX':level?'Улучшить':'Купить';
}

function _updateClickDamageShop() {
  const buyBtn = document.getElementById('buyClickDamageBtn');
  const priceEl = document.getElementById('clickDamagePrice');
  const levelEl = document.getElementById('clickDamageLevel');
  const lockMsg = document.getElementById('shopLockMessage');

  if (!buyBtn || !priceEl || !levelEl) return;

  const level = state.currentLevel || 1;
  const isUnlocked = true; // Магазин всегда доступен

  if (lockMsg) {
    lockMsg.style.display = 'none';
    lockMsg.style.color = isUnlocked ? 'rgba(80, 255, 150, 0.5)' : 'rgba(255, 255, 255, 0.3)';
  }

  const currentLevelUpgrade = state.playerData?.click_damage_level || 0;
  const cost = getClickUpgradeCost(currentLevelUpgrade);
  const goal=document.getElementById('nextGoal');
  if(goal)goal.textContent=currentLevelUpgrade>=CONSTANTS.LIMITS.MAX_CLICK_DAMAGE_LEVEL?'Урон улучшен полностью':'Следующее улучшение: '+cost.toLocaleString('ru-RU')+' 💎 · ещё '+Math.max(0,cost-(getVisibleShards(state.playerData?.shards))).toLocaleString('ru-RU')+' 💎';
  const currentDamage = state.playerData?.click_damage || CONSTANTS.DEFAULTS.CLICK_DAMAGE;
  const upgradeValue = CONSTANTS.CLICK_DAMAGE_UPGRADE_VALUE;
  const nextDamage = currentDamage + upgradeValue;
  const displayCost = state.testMode ? 0 : cost;

  priceEl.textContent = `${formatPrice(displayCost)} 💎`;
  priceEl.title = formatExact(displayCost)+' 💎';
  levelEl.innerHTML = `Ур. ${currentLevelUpgrade}: ${currentDamage} → ${nextDamage} <span style="color: #4caf50; font-size: 0.75rem;">(+${upgradeValue})</span>`;

  const hasEnoughShards = state.testMode || (getVisibleShards(state.playerData?.shards)) >= cost;
  buyBtn.disabled = !isUnlocked || !hasEnoughShards || currentLevelUpgrade >= CONSTANTS.LIMITS.MAX_CLICK_DAMAGE_LEVEL;
  buyBtn.textContent = currentLevelUpgrade >= CONSTANTS.LIMITS.MAX_CLICK_DAMAGE_LEVEL ? 'MAX' : 'Купить';
  buyBtn.classList.toggle('locked', !isUnlocked);
   const damageMax=document.getElementById('buyClickDamageBtnMax');if(damageMax)damageMax.disabled=buyBtn.disabled;
}

function _updateSlotShop() {
  const buyBtn = document.getElementById('buySlotBtn');
  const priceEl = document.getElementById('slotPrice');
  const levelEl = document.getElementById('slotLevel');

  if (!buyBtn || !priceEl || !levelEl) return;

  const currentSlots = state.maxSlots;
  const canUpgrade = currentSlots < getSlotLimit(state);
  const regularSlots=currentSlots-getPrestigeSummary(state).extraSlots;
  const cost = canUpgrade ? Math.floor(
    CONSTANTS.UPGRADE_COSTS.moonSlots.base *
    Math.pow(CONSTANTS.UPGRADE_COSTS.moonSlots.multiplier, regularSlots - 1)
  ) : 0;
  const displayCost = state.testMode ? 0 : cost;

  priceEl.textContent = canUpgrade ? `${formatPrice(displayCost)} 💎` : 'MAX';
  priceEl.title = canUpgrade ? formatExact(displayCost)+' 💎' : '';
  levelEl.textContent = `Слотов: ${currentSlots}/${getSlotLimit(state)}`;

  const hasEnoughShards = state.testMode || (getVisibleShards(state.playerData?.shards)) >= cost;
  buyBtn.disabled = !canUpgrade || !hasEnoughShards;
  buyBtn.textContent = canUpgrade ? 'Купить' : 'MAX';
   const slotMax=document.getElementById('buySlotBtnMax');if(slotMax)slotMax.disabled=buyBtn.disabled;
}

// ============================================================
// НОВЫЙ РЕНДЕР МАГАЗИНА ЛУН (с милестоунами)
// ============================================================
const moonPercent = new Intl.NumberFormat('ru-RU', { style: 'percent', maximumFractionDigits: 2 });
const moonPct = value => moonPercent.format(value).replace(/\s/g, '');

export function selectMoonCard(id) {
  const roster = document.getElementById('moonShopItems');
  if (!roster || !COLLECTION_ORDER.includes(id)) return;
  roster.dataset.selected = id;
  _updateMoonShop();
  const actions = document.querySelector('#moonDetails > :not([hidden]) .moon-shop-actions');
  if (actions && actions.getBoundingClientRect().bottom > window.innerHeight - 16) {
    actions.scrollIntoView({ block: 'nearest' });
  }
}

function updateMoonRoster(roster, selected) {
  // Preserve focus and portrait nodes when the balance changes or a level is gained.
  const record = Math.max(state.runMaxLevel || 1, state.currentLevel || 1);
  const key = JSON.stringify([selected, state.ownedMoons, state.activeMoons, state.moonLevels,
    MOON_ORDER.findIndex(id => record < MOON_TYPES[id].unlockLevel), canEnter(state, 0), state.prestige?.eclipse?.phase]);
  if (roster.dataset.key === key && roster.childElementCount) return;
  const count = document.getElementById('moonOwnedCount');
  count.textContent = state.ownedMoons.length + ' / ' + COLLECTION_ORDER.length;
  let index = 0;
  for (const id of COLLECTION_ORDER) {
    const moon = MOON_TYPES[id];
    let button = roster.children[index++];
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'moon-tile';
      button.dataset.selectMoon = id;
      button.style.cssText = portraitStyle(id);
      button.setAttribute('aria-controls', 'moonDetails');
      button.innerHTML = `<span class="moon-thumb"></span><span class="moon-tile-state"></span><span class="moon-tile-label">${escapeHTML(moon.name)}</span>`;
      roster.appendChild(button);
    }
    const owned = state.ownedMoons.includes(id), active = state.activeMoons.includes(id);
    const eclipse = id === 'eclipse';
    const locked = !owned && !(eclipse ? canEnter(state, 0) : getMoonPurchaseAccess(state,id).unlocked);
    const level = (eclipse ? state.prestige?.eclipse?.phase : state.moonLevels[id]) || 1;
    const label = owned ? (active ? '✓ ' : '') + level : locked ? 'lock' : eclipse ? '✦' : '+';
    const badge = button.children[1];
    if (badge.dataset.state !== label) {
      badge.dataset.state = label;
      if (locked) badge.innerHTML = lockClosedSVG;
      else badge.textContent = label;
    }
    button.classList.toggle('is-locked', locked);
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(id === selected));
    button.setAttribute('aria-label', moon.name + ' · ' + (owned
      ? 'уровень ' + level + (active ? ', активна' : '')
      : locked ? 'пока закрыта' : eclipse ? 'доступно испытание' : 'открыта для покупки'));
  }
  roster.dataset.key = key;
}

function moonAffordability(m, money, level, cloneUpgrades) {
  return [money>=m.cost,money>=getMoonUpgradeCostForLevel(m.id, level || 1, cloneUpgrades)];
}

function _updateMoonShop() {
  const roster = document.getElementById('moonShopItems');
  const container = document.getElementById('moonStandardDetails');
  if (!roster || !container) return;
  const owner = state.user?.id || '';
  if (roster.dataset.owner !== owner) {
    roster.dataset.owner = owner;
    delete roster.dataset.selected;
  }
  const id = roster.dataset.selected || state.activeMoon || 'normal';
  if (!COLLECTION_ORDER.includes(id)) return;
  updateMoonRoster(roster, id);
  container.hidden = id === 'eclipse';
  document.getElementById('eclipseDetails').hidden = id !== 'eclipse';
  if (id === 'eclipse') return;
  const moon = MOON_TYPES[id];
  const owned = state.ownedMoons.includes(id);
  const isActive = state.activeMoons.includes(id);
  const access = getMoonPurchaseAccess(state,id);
  const moonLevel = owned ? state.moonLevels[id] || 1 : 0;
  const cloneUpgrades = state.prestige?.upgrades?.cloneCopies || 0;
  const maxMoonLevel = getMoonLevelLimit(id, cloneUpgrades);
  const money = getVisibleShards(state.playerData?.shards);
  const affordability = moonAffordability(moon, money, moonLevel, cloneUpgrades);
  const canBuy = !owned && access.unlocked && moon.cost > 0 && (state.testMode || affordability[0]);
  const canUpgrade = owned && moonLevel < maxMoonLevel && (state.testMode || affordability[1]);
  const key = JSON.stringify([id, owned, isActive, moonLevel, maxMoonLevel, access.levelUnlocked, access.requiredMoon, state.testMode]);
  const pricing = JSON.stringify([affordability,state.testMode]);
  if (container.dataset.key === key && container.childElementCount) {
    if (container.dataset.pricing !== pricing) {
      for (const button of container.querySelectorAll('[data-moon-price]')) {
        const enabled = owned ? canUpgrade : canBuy;
        button.disabled = !enabled;
        button.classList.toggle('can-afford', enabled);
        button.classList.toggle('cannot-afford', !enabled);
      }
      container.dataset.pricing = pricing;
    }
    return;
  }
  const wasOpen = container.dataset.id === id && container.querySelector('details')?.open;
  const currentParams = getMoonMechanicParams(id, moonLevel || 1);
  const levelMultiplier = 1 + Math.max(0, moonLevel - 1) * 0.05;
  const baseStatsHtml = [
    ['Урон', moon.baseStats.damageBonus], ['Добыча', moon.baseStats.shardBonus],
    ['Шанс крита', moon.baseStats.critChanceBonus], ['Урон крита', moon.baseStats.critDamageBonus]
  ].filter(([, value]) => value > 0).map(([label, value]) =>
    `<span>${label} <strong>+${moonPct(value * levelMultiplier)}</strong></span>`
  ).join('');
  const mechanic = _getMechanicDescription(id, currentParams) || moon.specialDescription;
  const milestones = { ...moon.milestones };
  if (id === 'clone') {
    for (let step = 1; step <= Math.min(cloneUpgrades, PRESTIGE_UPGRADES.cloneCopies.maxLevel); step++) {
      const level = getMoonLevelLimit('clone', step);
      milestones[level] = { icon: '◈', name: 'Дополнительное отражение', description: 'Доступно отражений: ' + (getMoonMechanicParams('clone', level).copies + step) };
    }
  }
  let milestonesHtml = '';
  for (const [level, milestone] of Object.entries(milestones)) {
    const lvl = Number(level);
    const status = moonLevel >= lvl ? 'unlocked' : moonLevel === lvl - 1 ? 'current' : 'locked';
    const description = id === 'clone' && lvl === 10
      ? 'Два отражения. Можно выбрать одну и ту же луну для обеих связей.'
      : milestone.description;
    milestonesHtml += `
      <div class="moon-shop-milestone ${status}">
        <div class="milestone-icon">${milestone.icon === '🪞' ? '◈' : milestone.icon}</div>
        <div class="milestone-info">
          <div class="milestone-level">Уровень ${lvl}</div>
          <div class="milestone-name">${escapeHTML(milestone.name)}</div>
          <div class="milestone-desc">${escapeHTML(description)}</div>
        </div>
      </div>`;
  }
  const rarity = RARITY_CONFIG[moon.rarity] || RARITY_CONFIG.common;
  const displayUpgradeCost = state.testMode || !owned ? 0 : getMoonUpgradeCostForLevel(id, moonLevel, cloneUpgrades);
  const displayCost = state.testMode ? 0 : moon.cost;
  let actionsHtml = '';
  if (owned) {
    actionsHtml += isActive
      ? `<button class="btn-moon-active" onclick="window.toggleMoonActive('${id}')" title="Убрать из активных">✓ Активна</button>`
      : `<button class="btn-moon-activate" onclick="window.toggleMoonActive('${id}')">Активировать</button>`;
    if (moonLevel < maxMoonLevel) {
      actionsHtml += `<div class="purchase-split">
        <button data-moon-price title="Улучшить за ${formatExact(displayUpgradeCost)} 💎" class="btn-moon-upgrade ${canUpgrade ? 'can-afford' : 'cannot-afford'}" ${canUpgrade ? '' : 'disabled'} onclick="window.gameEngine.upgradeMoon('${id}')">↑ ${formatPrice(displayUpgradeCost)} 💎</button>
        <button data-moon-price class="btn-moon-upgrade btn-buy-max ${canUpgrade ? 'can-afford' : 'cannot-afford'}" ${canUpgrade ? '' : 'disabled'} onclick="window.gameEngine.upgradeMoon('${id}',true)" title="Купить максимум уровней">MAX</button></div>`;
    } else {
      actionsHtml += '<span class="moon-maxed">Макс. уровень</span>';
    }
  } else if (access.unlocked && moon.cost > 0) {
    actionsHtml = `<button data-moon-price title="${formatExact(displayCost)} 💎" class="btn-moon-buy ${canBuy ? 'can-afford' : 'cannot-afford'}" ${canBuy ? '' : 'disabled'} onclick="window.gameEngine.buyMoon('${id}')">Купить за ${formatPrice(displayCost)} 💎</button>`;
  } else if (!owned) {
    if (!access.levelUnlocked) actionsHtml += `<p>Достигните уровня ${moon.unlockLevel} в этом забеге</p>`;
    if (access.requiredMoon) actionsHtml += `<p>Сначала купите луну «${escapeHTML(MOON_TYPES[access.requiredMoon].name)}»</p>`;
  }
  const focus = container.contains(document.activeElement)
    ? [...container.querySelectorAll('button,summary')].indexOf(document.activeElement) : -1;
  container.innerHTML = `
    <article class="moon-shop-card rarity-${moon.rarity}" style="${portraitStyle(id)}">
      ${moonCardHeader(id, rarity.name + (owned ? ' · Ур. ' + moonLevel + ' / ' + maxMoonLevel : ' · ' + formatPrice(displayCost) + ' 💎'))}
      <div class="moon-shop-actions">${actionsHtml}</div>
      ${baseStatsHtml ? `<div class="moon-base">${baseStatsHtml}</div>` : ''}
      <div class="moon-shop-mechanic">
        <div class="moon-shop-mechanic-name">${escapeHTML(moon.specialName)}</div>
        <div class="moon-shop-mechanic-desc">${escapeHTML(mechanic)}</div>
      </div>
      <div class="ufo-moon-trait">${escapeHTML(getUfoMoonDescription(id,moonLevel||1))}</div>
      <details ${wasOpen ? 'open' : ''}><summary>Улучшения по уровням</summary>
        <div class="moon-shop-milestones">${milestonesHtml}</div>
      </details>
    </article>`;
  container.dataset.key = key;
  container.dataset.id = id;
  container.dataset.pricing = pricing;
  if (focus >= 0) container.querySelectorAll('button,summary')[focus]?.focus({ preventScroll: true });
}

// ============================================================
// ПОМОЩНИК: Описание механики с учётом текущих параметров
// ============================================================
function _getMechanicDescription(moonId, params) {
  switch (moonId) {
    case 'normal':
      return `Каждые ${params.clicksPerStack} кликов +${moonPct(params.bonusPerStack)} урона (макс ${params.maxStacks} стеков = +${moonPct(params.bonusPerStack * params.maxStacks)})`;
    
    case 'blood':
      let desc = `При HP босса < ${moonPct(params.hpThreshold)}: +${moonPct(params.damageBonus)} к урону`;
      if (params.executeThreshold > 0) {
        desc += `. При HP < ${moonPct(params.executeThreshold)} — мгновенная смерть`;
      }
      return desc;
    
    case 'ice':
      let iceDesc = `+${moonPct(params.timerBonus)} к таймеру босса`;
      if (params.pierceInterval > 0) {
        iceDesc += `. Каждый ${params.pierceInterval}-й клик: +${moonPct(params.pierceDamage)} урона`;
      }
      return iceDesc;
    
    case 'shadow':
      let shadowDesc = `Каждые ${params.clicksPerStack} кликов +${moonPct(params.critDamagePerStack)} критического урона (макс ${params.maxStacks} стеков = +${moonPct(params.critDamagePerStack * params.maxStacks)})`;
      if (params.firstStrikeCrit) shadowDesc += `. Первый ручной удар — гарантированный крит ×${params.firstStrikeMultiplier} от обычного крита`;
      if (params.doubleCritChance > 0) shadowDesc += `. ${moonPct(params.doubleCritChance)} шанс двойного крита`;
      if (params.fullStackCritChance > 0) shadowDesc += `. При полном стаке +${moonPct(params.fullStackCritChance)} шанса крита`;
      return shadowDesc;
    
    case 'fire':
      let fireDesc = `Каждые ${params.clicksPerStack} кликов +${moonPct(params.bonusPerStack)} урона`;
      if (params.maxStacks === Infinity) {
        fireDesc += ` (неограниченно, но ${(params.resetChance * 100).toLocaleString('ru-RU')}% шанс сброса до ${params.safeStacks} стеков, если их больше)`;
      } else {
        fireDesc += ` (макс ${params.maxStacks} стеков = +${moonPct(params.bonusPerStack * params.maxStacks)})`;
      }
      return fireDesc;
    
    case 'electric':
      let elecDesc = `Шанс молнии: ${moonPct(params.chanceX2)}→x2, ${moonPct(params.chanceX5)}→x5, ${moonPct(params.chanceX10)}→x10`;
      if (params.pityMax > 0) elecDesc += `. Без срабатывания: +${moonPct(params.pityBonus)} к шансу (макс +${moonPct(params.pityMax)})`;
      if (params.superconductorBonus > 0) elecDesc += `. При x5+: +${moonPct(params.superconductorBonus)} урона на ${params.superconductorClicks} клика`;
      return elecDesc;
    
    case 'gold':
      let goldDesc = `×${params.normalMultiplier.toLocaleString('ru-RU')} осколков с обычных, ×${params.bossMultiplier.toLocaleString('ru-RU')} с боссов`;
      if (params.goldenClickChance > 0) goldDesc += `. ${(params.goldenClickChance * 100).toLocaleString('ru-RU')}% шанс +${params.goldenClickReward} 💎`;
      if (params.shardToDamageRatio > 0) goldDesc += `. +${(params.shardToDamageRatio * 100).toLocaleString('ru-RU',{maximumFractionDigits:6})}% урона от осколков`;
      return goldDesc;
    
    case 'clone': return 'Отражений: ' + getCloneCopyLimit(state) + '. Оригинал и каждая копия работают на ' + moonPct(params.pairScale) + ' силы.';
    case 'cosmic':
      let cosmicDesc = `+${params.baseDamagePerLevel} базового урона за уровень, +${params.baseDamagePerKill.toLocaleString('ru-RU')} базового урона за убитую луну, +${moonPct(params.damagePerLevel)} урона, +${moonPct(params.shardPerLevel)} осколков, +${moonPct(params.critDamagePerLevel)} критического урона за уровень игрока`;
      if (params.critChancePerLevel>0) cosmicDesc += `. +${(params.critChancePerLevel*100).toLocaleString('ru-RU')}% шанса крита за уровень игрока`;
      return cosmicDesc;
    
    default:
      return '';
  }
}

function _updateSynergiesDisplay() {
  const container = document.getElementById('activeSynergies');
  if (!container) return;
  
  const synergies = window._activeSynergies || [];
  const key=JSON.stringify(synergies);if(container._synergyKey===key&&container.childElementCount)return;container._synergyKey=key;
  if (synergies.length === 0) {
    container.innerHTML = '<div class="no-synergies">Комбинируйте луны для активации синергий</div>';
    return;
  }
  
  let html = '';
  synergies.forEach(syn => {
    html += `
      <div class="synergy-badge tier-${syn.tier}" style="--tier-color: ${syn.tierColor}">
        <div class="synergy-icon">${syn.isClone ? '◈' : (syn.icon || '🔗')}</div>
        <div class="synergy-info">
          <div class="synergy-name">${escapeHTML(syn.name)}</div>
          <div class="synergy-tier">${syn.tierName}</div>
          <div class="synergy-desc">${escapeHTML(syn.description || '')}</div>
          <div class="synergy-bonuses">
            ${syn.damageBonus > 0 ? `<span class="bonus">⚔️+${Math.round(syn.damageBonus*100)}%</span>` : ''}
            ${syn.shardBonus > 0 ? `<span class="bonus">💎+${Math.round(syn.shardBonus*100)}%</span>` : ''}
            ${syn.critChanceBonus > 0 ? `<span class="bonus">🎯+${Math.round(syn.critChanceBonus*100)}%</span>` : ''}
            ${syn.critDamageBonus > 0 ? `<span class="bonus">💥+${Math.round(syn.critDamageBonus*100)}%</span>` : ''}
          </div>
        </div>
      </div>
    `;
  });
  
  container.innerHTML = html;
}

// ============================================================
// ПРОФИЛЬ И ЛИДЕРЫ
// ============================================================
export function updateProfileAndLeaders() {
  updatePrestigeUI();
  uiScheduler.schedule(() => {
    try{_updateProfile();}catch(error){console.error('[UI] Profile error:',error);}
    _updateLeaders().catch(error=>console.error('[UI] Leaders update error:',error));
  },0,'profile');
}

function _updateProfile() {
  const profileContent = document.getElementById('profileContent');
  if (!profileContent) return;
  
  if (!state.user) {
    if(profileContent.dataset.structureKey==='signed-out')return;
    profileContent.dataset.structureKey='signed-out';
    profileContent.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">👤</div>
        <div class="empty-state-text">Войдите в аккаунт</div>
      </div>
    `;
    return;
  }

  const panel = document.getElementById('profilePanel');
  const tab = document.getElementById('profileTabContent');
  if (panel?.classList.contains('hidden') || !tab?.classList.contains('active')) return;
  const data = state.playerData || {};
  const level = state.currentLevel || 1;
  const title = getTitle(level);
  const activeMoons = state.activeMoons || [];
  const ownedMoons = COLLECTION_ORDER.filter(id => state.ownedMoons?.includes(id));
  const maxSlots = state.maxSlots || 1;
  // Server updates (including wheel payouts) must not rebuild the entire profile.
  // Only changes to its structure (moon cards, synergies, identity) require a rebuild.
  const structureKey=JSON.stringify([state.user.id,state.user.email,state.user.user_metadata?.username,state.user.app_metadata?.login_mode,state.activeMoon,activeMoons,ownedMoons,activeMoons.map(id=>[id,state.moonLevels?.[id]]),ownedMoons.map(id=>[id,state.moonLevels?.[id]]),maxSlots,getSlotLimit(state),(window._activeSynergies||[]).map(b=>[b.key,b.tier,b.isClone])]);
  if(profileContent.dataset.structureKey===structureKey&&profileContent.querySelector('[data-live-stat="critDamage"]')){
    updateLiveCombatProfile();
    return;
  }
  profileContent.dataset.structureKey=structureKey;
  const combat=getCombatStats(state);
  const totalDamageBonus=combat.damageBonus,totalShardBonus=combat.shardBonus,totalCritChanceBonus=combat.critChanceBonus,totalCritDamageBonus=combat.critDamageBonus;
  const baseDamage=combat.baseDamage,finalDamage=combat.finalDamage,finalCritChance=Math.round(combat.critChance*100),finalCritMultiplier=(combat.critMultiplier*combat.critTier/2*(combat.firstStrikeMultiplier||1)).toLocaleString('ru-RU',{maximumFractionDigits:2});

  let activeMoonsHtml = '';
  activeMoons.forEach(moonId => {
    const moon = MOON_TYPES[moonId];
    if (!moon) return;
    const level = state.moonLevels[moonId] || 1;
    activeMoonsHtml += `
      <div class="profile-moon-card active rarity-${moon.rarity}">
        <div class="profile-moon-emoji moon-thumb" style="${portraitStyle(moonId)}" aria-hidden="true"></div>
        <div class="profile-moon-info">
          <div class="profile-moon-name">${escapeHTML(moon.name)}</div>
          <div class="profile-moon-level">Ур. ${level}</div>
          <div class="profile-moon-special">${escapeHTML(moon.specialName || '')}</div>
        </div>
        <button class="btn-moon-deactivate" onclick="window.toggleMoonActive('${moonId}')" aria-label="Снять луну · ${escapeHTML(moon.name)}" title="Деактивировать">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
    `;
  });

  const emptySlotsCount = Math.max(0, maxSlots - activeMoons.length);
  for (let i = 0; i < emptySlotsCount; i++) {
    activeMoonsHtml += `
      <div class="profile-moon-card empty-slot">
        <div class="profile-moon-emoji empty"></div>
        <div class="profile-moon-info">
          <div class="profile-moon-name empty-name">Пустой слот</div>
        </div>
      </div>
    `;
  }

  let ownedMoonsHtml = '';
  ownedMoons.forEach(moonId => {
    const moon = MOON_TYPES[moonId];
    if (!moon) return;
    const isActive = activeMoons.includes(moonId);
    const level = state.moonLevels[moonId] || 1;
    const rarity = RARITY_CONFIG[moon.rarity] || RARITY_CONFIG.common;
    
    ownedMoonsHtml += `
      <button type="button" data-owned-moon="${moonId}" class="owned-moon-card rarity-${moon.rarity} ${isActive ? 'is-active' : ''}" aria-pressed="${isActive}" onclick="window.toggleMoonActive('${moonId}')">
        <span class="owned-moon-visual">
          <span class="owned-moon-emoji moon-thumb" style="${portraitStyle(moonId)}" aria-hidden="true"></span>
          <span class="owned-moon-level-badge">Ур. ${level}</span>
        </span>
        <span class="owned-moon-name">${escapeHTML(moon.name)}</span>
        <span class="owned-moon-rarity" style="--rarity:${rarity.color}">${rarity.name}</span>
        <span class="btn-owned-moon-toggle ${isActive ? 'active' : ''}" aria-hidden="true">
          ${isActive ? '✓' : '+'}
        </span>
      </button>
    `;
  });

  const activeSynergies = window._activeSynergies || [];
  let synergiesHtml = '';
  if (activeSynergies.length > 0) {
    activeSynergies.forEach(syn => {
      const moons = syn.moons || syn.key.split('+');
      const moonsHtml = moons.map(m => {
        const moon = MOON_TYPES[m];
        return moon ? `<span class="synergy-moon-emoji">${moon.emoji}</span>` : '';
      }).join('');
      
      synergiesHtml += `
        <div class="profile-synergy-card tier-${syn.tier}" style="--tier-color: ${syn.tierColor}">
          <div class="synergy-card-header">
            <div class="synergy-card-icon">${syn.isClone ? '◈' : syn.icon}</div>
            <div class="synergy-card-info">
              <div class="synergy-card-name">${escapeHTML(syn.name)}</div>
              <div class="synergy-card-tier">${syn.tierName}</div>
            </div>
          </div>
          <div class="synergy-card-moons">${moonsHtml}</div>
          <div class="synergy-card-desc">${escapeHTML(syn.description || '')}</div>
          <div class="synergy-card-bonuses">
            ${syn.damageBonus > 0 ? `<span>⚔️+${Math.round(syn.damageBonus*100)}%</span>` : ''}
            ${syn.shardBonus > 0 ? `<span>💎+${Math.round(syn.shardBonus*100)}%</span>` : ''}
            ${syn.critChanceBonus > 0 ? `<span>🎯+${Math.round(syn.critChanceBonus*100)}%</span>` : ''}
            ${syn.critDamageBonus > 0 ? `<span>💥+${Math.round(syn.critDamageBonus*100)}%</span>` : ''}
          </div>
        </div>
      `;
    });
  } else {
    synergiesHtml = `
      <div class="empty-state">
        <div class="empty-state-text">Нет активных синергий</div>
        <div class="empty-state-hint">Активируйте несколько лун</div>
      </div>
    `;
  }

  profileContent.innerHTML = `
    <div class="profile-block profile-header-block">
      <div class="profile-avatar-wrap">
        <div class="profile-avatar moon-thumb" style="${portraitStyle(state.activeMoon || 'normal')}" aria-hidden="true"></div>
        <div class="profile-level-badge" data-live-stat="levelLabel">Ур. ${level}</div>
      </div>
      <div class="profile-info">
        <div class="profile-name">${escapeHTML(state.user.user_metadata?.username || 'Игрок')}</div>
          ${state.user.app_metadata?.login_mode === 'username' ? '' : `<div class="profile-email">${escapeHTML(state.user.email || '')}</div>`}
        <div class="profile-title" data-live-stat="levelTitle">${title}</div>
      </div>
    </div>

    <div class="profile-block" data-profile-group="overview">
      <div class="profile-block-header">
        <span class="block-icon profile-icon" data-icon="sword" aria-hidden="true"></span>
        <span class="block-title">Боевые характеристики</span>
      </div>
      <div class="combat-stats">
        <div class="combat-stat">
          <div class="combat-stat-icon profile-icon" data-icon="sword" aria-hidden="true"></div>
          <div class="combat-stat-info">
            <div class="combat-stat-label">Базовый урон</div>
            <div class="combat-stat-value" data-live-stat="baseDamage">${formatBaseDamage(baseDamage)}</div>
          </div>
        </div>
        <div class="combat-stat">
          <div class="combat-stat-icon profile-icon" data-icon="burst" aria-hidden="true"></div>
          <div class="combat-stat-info">
            <div class="combat-stat-label">Текущий урон</div>
            <div class="combat-stat-value highlight" data-live-stat="finalDamage">${formatNumber(finalDamage)}</div>
          </div>
        </div>
        <div class="combat-stat">
          <div class="combat-stat-icon profile-icon" data-icon="target" aria-hidden="true"></div>
          <div class="combat-stat-info">
            <div class="combat-stat-label">Шанс крита</div>
            <div class="combat-stat-value" data-live-stat="critChance">${finalCritChance}%</div>
          </div>
        </div>
        <div class="combat-stat">
          <div class="combat-stat-icon profile-icon" data-icon="electric" aria-hidden="true"></div>
          <div class="combat-stat-info">
            <div class="combat-stat-label">Урон крита</div>
            <div class="combat-stat-value" data-live-stat="critDamage">${formatNumber(combat.critDamage)} · ${finalCritMultiplier}×</div>
          </div>
        </div>
      </div>
      <p class="combat-live-note">Текущий урон показан без случайных эффектов.</p>
    </div>

    <div class="profile-block" data-profile-group="overview">
      <div class="profile-block-header">
        <span class="block-icon profile-icon" data-icon="gift" aria-hidden="true"></span>
        <span class="block-title">Текущие бонусы</span>
      </div>
      <div class="bonuses-grid">
        <div class="bonus-card damage-bonus">
          <div class="bonus-card-icon profile-icon" data-icon="sword" aria-hidden="true"></div>
          <div class="bonus-card-label">Урон</div>
          <div class="bonus-card-value" data-live-stat="damageBonus">+${Math.round(totalDamageBonus * 100)}%</div>
        </div>
        <div class="bonus-card shard-bonus">
          <div class="bonus-card-icon profile-icon" data-icon="gem" aria-hidden="true"></div>
          <div class="bonus-card-label">Осколки</div>
          <div class="bonus-card-value" data-live-stat="shardBonus">+${Math.round(totalShardBonus * 100)}%</div>
        </div>
        <div class="bonus-card crit-chance-bonus">
          <div class="bonus-card-icon profile-icon" data-icon="target" aria-hidden="true"></div>
          <div class="bonus-card-label">Шанс крита</div>
          <div class="bonus-card-value" data-live-stat="critChanceBonus">+${Math.round(totalCritChanceBonus * 100)}%</div>
        </div>
        <div class="bonus-card crit-damage-bonus">
          <div class="bonus-card-icon profile-icon" data-icon="burst" aria-hidden="true"></div>
          <div class="bonus-card-label">Урон крита</div>
          <div class="bonus-card-value" data-live-stat="critDamageBonus">+${Math.round(totalCritDamageBonus * 100)}%</div>
        </div>
      </div>
    </div>

    <div class="profile-block" data-profile-group="effects"><div class="profile-block-header"><span class="block-icon profile-icon" data-icon="clock" aria-hidden="true"></span><span class="block-title">Действующие эффекты</span></div><div id="liveCombatEffects" class="live-combat-effects"></div><p class="combat-live-note">Обновляется в реальном времени. Случайные молнии и двойные криты указаны отдельно от обычного урона.</p></div>
    <div class="profile-block" data-profile-group="moons">
      <div class="profile-block-header">
        <span class="block-icon profile-icon" data-icon="starlight" aria-hidden="true"></span>
        <span class="block-title">Активные луны</span>
        <span class="block-counter">${activeMoons.length}/${maxSlots}</span>
      </div>
      <div class="active-moons-list">${activeMoonsHtml}</div>
    </div>

    <div class="profile-block" data-profile-group="moons">
      <div class="profile-block-header">
        <span class="block-icon profile-icon" data-icon="moonstone" aria-hidden="true"></span>
        <span class="block-title">Коллекция лун</span>
        <span class="block-counter">${ownedMoons.length}/${COLLECTION_ORDER.length}</span>
      </div>
      <div class="owned-moons-grid">${ownedMoonsHtml}</div>
    </div>

    <div class="profile-block" data-profile-group="moons">
      <div class="profile-block-header">
        <span class="block-icon profile-icon" data-icon="resonance" aria-hidden="true"></span>
        <span class="block-title">Активные синергии</span>
        <span class="block-counter">${activeSynergies.length}</span>
      </div>
      <div class="synergies-list">${synergiesHtml}</div>
    </div>

    <div class="profile-block" data-profile-group="stats">
      <div class="profile-block-header">
        <span class="block-icon profile-icon" data-icon="book" aria-hidden="true"></span>
        <span class="block-title">Статистика</span>
      </div>
      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-card-icon profile-icon" data-icon="pointer" aria-hidden="true"></div>
          <div class="stat-card-label">Всего кликов</div>
          <div class="stat-card-value" data-live-stat="lifetimeClicks">${formatNumber(data.total_clicks || 0)}</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-icon profile-icon" data-icon="pointer" aria-hidden="true"></div>
          <div class="stat-card-label">Кликов в прохождении</div>
          <div class="stat-card-value" data-live-stat="runClicks">${formatNumber(state.runClickCount ?? state.clickCount ?? 0)}</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-icon profile-icon" data-icon="eclipse" aria-hidden="true"></div>
          <div class="stat-card-label">Убито лун</div>
          <div class="stat-card-value" data-live-stat="moonKills" title="Убийства в текущем прохождении, включая боссов">${formatNumber(state.moonKills || 0)}</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-icon profile-icon" data-icon="burst" aria-hidden="true"></div>
          <div class="stat-card-label">Боссов</div>
          <div class="stat-card-value" data-live-stat="bossKills">${state.bossKills || 0}</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-icon profile-icon" data-icon="moonstone" aria-hidden="true"></div>
          <div class="stat-card-label">Лун</div>
          <div class="stat-card-value">${ownedMoons.length}</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-icon profile-icon" data-icon="resonance" aria-hidden="true"></div>
          <div class="stat-card-label">Слотов</div>
          <div class="stat-card-value" data-live-stat="slots">${maxSlots}/${getSlotLimit(state)}</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-icon profile-icon" data-icon="gem" aria-hidden="true"></div>
          <div class="stat-card-label">Всего осколков</div>
          <div class="stat-card-value" data-live-stat="shards">${formatMoney(getVisibleShards(data.shards))}</div>
        </div>
        <div class="stat-card casino-stat-card casino-stat-loss">
          <div class="stat-card-icon">📉</div>
          <div class="stat-card-label">Проиграно в казино</div>
          <div class="stat-card-value"><span data-live-stat="casinoLost">${formatMoney(getVisibleCasinoTotals(state.wheelEconomy).totalLost)}</span> 💎</div>
        </div>
        <div class="stat-card casino-stat-card casino-stat-win">
          <div class="stat-card-icon">📈</div>
          <div class="stat-card-label">Выиграно в казино</div>
          <div class="stat-card-value"><span data-live-stat="casinoWon">${formatMoney(getVisibleCasinoTotals(state.wheelEconomy).totalWon)}</span> 💎</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-icon profile-icon" data-icon="clock" aria-hidden="true"></div>
          <div class="stat-card-label">В игре</div>
          <div class="stat-card-value" data-live-stat="playTime">${formatTime(state.totalSecondsPlayed || 0)}</div>
        </div>
      </div>
    </div>
  `;
  updateLiveCombatProfile();
}

export function updateLiveCombatProfile(){
 const panel=document.getElementById('profilePanel'),tab=document.getElementById('profileTabContent');
 if(!panel||panel.classList.contains('hidden')||tab&&!tab.classList.contains('active'))return;
 const s=getCombatStats(state),pct=n=>(n*100).toLocaleString('ru-RU',{maximumFractionDigits:2})+'%';
 const equipment=getEquippedItems(state);
 if(equipment.length){
  s.finalDamage=state.finalDamage??s.finalDamage;
  s.critChance=state.finalCritChance??s.critChance;
  s.moonReward=state.moonReward??s.moonReward;
  s.ufoDamage=state.ufoDamage??s.ufoDamage;
  s.ufoInterval=state.ufoInterval??s.ufoInterval;
 }
 const values={bossKills:String(state.bossKills||0),levelLabel:'Ур. '+(state.currentLevel||1),levelTitle:getTitle(state.currentLevel||1),slots:(state.maxSlots||1)+'/'+getSlotLimit(state),shards:formatMoney(getVisibleShards(state.playerData?.shards)),playTime:formatTime(state.totalSecondsPlayed||0),casinoLost:formatMoney(getVisibleCasinoTotals(state.wheelEconomy).totalLost),casinoWon:formatMoney(getVisibleCasinoTotals(state.wheelEconomy).totalWon),lifetimeClicks:formatNumber(state.clickCount||0),runClicks:formatNumber(state.runClickCount??state.clickCount??0),moonKills:formatNumber(state.moonKills||0),baseDamage:formatBaseDamage(s.baseDamage),finalDamage:formatNumber(s.finalDamage),critChance:pct(s.critChance),
 critDamage:formatNumber(s.critDamage)+' · '+(s.critMultiplier*s.critTier/2*(s.firstStrikeMultiplier||1)).toLocaleString('ru-RU',{maximumFractionDigits:2})+'×'+(s.extraCritChance?' · '+pct(s.extraCritChance)+' → '+formatNumber(s.nextCritDamage):''),
 damageBonus:'+'+pct(s.damageBonus),shardBonus:'+'+pct(s.shardBonus),critChanceBonus:'+'+pct(s.critChanceBonus),critDamageBonus:'+'+pct(s.critDamageBonus)};
 for(const [key,text]of Object.entries(values)){const el=document.querySelector('[data-live-stat="'+key+'"]');if(el&&el.textContent!==text)el.textContent=text;}
 const rows=s.sources.filter(b=>b.damage||b.shards||b.crit||b.critDamage).map(b=>b.name+': '+[['урон',b.damage],['добыча',b.shards],['шанс крита',b.crit],['крит. урон',b.critDamage]].filter(([,v])=>v).map(([label,v])=>label+' +'+pct(v)).join(' · '));
 for(const item of equipment)rows.push(getItemProperties(item).map(formatItemProperty).join(' | '));
 if(s.echoChance){const full=Math.floor(s.echoChance),extra=s.echoChance-full;rows.push('Эхо выстрела: '+full+' гарант. повторов'+(extra?' · '+pct(extra)+' шанс ещё одного':'')+' · '+pct(s.echoDamage)+' урона');}
 if(state.pendingEchoes)rows.push('Ожидают эха: '+formatNumber(state.pendingEchoes)+' повторов');
 if(s.crystalsPerClick)rows.push('Кристалл за клик: +'+formatMoney(s.crystalsPerClick)+' 💎 за клик или выстрел тарелки');
 if(s.cloneTargets?.length)rows.push('Клон: '+s.cloneTargets.map(id=>MOON_TYPES[id].name+' ×'+getMoonPower(state,id).toLocaleString('ru-RU')).join(' · '));
 if(s.baseDamageBonus)rows.push('Космическая луна: +'+formatBaseDamage(s.baseDamageBonus)+' базового урона (уровень и убийства)');
 if(s.goldMultiplier!==1)rows.push('Золотая луна: награда ×'+s.goldMultiplier);
 if(s.fullCombo)rows.push('Полное комбо: бонус добычи активен');
 if(s.firstStrike)rows.push('Тень: первый ручной удар — гарантированный крит ×'+s.firstStrikeMultiplier.toLocaleString('ru-RU',{maximumFractionDigits:2})+' от обычного крита');
 if(s.nextPierce)rows.push('Лёд: следующий удар — пронзающий');
 if(s.execute)rows.push('Кровь: добивание босса активно');
 rows.push('За текущую луну: '+formatMoney(s.moonReward)+' 💎');
 if(state.ufoLevel)rows.push('Флот: '+s.ufoCount+' тарелок · '+formatNumber(s.ufoDamage)+' урона · интервал '+(s.ufoInterval/1000).toLocaleString('ru-RU')+' с · урон +'+pct(s.ufoDamageBonus)+' · крит '+pct(s.ufoCritChance)+(s.ufoChainEvery?' · цепь каждые '+s.ufoChainEvery+' выстрелов':''));
 const electric=(state.activeMoons||[]).includes('electric')?getMoonMechanicParams('electric',state.moonLevels?.electric||1):null;
 if(electric)rows.push('Молнии: случайные ×2 / ×5 / ×10; накопление неудач '+(state.runtime?._pityClicks||0));
 const target=document.getElementById('liveCombatEffects'),signature=JSON.stringify(rows);
 if(target&&target.dataset.signature!==signature){
  const icons={'Эхо выстрела':'resonance','Ожидают эха':'clock','Кристалл за клик':'gem','Клон':'resonance','Космическая луна':'comet','Золотая луна':'crown','Полное комбо':'burst','Тень':'eclipse','Лёд':'gem','Кровь':'burst','За текущую луну':'gem','Флот':'orbit','Молнии':'electric'};
  const metricIcons={'урон':'sword','добыча':'gem','шанс крита':'target','крит. урон':'burst'};
  target.replaceChildren();
  for(const text of rows){
   const split=text.indexOf(':'),title=split<0?text:text.slice(0,split),details=split<0?'Активно':text.slice(split+1).trim();
   const icon=icons[title]||'starlight';
   const tile=document.createElement('div');tile.className='combat-effect-tile';tile.tabIndex=0;tile.setAttribute('aria-label',title+': '+details);tile.title=title+': '+details;
   const heading=document.createElement('div');heading.className='combat-effect-heading';
   const symbol=document.createElement('span');symbol.className='combat-effect-symbol profile-icon';symbol.dataset.icon=icon;symbol.setAttribute('aria-hidden','true');
   const label=document.createElement('span');label.className='combat-effect-label';label.textContent=title;
   heading.append(symbol,label);tile.appendChild(heading);
   const formula=document.createElement('div');formula.className='combat-effect-formula';
   // Keep every value and separator visible; replace only metric names with recognizable symbols.
   const pieces=details.split(/(крит\. урон|шанс крита|добыча|урон)/gi);
   for(const piece of pieces){
    const key=piece.toLowerCase(),symbol=metricIcons[key];
    if(symbol){const metric=document.createElement('span');metric.className='combat-effect-metric profile-icon';metric.dataset.icon=symbol;metric.title=piece;metric.setAttribute('aria-label',piece);formula.appendChild(metric);}
    else formula.appendChild(document.createTextNode(piece));
   }
   tile.appendChild(formula);target.appendChild(tile);
  }
  target.dataset.signature=signature;
 }
}

function refreshLeaderOnlineMarkers(){
 const list=document.getElementById('leadersList');if(!list)return;
 for(const marker of list.querySelectorAll('[data-online-player]')){
  const online=db.leaderboardPresence?.isOnline(marker.dataset.onlinePlayer)||false;
  const ready=db.leaderboardPresence?.isReady?.()||false;
  marker.classList.toggle('is-online',online);
  marker.title=online?'В игре сейчас':ready?'Не в сети':'Проверяем онлайн…';
  marker.setAttribute('aria-label',online?'Онлайн':ready?'Не в сети':'Подключаем онлайн');
 }
}
let onlineListenerAttached=false;
// Tie the highlight and in-flight response to the account that opened the tab.
let leaderCache = null;

async function _updateLeaders() {
  if(!onlineListenerAttached&&db.leaderboardPresence){db.leaderboardPresence.subscribe(refreshLeaderOnlineMarkers);onlineListenerAttached=true;}
  const panel = document.getElementById('profilePanel');
  const tab = document.getElementById('leadersTabContent');
  if (!panel || panel.classList.contains('hidden') || !tab?.classList.contains('active')) return;
  const leadersList = document.getElementById('leadersList');
  const owner = state.user?.id;
  if (!leadersList || !owner) return;
  if (leaderCache?.owner !== owner) {
    leaderCache = { owner, updatedAt: 0, pending: false };
    leadersList.replaceChildren();
  }
  const cache = leaderCache;
  if (cache.pending || Date.now() - cache.updatedAt < 30000) return;

  try {
    cache.pending = true;
    const leaders = await db.getLeaders(CONSTANTS.LIMITS.MAX_LEADERS || 10);
    if (leaderCache !== cache || state.user?.id !== owner) return;
    cache.updatedAt = Date.now();

    if (!leaders || leaders.length === 0) {
      leadersList.innerHTML = '<div class="no-data">Нет данных</div>';
      return;
    }

    let html = '';
    leaders.forEach((p, i) => {
      const isMe = p.player_id ? p.player_id === owner : p.username === state.playerData?.username;
      const rankClass = i === 0 ? 'rank-gold' : (i === 1 ? 'rank-silver' : (i === 2 ? 'rank-bronze' : ''));
      html += `
        <div class="leader-item ${isMe ? 'is-me' : ''} ${rankClass}">
          <div class="leader-rank">${i + 1}</div>
          <div class="leader-name">${escapeHTML(p.username || 'Аноним')} <span class="leader-online-dot" data-online-player="${escapeHTML(p.player_id || '')}" title="Проверяем онлайн…" aria-label="Подключаем онлайн"></span></div>
          <div class="leader-level" title="Максимальный достигнутый уровень">Макс. ур. ${p.max_level || p.level || 0}</div>
          <div class="leader-clicks" aria-label="Кликов · ${formatNumber(p.total_clicks || 0)}"><span class="profile-icon" data-icon="pointer" aria-hidden="true"></span> ${formatNumber(p.total_clicks || 0)}</div>
        </div>
      `;
    });
    leadersList.innerHTML = html;
    refreshLeaderOnlineMarkers();
  } catch (error) {
    if (leaderCache !== cache || state.user?.id !== owner) return;
    console.error('[UI] Leaders error:', error);
    leadersList.innerHTML = '<div class="error-data">Ошибка загрузки</div>';
  } finally {
    cache.pending = false;
  }
}

// ============================================================
// ЗВЁЗДЫ
// ============================================================
export function createStars(count=300){renderStarfield(document.getElementById('stars'),count);}

// ============================================================
// КВЕСТЫ
// ============================================================
export function setQuestCategory(category) {
  currentQuestCategory = category;
  updateQuestUI();
}

let questPaintAt=0,questCategory='';
export function updateQuestUI() {
  if(document.getElementById('shopPanel')?.classList.contains('hidden')||!document.getElementById('questsTabContent')?.classList.contains('active'))return;
  const readyQuests=Object.entries(state.quests||{}).filter(([id,q])=>QUESTS[id]&&q.completed&&!q.claimed),collect=document.getElementById('claimAllQuestsBtn');
  if(collect){collect.disabled=!readyQuests.length||collect.dataset.pending==='1';collect.textContent=readyQuests.length?'Собрать все · '+readyQuests.length+' наград (+'+formatMoney(readyQuests.reduce((n,[id])=>n+getQuestPayout(QUESTS[id],state).total,0))+' 💎)':'Нет доступных наград';}
  if(Date.now()-questPaintAt<250&&questCategory===currentQuestCategory)return;questPaintAt=Date.now();questCategory=currentQuestCategory;
  const container = document.getElementById('questsList');
  if (!container) return;

  const quests = state.quests || {};
  
  let tabsHtml = '<div class="filter-tabs quest-tabs">';
  for (const [catId, cat] of Object.entries(QUEST_CATEGORIES)) {
    const isActive = currentQuestCategory === catId;
    tabsHtml += `
      <button class="filter-tab quest-tab ${isActive ? 'active' : ''}" 
              onclick="window.setQuestCategory('${catId}')"
              style="--tab-color: ${cat.color}">
        <span class="tab-icon">${cat.icon}</span>
        <span class="tab-name">${cat.name}</span>
      </button>
    `;
  }
  tabsHtml += '</div>';
  
  let listHtml = '<div class="quest-list">';
  let questCount = 0;
  
  for (const [id, q] of Object.entries(quests)) {
    const questData = QUESTS[id];
    if (!questData) continue;
    
    if (currentQuestCategory !== 'all' && questData.category !== currentQuestCategory) continue;
    
    questCount++;
    const progress = q.progress || 0;
    const target = q.target || 100;
    const percent = Math.min(100, Math.round((progress / target) * 100));
    const isCompleted = q.completed;
    const isClaimed = q.claimed;
    
    listHtml += `
      <div class="quest-card difficulty-${questData.difficulty} ${isCompleted ? 'completed' : ''} ${isClaimed ? 'claimed' : ''}">
        <div class="quest-header">
          <div class="quest-icon" style="background: ${questData.color}22; color: ${questData.color}">
            ${questData.icon}
          </div>
          <div class="quest-title-wrap">
            <div class="quest-name">${escapeHTML(questData.name)}</div>
            <div class="quest-category">${questData.categoryName}</div>
          </div>
          <div class="quest-difficulty difficulty-${questData.difficulty}">
            ${questData.difficulty === 'easy' ? 'Легко' : (questData.difficulty === 'medium' ? 'Средне' : 'Сложно')}
          </div>
        </div>
        <div class="quest-desc">${escapeHTML(questData.description)}</div>
        <div class="quest-progress">
          <div class="quest-progress-bar">
            <div class="quest-progress-fill" style="width: ${percent}%; background: ${questData.color}"></div>
          </div>
          <div class="quest-progress-text">${progress} / ${target}</div>
        </div>
        <div class="quest-footer">
          <div class="quest-reward">
            <span class="reward-label">Награда:</span>
            <span class="reward-value">💎 ${getQuestPayout(questData,state).base}</span>
            ${questData.bonusReward ? `<span class="bonus-reward">+${getQuestPayout(questData,state).bonus}</span>` : ''}
          </div>
          <div class="quest-status">
            ${isClaimed ? '<span class="status-claimed">✓ Получено</span>' :
              (isCompleted ? 
                `<button class="btn-claim" onclick="window.claimQuestReward('${id}')">Получить</button>` :
                `<span class="status-progress">${percent}%</span>`)}
          </div>
        </div>
      </div>
    `;
  }
  
  if (questCount === 0) {
    listHtml += '<div class="no-quests">В этой категории нет активных квестов</div>';
  }
  
  listHtml += '</div>';
  
  container.innerHTML = tabsHtml + listHtml;
}

// ============================================================
// ДОСТИЖЕНИЯ
// ============================================================
export function setAchievementCategory(category) {
  currentAchievementCategory = category;
  updateAchievementUI();
}

let achievementPaintAt=0,achievementCategory='';
export function updateAchievementUI() {
  if(document.getElementById('shopPanel')?.classList.contains('hidden')||!document.getElementById('achievementsTabContent')?.classList.contains('active'))return;
  const readyAchievements=Object.entries(ACHIEVEMENTS).flatMap(([id,def])=>def.tiers.filter(tier=>state.achievements?.[id]?.[tier.level]==='unclaimed')),collect=document.getElementById('claimAllAchievementsBtn');
  if(collect){collect.disabled=!readyAchievements.length||collect.dataset.pending==='1';collect.textContent=readyAchievements.length?'Собрать все · '+readyAchievements.length+' наград (+'+formatMoney(readyAchievements.reduce((n,tier)=>n+getProgressReward(tier.reward,state),0))+' 💎)':'Нет доступных наград';}
  if(Date.now()-achievementPaintAt<250&&achievementCategory===currentAchievementCategory)return;achievementPaintAt=Date.now();achievementCategory=currentAchievementCategory;
  const container = document.getElementById('achievementsList');
  if (!container) return;

  const achievements = state.achievements || {};
  
  let tabsHtml = '<div class="filter-tabs achievement-tabs">';
  for (const [catId, cat] of Object.entries(ACHIEVEMENT_CATEGORIES)) {
    const isActive = currentAchievementCategory === catId;
    tabsHtml += `
      <button class="filter-tab achievement-tab ${isActive ? 'active' : ''}" 
              onclick="window.setAchievementCategory('${catId}')">
        <span class="tab-icon">${cat.icon}</span>
        <span class="tab-name">${cat.name}</span>
      </button>
    `;
  }
  tabsHtml += '</div>';
  
  const grouped = {};
  for (const [id, ach] of Object.entries(ACHIEVEMENTS)) {
    if (currentAchievementCategory !== 'all' && ach.category !== currentAchievementCategory) continue;
    if (!grouped[ach.category]) {
      grouped[ach.category] = { name: ach.categoryName, icon: ach.icon, achievements: [] };
    }
    grouped[ach.category].achievements.push({ id, ...ach });
  }
  
  let listHtml = '<div class="achievement-list">';
  
  for (const [catId, group] of Object.entries(grouped)) {
    listHtml += `
      <div class="achievement-category">
        <div class="category-header">
          <span class="category-icon">${group.icon}</span>
          <span class="category-name">${group.name}</span>
        </div>
    `;
    
    for (const ach of group.achievements) {
      const achState = achievements[ach.id] || {};
      
      listHtml += `
        <div class="achievement-card">
          <div class="achievement-header">
            <div class="achievement-icon">${ach.icon}</div>
            <div class="achievement-info">
              <div class="achievement-title-group">
      `;
      
      ach.tiers.forEach((tier, idx) => {
        const tierState = achState[tier.level];
        const isAchieved = tierState === 'claimed';
        const isUnclaimed = tierState === 'unclaimed';
        
        const tierIcon = isAchieved ? 
          (tier.level === 'gold' ? '🥇' : (tier.level === 'silver' ? '🥈' : '🥉')) : 
          (isUnclaimed ? '🎁' : '🔒');
        
        listHtml += `
          <div class="achievement-tier tier-${tier.level} ${isAchieved ? 'achieved' : (isUnclaimed ? 'unclaimed' : 'locked')}">
            <span class="tier-medal">${tierIcon}</span>
            <div class="tier-info">
              <div class="tier-name">${escapeHTML(tier.name)}</div>
              <div class="tier-desc">${escapeHTML(tier.description)}</div>
              <div class="tier-reward">💎 ${getProgressReward(tier.reward,state)}</div>
            </div>
            ${isUnclaimed ? 
              `<button class="btn-claim-tier" onclick="window.claimAchievementReward('${ach.id}', '${tier.level}')">Получить</button>` 
              : ''}
          </div>
        `;
      });
      
      listHtml += `
              </div>
            </div>
          </div>
        </div>
      `;
    }
    
    listHtml += `</div>`;
  }
  
  if (Object.keys(grouped).length === 0) {
    listHtml += '<div class="no-achievements">Нет достижений в этой категории</div>';
  }
  
  listHtml += '</div>';
  
  container.innerHTML = tabsHtml + listHtml;
}

export function updateQuestAndAchievementUI(force=false) {
  if(force){questPaintAt=0;achievementPaintAt=0;}
  updateQuestUI();
  updateAchievementUI();
}
// ============================================================
// ОТОБРАЖЕНИЕ АКТИВНЫХ БАФОВ (БЕЗ МОРГАНИЙ)
// ============================================================
export function updateBuffsDisplay() {
  const container = document.getElementById('buffsContainer');
  if (!container) return;
  
  const buffs = window._activeBuffs || [];
  const structure=JSON.stringify(buffs.map(b=>[b.id,b.isPassive,b.timeLeft!=null,b.isReflection,b.cloneOf,b.name,b.icon]));
  if(buffs.length&&container._buffStructure===structure&&container.childElementCount){
    for(const buff of buffs){
      const card=container.querySelector('[data-buff-id="'+buff.id+'"]');if(!card)continue;
      let stateClass=buff.isPassive?'buff-passive':buff.isMaxed?'buff-maxed':buff.isActive?'buff-active':'buff-charging';
      if(buff.isConditional&&!buff.isActive)stateClass='buff-inactive';
      for(const cls of ['buff-passive','buff-maxed','buff-active','buff-charging','buff-inactive'])card.classList.toggle(cls,cls===stateClass);
      for(const [selector,text]of [['.buff-bonus',buff.bonus],['.buff-stacks',buff.value+'/'+buff.maxStacks],['.buff-timer',buff.timeLeft+'с']]){
        const el=card.querySelector(selector);if(el&&el.textContent!==text)el.textContent=text;
      }
      const timer=card.querySelector('.buff-timer');timer?.classList.toggle('buff-timer-warning',buff.timeLeft<=5);
      const progress=card.querySelector('.buff-progress-bar');if(progress){const transform='scaleX('+Math.max(0,Math.min(1,buff.progress/(buff.progressMax||1)))+')';if(progress.style.transform!==transform)progress.style.transform=transform;}
    }
    return;
  }
  container._buffStructure=structure;
  if (buffs.length === 0) {
    if (!container.classList.contains('buffs-empty')) {
      container.innerHTML = '';
      container._lastHTML = '';
      container.classList.add('buffs-empty');
      container.style.display = 'none';
    }
    window._lastBuffIds = new Set();
    return;
  }
  
  container.classList.remove('buffs-empty');
  container.style.display = 'flex';
  
  const currentBuffIds = new Set(buffs.map(b => b.id));
  const lastBuffIds = window._lastBuffIds || new Set();
  
  const newBuffIds = new Set();
  currentBuffIds.forEach(id => {
    if (!lastBuffIds.has(id)) newBuffIds.add(id);
  });
  
  window._lastBuffIds = currentBuffIds;
  
  let html = '';
  buffs.forEach(buff => {
    const progressPercent = buff.progressMax > 0 
      ? (buff.progress / buff.progressMax) * 100 
      : 0;
    
    let stateClass = 'buff-charging';
    if (buff.isPassive) {
      stateClass = 'buff-passive';
    } else if (buff.isMaxed) {
      stateClass = 'buff-maxed';
    } else if (buff.isActive) {
      stateClass = 'buff-active';
    }
    
    if (buff.isConditional && !buff.isActive) {
      stateClass = 'buff-inactive';
    }
    
    let timerHtml = '';
    if (buff.timeLeft !== null && buff.timeLeft !== undefined) {
      const timerClass = buff.timeLeft <= 5 ? 'buff-timer-warning' : '';
      timerHtml = `<div class="buff-timer ${timerClass}">${buff.timeLeft}с</div>`;
    }
    
    const progressHtml = !buff.isPassive ? `
      <div class="buff-progress">
        <div class="buff-progress-bar" style="transform:scaleX(${Math.max(0,Math.min(1,progressPercent/100))})"></div>
      </div>
      <div class="buff-stacks">${buff.value}/${buff.maxStacks}</div>
    ` : '';
    
    const isNew = newBuffIds.has(buff.id);
    const newClass = isNew ? 'buff-new' : '';
    
    html += `
      <div class="buff-card ${stateClass} ${newClass} ${buff.isReflection ? 'buff-reflection' : ''}" data-buff-id="${buff.id}"${buff.isReflection ? ' data-clone-of="'+buff.cloneOf+'"' : ''}>
        <div class="buff-header">
          <div class="buff-icon">${buff.icon}</div>
          <div class="buff-info">
            <div class="buff-name">${buff.name}</div>
            <div class="buff-bonus">${buff.bonus}</div>
          </div>
          ${timerHtml}
        </div>
        ${progressHtml}
      </div>
    `;
  });
  
  // Обновляем DOM только если HTML изменился
  if (container._lastHTML !== html) {
    container.innerHTML = html;
    container._lastHTML = html;
    
    if (newBuffIds.size > 0) {
      setTimeout(() => {
        container.querySelectorAll('.buff-new').forEach(el => {
          el.classList.remove('buff-new');
        });
      }, 500);
    }
  }
}
// ============================================================
// ЭКСПОРТ В WINDOW
// ============================================================
if (typeof window !== 'undefined') {
  window.updateProfileAndLeaders = updateProfileAndLeaders;
  window.updateShopUI = updateShopUI;
  window.updateQuestUI = updateQuestUI;
  window.updateAchievementUI = updateAchievementUI;
  window.updatePrestigeUI = updatePrestigeUI;
  window.updateQuestAndAchievementUI = updateQuestAndAchievementUI;
  window.updateTimerBar = updateTimerBar;
  window.updateBuffsDisplay = updateBuffsDisplay;  // ← ЭТА СТРОКА ОБЯЗАТЕЛЬНА
  window.showToast = showToast;
  window._setQuestCategory = setQuestCategory;
  window._setAchievementCategory = setAchievementCategory;
}

function _updateClickCrystalShop(){
 const level=state.clickCrystalLevel||0,cost=getClickCrystalCost(level),price=document.getElementById('clickCrystalPrice'),info=document.getElementById('clickCrystalInfo'),button=document.getElementById('buyClickCrystalBtn');
 if(price){price.textContent=formatPrice(cost)+' 💎';price.title=formatExact(cost)+' 💎';}
 if(info)info.textContent='Ур. '+level+' · '+formatMoney(level)+' → '+formatMoney(level+1)+' 💎 за клик';
 if(button)button.disabled=(getVisibleShards(state.playerData?.shards))<cost;
  const crystalMax=document.getElementById('buyClickCrystalBtnMax');if(crystalMax)crystalMax.disabled=button?.disabled??true;
}
let cloneControlKey='';
function _updateCloneControls(){
 const root=document.getElementById('cloneControls'),fields=document.getElementById('cloneTargetFields');if(!root||!fields)return;
 const enabled=(state.activeMoons||[]).includes('clone');root.classList.toggle('hidden',!enabled);if(!enabled)return;
 const key=JSON.stringify([state.activeMoons,state.moonLevels,state.cloneTargets,state.prestige?.upgrades?.cloneCopies]);if(key===cloneControlKey&&fields.childElementCount)return;cloneControlKey=key;
 const count=getCloneCopyLimit(state),targets=getCloneTargets(state);fields.replaceChildren();
 for(let i=0;i<count;i++){
  const label=document.createElement('label');label.textContent='Оригинал '+(i+1);
  const select=document.createElement('select');select.id='cloneOriginal'+i;
  for(const id of ['',...(state.activeMoons||[]).filter(id=>id!=='clone'&&id!=='eclipse')]){const option=document.createElement('option');option.value=id;option.textContent=id?MOON_TYPES[id].emoji+' '+MOON_TYPES[id].name+' · Ур. '+(state.moonLevels[id]||1):'Не выбран';select.appendChild(option);}
  select.value=targets[i]||'';label.appendChild(select);fields.appendChild(label);
 }
 const strength=getMoonMechanicParams('clone',state.moonLevels?.clone||1).pairScale;
 const summary=document.getElementById('cloneSummary');if(summary)summary.textContent='Оригинал и отражение: по '+Math.round(strength*100)+'% силы · отражений '+count;
}
