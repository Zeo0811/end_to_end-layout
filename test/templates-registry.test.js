// 模板登记表：列表、按账号选默认模板、发布全文拼装。
const test = require('node:test');
const assert = require('node:assert');
const T = require('../templates');
const { buildRecommendBlock, buildMemberBlock, buildPrizeBlock } = require('../formatter');
const { FAKE_RECO, FAKE_MEMBER, FAKE_PRIZE, FIXTURES, loadFixture, read } = require('./snapshots/fakes');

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

test('getTemplate 不认识的 id 返回 undefined', () => assert.strictEqual(T.getTemplate('nope'), undefined));

test('周哈里有分段排版、十字路口没有', () => {
  assert.strictEqual(typeof T.getTemplate('zhouhali').renderSegments, 'function');
  assert.strictEqual(T.getTemplate('crossing').renderSegments, undefined);
});

const tail = () => ({ recommendHtml: buildRecommendBlock(FAKE_RECO), tailHtml: buildMemberBlock(FAKE_MEMBER) + buildPrizeBlock(FAKE_PRIZE) });

for (const name of FIXTURES) {
  test(`十字路口发布全文和基准逐字节一致 · ${name}`, () => {
    assert.strictEqual(T.renderForPublish(T.getTemplate('crossing'), loadFixture(name), tail()), read(`${name}.publish.html`));
  });
  test(`十字路口不带文末块时和正文基准一致 · ${name}`, () => {
    assert.strictEqual(T.renderForPublish(T.getTemplate('crossing'), loadFixture(name)), read(`${name}.format.html`));
  });
  test(`周哈里不加文末三块 · ${name}`, () => {
    const zh = T.resolveTemplate('周哈里').template;
    const h = T.renderForPublish(zh, loadFixture(name), tail());
    for (const s of ['推荐阅读', '加入会员群', '评论有奖', FAKE_RECO[0].url, FAKE_MEMBER.url]) assert.ok(!h.includes(s), s);
    // 合成夹具里本来就有同一张 1×1 PNG，不能用 data URI 判断；改为与不带文末块的输出逐字一致
    assert.strictEqual(h, zh.render(loadFixture(name), {}));
  });
}
