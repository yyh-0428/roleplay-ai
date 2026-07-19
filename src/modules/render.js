// ===== Message Rendering =====
import { state } from './state.js';
import { saveState } from './persistence.js';
import { renderMarkdown, stripStatusBlock } from './markdown.js';
import { sendMessage, editMessage, deleteMessage, copyMessage, formatTime, regenMessage } from './chat.js';
import { getCurrentConv, renderConvList } from './conversations.js';
import { updateCharDisplay, renderCharGrid, openCharEditor } from './characters.js';
import { renderStatus } from './status.js';
import { renderWorldBook } from './worldbook.js';
import { openModal } from './modals.js';

const $ = s => document.querySelector(s);

function createEmptyState() {
  const div = document.createElement('div');
  div.className = 'empty-state';
  div.id = 'emptyState';
  div.innerHTML = '<i class="fa fa-magic"></i><p>选择一个角色开始冒险</p><p class="sub">点击左上角选择角色，或创建你自己的角色</p><div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;justify-content:center"><button class="btn btn-secondary" id="emptySelectCharBtn" style="font-size:.75rem"><i class="fa fa-user"></i> 选择角色</button><button class="btn btn-secondary" id="emptyCreateCharBtn" style="font-size:.75rem"><i class="fa fa-plus"></i> 创建角色</button><button class="btn btn-secondary" id="emptySettingsBtn" style="font-size:.75rem"><i class="fa fa-cog"></i> 配置 API</button></div><p class="sub" style="margin-top:12px;font-size:.68rem">快捷键: Ctrl+N 新建 · Ctrl+K 选角色 · Ctrl+/ 侧边栏 · Esc 关闭弹窗</p>';
  div.querySelector('#emptySelectCharBtn')?.addEventListener('click', () => { renderCharGrid(); openModal('charSelectModal'); });
  div.querySelector('#emptyCreateCharBtn')?.addEventListener('click', () => openCharEditor());
  div.querySelector('#emptySettingsBtn')?.addEventListener('click', () => document.getElementById('settingsBtn').click());
  return div;
}

export function renderMessages() {
  const container = $('#messages');
  const conv = getCurrentConv();

  const empty = $('#emptyState') || createEmptyState();
  Array.from(container.children).forEach(child => {
    if (child !== empty) child.remove();
  });

  if (!conv || !conv.messages.length) {
    empty.style.display = '';
    if (!empty.parentElement) container.appendChild(empty);
    return;
  }

  empty.style.display = 'none';

  if (conv.summary) {
    const summaryHtml = `<div class="msg summary-indicator">
      <div class="msg-avatar" style="background:var(--primary-soft);color:var(--primary)"><i class="fa fa-compress"></i></div>
      <div>
        <div class="msg-name" style="color:var(--ink-muted)">对话摘要</div>
        <div class="msg-bubble" style="background:var(--primary-soft);border:1px dashed var(--primary)">
          <div class="markdown-content" style="font-size:.8rem;color:var(--ink-2)">${renderMarkdown(conv.summary)}</div>
        </div>
      </div>
    </div>`;
    container.insertAdjacentHTML('beforeend', summaryHtml);
  }

  const msgsHtml = conv.messages.map((m, i) => {
    const isUser = m.role === 'user';
    const char = state.characters.find(c => c.id === conv.charId);
    const name = isUser ? '你' : (m.name || char?.name || 'AI');
    const avatar = isUser ? '你' : (char?.avatar || '?');
    const { clean } = stripStatusBlock(m.content);
    const timeStr = m.timestamp ? formatTime(m.timestamp) : '';
    const actions = isUser
      ? `<button class="msg-act" data-edit="${i}" title="编辑"><i class="fa fa-pencil"></i></button><button class="msg-act" data-del="${i}" title="删除"><i class="fa fa-trash-o"></i></button>`
      : `<button class="msg-act" data-copy="${i}" title="复制"><i class="fa fa-copy"></i></button><button class="msg-act" data-regen="${i}" title="重新生成"><i class="fa fa-refresh"></i></button><button class="msg-act" data-del="${i}" title="删除"><i class="fa fa-trash-o"></i></button>`;
    return `<div class="msg ${isUser ? 'user' : 'ai'}">
      <div class="msg-avatar" style="${isUser ? 'background:var(--primary);color:#fff' : 'background:var(--primary-soft);color:var(--primary)'}">${avatar}</div>
      <div>
        <div class="msg-name">${name}${timeStr ? `<span class="msg-time">${timeStr}</span>` : ''}</div>
        <div class="msg-bubble">
          <div class="markdown-content">${renderMarkdown(clean)}</div>
          <div class="msg-actions">${actions}</div>
        </div>
      </div>
    </div>`;
  }).join('');
  container.insertAdjacentHTML('beforeend', msgsHtml);

  container.querySelectorAll('[data-copy]').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); copyMessage(parseInt(btn.dataset.copy)); });
  });
  container.querySelectorAll('[data-edit]').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); editMessage(parseInt(btn.dataset.edit)); });
  });
  container.querySelectorAll('[data-del]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (confirm('确定删除这条消息？')) {
        deleteMessage(parseInt(btn.dataset.del));
      }
    });
  });
  container.querySelectorAll('[data-regen]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.dataset.regen);
      regenMessage(idx);
    });
  });
}

export function renderAll() {
  renderConvList();
  updateCharDisplay();
  renderCharGrid();
  renderStatus();
  renderWorldBook();
  renderMessages();
}
