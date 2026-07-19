// ===== Chat Core: send, stream, status parse =====
import { state, getStatusData } from './state.js';
import { saveState } from './persistence.js';
import { toast } from './toast.js';
import { buildSystemPrompt, buildWorldBookInjection } from './prompt.js';
import { renderMessages } from './render.js';
import { renderStatus } from './status.js';
import { getCurrentConv, createConv, saveCurrentDraft } from './conversations.js';
import { summarizeConversation, SUMMARY_THRESHOLD } from './summary.js';
import { renderMarkdown, stripStatusBlock } from './markdown.js';

const $ = s => document.querySelector(s);

let _autoScroll = true;

export function parseStatusFromReply(text) {
  if (!text) return false;
  const regex = /```(?:python)?\s*\n([\s\S]*?)```/g;
  let match;
  let blockFound = false;
  while ((match = regex.exec(text)) !== null) {
    blockFound = true;
    const block = match[1];
    const lines = block.split('\n').filter(l => l.trim() && !l.trim().startsWith('#'));
    for (const line of lines) {
      let colonIdx = line.indexOf('：');
      let colonChar = '：';
      if (colonIdx === -1) {
        colonIdx = line.indexOf(':');
        colonChar = ':';
      }
      if (colonIdx === -1) continue;
      const key = line.slice(0, colonIdx).trim();
      const val = line.slice(colonIdx + 1).trim();
      if (!key || !val) continue;

      let found = false;
      for (const secKey of ['world', 'character', 'inventory', 'custom']) {
        const items = getStatusData()[secKey];
        if (!items) continue;
        const item = items.find(i => i.label === key);
        if (item) {
          if (item.type === 'bar' && /^\s*\d+\s*\/\s*\d+\s*$/.test(val)) {
            const parts = val.split('/');
            item.value = parseInt(parts[0]) || item.value;
            item.max = parseInt(parts[1]) || item.max;
          } else if (item.type === 'bar' && /^\s*\d+\s*$/.test(val)) {
            item.value = Math.min(item.max || 100, parseInt(val) || item.value);
          } else {
            item.value = val;
          }
          found = true;
          break;
        }
      }

      if (!found) {
        const isBar = /^\d+\s*\/\s*\d+$/.test(val.trim());
        const newItem = {
          id: 'auto_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          label: key,
          color: '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0')
        };
        if (isBar) {
          const parts = val.split('/');
          newItem.value = parseInt(parts[0]) || 0;
          newItem.max = parseInt(parts[1]) || 100;
          newItem.type = 'bar';
        } else {
          newItem.value = val;
        }
        let targetSec = 'custom';
        if (['时间', '地点', '场景', '天气', '主角情绪', '月相'].includes(key)) targetSec = 'world';
        else if (key.includes('好感') || key.includes('欲望') || key.includes('信任') || key.includes('警戒') || key.includes('心情') || key.includes('状态') || key.includes('醉意') || key.includes('命运值') || /（/.test(key)) targetSec = 'character';
        else if (['穿着', '发型', '配饰', '武器', '主角穿着'].includes(key)) targetSec = 'inventory';
        getStatusData()[targetSec].push(newItem);
      }
    }
  }
  return blockFound;
}

function isNearBottom(container, threshold = 100) {
  return container.scrollHeight - container.scrollTop - container.clientHeight < threshold;
}

export function setupScrollHandler() {
  const container = $('#messages');
  if (!container) return;
  container.addEventListener('scroll', () => {
    _autoScroll = isNearBottom(container, 150);
    const scrollTopBtn = $('#scrollTopBtn');
    if (scrollTopBtn) {
      scrollTopBtn.classList.toggle('show', container.scrollTop > 300);
    }
  });
}

function scrollToBottom(force = false) {
  const container = $('#messages');
  if (!container) return;
  if (force || _autoScroll) {
    requestAnimationFrame(() => {
      container.scrollTop = container.scrollHeight;
    });
  }
}

export async function sendMessage() {
  const input = $('#messageInput');
  const text = input.value.trim();
  if (!text || state.streaming) return;

  if (!state.settings.apiKey && state.settings.provider !== 'ollama') {
    toast('请先在设置中配置 API Key', 'error');
    $('#settingsBtn').click();
    return;
  }
  if (!state.settings.apiBase) {
    toast('请先配置 API 地址', 'error');
    $('#settingsBtn').click();
    return;
  }

  let conv = getCurrentConv();
  if (!conv) {
    createConv();
    conv = getCurrentConv();
  }
  if (!conv) return;

  let finalText = text;
  if (state.settings.oocMode) {
    finalText = `(OOC: ${text})`;
  }

  const editIdx = _editIdx;
  _editIdx = null;
  if (editIdx !== null && editIdx >= 0 && editIdx < conv.messages.length) {
    conv.messages = conv.messages.slice(0, editIdx);
  }
  conv.messages.push({ role: 'user', content: finalText, timestamp: Date.now() });

  input.value = '';
  input.style.height = 'auto';
  saveCurrentDraft('');
  _autoScroll = true;
  renderMessages();
  saveState();

  const systemPrompt = buildSystemPrompt(conv);
  const wbInjection = buildWorldBookInjection(text);

  const messages = [];
  if (systemPrompt) messages.push({ role: 'system', content: systemPrompt + wbInjection });

  if (conv.summary) {
    messages.push({ role: 'system', content: `【之前对话摘要】\n${conv.summary}` });
  }

  const history = conv.messages.slice(-30);
  history.forEach(m => {
    messages.push({ role: m.role, content: stripStatusBlock(m.content).clean });
  });

  if (state.settings.narrativeMode) {
    messages.push({ role: 'system', content: '【叙事模式】当前为叙事模式，请用第三人称叙述视角推进剧情，重点描写环境、氛围和角色动作。' });
  }

  state.streaming = true;
  $('#sendBtn').style.display = 'none';
  $('#stopBtn').style.display = 'flex';
  showTyping();
  _autoScroll = true;
  scrollToBottom(true);

  let assistantMsg = '';
  let aborted = false;
  let hadError = false;

  try {
    state.abortController = new AbortController();
    const response = await fetch(`${state.settings.apiBase}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${state.settings.apiKey}`
      },
      body: JSON.stringify({
        model: state.settings.model,
        messages,
        temperature: state.settings.temperature,
        max_tokens: state.settings.maxTokens,
        top_p: state.settings.topP,
        stream: true
      }),
      signal: state.abortController.signal
    });

    if (!response.ok) {
      let errMsg = `API 错误 (${response.status})`;
      try {
        const errData = await response.json();
        errMsg = errData.error?.message || errData.message || errMsg;
      } catch (e) {}
      throw new Error(errMsg);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const data = line.slice(6).trim();
        if (data === '[DONE]') break;
        try {
          const parsed = JSON.parse(data);
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            assistantMsg += delta;
            updateStreamingMessage(assistantMsg);
          }
        } catch (e) {}
      }
    }

  } catch (err) {
    if (err.name === 'AbortError') {
      aborted = true;
    } else {
      hadError = true;
      toast(err.message, 'error');
      if (!assistantMsg.trim()) {
        conv.messages.pop();
        saveState();
        renderMessages();
      }
    }
  } finally {
    state.streaming = false;
    state.abortController = null;
    $('#sendBtn').style.display = '';
    $('#stopBtn').style.display = 'none';
    hideTyping();

    if (assistantMsg.trim()) {
      let content = assistantMsg;
      if (aborted) content += '\n\n[已停止生成]';
      else if (hadError) content += '\n\n[连接中断，部分内容可能不完整]';
      conv.messages.push({ role: 'assistant', content, name: conv.charName, timestamp: Date.now() });
      const { status } = stripStatusBlock(assistantMsg);
      const blockFound = !!status || parseStatusFromReply(assistantMsg);
      state.needsStatusReminder = !blockFound;
      saveState();
      renderMessages();
      renderStatus();
      scrollToBottom(true);

      if (!aborted && conv.messages.length >= SUMMARY_THRESHOLD) {
        summarizeConversation(conv).then(() => {
          renderMessages();
        });
      }
    } else {
      const streamingEl = $('#messages')?.querySelector('.streaming-msg');
      if (streamingEl) streamingEl.remove();
    }
  }
}

let _editIdx = null;

export function isEditing() {
  return _editIdx !== null;
}

export function cancelEdit() {
  if (_editIdx === null) return false;
  _editIdx = null;
  const input = $('#messageInput');
  if (input) {
    input.value = '';
    input.style.height = 'auto';
    saveCurrentDraft('');
  }
  toast('已取消编辑');
  return true;
}

export function editMessage(idx) {
  const conv = getCurrentConv();
  if (!conv || idx < 0 || idx >= conv.messages.length) return;
  const msg = conv.messages[idx];
  if (msg.role !== 'user') return;
  const input = $('#messageInput');
  input.value = stripStatusBlock(msg.content).clean.replace(/^\(OOC: /, '').replace(/\)$/, '');
  input.focus();
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  _editIdx = idx;
  saveCurrentDraft(input.value);
}

export function regenMessage(idx) {
  const conv = getCurrentConv();
  if (!conv || idx < 0 || idx >= conv.messages.length) return;
  if (state.streaming) return;
  const msg = conv.messages[idx];
  if (msg.role !== 'assistant') return;
  let userIdx = idx - 1;
  while (userIdx >= 0 && conv.messages[userIdx].role !== 'user') userIdx--;
  if (userIdx < 0) return;
  const userMsg = conv.messages[userIdx];
  const userText = stripStatusBlock(userMsg.content).clean.replace(/^\(OOC: /, '').replace(/\)$/, '');
  conv.messages = conv.messages.slice(0, userIdx);
  const input = $('#messageInput');
  input.value = userText;
  localStorage.removeItem('huanjing-draft');
  _editIdx = userIdx;
  _autoScroll = true;
  renderMessages();
  saveState();
  sendMessage();
}

export function deleteMessage(idx) {
  const conv = getCurrentConv();
  if (!conv || idx < 0 || idx >= conv.messages.length) return;
  conv.messages.splice(idx, 1);
  saveState();
  renderMessages();
  toast('消息已删除');
}

export function copyMessage(idx) {
  const conv = getCurrentConv();
  if (!conv) return;
  const text = stripStatusBlock(conv.messages[idx]?.content || '').clean;
  navigator.clipboard.writeText(text);
  toast('已复制');
}

function showTyping() {
  const container = $('#messages');
  const existing = container.querySelector('.typing-wrapper');
  if (existing) return;
  const div = document.createElement('div');
  div.className = 'msg ai typing-wrapper';
  const conv = getCurrentConv();
  const char = state.characters.find(c => c.id === (conv?.charId || state.currentCharId));
  div.innerHTML = `
    <div class="msg-avatar" style="background:var(--primary-soft);color:var(--primary)">${char?.avatar || '?'}</div>
    <div class="msg-bubble" style="background:var(--surface);border:1px solid var(--border)">
      <div class="typing"><div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div></div>
    </div>
  `;
  container.appendChild(div);
  scrollToBottom();
}

function hideTyping() {
  const el = $('#messages')?.querySelector('.typing-wrapper');
  if (el) el.remove();
}

let _lastRenderLen = 0;
function updateStreamingMessage(text) {
  const container = $('#messages');
  let wrapper = container.querySelector('.streaming-msg');
  if (!wrapper) {
    hideTyping();
    const conv = getCurrentConv();
    const char = state.characters.find(c => c.id === (conv?.charId || state.currentCharId));
    wrapper = document.createElement('div');
    wrapper.className = 'msg ai streaming-msg';
    wrapper.innerHTML = `
      <div class="msg-avatar" style="background:var(--primary-soft);color:var(--primary)">${char?.avatar || '?'}</div>
      <div>
        <div class="msg-name">${char?.name || 'AI'}</div>
        <div class="msg-bubble"><div class="markdown-content"></div></div>
      </div>
    `;
    container.appendChild(wrapper);
    _lastRenderLen = 0;
  }
  const content = wrapper.querySelector('.markdown-content');
  const { clean } = stripStatusBlock(text);
  if (Math.abs(clean.length - _lastRenderLen) > 3 || clean.length < 50) {
    content.innerHTML = renderMarkdown(clean);
    _lastRenderLen = clean.length;
  }
  content.classList.add('streaming-cursor');
  scrollToBottom();
}

export function formatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const h = d.getHours().toString().padStart(2, '0');
  const m = d.getMinutes().toString().padStart(2, '0');
  if (isToday) return `${h}:${m}`;
  const mo = (d.getMonth() + 1).toString().padStart(2, '0');
  const dd = d.getDate().toString().padStart(2, '0');
  return `${mo}-${dd} ${h}:${m}`;
}
