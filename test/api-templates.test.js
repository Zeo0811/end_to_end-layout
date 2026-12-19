// 模板相关的三个只读接口：模板列表、服务器排版（只给周哈里）、公开的模板预览。
// 真起一个服务进程打 HTTP，写法照 api-contract.test.js。

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs   = require('node:fs');
const os   = require('node:os');
const path = require('node:path');
const Z = require('../templates/zhouhali');
const { PREVIEW_SECTIONS } = require('../templates/preview-sample');
const { loadFixture } = require('./snapshots/fakes');

const PORT  = 3898;
const BASE  = `http://127.0.0.1:${PORT}`;
const tmpDb = path.join(os.tmpdir(), `e2e-tpl-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);

let child, token;

before(async () => {
  child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATABASE_PATH: tmpDb, WECHAT_ACCOUNTS: '',
           EXTENSION_API_KEY: 'test-key-abc123' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(`${BASE}/`, { signal: AbortSignal.timeout(500) });
      break;
    } catch { await new Promise(r => setTimeout(r, 200)); }
  }
  const r = await (await fetch(`${BASE}/api/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' }),
  })).json();
  token = r.token;
});

after(() => {
  if (child) child.kill();
  try { fs.unlinkSync(tmpDb); } catch (_) {}
  for (const suffix of ['-shm', '-wal']) { try { fs.unlinkSync(tmpDb + suffix); } catch (_) {} }
});

const auth = () => ({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + token });
const KEY = { 'Content-Type': 'application/json', 'X-Extension-Key': 'test-key-abc123' };

async function get(p, headers)        { const r = await fetch(BASE + p, { headers }); return { status: r.status, body: await r.json() }; }
async function post(p, body, headers) { const r = await fetch(BASE + p, { method: 'POST', headers, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; }

test('模板列表要凭证', async () => assert.strictEqual((await get('/api/templates')).status, 401));

test('模板列表：登录或插件 key 都行', async () => {
  for (const h of [auth(), KEY]) {
    const { status, body } = await get('/api/templates', h);
    assert.strictEqual(status, 200);
    assert.strictEqual(body.ok, true);
    assert.deepStrictEqual(body.templates.map(t => t.id), ['crossing', 'zhouhali']);
  }
});

test('format：周哈里整篇 + 分段', async () => {
  const f = loadFixture('doc-notion');
  const { status, body } = await post('/api/format', { parsed: f, template: 'zhouhali', segments: 3 }, KEY);
  assert.strictEqual(status, 200);
  assert.strictEqual(body.ok, true);
  assert.strictEqual(body.html, Z.formatToWechat(loadFixture('doc-notion')));
  assert.deepStrictEqual(body.segments, Z.splitFormatToWechat(loadFixture('doc-notion'), 3));
});

test('format：不传分段数返回空数组', async () => {
  const { body } = await post('/api/format', { parsed: loadFixture('doc-notion'), template: 'zhouhali' }, KEY);
  assert.deepStrictEqual(body.segments, []);
});

test('format：分段数越界或不是整数返回空数组', async () => {
  for (const segments of [0, 11, 2.5, '3', -1]) {
    const { status, body } = await post('/api/format', { parsed: loadFixture('doc-notion'), template: 'zhouhali', segments }, KEY);
    assert.strictEqual(status, 200, String(segments));
    assert.deepStrictEqual(body.segments, [], String(segments));
  }
});

test('format：拒绝十字路口、不认识的模板、空内容、无凭证', async () => {
  const crossing = await post('/api/format', { parsed: { blocks: [] }, template: 'crossing' }, KEY);
  assert.strictEqual(crossing.status, 400);
  assert.strictEqual(crossing.body.error, '十字路口专用在插件本地排版，不走服务器');
  const nope = await post('/api/format', { parsed: { blocks: [] }, template: 'nope' }, KEY);
  assert.strictEqual(nope.status, 400);
  assert.strictEqual(nope.body.error, '未知模板：nope');
  const empty = await post('/api/format', { template: 'zhouhali' }, KEY);
  assert.strictEqual(empty.status, 400);
  assert.strictEqual(empty.body.error, '缺少解析结果');
  assert.strictEqual((await post('/api/format', { parsed: { blocks: 'x' }, template: 'zhouhali' }, KEY)).status, 400);
  assert.strictEqual((await post('/api/format', { parsed: { blocks: [] }, template: 'zhouhali' }, { 'Content-Type': 'application/json' })).status, 401);
});

test('预览列表公开，不带账号名', async () => {
  const { status, body } = await get('/api/template-preview');
  assert.strictEqual(status, 200);
  assert.strictEqual(body.ok, true);
  assert.deepStrictEqual(body.templates, [{ id: 'crossing', name: '十字路口专用' }, { id: 'zhouhali', name: '周哈里' }]);
});

test('预览卡片由真排版器生成', async () => {
  const { status, body } = await get('/api/template-preview?template=zhouhali');
  assert.strictEqual(status, 200);
  assert.strictEqual(body.id, 'zhouhali');
  assert.strictEqual(body.name, '周哈里');
  assert.strictEqual(body.cards.length, PREVIEW_SECTIONS.length);
  body.cards.forEach((c, i) => {
    assert.strictEqual(c.label, PREVIEW_SECTIONS[i].label);
    assert.strictEqual(c.html, Z.formatToWechat(PREVIEW_SECTIONS[i].doc));
  });
  assert.ok(body.cards[0].html.includes('>01</section>'));
  assert.strictEqual((await get('/api/template-preview?template=nope')).status, 400);
});

test('预览示例：21 张卡片，标签顺序照十字路口预览页', () => {
  assert.deepStrictEqual(PREVIEW_SECTIONS.map(s => s.label), [
    'H1 · 一级标题', 'H2 · 二级标题', 'H3 · 三级标题', 'H4 · 四级标题', 'H5 · 五级标题', 'H6 · 六级标题',
    'paragraph · 正文段落', 'paragraph · 行内格式', 'quote · 引用块', 'callout · 高亮块', 'code · 代码块',
    'divider · 分割线', 'bulleted_list · 无序列表', 'numbered_list · 有序列表', 'todo · 待办事项',
    'image · 图片', 'video · 视频占位', 'toggle · 折叠块', 'table · 表格', 'embed · 嵌入链接', 'footnotes · 脚注',
  ]);
  assert.strictEqual(PREVIEW_SECTIONS[0].doc.blocks[0].content, '一、这是一级标题 H1');
  for (const s of PREVIEW_SECTIONS) {
    assert.ok(Array.isArray(s.doc.blocks) && s.doc.blocks.length > 0, s.label);
    assert.ok(Array.isArray(s.doc.links), s.label);
  }
});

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

test('账号改名接口：测试账号 → 周哈里', async () => {
  assert.strictEqual((await post('/api/accounts', { name: '测试账号', appId: 'a', appSecret: 'b' }, auth())).status, 200);
  const { status, body } = await post('/api/accounts/rename', { from: '测试账号', to: '周哈里' }, auth());
  assert.strictEqual(status, 200);
  assert.strictEqual(body.ok, true);
  assert.strictEqual(body.changed, true);
  const names = (await get('/api/accounts', auth())).body.accounts.map(a => a.name);
  assert.ok(names.includes('周哈里'));
  assert.ok(!names.includes('测试账号'));
});

test('账号改名接口：缺字段 400、插件 key 不能改名', async () => {
  assert.strictEqual((await post('/api/accounts/rename', { from: '测试账号' }, auth())).status, 400);
  assert.strictEqual((await post('/api/accounts/rename', { to: '周哈里' }, auth())).status, 400);
  assert.strictEqual((await post('/api/accounts/rename', { from: '周哈里', to: '别的' }, KEY)).status, 401);
});
