// API 基础 URL
const API_BASE = '/api';

// 导入 marked 和 highlight.js
import { marked } from 'marked';
import hljs from 'highlight.js';

// 配置 marked
marked.setOptions({
  highlight: function(code, lang) {
    if (lang && hljs.getLanguage(lang)) {
      try {
        return hljs.highlight(code, { language: lang }).value;
      } catch (err) {}
    }
    return hljs.highlightAuto(code).value;
  },
  breaks: true,
  gfm: true,
});

// 全局状态
const state = {
  currentCharacter: null,
  currentSession: null,
  characters: [],
  isLoading: false,
  hasUserMessage: false, // 标记当前会话是否有用户消息
  searchKeyword: '', // 当前搜索关键字
  sessionTokenUsage: { // 当前会话token使用统计
    prompt_tokens: 0,
    completion_tokens: 0,
    total_tokens: 0,
  },
};

// DOM 元素
const elements = {
  charactersList: document.getElementById('charactersList'),
  chatMessages: document.getElementById('chatMessages'),
  chatInput: document.getElementById('chatInput'),
  sendBtn: document.getElementById('sendBtn'),
  newChatBtn: document.getElementById('newChatBtn'),
  clearBtn: document.getElementById('clearBtn'),
  chatTitle: document.getElementById('chatTitle'),
  historyList: document.getElementById('historyList'),
  manageCharBtn: document.getElementById('manageCharBtn'),
  charModal: document.getElementById('charModal'),
  closeModal: document.getElementById('closeModal'),
  cancelBtn: document.getElementById('cancelBtn'),
  saveCharBtn: document.getElementById('saveCharBtn'),
  charForm: document.getElementById('charForm'),
  charId: document.getElementById('charId'),
  charName: document.getElementById('charName'),
  charAvatar: document.getElementById('charAvatar'),
  charDescription: document.getElementById('charDescription'),
  charSystemPrompt: document.getElementById('charSystemPrompt'),
  modalTitle: document.getElementById('modalTitle'),
  searchInput: document.getElementById('searchInput'),
  searchResultInfo: document.getElementById('searchResultInfo'),
};

// API 调用函数
async function apiCall(endpoint, options = {}) {
  try {
    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
    });

    if (!response.ok) {
      throw new Error(`API Error: ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    console.error('API call failed:', error);
    throw error;
  }
}

// 获取角色列表
async function loadCharacters() {
  try {
    const result = await apiCall('/roles');
    state.characters = result.data;
    renderCharacters();
  } catch (error) {
    showError('加载角色失败');
  }
}

// 渲染角色列表
function renderCharacters() {
  const html = state.characters.map(character => `
    <div class="character-item" data-id="${character.id}">
      <div style="font-size: 40px; text-align: center;">${character.avatar}</div>
      <div class="character-name">${character.name}</div>
      <div class="character-desc">${character.description}</div>
      <div class="character-actions">
        <button class="btn btn-secondary edit-char" data-id="${character.id}">编辑</button>
        <button class="btn btn-danger delete-char" data-id="${character.id}">删除</button>
      </div>
    </div>
  `).join('');

  elements.charactersList.innerHTML = html;

  // 绑定点击事件
  elements.charactersList.querySelectorAll('.character-item').forEach(item => {
    const characterId = item.dataset.id;
    
    // 点击卡片区域选择角色（排除按钮区域）
    item.addEventListener('click', (e) => {
      if (!e.target.closest('.character-actions')) {
        selectCharacter(characterId);
      }
    });
  });

  // 绑定编辑按钮
  elements.charactersList.querySelectorAll('.edit-char').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const charId = btn.dataset.id;
      openEditCharModal(charId);
    });
  });

  // 绑定删除按钮
  elements.charactersList.querySelectorAll('.delete-char').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const charId = btn.dataset.id;
      if (confirm('确定要删除这个角色吗？')) {
        await deleteCharacter(charId);
      }
    });
  });
}

// 选择角色
async function selectCharacter(characterId) {
  try {
    // 如果有当前会话且没有用户消息，删除它
    await cleanupEmptySession();

    state.currentCharacter = state.characters.find(c => c.id === characterId);
    
    // 更新 UI
    elements.charactersList.querySelectorAll('.character-item').forEach(item => {
      item.classList.toggle('active', item.dataset.id === characterId);
    });

    // 创建新会话
    const result = await apiCall('/session/create', {
      method: 'POST',
      body: JSON.stringify({ characterId }),
    });

    state.currentSession = result.data.sessionId;
    state.hasUserMessage = false; // 重置标记
    elements.chatTitle.textContent = `与 ${state.currentCharacter.name} 对话`;
    
    // 清空聊天区域并重置token统计
    clearMessages();
    resetTokenUsage();
    enableInput();
    
    showInfo('会话已创建，开始对话吧！');
  } catch (error) {
    showError('创建会话失败');
  }
}

// 发送消息
async function sendMessage() {
  const message = elements.chatInput.value.trim();
  if (!message || state.isLoading) return;

  try {
    state.isLoading = true;
    state.hasUserMessage = true; // 标记有用户消息
    disableInput();

    // 显示用户消息
    appendMessage('user', message);
    elements.chatInput.value = '';

    // 显示加载中的助手消息
    const assistantMsgId = appendMessage('assistant', '', true);

    // 调用流式 API
    await streamChat(message, assistantMsgId);

  } catch (error) {
    showError('发送消息失败：' + error.message);
  } finally {
    state.isLoading = false;
    enableInput();
  }
}

// 流式聊天
async function streamChat(message, assistantMsgId) {
  const response = await fetch(`${API_BASE}/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sessionId: state.currentSession,
      message,
      stream: true,
    }),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let assistantMessage = '';
  let metadata = null;
  let buffer = ''; // 缓冲区处理分块数据

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    // 将新数据添加到缓冲区
    buffer += decoder.decode(value, { stream: true });
    
    // 按行分割，保留最后一个可能不完整的行
    const lines = buffer.split('\n');
    buffer = lines.pop() || ''; // 保留最后一行

    for (const line of lines) {
      const trimmedLine = line.trim();
      if (!trimmedLine) continue;
      
      if (trimmedLine.startsWith('data:')) {
        const dataStr = trimmedLine.slice(5).trim();
        if (!dataStr) continue;

        try {
          const data = JSON.parse(dataStr);

          if (data.type === 'metadata') {
            metadata = data.data;
          } else if (data.type === 'chunk') {
            assistantMessage += data.data.text;
            updateMessage(assistantMsgId, assistantMessage);
          } else if (data.type === 'done') {
            // 更新token使用量
            if (data.data && data.data.usage) {
              updateTokenUsage(data.data.usage);
            }
            // 显示元数据
            if (metadata) {
              appendMetadata(assistantMsgId, metadata);
            }
          } else if (data.type === 'error') {
            throw new Error(data.data.message);
          }
        } catch (e) {
          // 静默忽略解析错误
        }
      }
    }
  }
}

// 添加消息到界面
function appendMessage(role, content, isLoading = false) {
  const msgId = `msg-${Date.now()}-${Math.random()}`;
  const avatar = role === 'user' 
    ? 'U'
    : state.currentCharacter?.avatar || 'A';

  const messageDiv = document.createElement('div');
  messageDiv.className = `message ${role}`;
  messageDiv.id = msgId;
  
  // 用户消息直接显示，助手消息使用 markdown 渲染
  const messageContent = isLoading 
    ? '<span class="typing">●</span>'
    : (role === 'assistant' && content ? renderMarkdown(content) : escapeHtml(content));
  
  messageDiv.innerHTML = `
    <div class="message-avatar" style="font-size: 32px; display: flex; align-items: center; justify-content: center;">${avatar}</div>
    <div class="message-content">${messageContent}</div>
  `;

  elements.chatMessages.appendChild(messageDiv);
  
  // 为代码块添加复制按钮
  if (role === 'assistant' && content) {
    addCopyButtons(messageDiv);
  }
  
  scrollToBottom();

  return msgId;
}

// HTML 转义
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// 渲染 Markdown
function renderMarkdown(content) {
  return marked.parse(content);
}

// 为代码块添加复制按钮
function addCopyButtons(messageElement) {
  const codeBlocks = messageElement.querySelectorAll('pre code');
  codeBlocks.forEach((codeBlock) => {
    const pre = codeBlock.parentElement;
    const copyBtn = document.createElement('button');
    copyBtn.className = 'copy-code-btn';
    copyBtn.textContent = '复制';
    copyBtn.onclick = () => {
      const code = codeBlock.textContent;
      navigator.clipboard.writeText(code).then(() => {
        copyBtn.textContent = '已复制';
        setTimeout(() => {
          copyBtn.textContent = '复制';
        }, 2000);
      });
    };
    pre.style.position = 'relative';
    pre.appendChild(copyBtn);
  });
}

// 更新消息内容
function updateMessage(msgId, content) {
  const msgElement = document.getElementById(msgId);
  if (msgElement) {
    const contentElement = msgElement.querySelector('.message-content');
    contentElement.innerHTML = renderMarkdown(content);
    addCopyButtons(msgElement);
  }
  scrollToBottom();
}

// 添加元数据
function appendMetadata(msgId, metadata) {
  const msgElement = document.getElementById(msgId);
  if (msgElement) {
    const metaDiv = document.createElement('div');
    metaDiv.className = 'metadata';
    metaDiv.textContent = `上下文轮数: ${metadata.contextTurns}${metadata.truncated ? ' (已截断)' : ''}`;
    msgElement.appendChild(metaDiv);
  }
}

// 更新token使用量显示
function updateTokenUsage(usage) {
  if (!usage) return;
  
  const tokenUsageEl = document.getElementById('tokenUsage');
  const promptTokensEl = document.getElementById('promptTokens');
  const completionTokensEl = document.getElementById('completionTokens');
  const totalTokensEl = document.getElementById('totalTokens');
  
  if (tokenUsageEl && promptTokensEl && completionTokensEl && totalTokensEl) {
    promptTokensEl.textContent = usage.prompt_tokens || 0;
    completionTokensEl.textContent = usage.completion_tokens || 0;
    totalTokensEl.textContent = usage.total_tokens || 0;
    
    // 累加到会话总量
    if (!state.sessionTokenUsage) {
      state.sessionTokenUsage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
    }
    state.sessionTokenUsage.prompt_tokens += (usage.prompt_tokens || 0);
    state.sessionTokenUsage.completion_tokens += (usage.completion_tokens || 0);
    state.sessionTokenUsage.total_tokens += (usage.total_tokens || 0);
    
    // 显示token使用量
    tokenUsageEl.style.display = 'flex';
  }
}

// 重置token使用量
function resetTokenUsage() {
  state.sessionTokenUsage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
  
  const tokenUsageEl = document.getElementById('tokenUsage');
  if (tokenUsageEl) {
    tokenUsageEl.style.display = 'none';
  }
}

// 清空消息
function clearMessages() {
  elements.chatMessages.innerHTML = '';
}

// 显示错误
function showError(message) {
  const errorDiv = document.createElement('div');
  errorDiv.className = 'error';
  errorDiv.textContent = message;
  elements.chatMessages.appendChild(errorDiv);
  
  setTimeout(() => errorDiv.remove(), 3000);
  scrollToBottom();
}

// 显示提示
function showInfo(message) {
  const infoDiv = document.createElement('div');
  infoDiv.className = 'metadata';
  infoDiv.textContent = message;
  infoDiv.style.textAlign = 'center';
  infoDiv.style.paddingLeft = '0';
  elements.chatMessages.appendChild(infoDiv);
  
  setTimeout(() => infoDiv.remove(), 2000);
  scrollToBottom();
}

// 滚动到底部
function scrollToBottom() {
  elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
}

// 启用输入
function enableInput() {
  elements.chatInput.disabled = false;
  elements.sendBtn.disabled = false;
  elements.chatInput.focus();
}

// 禁用输入
function disableInput() {
  elements.chatInput.disabled = true;
  elements.sendBtn.disabled = true;
}

// 清空会话
async function clearSession() {
  if (!state.currentSession) return;
  
  if (!confirm('确定要清空当前会话吗？')) return;

  try {
    await apiCall('/session/clear', {
      method: 'POST',
      body: JSON.stringify({ sessionId: state.currentSession }),
    });

    state.hasUserMessage = false; // 重置标记
    clearMessages();
    showInfo('会话已清空');
    await loadHistory(); // 刷新历史
  } catch (error) {
    showError('清空会话失败');
  }
}

// 删除会话
async function deleteSession(sessionId) {
  try {
    await apiCall(`/session/${sessionId}`, {
      method: 'DELETE',
    });
    return true;
  } catch (error) {
    console.error('删除会话失败:', error);
    return false;
  }
}

// 清理空会话
async function cleanupEmptySession() {
  if (state.currentSession && !state.hasUserMessage) {
    console.log('清理空会话:', state.currentSession);
    await deleteSession(state.currentSession);
    await loadHistory(); // 刷新历史记录
  }
}

// 新建对话
function newChat() {
  if (!state.currentCharacter) {
    alert('请先选择一个角色');
    return;
  }

//   if (confirm('确定要开始新的对话吗？当前对话将被保存到历史记录。')) {
    selectCharacter(state.currentCharacter.id);
//   }
}

// 加载历史会话
async function loadHistory() {
  try {
    const result = await apiCall('/session/history');
    state.searchKeyword = ''; // 清空搜索关键字
    elements.searchResultInfo.style.display = 'none';
    renderHistory(result.data);
  } catch (error) {
    console.error('加载历史失败:', error);
  }
}

// 搜索会话
async function searchSessions(keyword) {
  try {
    if (!keyword || keyword.trim() === '') {
      await loadHistory();
      return;
    }

    const result = await apiCall(`/session/search?q=${encodeURIComponent(keyword)}`);
    state.searchKeyword = keyword;
    
    // 显示搜索结果信息
    elements.searchResultInfo.style.display = 'block';
    elements.searchResultInfo.className = 'search-result-info';
    elements.searchResultInfo.innerHTML = `
      找到 ${result.data.length} 个包含 "${keyword}" 的对话
      <span class="clear-search">清除搜索</span>
    `;
    
    // 绑定清除搜索按钮
    elements.searchResultInfo.querySelector('.clear-search').addEventListener('click', async () => {
      elements.searchInput.value = '';
      await loadHistory();
    });
    
    renderHistory(result.data);
  } catch (error) {
    showError('搜索失败');
    console.error('搜索失败:', error);
  }
}

// 渲染历史会话
function renderHistory(sessions) {
  if (!sessions || sessions.length === 0) {
    elements.historyList.innerHTML = '<div style="padding: 10px; font-size: 12px; color: #999;">暂无历史会话</div>';
    return;
  }

  const html = sessions.slice(0, 10).map(session => {
    const date = new Date(session.updatedAt);
    const timeStr = date.toLocaleString('zh-CN', { 
      month: '2-digit', 
      day: '2-digit',
      hour: '2-digit', 
      minute: '2-digit' 
    });

    return `
      <div class="history-item" data-session-id="${session.id}">
        <div class="history-content">
          <div>${session.characterName || '未知角色'}</div>
          <div class="history-time">${timeStr} · ${session.messageCount} 条消息</div>
        </div>
        <button class="delete-history-btn" data-session-id="${session.id}" title="删除会话">×</button>
      </div>
    `;
  }).join('');

  elements.historyList.innerHTML = html;

  // 绑定点击事件
  elements.historyList.querySelectorAll('.history-item').forEach(item => {
    // 点击会话内容区域
    const content = item.querySelector('.history-content');
    content.addEventListener('click', async () => {
      const sessionId = item.dataset.sessionId;
      await loadHistorySession(sessionId);
    });
  });

  // 绑定删除按钮
  elements.historyList.querySelectorAll('.delete-history-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const sessionId = btn.dataset.sessionId;
      await deleteHistorySession(sessionId);
    });
  });
}

// 删除历史会话
async function deleteHistorySession(sessionId) {
  if (!confirm('确定要删除这个历史会话吗？')) {
    return;
  }

  try {
    await deleteSession(sessionId);
    
    // 如果删除的是当前会话，清空状态
    if (state.currentSession === sessionId) {
      state.currentSession = null;
      state.currentCharacter = null;
      state.hasUserMessage = false;
      clearMessages();
      disableInput();
      elements.chatTitle.textContent = '请选择一个角色开始对话';
      
      // 取消角色列表的选中状态
      elements.charactersList.querySelectorAll('.character-item').forEach(item => {
        item.classList.remove('active');
      });
    }
    
    showInfo('会话已删除');
    await loadHistory();
  } catch (error) {
    showError('删除会话失败');
  }
}

// 加载历史会话
async function loadHistorySession(sessionId) {
  try {
    // 先清理空会话
    await cleanupEmptySession();

    // 获取会话详情
    const result = await apiCall(`/session/${sessionId}`);
    const session = result.data;

    // 找到对应的角色
    const character = state.characters.find(c => c.id === session.characterId);
    if (!character) {
      showError('角色不存在');
      return;
    }

    // 设置当前状态
    state.currentCharacter = character;
    state.currentSession = sessionId;
    state.hasUserMessage = session.messages.some(msg => msg.role === 'user'); // 检查是否有用户消息

    // 更新 UI
    elements.charactersList.querySelectorAll('.character-item').forEach(item => {
      item.classList.toggle('active', item.dataset.id === session.characterId);
    });
    elements.chatTitle.textContent = `与 ${character.name} 对话`;

    // 清空并重新渲染消息
    clearMessages();
    resetTokenUsage();
    
    // 渲染所有历史消息
    session.messages.forEach(msg => {
      if (msg.role !== 'system') {
        appendMessage(msg.role, msg.content);
      }
    });

    // 启用输入
    enableInput();
    
    showInfo(`已恢复会话：${session.messages.length} 条消息`);
  } catch (error) {
    showError('加载历史会话失败：' + error.message);
  }
}

// ========== 角色管理功能 ==========

// 打开添加角色弹窗
function openAddCharModal() {
  elements.modalTitle.textContent = '添加角色';
  elements.charForm.reset();
  elements.charId.value = '';
  elements.charModal.classList.add('show');
}

// 打开编辑角色弹窗
function openEditCharModal(charId) {
  const character = state.characters.find(c => c.id === charId);
  if (!character) return;

  elements.modalTitle.textContent = '编辑角色';
  elements.charId.value = character.id;
  elements.charName.value = character.name;
  elements.charAvatar.value = character.avatar;
  elements.charDescription.value = character.description;
  elements.charSystemPrompt.value = character.systemPrompt;
  elements.charModal.classList.add('show');
}

// 关闭弹窗
function closeCharModal() {
  elements.charModal.classList.remove('show');
  elements.charForm.reset();
}

// 保存角色
async function saveCharacter() {
  try {
    const charId = elements.charId.value;
    const data = {
      name: elements.charName.value.trim(),
      avatar: elements.charAvatar.value.trim(),
      description: elements.charDescription.value.trim(),
      systemPrompt: elements.charSystemPrompt.value.trim(),
    };

    if (!data.name || !data.avatar || !data.description || !data.systemPrompt) {
      showError('请填写所有必填项');
      return;
    }

    if (charId) {
      // 更新角色
      await apiCall(`/roles/${charId}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      });
      showInfo('角色更新成功');
    } else {
      // 创建角色
      await apiCall('/roles', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      showInfo('角色创建成功');
    }

    closeCharModal();
    await loadCharacters();
  } catch (error) {
    showError('保存角色失败：' + error.message);
  }
}

// 删除角色
async function deleteCharacter(charId) {
  try {
    await apiCall(`/roles/${charId}`, {
      method: 'DELETE',
    });
    showInfo('角色删除成功');
    await loadCharacters();
    
    // 如果删除的是当前选中的角色，清空会话
    if (state.currentCharacter && state.currentCharacter.id === charId) {
      state.currentCharacter = null;
      state.currentSession = null;
      clearMessages();
      disableInput();
      elements.chatTitle.textContent = '请选择一个角色开始对话';
    }
  } catch (error) {
    if (error.message.includes('existing sessions')) {
      showError('无法删除有关联会话的角色');
    } else {
      showError('删除角色失败：' + error.message);
    }
  }
}

// 事件监听
elements.sendBtn.addEventListener('click', sendMessage);
elements.chatInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});
elements.clearBtn.addEventListener('click', clearSession);
elements.newChatBtn.addEventListener('click', newChat);
elements.manageCharBtn.addEventListener('click', openAddCharModal);
elements.closeModal.addEventListener('click', closeCharModal);
elements.cancelBtn.addEventListener('click', closeCharModal);
elements.saveCharBtn.addEventListener('click', saveCharacter);

// 搜索输入框事件
let searchTimeout;
elements.searchInput.addEventListener('input', (e) => {
  clearTimeout(searchTimeout);
  const keyword = e.target.value.trim();
  
  // 防抖：500ms后执行搜索
  searchTimeout = setTimeout(() => {
    searchSessions(keyword);
  }, 500);
});

// 点击弹窗外部关闭
elements.charModal.addEventListener('click', (e) => {
  if (e.target === elements.charModal) {
    closeCharModal();
  }
});

// 页面卸载前清理空会话
window.addEventListener('beforeunload', () => {
  if (state.currentSession && !state.hasUserMessage) {
    // 使用 sendBeacon 发送删除请求（不会被页面卸载打断）
    navigator.sendBeacon(
      `${API_BASE}/session/${state.currentSession}`,
      JSON.stringify({ _method: 'DELETE' })
    );
  }
});

// 初始化
async function init() {
  await loadCharacters();
  await loadHistory();
  
  // 定期刷新历史
  setInterval(loadHistory, 30000);
}

// 启动应用
init();
