// 样式预览页用的示例稿：标签和顺序照 public/index.html 里十字路口的 21 张卡片。
// 每张卡片是一份最小的解析结果，交给模板的真排版器渲染，预览和实际排版不会走样。
// 示例文字照抄十字路口卡片，只删掉描述十字路口自身样式的半句（品牌绿、行高、圆点等），
// 免得在别的模板预览里说错；H1 改成「一、……」好让编号露出来。

const doc = (label, blocks, links = []) => ({ label, doc: { title: label, blocks, links } });
const items = (...contents) => contents.map(content => ({ content, children: [] }));

const PREVIEW_SECTIONS = [
  doc('H1 · 一级标题', [{ type: 'h1', content: '一、这是一级标题 H1' }]),
  doc('H2 · 二级标题', [{ type: 'h2', content: '这是二级标题 H2' }]),
  doc('H3 · 三级标题', [{ type: 'h3', content: '这是三级标题 H3' }]),
  doc('H4 · 四级标题', [{ type: 'h4', content: '这是四级标题 H4' }]),
  doc('H5 · 五级标题', [{ type: 'h5', content: '这是五级标题 H5' }]),
  doc('H6 · 六级标题', [{ type: 'h6', content: '这是六级标题 H6' }]),
  doc('paragraph · 正文段落', [{ type: 'paragraph', content: '这是一段正文内容，展示基础段落样式。适合大段阅读文字。' }]),
  doc('paragraph · 行内格式', [{ type: 'paragraph', content: '这句话包含 <strong>加粗文字</strong>，也有 <em>斜体文字</em>，还有 <s>删除线文字</s>，以及 <code>行内代码</code>，混排效果如上。' }]),
  doc('quote · 引用块', [{ type: 'quote', content: '这是一段引用内容。适合标注重要观点或引用他人话语。' }]),
  doc('callout · 高亮块', [{ type: 'callout', content: '这是一个 Callout 高亮块，适合强调注意事项或提示信息。' }]),
  doc('code · 代码块', [{ type: 'code', language: 'javascript', content: "function hello(name) {\n  console.log('Hello, ' + name + '!');\n  return name.toUpperCase();\n}" }]),
  doc('divider · 分割线', [
    { type: 'paragraph', content: '分割线上方的正文内容。' },
    { type: 'divider' },
    { type: 'paragraph', content: '分割线下方的正文内容。' },
  ]),
  doc('bulleted_list · 无序列表', [{ type: 'bulleted_list', items: items('第一个列表项', '第二个列表项，正文字号', '第三个列表项，支持 <strong>加粗</strong> 等行内格式') }]),
  doc('numbered_list · 有序列表', [{ type: 'numbered_list', items: items('第一步：打开飞书文档', '第二步：点击插件图标', '第三步：一键转换并复制') }]),
  doc('todo · 待办事项', [
    { type: 'todo', content: '未完成的待办事项', checked: false },
    { type: 'todo', content: '已完成的待办事项', checked: true },
  ]),
  doc('image · 图片', [{ type: 'image', url: 'https://picsum.photos/seed/demo/600/300', caption: '这是图片的说明文字（caption）' }]),
  doc('video · 视频占位', [{ type: 'video', url: 'https://example.com/demo.mp4' }]),
  doc('toggle · 折叠块', [{ type: 'toggle', content: '折叠块标题', children: [{ type: 'paragraph', content: '折叠块内部的内容，在微信公众号中会展开显示。' }] }]),
  doc('table · 表格', [{ type: 'table', rows: [
    { cells: ['平台', '支持格式', '图片处理'], isHeader: true },
    { cells: ['飞书', '文档 / Wiki', 'Base64 转换'], isHeader: false },
    { cells: ['Notion', 'Page', 'CDN 直链'], isHeader: false },
  ] }]),
  doc('embed · 嵌入链接', [{ type: 'embed', url: 'https://github.com/Zeo0811/end_to_end-layout' }]),
  doc('footnotes · 脚注',
    [{ type: 'paragraph', content: '这段文字引用了一个外部链接<sup>[1]</sup>，脚注会统一列在文末。' }],
    [{ text: '排版工具仓库', url: 'https://github.com/Zeo0811/end_to_end-layout' }]),
];

module.exports = { PREVIEW_SECTIONS };
