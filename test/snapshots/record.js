// 录制十字路口基准快照：node test/snapshots/record.js [--force]
// 只在未改动排版代码时录一次；已存在的快照默认拒绝覆盖。
const fs = require('fs');
const path = require('path');
const { formatToWechat, buildRecommendBlock, buildMemberBlock, buildPrizeBlock } = require('../../formatter');
const { FAKE_RECO, FAKE_MEMBER, FAKE_PRIZE, FIXTURES, loadFixture, SNAP_DIR } = require('./fakes');

const force = process.argv.includes('--force');
fs.mkdirSync(SNAP_DIR, { recursive: true });

const outputs = {};
for (const name of FIXTURES) {
  outputs[`${name}.format.html`] = formatToWechat(loadFixture(name));
  // 与 server.js /api/publish 的拼法一致：推荐阅读在前，会员群、评论有奖在后
  const appendHtml = buildRecommendBlock(FAKE_RECO) + buildMemberBlock(FAKE_MEMBER) + buildPrizeBlock(FAKE_PRIZE);
  outputs[`${name}.publish.html`] = formatToWechat(loadFixture(name), { appendHtml });
}

const existing = Object.keys(outputs).filter(f => fs.existsSync(path.join(SNAP_DIR, f)));
if (existing.length && !force) {
  console.error(`快照已存在，拒绝覆盖（加 --force 强制）：${existing.join(', ')}`);
  process.exit(1);
}
for (const [file, html] of Object.entries(outputs)) {
  fs.writeFileSync(path.join(SNAP_DIR, file), html);
  console.log(`写入 ${file}（${html.length} 字符）`);
}
