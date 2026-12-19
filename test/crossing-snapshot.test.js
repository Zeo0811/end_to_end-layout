// 十字路口排版零变化守卫：输出必须与基准快照逐字节一致。
// 快照由 test/snapshots/record.js 在未改动的代码上录制，不得为了让测试通过而重录。
const test = require('node:test');
const assert = require('node:assert');
const { formatToWechat, buildRecommendBlock, buildMemberBlock, buildPrizeBlock } = require('../formatter');
const { FAKE_RECO, FAKE_MEMBER, FAKE_PRIZE, FIXTURES, loadFixture, read } = require('./snapshots/fakes');

for (const name of FIXTURES) {
  test(`十字路口快照 · ${name} · 正文`, () => {
    assert.strictEqual(formatToWechat(loadFixture(name)), read(`${name}.format.html`));
  });
  test(`十字路口快照 · ${name} · 发布全文`, () => {
    const appendHtml = buildRecommendBlock(FAKE_RECO) + buildMemberBlock(FAKE_MEMBER) + buildPrizeBlock(FAKE_PRIZE);
    assert.strictEqual(formatToWechat(loadFixture(name), { appendHtml }), read(`${name}.publish.html`));
  });
}
