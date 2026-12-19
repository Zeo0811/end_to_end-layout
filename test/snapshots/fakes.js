// 十字路口基准快照共用的假数据和读写工具。
// 快照基于固定输入，任何排版代码改动导致输出变化都会被比对测试抓到。
const fs = require('fs');
const path = require('path');

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const FAKE_RECO = [
  { title: '推荐文章一', url: 'https://mp.weixin.qq.com/s/reco-one', dataUri: PNG },
  { title: '推荐文章二 & <特殊>', url: 'https://mp.weixin.qq.com/s/reco-two?a=1&b=2', dataUri: PNG },
];
const FAKE_MEMBER = { title: '会员群文章', url: 'https://mp.weixin.qq.com/s/member', dataUri: PNG };
const FAKE_PRIZE = { dataUri: PNG };

const FIXTURES = ['doc-notion', 'doc-feishu', 'doc-feishu-real'];

const FIXTURE_DIR = path.join(__dirname, '..', 'fixtures');
const SNAP_DIR = path.join(__dirname, 'crossing');

function loadFixture(name) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, `${name}.json`), 'utf8'));
}

function read(file) {
  return fs.readFileSync(path.join(SNAP_DIR, file), 'utf8');
}

module.exports = { FAKE_RECO, FAKE_MEMBER, FAKE_PRIZE, FIXTURES, loadFixture, read, SNAP_DIR };
