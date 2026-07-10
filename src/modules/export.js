// ===== Export / Import =====
import { state } from './state.js';
import { saveState } from './persistence.js';
import { toast } from './toast.js';
import { renderAll } from './render.js';

// Build a clean, serializable snapshot of state — exclude transient runtime
// fields (streaming flag, abort controller) that should never be exported.
function buildExportSnapshot() {
  return {
    conversations: state.conversations,
    characters: state.characters,
    worldBook: state.worldBook,
    statusDataMap: state.statusDataMap,
    globalMemory: state.globalMemory,
    globalCoreMemory: state.globalCoreMemory,
    globalNotes: state.globalNotes,
    characterMemories: state.characterMemories,
    characterCoreMemories: state.characterCoreMemories,
    characterNotes: state.characterNotes,
    settings: { ...state.settings },
    currentCharId: state.currentCharId,
    currentConvId: state.currentConvId,
    apiProfiles: state.apiProfiles,
    currentProfileId: state.currentProfileId,
    _exportedAt: new Date().toISOString(),
    _appVersion: '2.0.0'
  };
}

export function exportConversations() {
  const data = JSON.stringify(buildExportSnapshot(), null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `roleplay-ai-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast('数据已导出');
}

export function importConversations(file) {
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const data = JSON.parse(e.target.result);
      // Only assign known top-level fields — never overwrite runtime fields like
      // `streaming` or `abortController` from imported data.
      const safeKeys = [
        'conversations', 'characters', 'worldBook', 'statusDataMap',
        'globalMemory', 'globalCoreMemory', 'globalNotes',
        'characterMemories', 'characterCoreMemories', 'characterNotes',
        'settings', 'currentCharId', 'currentConvId',
        'apiProfiles', 'currentProfileId'
      ];
      for (const k of safeKeys) {
        if (data[k] !== undefined) state[k] = data[k];
      }
      saveState();
      renderAll();
      toast('数据已导入');
    } catch (err) {
      toast('导入失败: ' + err.message, 'error');
    }
  };
  reader.readAsText(file);
}
