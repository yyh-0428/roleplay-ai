// ===== Markdown / KaTeX Rendering =====

export function stripStatusBlock(text) {
  if (!text) return { clean: text, status: '' };
  const regex = /```(?:python)?\s*\n([\s\S]*?)```/g;
  let status = '';
  let lastIdx = 0;
  let clean = '';
  let match;
  const blocks = [];
  while ((match = regex.exec(text)) !== null) {
    const block = match[1];
    const lines = block.split('\n').filter(l => l.trim() && !l.trim().startsWith('#'));
    const hasStatus = lines.some(l => {
      const colonIdx = Math.max(l.indexOf('：'), l.indexOf(':'));
      if (colonIdx === -1) return false;
      const key = l.slice(0, colonIdx).trim();
      return key.length > 0 && key.length < 20;
    });
    if (hasStatus) {
      status = block;
      blocks.push({ start: match.index, end: match.index + match[0].length });
    }
  }
  if (blocks.length === 0) return { clean: text, status: '' };
  let pos = 0;
  for (const b of blocks) {
    clean += text.slice(pos, b.start);
    pos = b.end;
  }
  clean += text.slice(pos);
  clean = clean.trimEnd();
  return { clean, status };
}

export function getMessageText(content) {
  return stripStatusBlock(content).clean;
}

let _markedInit = false;
function ensureMarked() {
  if (_markedInit || typeof marked === 'undefined') return;
  if (typeof katex !== 'undefined') {
    const katexInline = { name: 'katexInline', level: 'inline', start(src) { return src.match(/\$[^$\n]/) ? 0 : -1; },
      tokenizer(src) { const m = src.match(/^\$+([^\$]+?)\$(?!\$)/); if (m && /\\[a-zA-Z{|\\]/.test(m[1])) return { type: 'katexInline', raw: m[0], text: m[1] }; },
      renderer(token) { try { return katex.renderToString(token.text, { throwOnError: false, trust: true, displayMode: false }); } catch(e) { return `<code>$${token.text}$</code>`; } }
    };
    const katexBlock = { name: 'katexBlock', level: 'block', start(src) { return src.match(/\$\$[^$]/) ? 0 : -1; },
      tokenizer(src) { const m = src.match(/^\$\$+([^$]+?)\$\$+/); if (m) return { type: 'katexBlock', raw: m[0], text: m[1] }; },
      renderer(token) { try { return katex.renderToString(token.text, { throwOnError: false, trust: true, displayMode: true }); } catch(e) { return `<pre><code>$$${token.text}$$</code></pre>`; } }
    };
    const katexParenInline = { name: 'katexParenInline', level: 'inline', start(src) { return src.match(/\\\(/) ? 0 : -1; },
      tokenizer(src) { const m = src.match(/^\\\((.+?)\\\)/s); if (m) return { type: 'katexParenInline', raw: m[0], text: m[1] }; },
      renderer(token) { try { return katex.renderToString(token.text, { throwOnError: false, trust: true, displayMode: false }); } catch(e) { return `<code>\\(${token.text}\\)</code>`; } }
    };
    const katexParenBlock = { name: 'katexParenBlock', level: 'block', start(src) { return src.match(/\\\[/) ? 0 : -1; },
      tokenizer(src) { const m = src.match(/^\\\[(.+?)\\\]/s); if (m) return { type: 'katexParenBlock', raw: m[0], text: m[1] }; },
      renderer(token) { try { return katex.renderToString(token.text, { throwOnError: false, trust: true, displayMode: true }); } catch(e) { return `<pre><code>${token.text}</code></pre>`; } }
    };
    marked.use({ extensions: [katexInline, katexBlock, katexParenInline, katexParenBlock], breaks: true, gfm: true });
  }
  marked.setOptions({
    highlight: function(code, lang) {
      if (typeof hljs !== 'undefined' && lang && hljs.getLanguage(lang)) {
        try { return hljs.highlight(code, { language: lang }).value; } catch(e) {}
      }
      return code;
    }
  });
  _markedInit = true;
}

export function renderMarkdown(text) {
  if (!text) return '';
  ensureMarked();
  let html = typeof marked !== 'undefined' ? marked.parse(text) : text.replace(/\n/g, '<br>');
  if (typeof DOMPurify !== 'undefined') {
    html = DOMPurify.sanitize(html);
  }
  return html;
}
