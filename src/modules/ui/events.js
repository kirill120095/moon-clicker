import { fortuneWheel } from './moon-wheel-v2.js';
// ============================================================
// ОБРАБОТЧИКИ СОБЫТИЙ - С НОВЫМИ ФУНКЦИЯМИ
// ============================================================
import { handleLogin, handleRegister, handleLogout, handleResetProgress } from '../auth/auth.js';
import { gameEngine } from '../game/game.js';
import { CONSTANTS } from '../../core/constants.js';
import { appState, state } from '../../core/state.js';
import { showToast, selectMoonCard } from './renderer.js';
import { initMoonPortraits } from './moon-portraits.js';
import { initObservatory } from './observatory.js';
import { initAppearance } from './appearance.js';

// ============================================================
// 🌍 ГЛОБАЛЬНЫЕ ФУНКЦИИ ДЛЯ onclick В HTML
// ============================================================

if (typeof window !== 'undefined') {
  /**
   * TOGGLE панели
   */
  window.togglePanel = (panelId) => {
    const panel = document.getElementById(panelId);
    if (!panel) return;

    const isOpen = !panel.classList.contains('hidden');
    
    if (isOpen) {
      window.closePanel(panelId);
    } else {
      if (window.matchMedia('(max-width: 899px)').matches) {
        const other = panelId === 'profilePanel' ? 'shopPanel' : 'profilePanel';
        if (!document.getElementById(other)?.classList.contains('hidden')) window.closePanel(other);
      }
      panel.classList.remove('hidden');
      updateToggleButton(panelId, true);
      refreshPanelOnOpen(panelId);
    }
  };

  function updateToggleButton(panelId, isOpen) {
    if (panelId === 'profilePanel') {
      const btn = document.getElementById('profileToggleBtn');
      if (btn) {btn.classList.toggle('panel-open', isOpen);btn.setAttribute('aria-expanded', String(isOpen));}
    } else if (panelId === 'shopPanel') {
      const btn = document.getElementById('shopToggleBtn');
      if (btn) {btn.classList.toggle('panel-open', isOpen);btn.setAttribute('aria-expanded', String(isOpen));}
    }
  }

  function refreshPanelOnOpen(panelId) {
    if (panelId === 'profilePanel') {
      gameEngine.refreshInventory?.();
      if (window.updateProfileAndLeaders) window.updateProfileAndLeaders();
    } else if (panelId === 'shopPanel') {
      gameEngine.refreshLunarLuck?.();
      if(document.querySelector('#shopPanel .panel-tab.active')?.dataset.tab==='fortune')fortuneWheel.open();
      if (window.updateShopUI) window.updateShopUI();
      if (window.updateQuestUI) window.updateQuestUI();
      if (window.updateAchievementUI) window.updateAchievementUI();
    }
  }

  window.closeAllPanels = () => {
    fortuneWheel.close();
    gameEngine.closeEquipmentPicker?.();
    document.querySelectorAll('.panel').forEach(p => p.classList.add('hidden'));
    updateToggleButton('profilePanel', false);
    updateToggleButton('shopPanel', false);
  };

  window.closePanel = (panelId) => {
    if(panelId==='shopPanel')fortuneWheel.close();
    if(panelId==='profilePanel')gameEngine.closeEquipmentPicker?.();
    const panel = document.getElementById(panelId);
    if (panel) {
      panel.classList.add('hidden');
      updateToggleButton(panelId, false);
    }
  };

  window.closeModal = (modalId) => {
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.add('hidden');
  };

  /**
   * Переключение вкладок
   */
  window.switchProfileTab = (tabName) => {
    const panel = document.getElementById('profilePanel');
    if (!panel) return;
    
    panel.querySelectorAll('.panel-tab').forEach(tab => {
      tab.classList.toggle('active', tab.dataset.tab === tabName);
    });
    
    panel.querySelectorAll('.tab-content').forEach(content => {
      content.classList.remove('active');
    });
    
    const targetContent = document.getElementById(`${tabName}TabContent`);
    if (targetContent) targetContent.classList.add('active');

    panel.querySelector('.panel-content').scrollTop = 0;
    if(tabName==='inventory')gameEngine.refreshInventory?.();
    else gameEngine.closeEquipmentPicker?.();
    
    if (tabName === 'leaders' || tabName === 'profile') {
      if (window.updateProfileAndLeaders) window.updateProfileAndLeaders();
    }
  };

  window.switchShopTab = (tabName) => {
    if(tabName==='fortune'&&!fortuneWheel.allowed){
      if(state.user?.id){fortuneWheel.connect(true);}else{showToast('Сначала войдите в аккаунт','info');return;}
    }
    fortuneWheel.close();
    const panel = document.getElementById('shopPanel');
    if (!panel) return;
    
    panel.querySelectorAll('.panel-tab').forEach(tab => {
      tab.classList.toggle('active', tab.dataset.tab === tabName);
    });
    
    panel.querySelectorAll('.tab-content').forEach(content => {
      content.classList.remove('active');
    });
    
    const targetContent = document.getElementById(`${tabName}TabContent`);
    if (targetContent) targetContent.classList.add('active');
    
    if(tabName==='fortune'){
      try{fortuneWheel.open();}catch(error){console.error('[Fortune] Ошибка открытия',error);showToast('Ошибка открытия рулетки: '+error.message,'warning');}
    }
    else if (tabName === 'shop' || tabName === 'moons') {
      if (tabName === 'moons') panel.querySelector('.panel-content').scrollTop = 0;
      if (window.updateShopUI) window.updateShopUI();
    } else if (tabName === 'prestige') {
      if(window.updatePrestigeUI)window.updatePrestigeUI();
    } else if (tabName === 'quests') {
      if (window.updateQuestUI) window.updateQuestUI();
    } else if (tabName === 'achievements') {
      if (window.updateAchievementUI) window.updateAchievementUI();
    }
  };

  /**
   * Активация/деактивация луны
   */
  window.toggleMoonActive = (moonId) => {
    if (window.gameEngine && window.gameEngine.toggleMoonActive) {
      window.gameEngine.toggleMoonActive(moonId);
    }
  };

  window.claimQuestReward = async (questId) => {
    if (window.gameEngine && window.gameEngine.claimQuestReward) {
      await window.gameEngine.claimQuestReward(questId);
    }
  };

  window.claimAchievementReward = async (achId, tierLevel) => {
    if (window.gameEngine && window.gameEngine.claimAchievementReward) {
      await window.gameEngine.claimAchievementReward(achId, tierLevel);
    }
  };

  window.setQuestCategory = (category) => {
    if (window._setQuestCategory) window._setQuestCategory(category);
  };

  window.setAchievementCategory = (category) => {
    if (window._setAchievementCategory) window._setAchievementCategory(category);
  };

  // ============================================================
  // НОВОЕ: Управление уровнем (фиксация и откат)
  // ============================================================
  window.toggleLevelLock = () => window.gameEngine?.toggleLevelLock();

  window.rollbackLevel = async () => {
    if (window.gameEngine && window.gameEngine.rollbackLevel) {
      await window.gameEngine.rollbackLevel();
    }
  };

  // ============================================================
  // НОВОЕ: Тестовый режим с паролем
  // ============================================================
  window.showPasswordModal = () => {
    if (state.testMode) {
      // Если уже включён - просто выключаем
      window.gameEngine.toggleTestMode();
      return;
    }
    
    const modal = document.getElementById('passwordModal');
    if (modal) {
      modal.classList.remove('hidden');
      const input = document.getElementById('testModePassword');
      if (input) {
        input.value = '';
        input.focus();
      }
      const errorEl = document.getElementById('passwordError');
      if (errorEl) errorEl.classList.remove('show');
    }
  };

  window.closePasswordModal = () => {
    const modal = document.getElementById('passwordModal');
    if (modal) modal.classList.add('hidden');
  };

  window.submitTestModePassword = () => {
    window.closePasswordModal();
    showToast('Тестовый режим отключён в защищённом сезоне','info');
  };

  // Обработка Enter в поле пароля
  document.addEventListener('DOMContentLoaded', () => {
    const passwordInput = document.getElementById('testModePassword');
    if (passwordInput) {
      passwordInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          window.submitTestModePassword();
        }
      });
    }
  });

  // ============================================================
  // НОВОЕ: Модалка Сверхновой
  // ============================================================
  window.showSupernovaModal = () => {
    const modal = document.getElementById('supernovaModal');
    if (modal) modal.classList.remove('hidden');
  };

  window.closeSupernovaModal = () => {
    const modal = document.getElementById('supernovaModal');
    if (modal) modal.classList.add('hidden');
  };

  console.log('[Events] Global functions registered');
}

// ============================================================
// 🎯 ИНИЦИАЛИЗАЦИЯ ADD EVENT LISTENER
// ============================================================
export function initEvents() {
  initMoonPortraits(selectMoonCard);
  initAppearance();
  initObservatory();
  document.getElementById('applyCloneTargets')?.addEventListener('click',()=>{
   const targets=[...document.querySelectorAll('#cloneTargetFields select')].map(el=>el.value).filter(Boolean);
   gameEngine.setCloneTargets(targets);
  });
  document.addEventListener('click',e=>{const button=e.target.closest?.('[data-prestige-upgrade],[data-ascend]');if(!button||button.disabled)return;if(button.hasAttribute('data-ascend'))gameEngine.ascend();else gameEngine.buyPrestige(button.dataset.prestigeUpgrade,button.dataset.buyMax==='true');});
  console.log('[Events] Инициализация...');

  // Кнопки авторизации
  const loginBtn = document.getElementById('loginBtn');
  const registerBtn = document.getElementById('registerBtn');
  const logoutBtn = document.getElementById('logoutBtn');
  const resetBtn = document.getElementById('resetBtn');

  if (loginBtn) {
    loginBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      await handleLogin();
    });
  }

  if (registerBtn) {
    registerBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      await handleRegister();
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      await handleLogout();
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      await handleResetProgress();
    });
  }

  // Клик по луне
  const moonWrapper = document.getElementById('moonWrapper');
  if (moonWrapper) {
    moonWrapper.addEventListener('click', (e) => {
      if (gameEngine && gameEngine.handleClick) {
        gameEngine.handleClick(e);
      }
    });

    moonWrapper.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (gameEngine && gameEngine.handleClick) {
        const touch = e.touches[0];
        const syntheticEvent = {
          clientX: touch.clientX,
          clientY: touch.clientY,
          preventDefault: () => {},
          stopPropagation: () => {}
        };
        gameEngine.handleClick(syntheticEvent);
      }
    }, { passive: false });
  }

  // Enter в форме авторизации
  const authPassword = document.getElementById('authPassword');
  if (authPassword) {
    authPassword.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (loginBtn) loginBtn.click();
      }
    });
  }

  console.log('[Events] Инициализация завершена');
}
