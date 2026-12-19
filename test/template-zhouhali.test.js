// 周哈里排版器（方向二 · 蓝灰研报风）
const test = require('node:test');
const assert = require('node:assert');
const { FIXTURES, loadFixture } = require('./snapshots/fakes');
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
test('序号：十、二十、九十九', () => {
  assert.deepStrictEqual(Z.splitNumeral('十、尾'), { num: '10', title: '尾' });
  assert.deepStrictEqual(Z.splitNumeral('二十、尾'), { num: '20', title: '尾' });
  assert.deepStrictEqual(Z.splitNumeral('九十九、尾'), { num: '99', title: '尾' });
  assert.deepStrictEqual(Z.splitNumeral('10、结尾章节'), { num: '10', title: '结尾章节' });
});
test('H1 带序号：编号和余宽细线同排，标题另起一行', () => {
  const h = one({ type: 'h1', content: '一、背景' });
  assert.ok(h.includes('font-size:30px') && h.includes('font-weight:300') && h.includes('>01</section>'));
  assert.ok(h.includes('font-size:21px') && h.includes('color:#122C47') && h.includes('>背景</section>'));
  assert.ok(h.includes('margin:64px 0 30px'));
});
test('H1 整篇和分段复制都不依赖表格列宽，横线填满编号右侧', () => {
  const doc = { blocks: ['一、背景', '12. 这是需要在窄屏上换行的长标题'].map(content => ({ type: 'h1', content })) };
  const [first, last] = Z.splitFormatToWechat(doc, 2);
  for (const [html, nums] of [[Z.formatToWechat(doc), ['01', '12']], [first, ['01']], [last, ['12']]]) {
    assert.doesNotMatch(html, /<table\b/);
    for (const num of nums) {
      const row = html.match(new RegExp('<section style="([^"]+)"><section style="([^"]+)">' + num + '</section><section style="([^"]+)">&nbsp;</section></section>'));
      assert.ok(row, '编号与非空细线必须在同一个容器内');
      const [, container, label, line] = row;
      assert.match(container, /box-sizing:border-box;/);
      const inset = container.match(/padding-left:(\d+px);/)[1];
      assert.ok(label.includes('width:' + inset + ';') && label.includes('margin-left:-' + inset + ';'));
      for (const part of [label, line]) {
        assert.match(part, /display:inline-block;/);
        assert.match(part, /vertical-align:middle;/);
      }
      assert.match(line, /(?:^|;)width:100%;/);
      assert.match(line, /border-top:1px solid #D7E0EB;/);
    }
  }
});
test('H1 无序号：只排标题，不加编号和横线', () => {
  const h = one({ type: 'h1', content: '前言' });
  assert.match(h, />前言<\/section>/);
  assert.doesNotMatch(h, /border-top:|font-size:30px/);
});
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
test('解析结果为空', () => {
  assert.strictEqual(Z.formatToWechat(null), '<p style="color:red">解析数据为空，请重试</p>');
  assert.strictEqual(Z.formatToWechat({}), '<p style="color:red">解析数据为空，请重试</p>');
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
    const f = loadFixture(name);
    const segs = Z.splitFormatToWechat(f, 3);
    assert.ok(segs.length >= 1 && segs.length <= 3);
    // 没有参考链接的文档（真实飞书文档）任何一段都不该有参考资料
    segs.forEach((s, i) => assert.strictEqual(s.includes('参考资料'), i === segs.length - 1 && f.links.length > 0));
  });
}

// 微信粘贴和建草稿都会删掉没有文字的空元素：线条不能画在空 section 上
test('没有空元素：一级标题细线、二级标题短粗条、分割线都有内容', () => {
  const empty = /<(section|p|span|td)\b[^>]*>\s*<\/\1>/;
  for (const block of [{ type: 'h1', content: '一、背景' }, { type: 'h2', content: '小节' }, { type: 'divider' }]) {
    const h = one(block);
    assert.ok(!empty.test(h), `${block.type}: ${h.match(empty) && h.match(empty)[0]}`);
  }
  for (const name of FIXTURES) {
    const h = Z.formatToWechat(loadFixture(name));
    assert.ok(!empty.test(h), `${name}: ${h.match(empty) && h.match(empty)[0]}`);
  }
});
