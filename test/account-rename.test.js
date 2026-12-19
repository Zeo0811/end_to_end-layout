// 账号改名：关联的发布记录、文章库、同步时间跟着走；目标名已存在时合并。
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs   = require('node:fs');
const os   = require('node:os');
const path = require('node:path');

const tmpDb = path.join(os.tmpdir(), `e2e-rename-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
process.env.DATABASE_PATH = tmpDb;
const db = require('../db');

after(() => {
  for (const suffix of ['', '-shm', '-wal']) { try { fs.unlinkSync(tmpDb + suffix); } catch (_) {} }
});

let seq = 0;
function seed(name, n) {
  for (let i = 0; i < n; i++) {
    seq++;
    db.addLog({ operator: 'admin', url: `https://x.feishu.cn/docx/${seq}`, title: `文章${seq}`, accountName: name, mediaId: `m${seq}`, status: 'success', errorMsg: '' });
    db.upsertArticle({ accountName: name, title: `文章${seq}`, mediaId: `m${seq}`, status: 'pending' });
  }
}
const logsOf = n => db.getLogs(1, 100).rows.filter(r => r.account_name === n).length;
const artsOf = n => db.getIndexStats(n).total;

test('目标名不存在：直接改名，关联记录跟着走', () => {
  db.addAccount('测试账号', 'a1', 's1'); seed('测试账号', 1);
  db.setSyncMeta('测试账号', '2026-12-01T00:00:00Z');
  const r = db.renameAccount('测试账号', '周哈里');
  assert.deepStrictEqual(r, { changed: true, merged: false, moved: { logs: 1, articles: 1 } });
  assert.deepStrictEqual(db.getAccounts().map(a => a.name), ['周哈里']);
  assert.strictEqual(db.getAccountByName('周哈里').app_id, 'a1');
  assert.strictEqual(db.getSyncMeta('周哈里'), '2026-12-01T00:00:00Z');
  assert.strictEqual(db.getSyncMeta('测试账号'), null);
  assert.strictEqual(logsOf('周哈里'), 1);
  assert.strictEqual(artsOf('周哈里'), 1);
  assert.strictEqual(artsOf('测试账号'), 0);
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
  assert.strictEqual(artsOf('周哈里'), 3);
  assert.strictEqual(db.getSyncMeta('周哈里'), '2026-12-10T00:00:00Z');
  assert.strictEqual(db.getSyncMeta('测试账号'), null);
});

test('合并时目标的同步时间更晚就保留目标的', () => {
  db.addAccount('旧号', 'a3', 's3');
  db.setSyncMeta('旧号', '2026-11-01T00:00:00Z');
  const r = db.renameAccount('旧号', '周哈里');
  assert.strictEqual(r.merged, true);
  assert.strictEqual(db.getSyncMeta('周哈里'), '2026-12-10T00:00:00Z');
  assert.strictEqual(db.getSyncMeta('旧号'), null);
});

test('合并时只有源有同步时间，就搬给目标', () => {
  db.addAccount('乙号', 'b1', 'b1s');
  db.addAccount('甲号', 'b2', 'b2s');
  db.setSyncMeta('甲号', '2026-12-05T00:00:00Z');
  db.renameAccount('甲号', '乙号');
  assert.strictEqual(db.getSyncMeta('乙号'), '2026-12-05T00:00:00Z');
  assert.strictEqual(db.getSyncMeta('甲号'), null);
});

test('源名不存在：什么都不动', () => {
  assert.deepStrictEqual(db.renameAccount('不存在', '周哈里'), { changed: false, merged: false, moved: { logs: 0, articles: 0 } });
});

test('源和目标同名：什么都不动', () => {
  assert.deepStrictEqual(db.renameAccount('周哈里', '周哈里'), { changed: false, merged: false, moved: { logs: 0, articles: 0 } });
  assert.strictEqual(logsOf('周哈里'), 3);
});
