// ===== Initialization + Event Binding =====
import { state } from './state.js';
import { loadState, saveState } from './persistence.js';
import { applyTheme, cycleTheme } from './theme.js';
import { toast } from './toast.js';
import { createConv, renderConvList, getCurrentConv } from './conversations.js';
import { renderCharGrid, openCharEditor, saveChar, deleteChar, updateCharDisplay } from './characters.js';
import { renderWorldBook, openWbEditor, saveWbEntry, deleteWbEntry } from './worldbook.js';
import { renderStatus } from './status.js';
import { sendMessage } from './chat.js';
import { summarizeConversation } from './summary.js';
import { buildSystemPrompt } from './prompt.js';
import { openModal, closeModal } from './modals.js';
import { exportConversations, importConversations } from './export.js';
import { renderMessages, renderAll } from './render.js';
import { initMemory } from './memory.js';
import { PROVIDERS, renderModelList } from './providers.js';
import { renderProfileList, saveCurrentAsProfile, loadProfile, deleteProfile } from './profiles.js';

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);

// Haptic feedback helper (no-op on unsupported devices)
function haptic(pattern = 10) {
  if (navigator.vibrate) {
    try { navigator.vibrate(pattern); } catch (e) {}
  }
}

// Show backdrop overlay (mobile only)
function showBackdrop() {
  const bd = $('#backdrop');
  if (bd) bd.classList.add('show');
}
function hideBackdrop() {
  const bd = $('#backdrop');
  if (bd) bd.classList.remove('show');
}

// Open/close sidebar with backdrop + history support
function openSidebar() {
  $('#sidebar').classList.remove('collapsed');
  showBackdrop();
}
function closeSidebar() {
  $('#sidebar').classList.add('collapsed');
  hideBackdrop();
}

// Open/close status panel with backdrop
function openStatusPanel() {
  $('#statusPanel').classList.remove('collapsed');
  showBackdrop();
  renderStatus();
}
function closeStatusPanel() {
  $('#statusPanel').classList.add('collapsed');
  hideBackdrop();
}

// Close any open overlay (sidebar/status/menu/sheet/modals)
function closeAllOverlays() {
  closeSidebar();
  closeStatusPanel();
  closeHeaderMenu();
  closeMoreSheet();
  $$('.modal-overlay.show').forEach(m => m.classList.remove('show'));
  closeModal('worldBookModal');
  closeModal('promptPreviewModal');
  $('#memoryPanel')?.classList.remove('open');
}

// ===== Header overflow menu =====
function toggleHeaderMenu() {
  const menu = $('#headerMenu');
  const btn = $('#headerMenuBtn');
  if (!menu || !btn) return;
  const isOpen = menu.classList.toggle('show');
  btn.setAttribute('aria-expanded', String(isOpen));
  menu.setAttribute('aria-hidden', String(!isOpen));
  if (isOpen) haptic(8);
}
function closeHeaderMenu() {
  const menu = $('#headerMenu');
  const btn = $('#headerMenuBtn');
  if (!menu || !btn) return;
  menu.classList.remove('show');
  btn.setAttribute('aria-expanded', 'false');
  menu.setAttribute('aria-hidden', 'true');
}

// ===== Mobile "more" sheet =====
function openMoreSheet() {
  $('#moreSheetOverlay')?.classList.add('show');
  haptic(8);
}
function closeMoreSheet() {
  $('#moreSheetOverlay')?.classList.remove('show');
}

export async function init() {
  await loadState();
  applyTheme(state.settings.theme);
  renderAll();
  initMemory();

  // ===== Sidebar toggle =====
  $('#sidebarToggle').addEventListener('click', () => {
    haptic(8);
    if ($('#sidebar').classList.contains('collapsed')) openSidebar();
    else closeSidebar();
  });
  $('#sidebarClose').addEventListener('click', closeSidebar);

  // ===== Status panel toggle =====
  $('#statusToggle')?.addEventListener('click', () => {
    haptic(8);
    if ($('#statusPanel').classList.contains('collapsed')) openStatusPanel();
    else closeStatusPanel();
  });
  $('#statusClose').addEventListener('click', closeStatusPanel);

  // ===== Header overflow menu =====
  $('#headerMenuBtn').addEventListener('click', e => {
    e.stopPropagation();
    toggleHeaderMenu();
  });
  $$('.header-menu-item').forEach(item => {
    item.addEventListener('click', () => {
      const action = item.dataset.action;
      closeHeaderMenu();
      handleHeaderAction(action);
    });
  });

  // ===== Backdrop click closes overlays =====
  $('#backdrop').addEventListener('click', () => {
    closeSidebar();
    closeStatusPanel();
  });

  // ===== Summarize conversation =====
  $('#summarizeBtn')?.addEventListener('click', async () => {
    const conv = getCurrentConv();
    if (!conv) { toast('请先选择一个对话', 'error'); return; }
    if (conv.messages.length < 6) { toast('对话内容太少，无需总结', 'error'); return; }
    await summarizeConversation(conv);
    renderMessages();
  });

  // ===== New chat =====
  $('#newChatBtn').addEventListener('click', () => {
    haptic(10);
    if (!state.currentCharId) {
      openModal('charSelectModal');
      renderCharGrid();
    } else {
      createConv();
      closeSidebar();
    }
  });

  // ===== Chat form =====
  $('#chatForm').addEventListener('submit', e => { e.preventDefault(); sendMessage(); });

  // Textarea auto-resize
  const messageInput = $('#messageInput');
  messageInput.addEventListener('input', function () {
    this.style.height = 'auto';
    this.style.height = Math.min(this.scrollHeight, 140) + 'px';
  });

  // Enter to send (Shift+Enter for newline) — desktop only
  messageInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !isTouchDevice()) {
      e.preventDefault();
      sendMessage();
    }
  });

  // ===== Stop button =====
  $('#stopBtn').addEventListener('click', () => {
    haptic(15);
    if (state.abortController) state.abortController.abort();
  });

  // ===== Theme =====
  $('#themeBtn').addEventListener('click', () => { haptic(8); cycleTheme(); });

  // ===== Character select =====
  $('#charSelectBtn').addEventListener('click', () => { renderCharGrid(); openModal('charSelectModal'); });
  $('#charSelectClose').addEventListener('click', () => closeModal('charSelectModal'));

  // Click chat title area also opens char select
  $('#chatTitleArea').addEventListener('click', () => {
    renderCharGrid();
    openModal('charSelectModal');
  });

  // ===== Character editor =====
  $('#charEditorClose').addEventListener('click', () => closeModal('charEditorModal'));
  $('#ceCancel').addEventListener('click', () => closeModal('charEditorModal'));
  $('#ceSave').addEventListener('click', saveChar);
  $('#ceDelete').addEventListener('click', deleteChar);

  // ===== World book =====
  $('#worldBookBtn')?.addEventListener('click', () => { renderWorldBook(); openModal('worldBookModal'); });
  $('#wbClose').addEventListener('click', () => closeModal('worldBookModal'));
  $('#wbAddBtn').addEventListener('click', () => openWbEditor());

  // World book editor
  $('#wbEditorClose').addEventListener('click', () => closeModal('wbEditorModal'));
  $('#wbeCancel').addEventListener('click', () => closeModal('wbEditorModal'));
  $('#wbeSave').addEventListener('click', saveWbEntry);
  $('#wbeDelete').addEventListener('click', deleteWbEntry);

  // ===== Settings =====
  $('#settingsBtn').addEventListener('click', openSettingsModal);
  $('#settingsClose').addEventListener('click', () => closeModal('settingsModal'));

  // Provider change
  $('#setProvider').addEventListener('change', function () {
    const provider = this.value;
    const p = PROVIDERS[provider];
    if ($('#setApiBaseRow')) $('#setApiBaseRow').style.display = (provider === 'custom' || provider === 'ollama') ? '' : 'none';
    if ($('#modelHint')) $('#modelHint').textContent = p?.hint || '';
    if ($('#setApiKey')) $('#setApiKey').placeholder = provider === 'ollama' ? '无需 API Key' : 'sk-...';
    if ($('#modelListGroup')) $('#modelListGroup').style.display = 'none';
    if ($('#modelList')) $('#modelList').innerHTML = '';
    if (p?.baseUrl && provider !== 'custom') {
      $('#setApiBase').value = p.baseUrl;
    }
  });

  // Fetch models
  $('#fetchModelsBtn').addEventListener('click', async () => {
    const provider = $('#setProvider').value;
    const p = PROVIDERS[provider];
    if (!p) { toast('请先选择模型厂商', 'error'); return; }
    const apiKey = $('#setApiKey').value.trim();
    if (p.modelsUrl && provider !== 'ollama' && !apiKey && provider !== 'custom') {
      toast('请先填写 API Key', 'error');
      return;
    }
    const btn = $('#fetchModelsBtn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fa fa-spinner fa-spin"></i>';
    try {
      let models = [];
      if (p.modelsUrl) {
        const baseUrl = provider === 'custom' ? $('#setApiBase').value.trim() : p.baseUrl;
        const headers = {};
        if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
        const resp = await fetch(baseUrl + p.modelsUrl, { headers });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        models = (data.data || data.models || []).map(m => m.id || m.name).filter(Boolean).sort();
      }
      if (!models.length && p.models) models = p.models;
      if (!models.length) throw new Error('未找到可用模型');
      renderModelList(models, state.settings.model);
      toast(`已获取 ${models.length} 个模型`);
    } catch (err) {
      toast('获取失败: ' + err.message, 'error');
      if (p.models) renderModelList(p.models, state.settings.model);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa fa-refresh"></i>';
    }
  });

  // API Profiles
  $('#setProfile').addEventListener('change', function () { loadProfile(this.value); });
  $('#saveProfileBtn').addEventListener('click', saveCurrentAsProfile);
  $('#deleteProfileBtn').addEventListener('click', deleteProfile);

  $('#settingsSave').addEventListener('click', () => {
    const provider = $('#setProvider').value;
    const p = PROVIDERS[provider];
    state.settings.provider = provider;
    state.settings.apiKey = $('#setApiKey').value.trim();
    state.settings.apiBase = provider === 'custom' ? ($('#setApiBase').value.trim() || '') : (p?.baseUrl || '');
    state.settings.model = $('#setModel').value.trim() || 'gpt-4o';
    state.settings.temperature = parseFloat($('#setTemp').value) || 0.9;
    state.settings.maxTokens = parseInt($('#setMaxTokens').value) || 2048;
    state.settings.topP = parseFloat($('#setTopP').value) || 0.95;
    state.settings.fontSize = parseFloat($('#setFontSize').value) || 0.88;
    applyTheme($('#setTheme').value);
    document.documentElement.style.setProperty('--msg-font-size', state.settings.fontSize + 'rem');
    saveState();
    closeModal('settingsModal');
    toast('设置已保存');
  });

  // Narrative / OOC mode
  $('#narrativeBtn').addEventListener('click', function () {
    haptic(8);
    state.settings.narrativeMode = !state.settings.narrativeMode;
    this.classList.toggle('active', state.settings.narrativeMode);
    saveState();
    toast(state.settings.narrativeMode ? '叙事模式已开启' : '叙事模式已关闭');
  });
  $('#oocBtn').addEventListener('click', function () {
    haptic(8);
    state.settings.oocMode = !state.settings.oocMode;
    this.classList.toggle('active', state.settings.oocMode);
    saveState();
    toast(state.settings.oocMode ? 'OOC 模式已开启' : 'OOC 模式已关闭');
  });

  // Clear chat
  $('#clearChatBtn').addEventListener('click', () => {
    const conv = getCurrentConv();
    if (!conv) return;
    if (!confirm('确定清空当前对话？')) return;
    conv.messages = [];
    if (conv.charId) {
      const char = state.characters.find(c => c.id === conv.charId);
      if (char?.greeting) conv.messages.push({ role: 'assistant', content: char.greeting, name: char.name });
    }
    saveState();
    renderMessages();
    toast('对话已清空');
  });

  // Export & Import
  $('#exportBtn').addEventListener('click', exportConversations);
  $('#importBtn').addEventListener('click', () => $('#importFileInput').click());

  // Search
  let searchTimeout;
  $('#searchInput').addEventListener('input', e => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => renderConvList(e.target.value.trim()), 200);
  });

  // ===== Bottom nav =====
  $$('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      haptic(10);
      const panel = btn.dataset.panel;
      // Active state handling: clicking the active panel again closes its overlay
      if (panel === 'chat') {
        $$('.nav-item').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        closeStatusPanel();
        closeSidebar();
        return;
      }
      if (panel === 'status') {
        const isOpen = !$('#statusPanel').classList.contains('collapsed');
        if (isOpen) {
          closeStatusPanel();
          setActiveNav('chat');
        } else {
          $$('.nav-item').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          openStatusPanel();
        }
        return;
      }
      if (panel === 'chars') {
        renderCharGrid();
        openModal('charSelectModal');
        return;
      }
      if (panel === 'world') {
        renderWorldBook();
        openModal('worldBookModal');
        return;
      }
      if (panel === 'more') {
        openMoreSheet();
        return;
      }
    });
  });

  // More sheet item actions
  $$('.more-sheet-item').forEach(item => {
    item.addEventListener('click', () => {
      const action = item.dataset.action;
      closeMoreSheet();
      handleHeaderAction(action);
    });
  });
  $('#moreSheetOverlay')?.addEventListener('click', e => {
    if (e.target.id === 'moreSheetOverlay') closeMoreSheet();
  });

  // Close modals on overlay click
  $$('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', e => {
      if (e.target === overlay) overlay.classList.remove('show');
    });
  });
  $('#worldBookModal').addEventListener('click', e => {
    if (e.target.id === 'worldBookModal') closeModal('worldBookModal');
  });

  // Settings export/import (in settings modal)
  $('#exportAllBtn').addEventListener('click', exportConversations);
  $('#importAllBtn').addEventListener('click', () => $('#importFileInput').click());
  $('#importFileInput').addEventListener('change', e => {
    const file = e.target.files[0];
    if (file) {
      if (confirm('导入将覆盖当前所有数据，确定继续？')) {
        importConversations(file);
      }
    }
    e.target.value = '';
  });

  // Apply font size
  if (state.settings.fontSize) {
    document.documentElement.style.setProperty('--msg-font-size', state.settings.fontSize + 'rem');
  }

  // Set initial narrative/ooc button states
  if (state.settings.narrativeMode) $('#narrativeBtn').classList.add('active');
  if (state.settings.oocMode) $('#oocBtn').classList.add('active');

  // ===== System prompt preview =====
  $('#promptPreviewBtn')?.addEventListener('click', () => {
    const conv = getCurrentConv();
    const prompt = buildSystemPrompt(conv);
    $('#promptPreviewContent').textContent = prompt || '（未选择角色，无系统提示词）';
    openModal('promptPreviewModal');
  });
  $('#promptPreviewClose').addEventListener('click', () => closeModal('promptPreviewModal'));
  $('#promptPreviewCloseBtn').addEventListener('click', () => closeModal('promptPreviewModal'));
  $('#promptPreviewCopy').addEventListener('click', () => {
    navigator.clipboard.writeText($('#promptPreviewContent').textContent);
    toast('已复制系统提示词');
  });

  // ===== Empty state buttons =====
  $('#emptySelectCharBtn')?.addEventListener('click', () => { renderCharGrid(); openModal('charSelectModal'); });
  $('#emptyCreateCharBtn')?.addEventListener('click', () => openCharEditor());
  $('#emptySettingsBtn')?.addEventListener('click', openSettingsModal);

  // ===== Scroll button (auto-switches between top/bottom) =====
  const messagesContainer = $('#messages');
  const scrollTopBtn = $('#scrollTopBtn');
  if (messagesContainer && scrollTopBtn) {
    let nearBottom = true;
    const updateBtn = () => {
      const el = messagesContainer;
      const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      const distanceToTop = el.scrollTop;
      nearBottom = distanceToBottom < 80;
      // Show button if there is something to scroll to in either direction
      if (distanceToTop > 300 || distanceToBottom > 300) {
        scrollTopBtn.classList.add('show');
        // Arrow points to top if we're near the bottom, otherwise points down
        scrollTopBtn.innerHTML = nearBottom
          ? '<i class="fa fa-arrow-up"></i>'
          : '<i class="fa fa-arrow-down"></i>';
      } else {
        scrollTopBtn.classList.remove('show');
      }
    };
    messagesContainer.addEventListener('scroll', updateBtn, { passive: true });
    scrollTopBtn.addEventListener('click', () => {
      haptic(8);
      if (nearBottom) {
        messagesContainer.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        messagesContainer.scrollTo({ top: messagesContainer.scrollHeight, behavior: 'smooth' });
      }
    });
    // Initial state
    setTimeout(updateBtn, 100);
  }

  // ===== Voice input (Web Speech API) =====
  initVoiceInput();

  // ===== VisualViewport: keep input visible when soft keyboard opens (iOS Safari) =====
  if (window.visualViewport) {
    const vv = window.visualViewport;
    const onResize = () => {
      document.documentElement.style.setProperty('--vv-height', vv.height + 'px');
      // If textarea is focused, scroll into view
      const active = document.activeElement;
      if (active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT')) {
        active.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    };
    vv.addEventListener('resize', onResize);
    vv.addEventListener('scroll', onResize);
  }

  // ===== History API: back button closes overlays on mobile =====
  // Push an initial state so we have something to pop back to
  if (history.state === null) {
    history.replaceState({ initial: true }, '');
  }
  window.addEventListener('popstate', e => {
    // If any overlay is open, close it and intercept the back
    if (anyOverlayOpen()) {
      closeAllOverlays();
      // Re-push so we stay on the page
      history.pushState({ initial: true }, '');
      return;
    }
    // Otherwise, allow normal back navigation
  });

  // ===== Keyboard shortcuts (desktop) =====
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      // Closest first: header menu, more sheet, modals
      if ($('#headerMenu')?.classList.contains('show')) { closeHeaderMenu(); return; }
      if ($('#moreSheetOverlay')?.classList.contains('show')) { closeMoreSheet(); return; }
      if ($('#memoryPanel')?.classList.contains('open')) { $('#memoryPanel').classList.remove('open'); return; }
      if (anyModalOpen()) { $$('.modal-overlay.show').forEach(m => m.classList.remove('show')); closeModal('worldBookModal'); closeModal('promptPreviewModal'); return; }
      if (!$('#sidebar').classList.contains('collapsed')) { closeSidebar(); return; }
      if (!$('#statusPanel').classList.contains('collapsed')) { closeStatusPanel(); return; }
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
      e.preventDefault();
      if (!state.currentCharId) {
        openModal('charSelectModal');
        renderCharGrid();
      } else {
        createConv();
      }
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
      e.preventDefault();
      renderCharGrid();
      openModal('charSelectModal');
    }
    if ((e.ctrlKey || e.metaKey) && e.key === '/') {
      e.preventDefault();
      if ($('#sidebar').classList.contains('collapsed')) openSidebar();
      else closeSidebar();
    }
  });

  // Close header menu on outside click
  document.addEventListener('click', e => {
    if (!$('#headerMenu')?.classList.contains('show')) return;
    if (!e.target.closest('#headerMenu') && !e.target.closest('#headerMenuBtn')) {
      closeHeaderMenu();
    }
  });

  // ===== Register Service Worker =====
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

// Helper: settings modal opener (extracted so it can be triggered from multiple places)
function openSettingsModal() {
  const provider = state.settings.provider || 'deepseek';
  $('#setProvider').value = provider;
  $('#setApiKey').value = state.settings.apiKey;
  $('#setApiBase').value = state.settings.apiBase;
  $('#setModel').value = state.settings.model;
  $('#setTemp').value = state.settings.temperature;
  $('#setMaxTokens').value = state.settings.maxTokens;
  $('#setTopP').value = state.settings.topP;
  $('#setTheme').value = state.settings.theme;
  $('#setFontSize').value = state.settings.fontSize;
  const p = PROVIDERS[provider];
  if ($('#setApiBaseRow')) $('#setApiBaseRow').style.display = (provider === 'custom' || provider === 'ollama') ? '' : 'none';
  if ($('#modelHint')) $('#modelHint').textContent = p?.hint || '';
  renderProfileList();
  openModal('settingsModal');
}

// Centralized action handler for header menu + more sheet
function handleHeaderAction(action) {
  switch (action) {
    case 'worldbook':
      renderWorldBook();
      openModal('worldBookModal');
      break;
    case 'memory':
      $('#memoryPanel')?.classList.toggle('open');
      break;
    case 'summarize':
      $('#summarizeBtn')?.click();
      break;
    case 'prompt':
      $('#promptPreviewBtn')?.click();
      break;
    case 'status':
      if ($('#statusPanel').classList.contains('collapsed')) openStatusPanel();
      else closeStatusPanel();
      break;
    case 'theme':
      cycleTheme();
      break;
    case 'settings':
      openSettingsModal();
      break;
    case 'export':
      exportConversations();
      break;
    case 'import':
      $('#importFileInput').click();
      break;
    case 'clear':
      $('#clearChatBtn').click();
      break;
  }
}

function setActiveNav(panel) {
  $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.panel === panel));
}

function anyOverlayOpen() {
  if (!$('#sidebar').classList.contains('collapsed')) return true;
  if (!$('#statusPanel').classList.contains('collapsed')) return true;
  if ($('#headerMenu')?.classList.contains('show')) return true;
  if ($('#moreSheetOverlay')?.classList.contains('show')) return true;
  if ($('#memoryPanel')?.classList.contains('open')) return true;
  if (anyModalOpen()) return true;
  return false;
}

function anyModalOpen() {
  return !!document.querySelector('.modal-overlay.show') || $('#worldBookModal').classList.contains('show');
}

function isTouchDevice() {
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

function initVoiceInput() {
  const voiceBtn = $('#voiceBtn');
  if (!voiceBtn) return;

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) return; // Not supported, button stays hidden

  voiceBtn.style.display = ''; // Show button

  const recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.lang = 'zh-CN';

  let isRecording = false;

  voiceBtn.addEventListener('click', () => {
    haptic(10);
    if (isRecording) {
      recognition.stop();
      return;
    }
    try {
      recognition.start();
      isRecording = true;
      voiceBtn.classList.add('recording');
    } catch (e) {
      toast('语音识别启动失败', 'error');
    }
  });

  recognition.onresult = (event) => {
    const input = $('#messageInput');
    let transcript = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
    }
    input.value = transcript;
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 140) + 'px';
  };

  recognition.onend = () => {
    isRecording = false;
    voiceBtn.classList.remove('recording');
  };

  recognition.onerror = (event) => {
    isRecording = false;
    voiceBtn.classList.remove('recording');
    if (event.error !== 'aborted') {
      toast('语音识别错误: ' + event.error, 'error');
    }
  };
}
