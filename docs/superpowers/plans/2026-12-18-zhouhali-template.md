# 多模板支持 + 「周哈里」模板 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** zeooo.cc 和 Chrome 插件支持按模板排版，新增「周哈里」模板（方向二 · 蓝灰研报风），「测试账号」改名「周哈里」，十字路口现有排版输出逐字节不变。

**Architecture:** 十字路口两份排版代码（服务器 `formatter.js`、插件 `popup/formatter.js`）原地不动，先拍基准快照锁住。服务器新增 `templates/` 登记表，周哈里只在服务器实现一份；发布页、预览页直接用，插件选周哈里时把解析结果发给 `/api/format` 拿回 HTML。插件删掉「十字路口绿」、旧模板服务器同步、提取模板功能。

**Tech Stack:** Node ≥18、Express 4、better-sqlite3、`node --test`；插件是 Manifest V3 原生 JS，测试用 `node:vm` 和 jsdom 26（`Layout-design` 已有 devDependency）。

**Spec:** `docs/superpowers/specs/2026-12-18-zhouhali-template-design.md`（下文「设计 §x」指它的章节）

两个仓库：
- 服务端：`~/end_to_end-layout`（下文路径不带前缀的都在这里）
- 插件：`~/Layout-design`（路径写全）

## Global Constraints

- 十字路口零变化：`~/end_to_end-layout/formatter.js` 和 `~/Layout-design/chrome-extension/popup/formatter.js` 一个字节都不能改；Task 1、Task 2 的快照测试任何时候都必须通过。
- 周哈里输出只用内联样式和 `section`、`p`、`span`、`strong`、`em`、`s`、`code`、`a`、`sup`、`table`、`tr`、`td`、`img`；不用 `position`、`display:flex`、`<svg>`、`<style>`、`class=`、外部字体。
- 周哈里输出里不出现十字路口绿 `#327848`、`#f7faf8`，不出现 `ParaDaily`、`高盛`、`麦肯锡`、`Goldman`、`McKinsey`，也不用绿色 emoji（✅）。
- 模板 id：`crossing`（显示名「十字路口专用」）、`zhouhali`（显示名「周哈里」）；账号名「周哈里」；改名前的旧名「测试账号」。
- 插件连服务器失败时的报错原文：「周哈里模板需要连接 zeooo.cc」（模板显示名换成实际名字，格式 `${name}模板需要连接 zeooo.cc`）。
- 推送 GitHub、改 Railway 变量、调线上改名接口、往公众号建草稿，每一步之前先问用户。commit 可以随时做。
- 只在两个仓库的 `feat/zhouhali-template` 分支上改。`end_to_end-layout` 里未跟踪的 `chrome-extension/` 副本、`Layout-design` 里未暂存的 `callout-preview.html` 删除，都不 add、不动。
- 回复用户、commit message 都用中文。commit message 结尾加 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`。
- 打印 Railway 变量时只显示账号名，不打印 AppID/Secret。

## Review Focus

1. 插件里存着已删模板（`activeTemplate` 是 `__green__` 或「晚点0312」）的老用户，升级后应自动回到「十字路口专用」，转出来和基准一模一样。→ Task 10 的测试。
2. 插件选了周哈里但 zeooo.cc 不通或返回错误：应明确报错，复制按钮不可用，绝不悄悄给出十字路口的结果。→ Task 11 的测试。
3. 飞书文档里的零宽字符（`\u200b`、`\u2062`、`\u2063`）、列表项开头的 `<br>`、图注尾部的 `\u200b`：周哈里输出里不应出现零宽字符、标题前的空行、列表项开头的空行。→ Task 3 的测试。
4. 周哈里号走老式调用（`~/CLAUDE.md` 里的 curl：不传 template、不走 prepare）：应自动用周哈里，且不加推荐阅读、会员群、评论有奖。→ Task 4 的测试。
5. 发布页选了周哈里号，又手动把模板改回「十字路口专用」：应按用户手选的走（显式 template 优先于账号默认）。→ Task 4 的测试。

---

## 文件地图

服务端 `~/end_to_end-layout`：

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `test/fixtures/doc-notion.json`、`doc-feishu.json`、`doc-feishu-real.json` | 新建 | 基准快照输入，两个仓库各放一份相同的 |
| `test/snapshots/fakes.js` | 新建 | 假推荐卡片、会员群、评论有奖卡片 |
| `test/snapshots/record.js` | 新建 | 拍基准快照（只在 Task 1 跑一次） |
| `test/snapshots/crossing/*.html` | 新建 | 快照文件 |
| `test/crossing-snapshot.test.js` | 新建 | 逐字节比对 |
| `templates/zhouhali.js` | 新建 | 周哈里排版器 |
| `templates/index.js` | 新建 | 模板登记表 |
| `templates/preview-sample.js` | 新建 | 样式预览示例内容 |
| `server.js` | 改 | 新接口、prepare/publish 接 template、改名接口 |
| `db.js` | 改 | `renameAccount` |
| `public/index.html` | 改 | 发布页模板下拉、预览页分类 |
| `test/template-zhouhali.test.js`、`test/templates-registry.test.js`、`test/api-templates.test.js`、`test/account-rename.test.js` | 新建 | 各任务测试 |

插件 `~/Layout-design`：

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `test/fixtures/*.json` | 新建 | 从服务端仓库原样复制 |
| `test/helpers/load-formatter.js` | 新建 | 在 vm 里加载 `highlight.min.js` + `formatter.js` |
| `test/helpers/popup-harness.js` | 新建 | jsdom 里跑整个侧边栏，假 chrome / fetch / 剪贴板 |
| `test/snapshots/record.js`、`test/snapshots/crossing/*`、`test/snapshots/popup/*` | 新建 | 基准快照 |
| `test/crossing-snapshot.test.js`、`test/popup-flow.test.js`、`test/cleanup.test.js` | 新建 | 测试 |
| `chrome-extension/popup/popup.js`、`popup.html`、`popup.css` | 改 | 删旧功能、模板下拉、周哈里走服务器 |
| `chrome-extension/manifest.json`、`background.js` | 改 | 删 template-bridge、saveTemplates，版本号 |
| `chrome-extension/popup/green-style.js`、`formatter-green.js`、`content/template-bridge.js`、`test/green-style.test.js` | 删 | |

---

## 第一部分：基准快照（动任何代码之前）

### Task 1: 服务端十字路口基准快照

**Files:**
- Create: `test/fixtures/doc-notion.json`、`test/fixtures/doc-feishu.json`、`test/fixtures/doc-feishu-real.json`
- Create: `test/snapshots/fakes.js`、`test/snapshots/record.js`、`test/snapshots/crossing/<fixture>.format.html`、`test/snapshots/crossing/<fixture>.publish.html`
- Test: `test/crossing-snapshot.test.js`

**Interfaces:**
- Produces: `test/snapshots/fakes.js` 导出 `FAKE_RECO`（`[{ title, url, dataUri }]` 两张）、`FAKE_MEMBER`（`{ title, url, dataUri }`）、`FAKE_PRIZE`（`{ dataUri }`）、`FIXTURES`（`['doc-notion', 'doc-feishu', 'doc-feishu-real']`）、`loadFixture(name) → object`（每次返回深拷贝）、`read(file) → string`（读 `test/snapshots/crossing/` 下的文件）。Task 3、4、5 都用它们。

- [ ] **Step 1: 建分支，先把设计文档和本计划提交**

```bash
cd ~/end_to_end-layout && git switch -c feat/zhouhali-template
git add docs/superpowers/specs/2026-12-18-zhouhali-template-design.md docs/superpowers/plans/2026-12-18-zhouhali-template.md
git commit -m "docs: 周哈里模板设计与实施计划"
```

- [ ] **Step 2: 写两份合成测试文档**

先读 `parsers/notion-parser.js`、`parsers/feishu-parser.js` 和 `~/Layout-design/chrome-extension/content/` 下两个解析器，字段名照它们的真实输出写。两份都要覆盖设计 §2 列的所有块类型，具体要有：
- 开头两个空段落（一个空串、一个只有 `\u200b`）
- `h1`（「一、背景」「10、结尾」「1. 引言」各一个，再加一个不带序号的）、`h2`、`h3`、`h4`、`h5`、`h6`
- 段落：带 `<br>` 软换行；带 `<strong>`、`<em>`、`<s>`、`<code>`、`<a href>`、`<sup>[1]</sup>`；带 `__WX_CARD__${encodeURIComponent(url)}__WX_SEP__${encodeURIComponent(title)}__WX_END__`；中间夹一个空段落
- `quote`；`callout`（首尾带 `<br>`，内含一个 `<a href="..." data-wechat-callout="1">`）
- `code`（`language: 'javascript'` 一个，没有 language 一个，内容含 `<` 和 `&`）
- `bulleted_list`、`numbered_list`：含整条加粗的一项、含 `children` 嵌套一层
- `image`：一张带 `base64`（1×1 PNG 的 data URI）带图注，一张只有 `url` 没图注
- `video`：一个带 `thumbnailUrl` 和 `_cookies`，一个都不带
- `toggle`（带 children）、`table`（首行 `isHeader: true`）、`embed`、`bookmark`（带 `linkIndex`）、`todo`（勾选和未勾选各一）、`column_list`（两栏）
- 顶层 `links` 数组（至少两条，供参考资料）

`doc-feishu.json` 另外要有飞书的毛病：标题里夹 `\u200b`、`\u2062`、`\u2063`；列表项 `content` 以 `<br>` 开头；图注以 `\u200b` 结尾。

- [ ] **Step 3: 抓一份真实飞书文档**

```bash
cd ~/end_to_end-layout && node -e "
const fs=require('fs');require('./parsers/crawler').crawl('https://gcn4ow9gnf4q.feishu.cn/docx/C85qdXfGOoVHDPxo7lncBB9knLf')
.then(p=>{fs.writeFileSync('test/fixtures/doc-feishu-real.json',JSON.stringify(p,null,1));console.log(p.blocks.length,'blocks');process.exit(0)})
.catch(e=>{console.error(e);process.exit(1)})"
```

Expected：打印出块数（几十到上百）。报缺 Chromium 就先跑 `npx playwright install chromium` 再重试。

- [ ] **Step 4: 写 `test/snapshots/fakes.js` 和 `test/snapshots/record.js`**

`record.js` 对 `FIXTURES` 里每一份：
- `<name>.format.html` = `formatToWechat(loadFixture(name))`
- `<name>.publish.html` = `formatToWechat(loadFixture(name), { appendHtml: buildRecommendBlock(FAKE_RECO) + buildMemberBlock(FAKE_MEMBER) + buildPrizeBlock(FAKE_PRIZE) })`（和 `server.js` 里 `/api/publish` 的拼法一致：推荐阅读在前，会员群、评论有奖在后）

目标文件已存在时拒绝覆盖并退出码 1，除非带 `--force`。

- [ ] **Step 5: 拍快照**

Run: `node test/snapshots/record.js && ls test/snapshots/crossing`
Expected：6 个 `.html` 文件。

- [ ] **Step 6: 写比对测试 `test/crossing-snapshot.test.js`**

```js
for (const name of FIXTURES) {
  test(`十字路口快照 · ${name} · 正文`, () => {
    assert.strictEqual(formatToWechat(loadFixture(name)), read(`${name}.format.html`));
  });
  test(`十字路口快照 · ${name} · 发布全文`, () => {
    const appendHtml = buildRecommendBlock(FAKE_RECO) + buildMemberBlock(FAKE_MEMBER) + buildPrizeBlock(FAKE_PRIZE);
    assert.strictEqual(formatToWechat(loadFixture(name), { appendHtml }), read(`${name}.publish.html`));
  });
}
```

- [ ] **Step 7: 跑测试**

Run: `npm test`
Expected：全部 PASS（含原有测试）。

- [ ] **Step 8: 确认快照是在未改动的代码上拍的**

Run: `git diff --stat main -- formatter.js server.js parsers/`
Expected：没有输出。

- [ ] **Step 9: Commit**

```bash
git add test/fixtures test/snapshots test/crossing-snapshot.test.js
git commit -m "test: 十字路口排版基准快照（服务端）"
```

### Task 2: 插件十字路口基准快照

**Files:**
- Create: `~/Layout-design/test/fixtures/*.json`（从服务端仓库原样复制）
- Create: `~/Layout-design/test/helpers/load-formatter.js`、`~/Layout-design/test/helpers/popup-harness.js`
- Create: `~/Layout-design/test/snapshots/record.js`、`test/snapshots/crossing/*`、`test/snapshots/popup/*`
- Test: `~/Layout-design/test/crossing-snapshot.test.js`、`~/Layout-design/test/popup-flow.test.js`

**Interfaces:**
- Produces: `loadFormatter() → vm.Context`，按顺序在同一个 context 里跑 `popup/highlight.min.js`、`popup/formatter.js`，context 上能调 `formatToWechat`、`splitFormatToWechat`。
- Produces: `runPopup(opts) → Promise<Result>`，Task 10、11 继续用：
  - `opts`：`{ url, parsed, storage = {}, routes = {}, actions = [] }`
    - `routes`：键是 `https://zeooo.cc` 下的路径（如 `'/api/recommend'`），值是 `(body, req) => ({ status = 200, json })` 或抛错表示网络不通。没列出的 URL 一律 reject（模拟连不上）。
    - `actions`：转换完成后依次执行的步骤，`{ type: 'pickReco', ids }` 勾选并确认推荐；`{ type: 'selectTemplate', value }` 切换模板下拉并等渲染结束。
  - `Result`：`{ copyHtml, segmentHtml: string[], fetchLog: [{ url, method, body }], parseCalls, statusText, badgeText, templateOptions: [{ value, label }], templateValue, copyDisabled, recoVisible, storage, window }`；从没复制过时 `copyHtml` 是 `undefined`、`segmentHtml` 是 `[]`。
  - 同一文件还导出 `FIXTURES`、`loadFixture(name)`（深拷贝）、`read(rel)`（读 `test/snapshots/` 下的文件）、`crossingOpts(name)`、`crossingRecoOpts()`。
- 假环境的约定（之后的任务不许改这些约定，只能加）：
  - jsdom 从 `chrome-extension/popup/popup.html` 建 DOM，`runScripts: 'outside-only'`；按 popup.html 里 `<script src>` 的顺序读文件 `window.eval`，这样删掉脚本标签后 harness 自动跟着变。
  - `chrome.tabs.query` 返回 `[{ id: 1, url }]`；`chrome.tabs.sendMessage` 对 `ping` 回 `{ ok: true, pageType }`（按 url 判 notion / feishu），对 `parse` 回 `{ success: true, data: 深拷贝(parsed) }` 并计数 `parseCalls`。
  - `chrome.runtime.sendMessage`：`fetchImageAsBase64` 回 `{ success: true, url, data: 'data:image/png;base64,' + Buffer.from(url).toString('base64') }`；其余消息照实存进假 storage 或回 `{ success: true }`。
  - `chrome.storage.local` 是内存对象，`get`、`set`、`remove` 都要有。`chrome.tabs.onActivated` 等 `addListener` 一律空实现。`chrome.scripting.executeScript` 回 `[{ result: {} }]`。
  - 剪贴板：`window.ClipboardItem` 和 `window.Blob` 换成假的，`navigator.clipboard.write` 把 `text/html` 那份字符串存进 `copyHtml` 或 `segmentHtml[i]`。
  - 时序：等徽标不再是「检测中...」、假 fetch 的未完成请求数归零，再点「一键转换」。之后轮询（每步最长 5 秒，超时让测试失败并带上 `statusText`）直到三种情况之一：复制按钮可用；状态栏变成错误；推荐面板出现了候选。然后依次执行 `actions`，每个 action 之后再等复制按钮可用。最后，复制按钮可用就点「完整复制」，再逐个点分段按钮；状态栏是错误就不点，直接返回。

- [ ] **Step 1: 建分支、复制测试文档**

```bash
cd ~/Layout-design && git fetch && git switch -c feat/zhouhali-template origin/main
mkdir -p test/fixtures && cp ~/end_to_end-layout/test/fixtures/*.json test/fixtures/
```

- [ ] **Step 2: 写 `test/helpers/load-formatter.js` 和 `test/helpers/popup-harness.js`**

按上面 Interfaces 的约定写。这一步不许改 `chrome-extension/` 下任何文件；popup.js 碰到了没打桩的 chrome API，就在 harness 里补桩。

- [ ] **Step 3: 写 `test/snapshots/record.js` 并拍快照**

每份测试文档记录：
- `crossing/<name>.format.html` = `ctx.formatToWechat(fixture)`
- `crossing/<name>.split.json` = `{ 2: splitFormatToWechat(f, 2), 3: …, 4: … }`
- `popup/<name>.copy.html`、`popup/<name>.segments.json`：`runPopup`，url 用 `https://www.notion.so/x`（飞书文档用 `https://x.feishu.cn/docx/abc`），routes 为 `/api/accounts` → `{ ok: true, accounts: [{ name: '十字路口Crossing' }] }`、`/api/recommend` → `{ ok: true, candidates: [] }`、`/api/tail-block` → `{ ok: true, html: '<section data-t="tail">TAIL</section>' }`
- 只对 `doc-notion` 再记一份 `popup/doc-notion.copy-reco.html`：`/api/recommend` 回一条候选 `{ id: 7, title: '旧文', thumbUrl: '', sharedEntities: ['AI'] }`，`/api/recommend-html` 回 `{ ok: true, html: '<section data-t="reco">RECO</section><section data-t="tail">TAIL</section>', count: 1, skipped: 0 }`，actions `[{ type: 'pickReco', ids: [7] }]`

同样拒绝覆盖已有文件，除非 `--force`。

Run: `node test/snapshots/record.js && ls test/snapshots/crossing test/snapshots/popup`
Expected：crossing 下 6 个文件，popup 下 7 个文件。

- [ ] **Step 4: 写比对测试**

`test/crossing-snapshot.test.js`：每份文档的 `formatToWechat` 和三种分段数逐字节等于快照。
`test/popup-flow.test.js`：

```js
for (const name of FIXTURES) {
  test(`侧边栏 · 十字路口 · ${name}`, async () => {
    const r = await runPopup(crossingOpts(name));
    assert.strictEqual(r.copyHtml, read(`popup/${name}.copy.html`));
    assert.deepStrictEqual(r.segmentHtml, JSON.parse(read(`popup/${name}.segments.json`)));
  });
}
test('侧边栏 · 十字路口 · 勾选推荐阅读', async () => {
  const r = await runPopup(crossingRecoOpts());
  assert.strictEqual(r.copyHtml, read('popup/doc-notion.copy-reco.html'));
});
```

`crossingOpts`、`crossingRecoOpts` 放在 `test/helpers/popup-harness.js` 里导出，record 和测试共用同一份。

- [ ] **Step 5: 跑测试**

Run: `cd ~/Layout-design && npm test`
Expected：全部 PASS。

- [ ] **Step 6: 确认没动插件代码**

Run: `git status --short chrome-extension/`
Expected：没有输出。

- [ ] **Step 7: Commit**

```bash
git add test/fixtures test/helpers test/snapshots test/crossing-snapshot.test.js test/popup-flow.test.js
git commit -m "test: 十字路口排版基准快照（插件排版器 + 侧边栏全流程）"
```

---

## 第二部分：服务端

### Task 3: 周哈里排版器 `templates/zhouhali.js`

**Files:**
- Create: `templates/zhouhali.js`
- Test: `test/template-zhouhali.test.js`

**Interfaces:**
- Consumes: `require('../formatter').WX_FONT`（只读导出，不改 formatter.js）；`test/snapshots/fakes.js` 的 `FIXTURES`、`loadFixture`。
- Produces:
  - `formatToWechat(parsed, options = {}) → string`：和十字路口同一个约定。外层一个 `<section style="${WRAP}">`；跳过开头的空段落；丢掉空段落；有 `links` 时末尾加参考资料；`options.appendHtml` 放进外层 section 里面。`parsed` 为空或没有 `blocks` 时返回 `'<p style="color:red">解析数据为空，请重试</p>'`。
  - `splitFormatToWechat(parsed, n) → string[]`：做法照插件 `splitFormatToWechat`：`size = Math.ceil(blocks.length / n)`，按块切，参考资料只进最后一段，每段单独包外层 section，内容为空的段丢掉。
  - `splitNumeral(text) → { num: string, title: string }`
  - `COLORS`：`{ NAVY: '#122C47', STEEL: '#7399C6', STEEL_D: '#4A6F9E', MIST: '#F5F7FA', LINE: '#D7E0EB', TXT: 'rgba(0,0,0,0.88)' }`

样式数值以设计 §5.2 为准。设计留给实施者的几项，这里定下：

| 组件 | 数值 |
| --- | --- |
| 外层 `WRAP` | `font-family:${WX_FONT};font-size:15px;color:rgba(0,0,0,0.88);letter-spacing:0.04em;line-height:1.85em;word-wrap:break-word;overflow:hidden;max-width:100%;text-align:left;` |
| H4 | 同 H3 带钢蓝「/」，15px，`margin:28px 0 14px` |
| H5 | 15px、600、深钢蓝，不带「/」，`margin:24px 0 12px` |
| H6 | 14px、600、`#6B7480`，`margin:20px 0 10px` |
| 链接 | `color:#122C47;text-decoration:none;border-bottom:1px solid #7399C6;word-break:normal;overflow-wrap:break-word;` |
| callout 里的公众号链接（`data-wechat-callout`） | 同上但不要 `border-bottom` |
| `__WX_CARD__` | 换成不带样式的 `<a href="${url}">${title}</a>`，标题为空用「查看原文」，和插件版一样 |
| 行内代码 | `background:#F5F7FA;border-radius:3px;font-size:85%;padding:0.15em 0.4em;color:#122C47;font-family:Menlo,Consolas,monospace;` |
| 斜体 / 删除线 | `font-style:italic;` / `text-decoration:line-through;color:#8C96A3;` |
| 角标 `<sup>[n]</sup>` | `font-size:.7em;color:#7399C6;font-weight:600;line-height:0;vertical-align:super;font-family:'Helvetica Neue', Helvetica, Arial, sans-serif;` |
| 书签 | 一个段落，里面是链接样式的 `<a>` 加角标，不加 🔗 |
| 待办 | 悬挂缩进同无序列表（1.3em），未勾选标记「☐」、已勾选「☑」，标记钢蓝；已勾选正文加删除线样式 |
| 嵌入 | 雾白底、左边 3px 钢蓝、`padding:12px 16px;margin:0 0 26px`；第一行 12px 深钢蓝写标题（没有就「嵌入内容」），第二行 13px 链接样式写 URL |
| 折叠块 | 标题 15px、700、海军蓝，前缀钢蓝「▸ 」；内容 `padding-left:14px;border-left:1px solid #D7E0EB;margin:0 0 26px` |
| 视频 | 外层 `section` 带上和 `formatter.js` 的 `renderVideo` 一模一样的 `data-video-src`、`data-video-thumb`、`data-video-cookies` 属性（`wechat-api.js` 靠它们处理视频）；有封面：图片 + 图注样式的「视频内容请前往原文查看」；没封面：雾白底、`padding:24px 18px`、13px `#6B7480` 的同一句话。这个 section 里面不许再嵌 `<section>`（`wechat-api.js` 的正则匹配到第一个 `</section>` 为止） |
| 代码块 | 不做语法高亮，转义后原样放；不显示语言名 |
| 分栏 | 各栏顺序展开，和十字路口一样 |
| 文字清洗 | 所有文字内容去掉 `[\u200b-\u200d\u2060-\u2064\ufeff]`；标题、列表项、引用、callout 去掉首尾 `<br>`；图注 trim |

`splitNumeral`：开头匹配 `^([一二三四五六七八九十]{1,3})[、.．]\s*` 或 `^(\d{1,2})[、.．]\s*`，数字补成两位；中文数字支持一到九十九（「十」「十二」「二十」「二十三」）。

- [ ] **Step 1: 写失败的测试 `test/template-zhouhali.test.js`**

```js
const Z = require('../templates/zhouhali');
const one = (block, links = []) => Z.formatToWechat({ title: 'T', links, blocks: [block] });

test('序号拆成两位编号', () => {
  assert.deepStrictEqual(Z.splitNumeral('一、背景'), { num: '01', title: '背景' });
  assert.deepStrictEqual(Z.splitNumeral('十二、结尾'), { num: '12', title: '结尾' });
  assert.deepStrictEqual(Z.splitNumeral('二十三．尾声'), { num: '23', title: '尾声' });
  assert.deepStrictEqual(Z.splitNumeral('1. 引言'), { num: '01', title: '引言' });
  assert.deepStrictEqual(Z.splitNumeral('3、方法'), { num: '03', title: '方法' });
  assert.deepStrictEqual(Z.splitNumeral('没有序号'), { num: '', title: '没有序号' });
});
test('H1 带序号：表格编号行 + 标题行', () => {
  const h = one({ type: 'h1', content: '一、背景' });
  assert.ok(h.includes('font-size:30px') && h.includes('font-weight:300') && h.includes('>01</td>'));
  assert.ok(h.includes('border-top:1px solid #D7E0EB'));
  assert.ok(h.includes('font-size:21px') && h.includes('color:#122C47') && h.includes('>背景</section>'));
  assert.ok(h.includes('margin:64px 0 30px'));
});
test('H1 无序号：没有表格', () => assert.ok(!one({ type: 'h1', content: '前言' }).includes('<table')));
test('H2 下划线 + 48px 短粗条', () => {
  const h = one({ type: 'h2', content: '小节' });
  assert.ok(h.includes('border-bottom:1px solid #7399C6') && h.includes('color:#4A6F9E') && h.includes('width:48px;border-top:3px solid #7399C6'));
});
test('H3 前面是钢蓝斜杠', () => assert.ok(one({ type: 'h3', content: '要点' }).includes('<span style="color:#7399C6;margin-right:6px;">/</span>要点')));
test('正文与加粗', () => {
  const h = one({ type: 'paragraph', content: '甲<strong>乙</strong>' });
  assert.ok(h.includes('margin:0 0 22px') && h.includes('<strong style="font-weight:600;color:#122C47;">乙</strong>'));
  assert.ok(h.startsWith('<section style="font-family:') && h.includes('letter-spacing:0.04em') && h.includes('line-height:1.85em'));
});
test('无序列表：空心圆、悬挂缩进 1.3em', () => {
  const h = one({ type: 'bulleted_list', items: [{ content: 'a' }] });
  assert.ok(h.includes('border:1.5px solid #7399C6') && h.includes('border-radius:50%') && h.includes('padding-left:1.3em') && h.includes('text-indent:-1.3em'));
  assert.ok(h.includes('padding-bottom:14px'));
});
test('有序列表：编号占 1.6em', () => assert.ok(one({ type: 'numbered_list', items: [{ content: 'a' }] }).includes('width:1.6em')));
test('引用与 callout', () => {
  assert.ok(one({ type: 'quote', content: 'q' }).includes('border-left:3px solid #7399C6'));
  const c = one({ type: 'callout', content: '<br>c<br>' });
  assert.ok(c.includes('border-top:3px solid #122C47') && !/<br\s*\/?>/.test(c));
});
test('图注左对齐、去掉零宽字符', () => {
  const h = one({ type: 'image', url: 'https://x/y.png', caption: '说明\u200b' });
  assert.ok(h.includes('color:#8C96A3') && h.includes('text-align:left') && h.includes('>说明</p>'));
});
test('飞书毛病：标题零宽字符、列表项开头 <br>', () => {
  assert.ok(one({ type: 'h2', content: '\u200b小\u2062节\u2063' }).includes('>小节</section>'));
  assert.ok(!/<br/.test(one({ type: 'bulleted_list', items: [{ content: '<br>项目' }] })));
  assert.ok(!/<br/.test(one({ type: 'numbered_list', items: [{ content: '<br/>项目' }] })));
});
test('没有图源的图片不输出', () => assert.strictEqual(one({ type: 'image' }), one({ type: 'paragraph', content: '' })));
test('表头下边 2px 钢蓝', () => assert.ok(one({ type: 'table', rows: [{ cells: ['a'], isHeader: true }, { cells: ['b'] }] }).includes('border-bottom:2px solid #7399C6')));
test('代码块：海军蓝左边、转义', () => {
  const h = one({ type: 'code', language: 'javascript', content: 'a<b&c' });
  assert.ok(h.includes('border-left:3px solid #122C47') && h.includes('a&lt;b&amp;c'));
});
test('参考资料两位编号', () => {
  const h = one({ type: 'paragraph', content: 'x<sup>[1]</sup>' }, [{ text: '来源', url: 'https://a' }]);
  assert.ok(h.includes('参考资料') && h.includes('>01</span>') && h.includes('letter-spacing:.15em'));
});
test('公众号卡片标记变成不带样式的链接', () => {
  const m = `__WX_CARD__${encodeURIComponent('https://mp.weixin.qq.com/s/x')}__WX_SEP__${encodeURIComponent('标题')}__WX_END__`;
  assert.ok(one({ type: 'paragraph', content: m }).includes('<a href="https://mp.weixin.qq.com/s/x">标题</a>'));
});
test('视频保留 data-video-* 属性，内部不嵌 section', () => {
  const h = one({ type: 'video', url: 'https://v', thumbnailUrl: 'https://t', _cookies: 'k=v' });
  const m = h.match(/<section[^>]*data-video-src="https:\/\/v"[^>]*>([\s\S]*?)<\/section>/);
  assert.ok(m && h.includes('data-video-thumb="https://t"') && h.includes('data-video-cookies="k=v"') && !m[1].includes('<section'));
});
test('appendHtml 落在外层 section 里', () => {
  const h = Z.formatToWechat({ blocks: [{ type: 'paragraph', content: 'a' }], links: [] }, { appendHtml: '<p>END</p>' });
  assert.ok(h.endsWith('<p>END</p></section>'));
});
for (const name of FIXTURES) {
  test(`${name} · 每种块都有输出、没有禁用写法`, () => {
    const f = loadFixture(name);
    const h = Z.formatToWechat(f);
    for (const bad of ['position:', 'display:flex', '<svg', '<style', 'class=', '#327848', '#f7faf8', '✅', 'ParaDaily', '高盛', '麦肯锡', 'Goldman', 'McKinsey', '__WX_CARD__'])
      assert.ok(!h.includes(bad), `${name} 出现 ${bad}`);
    assert.ok(!/[\u200b-\u200d\u2060-\u2064\ufeff]/.test(h), '零宽字符');
    for (const b of f.blocks) {
      const empty = b.type === 'paragraph' && !String(b.content || '').replace(/[\u200b-\u200d\u2060-\u2064\ufeff]/g, '').trim();
      if (!empty) assert.notStrictEqual(one(b, f.links), one({ type: 'paragraph', content: '' }), `${name} 的 ${b.type} 没有输出`);
    }
  });
  test(`${name} · 分段：参考资料只在最后一段`, () => {
    const segs = Z.splitFormatToWechat(loadFixture(name), 3);
    assert.ok(segs.length >= 1 && segs.length <= 3);
    segs.forEach((s, i) => assert.strictEqual(s.includes('参考资料'), i === segs.length - 1));
  });
}
```

- [ ] **Step 2: 跑测试确认失败**

Run: `node --test test/template-zhouhali.test.js`
Expected：FAIL，`Cannot find module '../templates/zhouhali'`。

- [ ] **Step 3: 实现 `templates/zhouhali.js`**

结构仿 `formatter.js`（`renderBlock` 按 `block.type` 分派、`pi()` 处理行内标签、`renderList` 递归嵌套，每层多缩 1.5em），需要的工具函数（`escHtml`、`escAttr`、`isAllBold`）复制过来，不从 formatter.js 引内部函数。整条加粗的列表项，标记改成海军蓝。

- [ ] **Step 4: 跑测试确认通过**

Run: `node --test test/template-zhouhali.test.js && npm test`
Expected：全部 PASS。

- [ ] **Step 5: 生成一份本地效果页给自己看**

用 `doc-feishu-real.json` 渲染一个 HTML，放进 `~/Downloads/周哈里模板素材/实现效果_feishu-real.html`（外面包一个 375px 宽的容器），和 `三个方向预览.html` 里的方向二并排对比：H1 编号行、H2 短粗条、空心圆、图注、callout、参考资料看起来要一致。不一致就改代码再看，直到一致。

- [ ] **Step 6: Commit**

```bash
git add templates/zhouhali.js test/template-zhouhali.test.js
git commit -m "feat: 周哈里排版器（蓝灰研报风）"
```

### Task 4: 模板登记表 `templates/index.js`

**Files:**
- Create: `templates/index.js`
- Test: `test/templates-registry.test.js`

**Interfaces:**
- Consumes: `formatter.formatToWechat`；Task 3 的 `zhouhali.formatToWechat`、`zhouhali.splitFormatToWechat`；Task 1 的 `fakes.js`。
- Produces:
  - 模板对象：`{ id, name, render(parsed, options) → string, renderSegments?(parsed, n) → string[], tailBlocks: boolean, defaultForAccounts: string[] }`
    - `crossing`：`name: '十字路口专用'`，`render: formatter.formatToWechat`，没有 `renderSegments`，`tailBlocks: true`，`defaultForAccounts: []`
    - `zhouhali`：`name: '周哈里'`，`render: zhouhali.formatToWechat`，`renderSegments: zhouhali.splitFormatToWechat`，`tailBlocks: false`，`defaultForAccounts: ['周哈里']`
  - `listTemplates() → [{ id, name, defaultForAccounts }]`（按上面顺序）
  - `getTemplate(id) → template | undefined`
  - `resolveTemplate(accountName, templateId) → { template } | { error }`：传了 id 就用它，不认识返回 `{ error: '未知模板：' + templateId }`；没传（`undefined`、`null`、`''`）就找 `defaultForAccounts` 含该账号的，找不到用 `crossing`。
  - `renderForPublish(template, parsed, { recommendHtml = '', tailHtml = '' } = {}) → string`：`tailBlocks` 为真时 `template.render(parsed, { appendHtml: recommendHtml + tailHtml })`，为假时 `template.render(parsed, {})`。

- [ ] **Step 1: 写失败的测试**

```js
const T = require('../templates');
test('列表', () => assert.deepStrictEqual(T.listTemplates(), [
  { id: 'crossing', name: '十字路口专用', defaultForAccounts: [] },
  { id: 'zhouhali', name: '周哈里', defaultForAccounts: ['周哈里'] },
]));
test('不传模板按账号默认', () => {
  assert.strictEqual(T.resolveTemplate('十字路口Crossing').template.id, 'crossing');
  assert.strictEqual(T.resolveTemplate('周哈里', '').template.id, 'zhouhali');
  assert.strictEqual(T.resolveTemplate('别的号', null).template.id, 'crossing');
});
test('显式模板优先于账号默认', () => {
  assert.strictEqual(T.resolveTemplate('周哈里', 'crossing').template.id, 'crossing');
  assert.strictEqual(T.resolveTemplate('十字路口Crossing', 'zhouhali').template.id, 'zhouhali');
});
test('不认识的模板报错', () => assert.deepStrictEqual(T.resolveTemplate('周哈里', 'nope'), { error: '未知模板：nope' }));
const tail = () => ({ recommendHtml: buildRecommendBlock(FAKE_RECO), tailHtml: buildMemberBlock(FAKE_MEMBER) + buildPrizeBlock(FAKE_PRIZE) });
for (const name of FIXTURES) {
  test(`十字路口发布全文和基准逐字节一致 · ${name}`, () => {
    assert.strictEqual(T.renderForPublish(T.getTemplate('crossing'), loadFixture(name), tail()), read(`${name}.publish.html`));
  });
  test(`周哈里不加文末三块 · ${name}`, () => {
    const h = T.renderForPublish(T.resolveTemplate('周哈里').template, loadFixture(name), tail());
    for (const s of ['推荐阅读', '加入会员群', '评论有奖', FAKE_MEMBER.dataUri, FAKE_PRIZE.dataUri]) assert.ok(!h.includes(s), s);
  });
}
```

- [ ] **Step 2: 跑测试确认失败**

Run: `node --test test/templates-registry.test.js`
Expected：FAIL，`Cannot find module '../templates'`。

- [ ] **Step 3: 实现 `templates/index.js`**

- [ ] **Step 4: 跑测试确认通过**

Run: `npm test`
Expected：全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add templates/index.js test/templates-registry.test.js
git commit -m "feat: 模板登记表与发布全文拼装"
```

### Task 5: 只读接口 `/api/templates`、`/api/format`、`/api/template-preview`

**Files:**
- Create: `templates/preview-sample.js`
- Modify: `server.js`（`authOrKey` 上方的注释；在 `/api/tail-block` 附近加三条路由）
- Test: `test/api-templates.test.js`

**Interfaces:**
- Consumes: Task 4 的 `listTemplates`、`getTemplate`。
- Produces（插件、发布页、预览页依赖这些形状）：
  - `GET /api/templates`（`authOrKey`）→ `{ ok: true, templates: [{ id, name, defaultForAccounts }] }`
  - `POST /api/format`（`authOrKey`）入参 `{ parsed, template, segments }` → `{ ok: true, html, segments: string[] }`
    - `parsed` 没有 `blocks` 数组 → 400 `{ error: '缺少解析结果' }`
    - `template` 不认识 → 400 `{ error: '未知模板：<id>' }`
    - 模板没有 `renderSegments`（即 `crossing`）→ 400 `{ error: '十字路口专用在插件本地排版，不走服务器' }`
    - `segments` 是 1 到 10 的整数就分段，否则返回 `segments: []`
  - `GET /api/template-preview`（不要登录）
    - 不带参数 → `{ ok: true, templates: [{ id, name }] }`（不返回 `defaultForAccounts`，免得公开页面暴露账号名）
    - `?template=<id>` → `{ ok: true, id, name, cards: [{ label, html }] }`，`html = template.render(section.doc)`；不认识 → 400
  - `templates/preview-sample.js` 导出 `PREVIEW_SECTIONS: [{ label, doc: { title, blocks, links } }]`：标签和顺序照 `public/index.html` 里十字路口的 21 张卡片（「H1 · 一级标题」到「footnotes · 脚注」），示例文字也照抄，只有 H1 示例改成「一、这是一级标题 H1」，好让编号露出来。

这里和设计 §5.4 有一处不同：设计说预览页分类「按 `/api/templates` 生成」，但预览页不登录也能看，而 `/api/templates` 要登录。所以预览页改从公开的 `/api/template-preview`（不带参数）拿分类列表。

- [ ] **Step 1: 写失败的测试 `test/api-templates.test.js`**

照 `test/api-contract.test.js` 的写法起服务进程，`PORT = 3898`，`EXTENSION_API_KEY: 'test-key-abc123'`。

```js
const KEY = { 'Content-Type': 'application/json', 'X-Extension-Key': 'test-key-abc123' };
test('模板列表要凭证', async () => assert.strictEqual((await get('/api/templates')).status, 401));
test('模板列表：登录或插件 key 都行', async () => {
  for (const h of [auth(), KEY]) {
    const { status, body } = await get('/api/templates', h);
    assert.strictEqual(status, 200);
    assert.deepStrictEqual(body.templates.map(t => t.id), ['crossing', 'zhouhali']);
  }
});
test('format：周哈里整篇 + 分段', async () => {
  const f = loadFixture('doc-notion');
  const { status, body } = await post('/api/format', { parsed: f, template: 'zhouhali', segments: 3 }, KEY);
  assert.strictEqual(status, 200);
  assert.strictEqual(body.html, Z.formatToWechat(loadFixture('doc-notion')));
  assert.deepStrictEqual(body.segments, Z.splitFormatToWechat(loadFixture('doc-notion'), 3));
});
test('format：不传分段数返回空数组', async () => {
  const { body } = await post('/api/format', { parsed: loadFixture('doc-notion'), template: 'zhouhali' }, KEY);
  assert.deepStrictEqual(body.segments, []);
});
test('format：拒绝十字路口、不认识的模板、空内容、无凭证', async () => {
  assert.match((await post('/api/format', { parsed: { blocks: [] }, template: 'crossing' }, KEY)).body.error, /插件本地/);
  assert.strictEqual((await post('/api/format', { parsed: { blocks: [] }, template: 'nope' }, KEY)).status, 400);
  assert.strictEqual((await post('/api/format', { template: 'zhouhali' }, KEY)).status, 400);
  assert.strictEqual((await post('/api/format', { parsed: { blocks: [] }, template: 'zhouhali' }, { 'Content-Type': 'application/json' })).status, 401);
});
test('预览列表公开，不带账号名', async () => {
  const { status, body } = await get('/api/template-preview');
  assert.strictEqual(status, 200);
  assert.deepStrictEqual(body.templates, [{ id: 'crossing', name: '十字路口专用' }, { id: 'zhouhali', name: '周哈里' }]);
});
test('预览卡片由真排版器生成', async () => {
  const { body } = await get('/api/template-preview?template=zhouhali');
  assert.strictEqual(body.cards.length, PREVIEW_SECTIONS.length);
  assert.strictEqual(body.cards[0].html, Z.formatToWechat(PREVIEW_SECTIONS[0].doc));
  assert.ok(body.cards[0].html.includes('>01</td>'));
  assert.strictEqual((await get('/api/template-preview?template=nope')).status, 400);
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `node --test test/api-templates.test.js`
Expected：FAIL（404 或 HTML 响应解析失败）。

- [ ] **Step 3: 实现 `templates/preview-sample.js` 和三条路由**

把 `authOrKey` 上方注释里「只对推荐相关的两个只读路由生效」改成如实列出：推荐、文末板块、账号列表、模板列表、排版，全部只读。

- [ ] **Step 4: 跑测试确认通过**

Run: `npm test`
Expected：全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add templates/preview-sample.js server.js test/api-templates.test.js
git commit -m "feat: 模板列表、服务器排版、模板预览接口"
```

### Task 6: `/api/prepare`、`/api/publish` 接上模板

**Files:**
- Modify: `server.js:315-445`
- Test: `test/api-templates.test.js`（追加）

**Interfaces:**
- Consumes: Task 4 的 `resolveTemplate`、`getTemplate`、`renderForPublish`。
- Produces:
  - 两个接口都多一个可选入参 `template`。
  - `/api/prepare`：在链接、账号两条校验之后、`openSSE` 之前 `resolveTemplate(accountName, req.body.template)`，出错返回 400 JSON。`putPrepare` 多存 `templateId`。`tailBlocks` 为假时不调 `recommend`，`candidates = []`，进度第 3 步文案写「「${name}」模板不加推荐阅读」。`done` 多带 `template: id`、`tailBlocks`。
  - `/api/publish`：有 `cached` 时用 `getTemplate(cached.templateId)`，忽略请求里的 `template`；没有时 `resolveTemplate(accountName, req.body.template)`，出错在 `openSSE` 之前返回 400。`tailBlocks` 为假时跳过推荐卡片合成和 `getTailBlock()`。最后用 `renderForPublish(template, parsed, { recommendHtml, tailHtml })` 生成 html。
  - 十字路口这条路上的进度文案、顺序、日志一字不改。

- [ ] **Step 1: 追加失败的测试**

```js
test('prepare：不认识的模板直接 400，不开 SSE', async () => {
  const { status, body } = await post('/api/prepare', { url: 'https://x.feishu.cn/docx/a', accountName: '周哈里', template: 'nope' }, auth());
  assert.strictEqual(status, 400);
  assert.strictEqual(body.error, '未知模板：nope');
});
test('publish：不认识的模板直接 400', async () => {
  const { status, body } = await post('/api/publish', { url: 'https://x.feishu.cn/docx/a', accountName: '周哈里', template: 'nope' }, auth());
  assert.strictEqual(status, 400);
  assert.strictEqual(body.error, '未知模板：nope');
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `node --test test/api-templates.test.js`
Expected：两条新测试 FAIL（拿到的是 SSE 流，不是 400）。

- [ ] **Step 3: 改 `server.js`**

- [ ] **Step 4: 跑测试确认通过，并核对十字路口路径**

Run: `npm test && git diff main -- server.js | grep -n "^-" | grep -v "^-\-\-"`
Expected：测试全 PASS；被删的行只有 `appendHtml += await getTailBlock();`、`const html = formatToWechat(parsed, { appendHtml });` 以及推荐合成外层的 `if`，都换成了按模板走的等价写法，十字路口的进度文案没有被删。

- [ ] **Step 5: Commit**

```bash
git add server.js test/api-templates.test.js
git commit -m "feat: 发布流程按模板排版，周哈里跳过推荐与文末板块"
```

### Task 7: 账号改名 `renameAccount`

**Files:**
- Modify: `db.js`（新增函数并导出）、`server.js`（账号路由旁加一条）
- Test: `test/account-rename.test.js`、`test/api-templates.test.js`（追加一条）

**Interfaces:**
- Produces:
  - `db.renameAccount(from, to) → { changed: boolean, merged: boolean, moved: { logs: number, articles: number } }`，整个过程放在一个 `db.transaction` 里：
    - `from` 不存在，或 `from === to`：什么都不动，返回 `{ changed: false, merged: false, moved: { logs: 0, articles: 0 } }`
    - `to` 不存在：`accounts.name` 改名；`logs`、`articles`、`sync_meta` 的 `account_name` 跟着改
    - 两个都在：`logs`、`articles` 的 `account_name` 改到 `to`；`sync_meta` 只留 `to` 一行，取两者中较晚的 `last_synced_at`；删掉 `from` 的账号行，`to` 的 AppID/Secret 保留；`merged: true`
  - `POST /api/accounts/rename`（`auth, adminOnly`）入参 `{ from, to }`，缺字段 400；成功后 `clientCache.delete(from)`、`clientCache.delete(to)`，返回 `{ ok: true, ...结果 }`

- [ ] **Step 1: 写失败的测试 `test/account-rename.test.js`**

文件开头先设 `process.env.DATABASE_PATH` 为临时文件，再 `require('../db')`；`after` 里删掉临时库。

```js
// seed(name, n)：给账号写 n 条 logs、n 篇 articles（upsertArticle 的必填字段照 db.js:212 补齐）
const logsOf = n => db.getLogs(1, 100).rows.filter(r => r.account_name === n).length;
const artsOf = n => db.getIndexStats(n).total;   // 字段名以 db.js:388 实际返回为准

test('目标名不存在：直接改名，关联记录跟着走', () => {
  db.addAccount('测试账号', 'a1', 's1'); seed('测试账号', 1);
  db.setSyncMeta('测试账号', '2026-12-01T00:00:00Z');
  const r = db.renameAccount('测试账号', '周哈里');
  assert.deepStrictEqual(r, { changed: true, merged: false, moved: { logs: 1, articles: 1 } });
  assert.deepStrictEqual(db.getAccounts().map(a => a.name), ['周哈里']);
  assert.strictEqual(db.getSyncMeta('周哈里'), '2026-12-01T00:00:00Z');
  assert.strictEqual(db.getSyncMeta('测试账号'), null);
  assert.strictEqual(logsOf('周哈里'), 1);
});
test('两个名字都在：合并，保留较晚的同步时间和目标的凭证', () => {
  // 上一条留下了「周哈里」（a1/s1、1 条记录）。再造一个旧名，带 2 条记录和更晚的同步时间
  db.addAccount('测试账号', 'a2', 's2'); seed('测试账号', 2);
  db.setSyncMeta('测试账号', '2026-12-10T00:00:00Z');
  const r = db.renameAccount('测试账号', '周哈里');
  assert.deepStrictEqual(r, { changed: true, merged: true, moved: { logs: 2, articles: 2 } });
  assert.deepStrictEqual(db.getAccounts().map(a => a.name), ['周哈里']);
  assert.strictEqual(db.getAccountByName('周哈里').app_id, 'a1');
  assert.strictEqual(logsOf('周哈里'), 3);
  assert.strictEqual(logsOf('测试账号'), 0);
  assert.strictEqual(db.getSyncMeta('周哈里'), '2026-12-10T00:00:00Z');
  assert.strictEqual(db.getSyncMeta('测试账号'), null);
});
test('源名不存在：什么都不动', () => {
  assert.deepStrictEqual(db.renameAccount('不存在', '周哈里'), { changed: false, merged: false, moved: { logs: 0, articles: 0 } });
});
```

`api-templates.test.js` 追加：`POST /api/accounts` 建「测试账号」（appId `a`、appSecret `b`），调 `/api/accounts/rename`，再 `GET /api/accounts`，名单里有「周哈里」、没有「测试账号」；缺 `to` 时 400。

- [ ] **Step 2: 跑测试确认失败**

Run: `node --test test/account-rename.test.js`
Expected：FAIL，`db.renameAccount is not a function`。

- [ ] **Step 3: 实现 `db.renameAccount` 和路由**

- [ ] **Step 4: 跑测试确认通过**

Run: `npm test`
Expected：全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add db.js server.js test/account-rename.test.js test/api-templates.test.js
git commit -m "feat: 账号改名（含历史记录迁移与同名合并）"
```

### Task 8: 发布页「排版模板」下拉

**Files:**
- Modify: `public/index.html`（表单约 523 行、`loadAccounts` 约 859 行、`doPublish` 约 900 行）

**Interfaces:**
- Consumes: `GET /api/templates`（Bearer）；`/api/prepare` 的 `done.tailBlocks`。
- Produces（页面内）：
  - 「目标公众号」下面加 `<div class="field"><label>排版模板</label><select id="templateSelect"></select></div>`，沿用现有 `.field` 样式。
  - `let templatesList = []`；`async function loadTemplates()` 拉列表填下拉，在每个调用 `loadAccounts()` 的地方（约 750、815 行）一起调用，两者都完成后调用一次 `applyDefaultTemplate()`。
  - `applyDefaultTemplate()`：按当前选中的账号，取 `defaultForAccounts` 含它的模板，找不到就选 `crossing`。`#accountSelect` 的 `change` 事件也调用它。
  - `doPublish` 的 prepare 请求体加 `template: templateSelect.value`。
  - prepare 返回后，如果 `data.tailBlocks === false`：日志写「「${模板名}」模板不加推荐阅读和文末板块」，直接 `runPublish([])`，不出勾选面板。其余逻辑不变。

- [ ] **Step 1: 改页面**

- [ ] **Step 2: 本地起服务实测（ego-browser）**

```bash
cd ~/end_to_end-layout && PORT=3999 DATABASE_PATH=/tmp/zh-local.db WECHAT_ACCOUNTS='' node server.js
```

用 admin/admin123 登录，在后台加两个假账号「十字路口Crossing」「周哈里」（AppID、Secret 随便填），然后逐项确认：
- 选「十字路口Crossing」，模板自动是「十字路口专用」；切到「周哈里」，模板自动变「周哈里」；再手动改回「十字路口专用」不会被改掉。
- 「周哈里」号贴测试文章飞书链接 `https://gcn4ow9gnf4q.feishu.cn/docx/C85qdXfGOoVHDPxo7lncBB9knLf` 点发布：日志里出现「不加推荐阅读和文末板块」，不出勾选面板；最后一步因为假凭证报微信错误，这是预期的。
- 浏览器开发者工具里看 `/api/prepare` 请求体带着 `template`。

- [ ] **Step 3: Commit**

```bash
git add public/index.html
git commit -m "feat: 发布页可选排版模板，按账号自动切换"
```

### Task 9: 样式预览页按模板分类

**Files:**
- Modify: `public/index.html`（预览面板约 564 行、预览样式约 218 行、移动端样式约 418 行、预览脚本约 640–726 行）

**Interfaces:**
- Consumes: `GET /api/template-preview`、`GET /api/template-preview?template=<id>`。
- Produces（页面内）：
  - `.preview-sub` 下面加 `<div class="tpl-tabs" id="tplTabs"></div>`，再在 `#preview-grid` 后面加一个兄弟节点 `<div class="grid" id="preview-grid-tpl" style="display:none"></div>`。
  - 现有往 `#preview-grid` 里写十字路口卡片的那段代码一个字不改。
  - 页面加载时拉分类列表，渲染成一排胶囊按钮，默认选中 `crossing`。点 `crossing` 显示 `#preview-grid`、隐藏另一个；点别的模板拉卡片（每个模板拉一次后缓存），渲染成 `<div class="demo-block"><span class="demo-label">${label}</span><hr class="divider-line"/>${html}</div>` 放进 `#preview-grid-tpl`。
  - 拉列表失败就不显示分类条，页面和现在一样。
  - 胶囊按钮配色用页面现有的 CSS 变量；640px 以下分类条横向可滑动，不折行。

- [ ] **Step 1: 改页面**

- [ ] **Step 2: 核对十字路口卡片没变**

分别用 main 和本分支起服务（端口 3998、3999），在 ego-browser 里对两边各执行一次：

```js
crypto.subtle.digest('SHA-256', new TextEncoder().encode(document.getElementById('preview-grid').innerHTML))
  .then(b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''))
```

Expected：两个哈希相同。

- [ ] **Step 3: 看效果**

ego-browser 在 1400 宽和 390 宽下各截图：切到「周哈里」能看到 21 张卡片，H1 卡片有「01」编号；切回「十字路口」一切照旧；390 宽下分类条可用。

- [ ] **Step 4: Commit**

```bash
git add public/index.html
git commit -m "feat: 样式预览按模板分类，周哈里卡片由真排版器生成"
```

---

## 第三部分：插件

### Task 10: 删除十字路口绿、旧模板服务器同步、提取模板

**Files:**
- Delete: `~/Layout-design/chrome-extension/popup/green-style.js`、`popup/formatter-green.js`、`content/template-bridge.js`、`~/Layout-design/test/green-style.test.js`
- Delete（先 grep 确认没有别处引用）：`chrome-extension/assets/fonts/`、`chrome-extension/assets/img/`
- Modify: `chrome-extension/popup/popup.html`、`popup.js`、`popup.css`、`manifest.json`、`background.js`；`~/Layout-design/test/list-layout.test.js`（只删用 `renderGreenList` 的用例和那行 require）
- Test: `~/Layout-design/test/cleanup.test.js`、`test/popup-flow.test.js`（追加）

**Interfaces:**
- Produces：`popup.js` 里 `renderTemplateSelector(templates, activeId)`、`applyTemplate(id)` 暂时只认 `''`（十字路口专用），Task 11 接着扩展。

要删的东西：
- `popup.html`：`<style>` 里三个 `@font-face`；`#syncBtn`；整个 `#wechat-panel`；`green-style.js`、`formatter-green.js` 两个 `<script>`。
- `popup.js`：`preloadGreen` 和 `window.GREEN_DECOR`；`'__green__'` 选项和分支；`SERVER_URL`、`fetchServerTemplates`、`syncFromServer`、同步按钮监听、转换前的 `await syncFromServer()`；`initTemplates` 里去旧服务器拉模板；提取功能（`lastExtracted`、`EXTRACT_CATEGORIES`、`showWechatStep` 等开头那批常量和函数，以及第 916 行「微信公众号手动选择排版」到文件末尾之前的整段；`chrome.tabs.onActivated.addListener(() => init())` 这类和提取无关的收尾代码要留下）。
- `init()` 里 `mp.weixin.qq.com` 的分支删掉，公众号文章页走「不支持」那条路。
- `manifest.json`：注入 `template-bridge.js` 的整条 `content_scripts`；资源目录删掉后同时删 `web_accessible_resources`。
- `background.js`：`saveTemplates` 分支。
- `popup.css`：只被删掉元素用到的规则（`.btn-sync`、`.wechat-*`、`.results-*`、`.mini-selected-*` 等，以 grep popup.html/popup.js 无引用为准）。
- `popup.js` 启动时加一句 `chrome.storage.local.remove(['layoutTemplates', 'wechat_selections'])`。
- 启动时读到的 `activeTemplate` 不是 `''`，就当 `''` 处理并写回 `''`。

`popup/formatter.js` 不动，包括里面 `S.__variant === 'green'` 那个分支。

- [ ] **Step 1: 写失败的测试**

`test/cleanup.test.js`：

```js
const EXT = path.join(__dirname, '..', 'chrome-extension');
const src = p => fs.readFileSync(path.join(EXT, p), 'utf8');
test('绿色模板和桥接文件已删除', () => {
  for (const p of ['popup/green-style.js', 'popup/formatter-green.js', 'content/template-bridge.js'])
    assert.ok(!fs.existsSync(path.join(EXT, p)), p);
});
test('manifest 不再注入桥接脚本', () => {
  const m = JSON.parse(src('manifest.json'));
  assert.ok(!JSON.stringify(m.content_scripts).includes('template-bridge'));
  assert.ok(!JSON.stringify(m).includes('railway.app'));
});
test('侧边栏不再连旧模板服务器、不再有绿色和提取', () => {
  const js = src('popup/popup.js'), html = src('popup/popup.html');
  for (const s of ['layout-design-production', '__green__', 'GREEN_DECOR', 'syncFromServer', 'saveExtractBtn']) assert.ok(!js.includes(s), s);
  for (const s of ['syncBtn', 'wechat-panel', 'formatter-green.js', '@font-face']) assert.ok(!html.includes(s), s);
  assert.ok(!src('background.js').includes('saveTemplates'));
});
test('popup/formatter.js 与基准提交逐字节一致', () => {
  const base = execSync('git show origin/main:chrome-extension/popup/formatter.js', { cwd: path.join(__dirname, '..') }).toString();
  assert.strictEqual(src('popup/formatter.js'), base);
});
```

`test/popup-flow.test.js` 追加：

```js
for (const old of ['__green__', '晚点0312']) {
  test(`存着已删模板「${old}」的老用户回到十字路口专用`, async () => {
    const r = await runPopup({ ...crossingOpts('doc-notion'), storage: { activeTemplate: old, layoutTemplates: [{ name: old }] } });
    assert.strictEqual(r.templateValue, '');
    assert.strictEqual(r.storage.activeTemplate, '');
    assert.ok(!('layoutTemplates' in r.storage));
    assert.strictEqual(r.copyHtml, read('popup/doc-notion.copy.html'));
  });
}
test('公众号文章页显示不支持', async () => {
  const r = await runPopup({ url: 'https://mp.weixin.qq.com/s/abc', parsed: null, waitFor: 'badge' });
  assert.strictEqual(r.badgeText, '不支持');
});
```

`runPopup` 要支持 `waitFor: 'badge'`：等徽标不再是「检测中...」就返回，不点转换。这是对 Task 2 约定的扩展，不改原有行为。

- [ ] **Step 2: 跑测试确认失败**

Run: `cd ~/Layout-design && node --test test/cleanup.test.js test/popup-flow.test.js`
Expected：cleanup 的前三条和新加的 popup 用例 FAIL；基准用例 PASS。

- [ ] **Step 3: 删代码**

- [ ] **Step 4: 跑全部测试**

Run: `npm test`
Expected：全部 PASS，其中 Task 2 的十字路口基准用例逐字节一致。

- [ ] **Step 5: Commit**

```bash
git add -A chrome-extension test
git commit -m "refactor: 删除十字路口绿、旧模板服务器同步、提取模板功能"
```

（`git add -A chrome-extension test` 只覆盖这两个目录，不会带上仓库根目录下 `callout-preview.html` 的删除。提交前用 `git status --short` 看一眼。）

### Task 11: 插件模板下拉 + 周哈里走 zeooo.cc

**Files:**
- Modify: `~/Layout-design/chrome-extension/popup/popup.js`、`popup.html`（下拉默认选项文字改成「十字路口专用」）
- Test: `~/Layout-design/test/popup-flow.test.js`（追加）

**Interfaces:**
- Consumes: Task 5 的 `GET /api/templates`、`POST /api/format`；现有 `RECO_API`（`https://zeooo.cc`）和 `getRecoKey()`。
- Produces（popup.js 内部）：
  - `let activeTemplateId = ''`，`''` 表示十字路口专用。
  - `fetchTemplates() → Promise<[{ id, name }]>`：带 `X-Extension-Key` 请求 `/api/templates`，5 秒超时，去掉 `id === 'crossing'` 的那项；失败返回 `[]`。
  - `renderTemplateSelector(templates, activeId)`：第一项固定 `<option value="">十字路口专用</option>`，后面是服务器给的模板；`activeId` 不在列表里就选 `''` 并写回 storage。
  - `stripImagesForUpload(parsed) → { payload, restore(html) → string }`：深拷贝 `parsed`，按 `collectImageUrls` 同样的遍历顺序，凡是有 `base64` 的图片块，删掉 `base64`、把 `url` 换成 `zhimg://<序号>`；`restore` 把 html 里的 `zhimg://<序号>` 全部换回对应的 base64。
  - `formatRemote(parsed, templateId, n) → Promise<{ html, segments }>`：POST `/api/format`，请求体 `{ parsed: payload, template: templateId, segments: n }`，60 秒超时，返回前对 `html` 和每段都调 `restore`。网络错误、超时、`ok` 不是 true，一律抛 `new Error(`${name}模板需要连接 zeooo.cc（${原因}）`)`。
  - 转换流程：解析、转 base64 两步照旧；之后 `activeTemplateId === ''` 或输出目标是飞书，就走原来的代码，一行不改；否则 `formatRemote`，成功后 `renderPreview`、`renderSegmentButtons`，`recoResolved = true`、`hideReco()`、`updateCopyGate()`，不调 `loadRecommendations`、不调 `appendTailBlock`。失败时 `formattedHtml = ''`、`formattedSegments = []`、`resetPreview()`、复制按钮保持禁用、状态栏显示错误。
  - 切换模板（已有 `lastParsedData` 且输出目标是微信）：
    - 切到周哈里：用缓存的解析结果走 `formatRemote`，不重新解析页面。
    - 切回 `''`：先 `rerender()`，再 `await loadRecommendations(lastParsedData)`、`updateCopyGate()`。这样得到的结果和直接转换一样，文末三块都在。
  - 输出目标在微信、飞书之间切换时，原来的 `rerender()` 行为不变；只有目标是微信且 `activeTemplateId !== ''` 时，改走 `formatRemote`。
  - 改 `DEFAULT_RECO_KEY` 上方的注释：这枚只读凭证现在也能调 `/api/templates`、`/api/format`。

- [ ] **Step 1: 追加失败的测试**

```js
const TPL = { '/api/templates': () => ({ json: { ok: true, templates: [
  { id: 'crossing', name: '十字路口专用', defaultForAccounts: [] },
  { id: 'zhouhali', name: '周哈里', defaultForAccounts: ['周哈里'] }] } }) };
// 假 /api/format：把收到的图片地址原样写进 html，好验证占位符换回来了
const FORMAT_ECHO = { '/api/format': body => {
  const srcs = []; (function walk(bs) { for (const b of bs || []) { if (!b) continue;
    if (b.type === 'image') srcs.push(b.url); walk(b.children); (b.columns || []).forEach(walk); (b.items || []).forEach(i => walk(i.children)); } })(body.parsed.blocks);
  const html = `<section data-t="zh">${srcs.map(s => `<img src="${s}">`).join('')}</section>`;
  return { json: { ok: true, html, segments: [html] } };
} };

test('下拉：十字路口专用 + 服务器模板', async () => {
  const r = await runPopup({ ...crossingOpts('doc-notion'), routes: { ...crossingOpts('doc-notion').routes, ...TPL } });
  assert.deepStrictEqual(r.templateOptions, [{ value: '', label: '十字路口专用' }, { value: 'zhouhali', label: '周哈里' }]);
});
test('拉不到模板列表时只剩十字路口专用', async () => {
  const r = await runPopup(crossingOpts('doc-notion'));
  assert.deepStrictEqual(r.templateOptions, [{ value: '', label: '十字路口专用' }]);
});
test('周哈里：发服务器排版，不传 base64，不要推荐和文末', async () => {
  const r = await runPopup({ url: 'https://www.notion.so/x', parsed: loadFixture('doc-notion'),
    storage: { activeTemplate: 'zhouhali' }, routes: { ...TPL, ...FORMAT_ECHO } });
  assert.strictEqual(r.templateValue, 'zhouhali');
  const fmt = r.fetchLog.filter(f => f.url.endsWith('/api/format'));
  assert.strictEqual(fmt.length, 1);
  assert.strictEqual(fmt[0].body.template, 'zhouhali');
  assert.ok(!JSON.stringify(fmt[0].body).includes('data:image') && JSON.stringify(fmt[0].body).includes('zhimg://0'));
  assert.ok(r.copyHtml.startsWith('<section data-t="zh">') && r.copyHtml.includes('data:image/png;base64,') && !r.copyHtml.includes('zhimg://'));
  for (const p of ['/api/recommend', '/api/recommend-html', '/api/tail-block', '/api/accounts'])
    assert.ok(!r.fetchLog.some(f => f.url.endsWith(p)), p);
  assert.strictEqual(r.recoVisible, false);
  assert.strictEqual(r.copyDisabled, false);
});
for (const [label, route] of [['连不上', { '/api/format': () => { throw new Error('offline'); } }],
                              ['服务器报错', { '/api/format': () => ({ status: 400, json: { ok: false, error: '坏了' } }) }]]) {
  test(`周哈里 · ${label}：明确报错，不给十字路口结果`, async () => {
    const r = await runPopup({ url: 'https://www.notion.so/x', parsed: loadFixture('doc-notion'),
      storage: { activeTemplate: 'zhouhali' }, routes: { ...TPL, ...route } });
    assert.ok(r.statusText.includes('周哈里模板需要连接 zeooo.cc'), r.statusText);
    assert.strictEqual(r.copyDisabled, true);
    assert.strictEqual(r.copyHtml, undefined);
  });
}
test('转换后切换模板：不重新解析，切回十字路口和直接转换一致', async () => {
  const base = crossingOpts('doc-notion');
  const r = await runPopup({ ...base, routes: { ...base.routes, ...TPL, ...FORMAT_ECHO },
    actions: [{ type: 'selectTemplate', value: 'zhouhali' }, { type: 'selectTemplate', value: '' }] });
  assert.strictEqual(r.parseCalls, 1);
  assert.strictEqual(r.fetchLog.filter(f => f.url.endsWith('/api/format')).length, 1);
  assert.strictEqual(r.copyHtml, read('popup/doc-notion.copy.html'));
});
```

最后一条要求 `runPopup` 在每个 `selectTemplate` 之后等复制按钮重新可用，最后再点复制。

- [ ] **Step 2: 跑测试确认失败**

Run: `node --test test/popup-flow.test.js`
Expected：新用例 FAIL；十字路口基准用例和 Task 10 的用例 PASS。

- [ ] **Step 3: 实现**

- [ ] **Step 4: 跑全部测试**

Run: `npm test`
Expected：全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add chrome-extension/popup test/popup-flow.test.js test/helpers
git commit -m "feat: 插件可选排版模板，周哈里由 zeooo.cc 排版"
```

### Task 12: 插件版本号和真机实测

**Files:**
- Modify: `~/Layout-design/chrome-extension/manifest.json`（`"version": "2.0.1"` → `"2.1.0"`）

- [ ] **Step 1: 改版本号，跑全部测试**

Run: `cd ~/Layout-design && npm test`
Expected：全部 PASS。

- [ ] **Step 2: Commit**

```bash
git add chrome-extension/manifest.json
git commit -m "chore: 插件版本 2.1.0"
```

- [ ] **Step 3: 请用户真机实测**

服务端还没上线时，`/api/templates`、`/api/format` 在线上还不存在，所以这一步要放在 R1（服务端上线）之后。请用户在自己的 Chrome 里「加载已解压的扩展程序」，指向 `~/Layout-design/chrome-extension`（当前是本分支），按下表各转一次：

| 文档 | 十字路口专用 | 周哈里 |
| --- | --- | --- |
| 一篇 Notion | 和升级前粘进公众号编辑器的效果一样，文末三块都在 | 蓝灰样式，没有文末三块 |
| 测试文章（飞书） | 同上 | 同上 |

另外确认：打开公众号文章页显示「不支持」；侧边栏里没有「同步」按钮。

---

## 第四部分：上线（每一步都先问用户）

### R1: 服务端上线

- [ ] 跑 `cd ~/end_to_end-layout && npm test`，全部 PASS。
- [ ] 把 Task 8、Task 9 的截图和本分支的 commit 列表给用户看，**等用户点头**。
- [ ] 合并推送：`git switch main && git merge --ff-only feat/zhouhali-template && git push origin main`（推送前先确认 `origin/main` 没有新提交，有就先停下问用户）。
- [ ] 等 Railway 部署完，检查：`curl -s https://zeooo.cc/api/template-preview` 返回两个模板；打开 zeooo.cc 样式预览页能切到「周哈里」。
- [ ] 问用户：要不要往十字路口号发一篇草稿，和上线前对比（看完就删）。用户不要就跳过。

### R2: 「测试账号」改名「周哈里」

- [ ] 找出 zeooo.cc 对应的 Railway 项目：在一个临时目录里对 `railway list --json` 列出的每个项目执行 `railway link --project <id>`，再用 `railway domain` / `railway status --json` 找绑了 `zeooo.cc` 的那个。
- [ ] 只看账号名：`railway variables --json | jq -r '.WECHAT_ACCOUNTS // "" | if . == "" then "（未设置）" else (fromjson | map(.name) | join("，")) end'`。
- [ ] 登录线上，`GET /api/accounts`，看账号名单里是不是有「测试账号」。
- [ ] 把这两份名单给用户看，说明接下来两步，**等用户点头**。
- [ ] 调线上改名：

```bash
TOKEN=$(curl -s https://zeooo.cc/api/login -X POST -H 'Content-Type: application/json' -d '{"username":"admin","password":"crossing"}' | jq -r '.token')
curl -s -X POST https://zeooo.cc/api/accounts/rename -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"from":"测试账号","to":"周哈里"}'
```

- [ ] 如果 `WECHAT_ACCOUNTS` 里有「测试账号」：在不打印内容的前提下把名字改掉，`railway variables --set "WECHAT_ACCOUNTS=$(railway variables --json | jq -c '.WECHAT_ACCOUNTS | fromjson | map(if .name == "测试账号" then .name = "周哈里" else . end) | tojson' -r)"`。这会触发重新部署；部署完再看一次 `GET /api/accounts`，名单里只有「周哈里」、没有「测试账号」。如果重启后又冒出「测试账号」，再调一次改名接口，它会自动合并。
- [ ] 发布页选「周哈里」号，模板自动变「周哈里」；操作记录里旧的发布记录显示为「周哈里」。

### R3: 插件上线

- [ ] Task 12 的真机实测通过，**等用户点头**。
- [ ] `cd ~/Layout-design && git switch main && git pull --ff-only && git merge --ff-only feat/zhouhali-template && git push origin main`（快进失败就停下问用户）。
- [ ] GitHub Action「Repack Chrome Extension」会自动重新打包 `chrome-extension.zip` 并提交。用 `gh run list --workflow repack-extension.yml -L 1` 看到成功，再确认 `https://github.com/Zeo0811/Layout-design/raw/main/chrome-extension.zip` 解压后的 `manifest.json` 版本是 2.1.0。

### R4: 周哈里号实发一篇草稿

- [ ] 问用户确认后，在 zeooo.cc 发布页选「周哈里」号、模板「周哈里」，发测试文章 `https://gcn4ow9gnf4q.feishu.cn/docx/C85qdXfGOoVHDPxo7lncBB9knLf`。
- [ ] 用 `/api/draft-html` 取回草稿正文，和发出去的 HTML 比对，列出微信剥掉或改掉的样式（特别是 H1 编号表格、空心圆、H2 短粗条）。
- [ ] 请用户在公众号后台预览，确认样式没被微信改坏。有被改坏的，回到 Task 3 改，再走一遍 R1。
- [ ] 飞书解析的问题（零宽字符、列表项 `<br>`、题图）记下来，留给下一期。
