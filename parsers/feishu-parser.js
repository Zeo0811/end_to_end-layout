// 飞书文档 DOM 解析器
// 支持飞书 docs / docx / wiki 三种页面格式
// v3：遍历所有容器策略，取块数最多的结果；使用"块父 === 容器"过滤避免嵌套重复

// 找 page 块的可滚动父级容器
function findFeishuScroller() {
  const page = document.querySelector('[data-block-type="page"]');
  if (page) {
    let node = page.parentElement;
    while (node && node !== document.body) {
      if (node.scrollHeight > node.clientHeight) return node;
      node = node.parentElement;
    }
  }
  return document.documentElement;
}

// 被虚拟滚动卸载后，飞书会回收 blob URL。离开这一屏前先读取原始字节，保留 GIF 和透明度。
async function readFeishuBlob(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('暂时无法读取图片');
  const blob = await response.blob();
  if (!blob.size || !blob.type.startsWith('image/')) throw new Error('无效的图片');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function scrollAndCollect() {
  const scroller = findFeishuScroller();
  const original = scroller.scrollTop;
  const scrollerTop = scroller.getBoundingClientRect().top;
  const links = [];
  const entries = new Map();
  const wait = ms => new Promise(r => setTimeout(r, ms));

  async function snapshot() {
    const page = document.querySelector('[data-block-type="page"]');
    if (!page) return;
    const pending = [];
    for (const el of page.querySelectorAll('[data-block-type]')) {
      if (el.parentElement?.closest('[data-block-type]') !== page) continue;
      const top = Math.round(scroller.scrollTop + el.getBoundingClientRect().top - scrollerTop);
      const key = el.getAttribute('data-block-id') || top;
      if (entries.get(key)?.block) continue;
      const { type } = getFeishuBlockType(el);
      if (!type) continue;
      const block = parseFeishuBlock(el, type, links);
      if (type !== 'image') {
        if (block) entries.set(key, { top, block });
        continue;
      }
      // 即使图片还没挂载，也先记录这个位置，避免加载慢的图片无声消失。
      const entry = { top, block: null };
      entries.set(key, entry);
      if (!block) continue;
      if (block.url.startsWith('blob:')) {
        pending.push(readFeishuBlob(block.url).then(url => {
          entry.block = { ...block, url };
        }).catch(() => { /* 仍保留该位置，下一次快照会重试 */ }));
      } else {
        entry.block = block;
      }
    }
    await Promise.all(pending);
  }

  try {
    scroller.scrollTop = 0;
    await wait(150);
    let bottomPasses = 0;
    while (true) {
      await snapshot();
      const bottom = scroller.scrollHeight - scroller.clientHeight;
      if (scroller.scrollTop >= bottom - 1) {
        // 页尾的最后一批内容可能仍在挂载。
        if (++bottomPasses >= 3) break;
      } else {
        bottomPasses = 0;
        scroller.scrollTop = Math.min(bottom, scroller.scrollTop + 300);
      }
      await wait(150);
    }
    // 慢图或提前卸载的图片只回到缺失的位置重试，不重新抓整篇。
    for (const [key, entry] of entries) {
      if (entry.block) continue;
      scroller.scrollTop = Math.max(0, entry.top - scroller.clientHeight / 3);
      for (let i = 0; i < 8 && !entries.get(key).block; i++) {
        await wait(200);
        await snapshot();
      }
    }
    const sorted = [...entries.values()].sort((a,b) => a.top - b.top);
    const missing = [];
    let count = 0;
    const blocks = [];
    for (const { block } of sorted) {
      if (!block || block.type === 'image') count++;
      if (!block) { missing.push(count); continue; }
      const prev = blocks[blocks.length - 1];
      if (prev && prev.type === block.type && block.items &&
          (block.type === 'bulleted_list' || block.type === 'numbered_list')) {
        prev.items.push(...block.items);
      } else {
        blocks.push(block);
      }
    }
    if (missing.length) throw new Error('飞书第 ' + missing.join('、') + ' 张图片未加载，请重试。未创建草稿。');
    if (!blocks.length) throw new Error('未能读取飞书正文，请确认文档已公开后重试');
    return { blocks, links };
  } finally {
    scroller.scrollTop = original;
  }
}

function parseFeishu() {
  const title = getFeishuTitle();
  let best = null; // { blocks, links }

  // ── 策略一：遍历所有已知容器选择器，记录块数最多的结果 ───────────────────
  const containerSelectors = [
    '[data-block-type="page"]',
    '[data-block-type="doc"]',
    '.lark-ck-editor',
    '.doc-content',
    '.suite-doc-content',
    '[class*="udoc-editor-main"]',
    '[class*="docx-content"]',
    '[class*="render-unit-doc"]',
    '[class*="ccm-editor-block"]',
    '[class*="doc-render"]',
    '.ProseMirror',
    '[contenteditable="true"][class*="doc"]',
    '[contenteditable="true"][class*="editor"]',
    '.block-content-inner',
    '[class*="editor-content"]',
    'main [class*="editor"]',
    'article',
  ];

  for (const sel of containerSelectors) {
    try {
      const el = document.querySelector(sel);
      if (!el) continue;
      const links = [];
      const blocks = parseFeishuBlocks(el, links);
      if (blocks.length > (best ? best.blocks.length : 0)) {
        best = { blocks, links };
      }
    } catch (_) {}
  }

  // ── 策略二：找拥有最多 data-block-type 直接子节点的 DOM 元素 ─────────────
  try {
    const allBlockEls = [...document.querySelectorAll('[data-block-type]')];
    if (allBlockEls.length > 0) {
      const parentMap = new Map();
      for (const el of allBlockEls) {
        const p = el.parentElement;
        if (p) parentMap.set(p, (parentMap.get(p) || 0) + 1);
      }
      const [bestContainer] = [...parentMap.entries()]
        .reduce((a, b) => b[1] > a[1] ? b : a);
      const links = [];
      const blocks = parseFeishuBlocks(bestContainer, links);
      if (blocks.length > (best ? best.blocks.length : 0)) {
        best = { blocks, links };
      }
    }
  } catch (_) {}

  if (!best || best.blocks.length === 0) {
    throw new Error('无法找到飞书文档内容，请确保页面已完全加载后重试');
  }

  return { type: 'feishu', title, blocks: best.blocks, links: best.links };
}

function getFeishuTitle() {
  const candidates = [
    document.querySelector('.docx-heading1 [data-slate-leaf]'),
    document.querySelector('[class*="doc-title"] [contenteditable]'),
    document.querySelector('[class*="title-block"] [data-slate-leaf]'),
    document.querySelector('h1[contenteditable]'),
    document.querySelector('[class*="heading1"]'),
    document.querySelector('[data-block-type="heading1"]'),
  ];
  for (const el of candidates) {
    if (el && el.textContent.trim()) return el.textContent.trim();
  }
  return document.title.replace(/\s*[-|｜]\s*(飞书|Feishu|Lark).*/gi, '').trim();
}

// ── 核心：找"块父 === 容器"的块，避免嵌套块被重复处理 ─────────────────────
// 同时支持中间有普通 div 包装的情况（不只限于直接子节点）

function parseFeishuBlocks(container, links) {
  const blocks = [];
  let listBuffer = { type: null, items: [] };

  const containerIsBlock = container.hasAttribute('data-block-type');

  // 找属于"本容器一级"的 data-block-type 元素
  // 规则：el 的最近块祖先 === container（containerIsBlock 时）
  //       或：el 在 container 内且没有块祖先（container 不是块时）
  let elements = [...container.querySelectorAll('[data-block-type]')].filter(el => {
    const parentBlock = el.parentElement && el.parentElement.closest('[data-block-type]');
    if (containerIsBlock) return parentBlock === container;
    // 非块容器：el 的块祖先必须不在 container 内部
    return !parentBlock || !container.contains(parentBlock);
  });

  // 降级：无 data-block-type 时用 class 检测（直接子节点）
  if (elements.length === 0) {
    elements = [...container.children].filter(el => {
      const cls = el.className || '';
      return cls.includes('docx-block') || cls.includes('block-element') ||
             cls.includes('paragraph-element') || cls.includes('heading') ||
             el.classList.contains('block');
    });
  }

  // 最终降级：所有直接子节点
  if (elements.length === 0) elements = [...container.children];

  for (const el of elements) {
    const { type: blockType } = getFeishuBlockType(el);
    if (!blockType) continue;

    const isList = blockType === 'bulleted_list' || blockType === 'numbered_list';
    if (isList) {
      if (listBuffer.type !== blockType) {
        if (listBuffer.items.length > 0) {
          blocks.push({ type: listBuffer.type, items: listBuffer.items });
          listBuffer = { type: null, items: [] };
        }
        listBuffer.type = blockType;
      }
      const rawContent = extractFeishuText(el, links);
      const strippedContent = blockType === 'numbered_list'
        ? rawContent.replace(/^\d+[.)．]\s*/, '').trim()
        : rawContent.replace(/^[•·▪▸►‣⁃◦\u2022\u00b7]+\s*/, '').trim();
      listBuffer.items.push({ content: strippedContent, children: [] });
    } else {
      if (listBuffer.items.length > 0) {
        blocks.push({ type: listBuffer.type, items: listBuffer.items });
        listBuffer = { type: null, items: [] };
      }
      const block = parseFeishuBlock(el, blockType, links);
      if (block) blocks.push(block);
    }
  }

  if (listBuffer.items.length > 0) {
    blocks.push({ type: listBuffer.type, items: listBuffer.items });
  }

  return blocks;
}

function getFeishuBlockType(el) {
  if (!el) return { type: null };

  const cls = el.className || '';
  const blockType = el.getAttribute('data-block-type') || '';

  // 飞书引用块：data-block-type="text" 但 class 含 quote-container-render-unit
  if (cls.includes('quote-container-render-unit') || cls.includes('quote-container-block')) {
    return { type: 'quote' };
  }

  // 飞书高亮/callout 块：data-block-type="text" 但 class 含 callout-render-unit
  if (cls.includes('callout-render-unit')) {
    return { type: 'callout' };
  }

  if (blockType) {
    const typeMap = {
      'heading1':  { type: 'h1' },
      'heading2':  { type: 'h2' },
      'heading3':  { type: 'h3' },
      'heading4':  { type: 'h4' },
      'heading5':  { type: 'h5' },
      'heading6':  { type: 'h6' },
      'heading7':  { type: 'h6' },
      'heading8':  { type: 'h6' },
      'heading9':  { type: 'h6' },
      'text':      { type: 'paragraph' },
      'paragraph': { type: 'paragraph' },
      'quote':           { type: 'quote' },
      'quote_container': { type: 'quote' },
      'block_quote':     { type: 'quote' },
      'blockquote':      { type: 'quote' },
      'code':      { type: 'code' },
      'callout':   { type: 'callout' },
      'divider':   { type: 'divider' },
      'bullet':    { type: 'bulleted_list' },
      'ordered':   { type: 'numbered_list' },
      'todo':      { type: 'todo' },
      'image':     { type: 'image' },
      'video':     { type: 'video' },
      'table':     { type: 'table' },
      'embed':     { type: 'embed' },
      'bookmark':  { type: 'bookmark' },
    };
    if (typeMap[blockType]) return typeMap[blockType];
    // 容器类型（page/doc/table_row/table_cell/column 等）直接跳过
    return { type: null };
  }

  // class 兜底
  if (cls.includes('heading1') || cls.includes('heading-1') || cls.includes(' h1')) return { type: 'h1' };
  if (cls.includes('heading2') || cls.includes('heading-2') || cls.includes(' h2')) return { type: 'h2' };
  if (cls.includes('heading3') || cls.includes('heading-3') || cls.includes(' h3')) return { type: 'h3' };
  if (cls.includes('heading4') || cls.includes('heading-4')) return { type: 'h4' };
  if (cls.includes('heading5') || cls.includes('heading-5')) return { type: 'h5' };
  if (cls.includes('heading6') || cls.includes('heading-6')) return { type: 'h6' };
  if (cls.includes('blockquote') || cls.includes('quote')) return { type: 'quote' };
  if (cls.includes('code-block') || cls.includes('codeBlock')) return { type: 'code' };
  if (cls.includes('callout')) return { type: 'callout' };
  if (cls.includes('divider') || cls.includes('hr-block')) return { type: 'divider' };
  if (cls.includes('bullet') || (cls.includes('list-item') && !cls.includes('ordered'))) return { type: 'bulleted_list' };
  if (cls.includes('ordered') || cls.includes('numbered')) return { type: 'numbered_list' };
  if (cls.includes('image')) return { type: 'image' };
  if (cls.includes('video')) return { type: 'video' };
  if (cls.includes('table') && !cls.includes('table-row') && !cls.includes('table-cell')) return { type: 'table' };
  if (cls.includes('paragraph') || cls.includes('text-block')) return { type: 'paragraph' };

  const tag = el.tagName ? el.tagName.toLowerCase() : '';
  if (tag === 'h1') return { type: 'h1' };
  if (tag === 'h2') return { type: 'h2' };
  if (tag === 'h3') return { type: 'h3' };
  if (tag === 'h4') return { type: 'h4' };
  if (tag === 'h5') return { type: 'h5' };
  if (tag === 'h6') return { type: 'h6' };
  if (tag === 'blockquote') return { type: 'quote' };
  if (tag === 'hr') return { type: 'divider' };
  if (tag === 'p') return { type: 'paragraph' };
  if (tag === 'li') return { type: 'bulleted_list' };
  if (tag === 'pre' || tag === 'code') return { type: 'code' };
  if (tag === 'table') return { type: 'table' };

  return { type: null };
}

function parseFeishuBlock(el, blockType, links) {
  switch (blockType) {
    case 'h1': case 'h2': case 'h3':
    case 'h4': case 'h5': case 'h6':
      return { type: blockType, content: extractFeishuText(el, links) };

    case 'paragraph':
      return { type: 'paragraph', content: extractFeishuText(el, links) };

    case 'quote': {
      const raw = extractFeishuText(el, links);
      const content = raw
        .replace(/\u200b/g, '')
        .replace(/^(\s*<br\s*\/?>)+\s*/i, '')
        .replace(/\s*(<br\s*\/?>[\s]*)+$/i, '');
      return { type: 'quote', content };
    }

    case 'code': {
      const language = el.getAttribute('data-language') ||
        el.querySelector('[class*="lang"]')?.textContent?.trim() || 'plaintext';
      const codeEl = el.querySelector('pre') || el.querySelector('code') || el;
      return { type: 'code', language, content: codeEl.textContent };
    }

    case 'callout': {
      // 飞书新格式：el 是 callout-render-unit 文本块，emoji 在祖先 callout-block 里
      const calloutRoot = el.closest('[class*="callout-block"]') || el;
      const iconEl = calloutRoot.querySelector('[class*="callout-block-emoji"]') ||
                     calloutRoot.querySelector('[class*="callout-emoji"]') ||
                     el.querySelector('[class*="icon"]') ||
                     el.querySelector('[class*="emoji"]');
      const icon = iconEl ? iconEl.textContent.trim() : '💡';
      const clone = el.cloneNode(true);
      const cloneIcon = clone.querySelector('[class*="icon"]') || clone.querySelector('[class*="emoji"]');
      if (cloneIcon) cloneIcon.remove();
      const raw = extractFeishuText(clone, links, 'callout');
      const content = raw
        .replace(/^(\s*<br\s*\/?>)+\s*/i, '')
        .replace(/\s*(<br\s*\/?>[\s]*)+$/i, '');
      return { type: 'callout', icon, content };
    }

    case 'todo': {
      // 飞书已完成：外层块 class 含 task-done，文字 span class 含 todo-line-through
      const checked =
        el.className.includes('task-done') ||
        !!el.querySelector('[class*="task-done"]') ||
        !!el.querySelector('[class*="todo-line-through"]') ||
        !!el.querySelector('[aria-checked="true"]') ||
        el.getAttribute('aria-checked') === 'true' ||
        !!el.querySelector('[data-checked="true"]') ||
        !!el.querySelector('[data-done="true"]') ||
        el.getAttribute('data-done') === 'true' ||
        !!el.querySelector('input[type="checkbox"]:checked');
      return { type: 'todo', checked, content: extractFeishuText(el, links) };
    }

    case 'divider':
      return { type: 'divider' };

    case 'image': {
      const imgEl = el.querySelector('img');
      if (!imgEl) return null;
      // 临时地址由 scrollAndCollect 在离开当前屏幕前读取。
      const src = imgEl.currentSrc || imgEl.src || imgEl.getAttribute('src') ||
        (imgEl.getAttribute('srcset') || '').split(',')[0].trim().split(/\s+/)[0] || '';
      const captionEl = el.querySelector('[class*="caption"]') || el.querySelector('figcaption');
      return src ? { type: 'image', url: src, caption: captionEl?.textContent.trim() || '' } : null;
    }

    case 'video': {
      const videoEl  = el.querySelector('video');
      const iframeEl = el.querySelector('iframe');
      // 优先用 .src（浏览器自动解码 HTML 实体 &amp; → &）
      const url = videoEl?.src || videoEl?.getAttribute('src') || iframeEl?.src || iframeEl?.getAttribute('src') || '';
      // 封面：xgplayer 把封面放在 xg-poster 的 style 里
      let thumbnailUrl = videoEl?.poster || videoEl?.getAttribute('poster') || '';
      if (!thumbnailUrl) {
        const posterEl = el.querySelector('[class*="xgplayer-poster"], [data-sel="box-preview-video-content"] img');
        if (posterEl) {
          thumbnailUrl = posterEl.src || posterEl.getAttribute('src') || '';
          // 从 background-image style 提取
          if (!thumbnailUrl) {
            const bg = posterEl.style?.backgroundImage || '';
            const m = bg.match(/url\(["']?([^"')]+)["']?\)/);
            if (m) thumbnailUrl = m[1];
          }
        }
      }
      if (!thumbnailUrl) {
        const xgPoster = el.querySelector('.xgplayer-poster');
        if (xgPoster) {
          const bg = xgPoster.style?.backgroundImage || '';
          const m = bg.match(/url\(["']?([^"')]+)["']?\)/);
          if (m) thumbnailUrl = m[1];
        }
      }
      return { type: 'video', url, thumbnailUrl };
    }

    case 'table':
      return parseFeishuTable(el, links);

    case 'bulleted_list':
    case 'numbered_list': {
      // 同时覆盖飞书原始 block type（bullet/ordered）和映射后的名称
      const listSelector =
        '[data-block-type="bulleted_list"], [data-block-type="numbered_list"], ' +
        '[data-block-type="bullet"], [data-block-type="ordered"]';

      // 克隆并移除嵌套列表块，防止其文字混入当前项
      const clone = el.cloneNode(true);
      Array.from(clone.querySelectorAll(listSelector)).forEach(n => n.remove());

      let raw = extractFeishuText(clone, links);
      let content = blockType === 'numbered_list'
        ? raw.replace(/^\d+[.)．]\s*/, '')
        : raw.replace(/^[•·▪▸►‣⁃◦\u2022\u00b7]+\s*/, '');
      content = content.trim();

      if (!content) {
        let fallback = clone.textContent.replace(/\n+/g, ' ').trim();
        fallback = blockType === 'numbered_list'
          ? fallback.replace(/^\d+[.)]\s*/, '')
          : fallback.replace(/^[•·▪▸►‣⁃◦\u2022\u00b7]+\s*/, '');
        content = escapeFeishuHtml(fallback.trim());
      }

      // 找直属于当前块的嵌套列表项
      const nestedEls = Array.from(el.querySelectorAll(listSelector)).filter(n => {
        const nearest = n.parentElement && n.parentElement.closest(listSelector);
        return nearest === el;
      });

      let children = [];
      if (nestedEls.length > 0) {
        // 合并相邻同类嵌套项成列表块
        const buf = [];
        let cur = { type: null, items: [] };
        for (const nestedEl of nestedEls) {
          const { type: nType } = getFeishuBlockType(nestedEl);
          if (!nType) continue;
          const nBlock = parseFeishuBlock(nestedEl, nType, links);
          if (!nBlock || !nBlock.items) continue;
          if (cur.type !== nType) {
            if (cur.items.length > 0) buf.push({ type: cur.type, items: cur.items });
            cur = { type: nType, items: [] };
          }
          cur.items.push(...nBlock.items);
        }
        if (cur.items.length > 0) buf.push({ type: cur.type, items: cur.items });
        children = buf;
      }

      return { type: blockType, items: [{ content, children }] };
    }

    case 'embed':
    case 'bookmark': {
      const linkEl   = el.querySelector('a');
      const iframeEl = el.querySelector('iframe');
      const url = (linkEl && linkEl.getAttribute('href')) ||
                  (iframeEl && iframeEl.getAttribute('src')) || '';
      const titleEl = el.querySelector('[class*="title"]');
      const text    = titleEl ? titleEl.textContent.trim() : (linkEl?.textContent.trim() || '嵌入内容');
      return url ? { type: 'embed', url, title: text } : null;
    }

    default:
      return null;
  }
}

function parseFeishuTable(el, links) {
  const rows = [];
  const trEls = el.querySelectorAll('tr');
  if (trEls.length > 0) {
    trEls.forEach((tr, idx) => {
      const cells = [];
      tr.querySelectorAll('td, th').forEach(cell => cells.push(extractFeishuText(cell, links)));
      if (cells.length > 0) rows.push({ cells, isHeader: idx === 0 });
    });
  } else {
    const rowEls = el.querySelectorAll(
      '[data-block-type="table_row"], [class*="table-row"], [class*="tableRow"]'
    );
    rowEls.forEach((rowEl, idx) => {
      const cells = [];
      rowEl.querySelectorAll(
        '[data-block-type="table_cell"], [class*="table-cell"], [class*="tableCell"], td, th'
      ).forEach(cell => cells.push(extractFeishuText(cell, links)));
      if (cells.length > 0) rows.push({ cells, isHeader: idx === 0 });
    });
  }
  return rows.length > 0 ? { type: 'table', rows } : null;
}

function extractFeishuText(el, links, context) {
  return convertFeishuNodeToHtml(el, links, context);
}

function isWechatArticleUrl(url) {
  return typeof url === 'string' && /^https?:\/\/mp\.weixin\.qq\.com(\/|$)/i.test(url);
}

function convertFeishuNodeToHtml(node, links, context) {
  let html = '';
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      html += escapeFeishuHtml(child.textContent);
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;

    const tag   = child.tagName.toLowerCase();
    const cls   = child.getAttribute('class') || '';
    const style = child.getAttribute('style') || '';
    const inner = convertFeishuNodeToHtml(child, links, context);

    if (tag === 'br') { html += '<br>'; continue; }

    // 飞书行尾自动插入的 enter 标记（含零宽空格），直接跳过
    if (child.getAttribute('data-enter') === 'true') continue;
    if (child.getAttribute('data-zero-space') === 'true') continue;

    if (tag === 'code' || cls.includes('code')) {
      html += `<code>${escapeFeishuHtml(child.textContent)}</code>`;
      continue;
    }

    if (tag === 'a') {
      const href = child.getAttribute('href') || '';
      const text = child.textContent.trim();
      // 显示用转换过的内部 HTML，不用 textContent：链接里的加粗等格式要保留
      // （加粗写在 <a> 里面时）。参考资料里仍记纯文本。
      // 公众号文章链接：直接渲染为可点击跳转文字链接，不进参考资料脚注列表
      if (isWechatArticleUrl(href) && text) {
        const safeHref = href.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
        const attr = context === 'callout' ? 'data-wechat-callout="1"' : 'data-wechat-link="1"';
        html += `<a href="${safeHref}" ${attr}>${inner.trim()}</a>`;
        continue;
      }
      if (href && !href.startsWith('#') && text) {
        const existing = links.findIndex(l => l.url === href);
        const idx = existing >= 0 ? existing + 1 : (links.push({ text, url: href }), links.length);
        html += `${inner.trim()}<sup>[${idx}]</sup>`;
      } else {
        html += inner;
      }
      continue;
    }

    // 块级元素（div/p）之间插入换行，空块直接丢弃
    // 注意：必须用 html.trim() 判断前置内容，否则前一个 <br> 会再叠一个 <br>
    if (tag === 'div' || tag === 'p') {
      if (html.trim()) html += '<br>';
      if (inner.trim()) html += inner;
      continue;
    }

    const isBold   = tag === 'strong' || tag === 'b' ||
      cls.includes('bold') ||
      style.includes('font-weight:700')  || style.includes('font-weight: 700') ||
      style.includes('font-weight:600')  || style.includes('font-weight: 600') ||
      style.includes('font-weight:bold') || style.includes('font-weight: bold');
    const isItalic = tag === 'em' || tag === 'i' ||
      cls.includes('italic') || style.includes('font-style:italic');
    const isStrike = tag === 's' || cls.includes('strike') || style.includes('line-through');

    let result = inner;
    if (isBold)   result = `<strong>${result}</strong>`;
    if (isItalic) result = `<em>${result}</em>`;
    if (isStrike) result = `<s>${result}</s>`;
    html += result;
  }
  return html;
}

function escapeFeishuHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
