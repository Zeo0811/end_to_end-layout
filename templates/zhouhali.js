// 周哈里模板（方向二 · 蓝灰研报风）
//
// 输入和十字路口一样是解析器给的 { title, blocks, links }，输出公众号能保留的 HTML：
// 只用内联样式和 section / p / span / strong / em / s / code / a / sup / table / tr / td / img，
// 不用 position、flex、svg、外部字体。
//
// 和 formatter.js 完全独立：工具函数复制过来，只读引用 WX_FONT，十字路口那边一个字不动。

const { WX_FONT } = require('../formatter');

const COLORS = {
  NAVY: '#122C47',     // 海军蓝：H1、H3、加粗、callout 顶边、代码块左边
  STEEL: '#7399C6',    // 钢蓝：章节编号、H2 下划线和短粗条、列表圆圈、有序编号、引用左边
  STEEL_D: '#4A6F9E',  // 深钢蓝：H2 文字、表头文字、参考资料标题
  MIST: '#F5F7FA',     // 雾白：引用底色、代码块底色
  LINE: '#D7E0EB',     // 分隔线
  TXT: 'rgba(0,0,0,0.88)',
};
const { NAVY, STEEL, STEEL_D, MIST, LINE, TXT } = COLORS;
const GREY = '#6B7480';
const CAP_GREY = '#8C96A3';
const NUMF = "'Helvetica Neue', Helvetica, Arial, sans-serif";
const MONO = 'Menlo,Consolas,monospace';

// ── 样式 ─────────────────────────────────────────────────────────────

const BASE = `font-family:${WX_FONT};font-size:15px;color:${TXT};letter-spacing:0.04em;line-height:1.85em;`;
const WRAP = `${BASE}word-wrap:break-word;overflow:hidden;max-width:100%;text-align:left;`;
const P = `${BASE}margin:0 0 22px;text-align:left;`;

const ST = {
  strong: `font-weight:600;color:${NAVY};`,
  em: 'font-style:italic;',
  s: `text-decoration:line-through;color:${CAP_GREY};`,
  u: 'text-decoration:underline;',
  codeInline: `background:${MIST};border-radius:3px;font-size:85%;padding:0.15em 0.4em;color:${NAVY};font-family:${MONO};`,
  link: `color:${NAVY};text-decoration:none;border-bottom:1px solid ${STEEL};word-break:normal;overflow-wrap:break-word;`,
  linkPlain: `color:${NAVY};text-decoration:none;word-break:normal;overflow-wrap:break-word;`,
  sup: `font-size:.7em;color:${STEEL};font-weight:600;line-height:0;vertical-align:super;font-family:${NUMF};`,
  caption: `font-size:12px;color:${CAP_GREY};margin:8px 0 0;text-align:left;line-height:1.6;letter-spacing:0.03em;`,
  h3: `margin:32px 0 16px;font-size:16px;font-weight:700;color:${NAVY};line-height:1.6;`,
  h4: `margin:28px 0 14px;font-size:15px;font-weight:700;color:${NAVY};line-height:1.6;`,
  h5: `margin:24px 0 12px;font-size:15px;font-weight:600;color:${STEEL_D};line-height:1.6;`,
  h6: `margin:20px 0 10px;font-size:14px;font-weight:600;color:${GREY};line-height:1.6;`,
};
const SLASH = `<span style="color:${STEEL};margin-right:6px;">/</span>`;

// ── 文字清洗 ─────────────────────────────────────────────────────────

// 飞书会在标题、图注里夹零宽字符，复制进公众号后变成看不见的空格
const ZW = /[\u200b-\u200d\u2060-\u2064\ufeff]/g;
const clean = (s) => String(s == null ? '' : s).replace(ZW, '');
const trimBr = (s) => s.replace(/^(\s*<br\s*\/?>\s*)+|(\s*<br\s*\/?>\s*)+$/g, '').trim();
const isBlank = (s) => !clean(s).replace(/<br\s*\/?>/g, '').trim();

function escHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function escAttr(text) {
  return String(text || '').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function isAllBold(content) {
  if (!content) return false;
  const trimmed = String(content).trim();
  if (!trimmed) return false;
  const stripped = trimmed.replace(/<strong>[\s\S]*?<\/strong>/g, '');
  return !stripped.replace(/<[^>]+>/g, '').trim();
}

// ── 章节序号 ─────────────────────────────────────────────────────────

const CN = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

// 一到九十九：X、十、十X、X十、X十Y；其他写法（如「一一」）不算序号
function cnToInt(s) {
  if (s.length === 1) return s === '十' ? 10 : CN[s] || 0;
  if (s.length === 2) {
    if (s[0] === '十') return CN[s[1]] ? 10 + CN[s[1]] : 0;
    if (s[1] === '十') return CN[s[0]] ? CN[s[0]] * 10 : 0;
    return 0;
  }
  if (s.length === 3 && s[1] === '十' && CN[s[0]] && CN[s[2]]) return CN[s[0]] * 10 + CN[s[2]];
  return 0;
}

// 「一、背景」→ { num: '01', title: '背景' }；「12.5% 的增长」这种小数不当序号
function splitNumeral(text) {
  const t = trimBr(clean(text));
  let m = t.match(/^([一二三四五六七八九十]{1,3})[、.．]\s*/);
  if (m) {
    const n = cnToInt(m[1]);
    if (n) return { num: String(n).padStart(2, '0'), title: t.slice(m[0].length) };
    return { num: '', title: t };
  }
  m = t.match(/^(\d{1,2})(?:[、．]|\.(?!\d))\s*/);
  if (m) return { num: String(Number(m[1])).padStart(2, '0'), title: t.slice(m[0].length) };
  return { num: '', title: t };
}

// ── 行内 ─────────────────────────────────────────────────────────────

function pi(html) {
  if (!html) return '';
  return clean(html)
    .replace(/<strong>([\s\S]*?)<\/strong>/g, `<strong style="${ST.strong}">$1</strong>`)
    .replace(/<em>([\s\S]*?)<\/em>/g, `<em style="${ST.em}">$1</em>`)
    .replace(/<code>([\s\S]*?)<\/code>/g, `<code style="${ST.codeInline}">$1</code>`)
    .replace(/<s>([\s\S]*?)<\/s>/g, `<s style="${ST.s}">$1</s>`)
    .replace(/<u>([\s\S]*?)<\/u>/g, `<span style="${ST.u}">$1</span>`)
    .replace(/<a\s+href="([^"]*)"([^>]*)>([\s\S]*?)<\/a>/g, (_, href, attrs, text) => {
      if (attrs.includes('data-wechat-link')) return `<a href="${href}">${text}</a>`;
      // callout 里的公众号跳转链接不加下划线，和十字路口一致
      return `<a href="${href}" style="${attrs.includes('data-wechat-callout') ? ST.linkPlain : ST.link}">${text}</a>`;
    })
    .replace(/<sup>\[(\d+)\]<\/sup>/g, `<sup style="${ST.sup}">[$1]</sup>`)
    // 插件解析器给的公众号文章链接：不带样式的 <a>，粘进微信后由微信套自带样式（同插件版十字路口）
    .replace(/__WX_CARD__([\s\S]+?)__WX_SEP__([\s\S]*?)__WX_END__/g, (_, eUrl, eTitle) => {
      const url = decodeURIComponent(eUrl);
      const title = escHtml(decodeURIComponent(eTitle) || '查看原文');
      return `<a href="${escAttr(url)}">${title}</a>`;
    });
}

// 标题、列表项、引用、callout：去零宽、去首尾 <br>，再处理行内
const piTrim = (html) => pi(trimBr(clean(html)));

// ── 块 ───────────────────────────────────────────────────────────────

// 线条：微信粘贴和建草稿都会删掉没有文字的空元素，所以放一个看不见的空格撑住（同空心圆点的写法）
function rule(style) {
  return `<section style="${style}height:0;font-size:0;line-height:0;overflow:hidden;">&nbsp;</section>`;
}

function renderH1(content) {
  const { num, title } = splitNumeral(content);
  // 避免公众号编辑器重排表格列宽。两位数字约 34px，另留 12px 间距。
  // 编号占用行首的内边距，细线按剩余内容区的 100% 排版。
  const gutter = '46px';
  const inline = 'display:inline-block;vertical-align:middle;';
  const numRow = num
    ? `<section style="width:100%;box-sizing:border-box;margin:0 0 10px;padding-left:${gutter};text-align:left;font-size:0;letter-spacing:0;line-height:0;">`
      + `<section style="${inline}width:${gutter};margin-left:-${gutter};font-family:${NUMF};font-size:30px;font-weight:300;line-height:1;color:${STEEL};letter-spacing:0;white-space:nowrap;">${num}</section>`
      + rule(`${inline}width:100%;border-top:1px solid ${LINE};`)
      + `</section>`
    : '';
  return `<section style="margin:64px 0 30px;">${numRow}`
    + `<section style="font-size:21px;font-weight:700;color:${NAVY};line-height:1.45;letter-spacing:0.04em;">${pi(title)}</section>`
    + `</section>`;
}

function renderH2(content) {
  return `<section style="margin:40px 0 22px;">`
    + `<section style="display:inline-block;padding-right:28px;border-bottom:1px solid ${STEEL};font-size:16px;font-weight:700;color:${STEEL_D};line-height:2.4;letter-spacing:0.05em;">${piTrim(content)}</section>`
    + rule(`width:48px;border-top:3px solid ${STEEL};`)
    + `</section>`;
}

function renderList(items, isOrdered, depth, links) {
  if (!items || items.length === 0) return '';
  const W = isOrdered ? 1.6 : 1.3;
  const pStyle = `${BASE}margin:0 0 8px;padding-left:${depth * 1.5 + W}em;text-indent:-${W}em;text-align:left;`;
  let html = '';
  items.forEach((item, index) => {
    // 整条加粗的项，标记跟着变海军蓝
    const c = isAllBold(item.content) ? NAVY : STEEL;
    const marker = isOrdered
      ? `<span style="display:inline-block;width:1.6em;text-indent:0;font-family:${NUMF};font-weight:600;color:${c};">${index + 1}.</span>`
      : `<span style="display:inline-block;width:1.3em;text-indent:0;">`
        + `<span style="display:inline-block;width:5px;height:5px;border:1.5px solid ${c};border-radius:50%;vertical-align:middle;margin-bottom:3px;font-size:0;line-height:0;overflow:hidden;">&nbsp;</span>`
        + `</span>`;
    let nested = '';
    for (const child of item.children || []) nested += renderBlock(child, links, depth + 1);
    html += `<p style="${pStyle}">${marker}${piTrim(item.content)}</p>${nested}`;
  });
  return depth === 0 ? `<section style="padding-bottom:14px;">${html}</section>` : html;
}

function renderImage(block) {
  const src = block.base64 || block.url;
  if (!src) return '';
  const cap = clean(block.caption).trim();
  return `<section style="margin:4px 0 26px;">`
    + `<img src="${escAttr(src)}" style="max-width:100%;height:auto;display:block;" alt="${escAttr(cap || '图片')}" />`
    + (cap ? `<p style="${ST.caption}">${escHtml(cap)}</p>` : '')
    + `</section>`;
}

// data-video-* 属性和 formatter.js 的 renderVideo 一模一样，wechat-api.js 靠它们换成视频。
// 它的正则匹配到第一个 </section> 为止，所以这里面不许再嵌 section。
function renderVideo(block) {
  const videoUrl = escAttr(block.url || '');
  const thumbSrc = block.thumbnailUrl ? escAttr(block.thumbnailUrl) : '';
  const cookiesAttr = block._cookies ? ` data-video-cookies="${escAttr(block._cookies)}"` : '';
  if (thumbSrc) {
    return `<section data-video-src="${videoUrl}" data-video-thumb="${thumbSrc}"${cookiesAttr} style="margin:4px 0 26px;">`
      + `<img src="${thumbSrc}" style="max-width:100%;height:auto;display:block;" alt="视频封面" />`
      + `<p style="${ST.caption}">视频内容请前往原文查看</p></section>`;
  }
  return `<section data-video-src="${videoUrl}"${cookiesAttr} style="margin:0 0 26px;padding:24px 18px;background-color:${MIST};text-align:center;">`
    + `<p style="margin:0;font-size:13px;color:${GREY};line-height:1.6;">视频内容请前往原文查看</p></section>`;
}

// 不做语法高亮；换行转 <br>、行首和连续空格转 &nbsp;，粘进编辑器后缩进不丢
function renderCode(block) {
  const lines = clean(block.content).replace(/\t/g, '    ').split('\n').map((line) =>
    escHtml(line).replace(/ {2,}|^ /g, (m) => '&nbsp;'.repeat(m.length)));
  return `<section style="margin:0 0 26px;padding:12px 14px;background:${MIST};border-left:3px solid ${NAVY};font-family:${MONO};font-size:13px;line-height:1.65;letter-spacing:0;color:${NAVY};white-space:pre-wrap;word-break:break-all;text-align:left;">${lines.join('<br>')}</section>`;
}

function renderTable(block) {
  if (!block.rows || block.rows.length === 0) return '';
  const rows = block.rows.map((row, ri) => {
    const isHeader = row.isHeader || ri === 0;
    const td = isHeader
      ? `padding:8px 10px;border:none;border-bottom:2px solid ${STEEL};font-weight:700;color:${STEEL_D};text-align:left;`
      : `padding:8px 10px;border:none;border-bottom:1px solid ${LINE};font-weight:400;color:#333;text-align:left;`;
    return `<tr>${(row.cells || []).map((cell) => `<td style="${td}">${pi(cell)}</td>`).join('')}</tr>`;
  }).join('');
  return `<section style="overflow-x:auto;margin:0 0 26px;"><table style="border-collapse:collapse;width:100%;font-size:13px;line-height:1.6;border:none;">${rows}</table></section>`;
}

function renderToggle(block, links, depth) {
  const kids = block.children || [];
  const summary = `<section style="font-size:15px;font-weight:700;color:${NAVY};line-height:1.6;margin:0 0 ${kids.length ? 8 : 22}px;">`
    + `<span style="color:${STEEL};">▸ </span>${piTrim(block.content)}</section>`;
  if (!kids.length) return summary;
  return summary
    + `<section style="padding-left:14px;border-left:1px solid ${LINE};margin:0 0 26px;">${kids.map((b) => renderBlock(b, links, depth + 1)).join('')}</section>`;
}

function renderTodo(block) {
  const box = `<span style="display:inline-block;width:1.3em;text-indent:0;color:${STEEL};">${block.checked ? '☑' : '☐'}</span>`;
  const body = block.checked ? `<span style="${ST.s}">${piTrim(block.content)}</span>` : piTrim(block.content);
  return `<p style="${BASE}margin:0 0 10px;padding-left:1.3em;text-indent:-1.3em;text-align:left;">${box}${body}</p>`;
}

function renderEmbed(block) {
  const title = clean(block.title).trim() || '嵌入内容';
  const url = clean(block.url).trim();
  return `<section style="margin:0 0 26px;padding:12px 16px;background-color:${MIST};border-left:3px solid ${STEEL};">`
    + `<p style="margin:0;font-size:12px;color:${STEEL_D};line-height:1.6;">${escHtml(title)}</p>`
    + (url ? `<p style="margin:4px 0 0;font-size:13px;line-height:1.6;word-break:break-all;"><span style="${ST.link}">${escHtml(url)}</span></p>` : '')
    + `</section>`;
}

function renderBookmark(block) {
  const url = clean(block.url).trim();
  const text = clean(block.text).trim() || url;
  const sup = block.linkIndex ? `<sup style="${ST.sup}">[${block.linkIndex}]</sup>` : '';
  return `<p style="${P}"><a href="${escAttr(url)}" style="${ST.link}">${escHtml(text)}</a>${sup}</p>`;
}

function renderBlock(block, links, depth) {
  if (!block) return '';
  switch (block.type) {
    case 'h1': return renderH1(block.content);
    case 'h2': return renderH2(block.content);
    case 'h3': return `<section style="${ST.h3}">${SLASH}${piTrim(block.content)}</section>`;
    case 'h4': return `<section style="${ST.h4}">${SLASH}${piTrim(block.content)}</section>`;
    case 'h5': return `<section style="${ST.h5}">${piTrim(block.content)}</section>`;
    case 'h6': return `<section style="${ST.h6}">${piTrim(block.content)}</section>`;
    case 'paragraph':
      // 空段落丢掉：段间距统一由 p 的下边距决定
      return isBlank(block.content) ? '' : `<p style="${P}">${pi(block.content)}</p>`;
    case 'quote':
      return `<section style="font-family:${WX_FONT};font-size:14px;color:#333;letter-spacing:0.08em;line-height:1.8em;margin:0 0 26px;padding:14px 18px;background-color:${MIST};border-left:3px solid ${STEEL};text-align:left;">${piTrim(block.content)}</section>`;
    case 'callout':
      return `<section style="font-family:${WX_FONT};font-size:14px;color:${TXT};letter-spacing:0.04em;line-height:1.85em;margin:0 0 26px;padding:16px 18px;background-color:#fff;border:1px solid ${LINE};border-top:3px solid ${NAVY};text-align:left;">${piTrim(block.content)}</section>`;
    case 'code': return renderCode(block);
    case 'divider': return rule(`border-top:1px solid ${LINE};margin:8px 0 34px;`);
    case 'bulleted_list': return renderList(block.items, false, depth, links);
    case 'numbered_list': return renderList(block.items, true, depth, links);
    case 'image': return renderImage(block);
    case 'video': return renderVideo(block);
    case 'toggle': return renderToggle(block, links, depth);
    case 'bookmark': return renderBookmark(block);
    case 'todo': return renderTodo(block);
    case 'table': return renderTable(block);
    case 'embed': return renderEmbed(block);
    case 'column_list':
      if (!block.columns) return '';
      return block.columns.map((col) => col.map((b) => renderBlock(b, links, depth)).join('')).join('');
    default: return '';
  }
}

function renderFootnotes(links) {
  const items = links.map((link, i) =>
    `<p style="font-size:12px;color:${GREY};line-height:1.7;margin:.3em 0;letter-spacing:0.02em;word-break:break-all;">`
    + `<span style="color:${STEEL};font-family:${NUMF};margin-right:6px;">${String(i + 1).padStart(2, '0')}</span>`
    + `${escHtml(clean(link.text))}：<span style="color:${CAP_GREY};">${escHtml(clean(link.url))}</span></p>`
  ).join('');
  return `<section style="margin-top:36px;padding-top:14px;border-top:1px solid ${LINE};">`
    + `<p style="font-size:12px;font-weight:700;color:${STEEL_D};margin:0 0 .6em;letter-spacing:.15em;line-height:1.6;">参考资料</p>`
    + `${items}</section>`;
}

// ── 对外 ─────────────────────────────────────────────────────────────

function formatToWechat(parsed, options = {}) {
  if (!parsed || !parsed.blocks) return '<p style="color:red">解析数据为空，请重试</p>';
  const { blocks, links = [] } = parsed;
  let start = 0;
  while (start < blocks.length && blocks[start] && blocks[start].type === 'paragraph' && isBlank(blocks[start].content)) start++;
  let html = '';
  for (let i = start; i < blocks.length; i++) html += renderBlock(blocks[i], links, 0);
  if (links.length > 0) html += renderFootnotes(links);
  // appendHtml 必须落在外层 section 里，否则丢掉基础字体和字色
  html += options.appendHtml || '';
  return `<section style="${WRAP}">${html}</section>`;
}

// 做法照插件 splitFormatToWechat：按块数均分，参考资料只进最后一段，空段丢掉
function splitFormatToWechat(parsed, n) {
  if (!parsed || !parsed.blocks || parsed.blocks.length === 0) return [];
  const { blocks, links = [] } = parsed;
  const size = Math.ceil(blocks.length / n);
  const result = [];
  for (let i = 0; i < blocks.length; i += size) {
    const isLast = i + size >= blocks.length;
    let html = blocks.slice(i, i + size).map((b) => renderBlock(b, links, 0)).join('');
    if (isLast && links.length > 0) html += renderFootnotes(links);
    if (html.trim()) result.push(`<section style="${WRAP}">${html}</section>`);
  }
  return result;
}

module.exports = { formatToWechat, splitFormatToWechat, splitNumeral, COLORS };
