// 模板登记表。十字路口专用直接用 formatter.js 原函数，不做任何包装改动。
const formatter = require('../formatter');
const zhouhali = require('./zhouhali');

const TEMPLATES = [
  {
    id: 'crossing',
    name: '十字路口专用',
    render: formatter.formatToWechat,
    tailBlocks: true,
    defaultForAccounts: [],
  },
  {
    id: 'zhouhali',
    name: '周哈里',
    render: zhouhali.formatToWechat,
    renderSegments: zhouhali.splitFormatToWechat,
    tailBlocks: false,
    defaultForAccounts: ['周哈里'],
  },
];

const listTemplates = () => TEMPLATES.map(({ id, name, defaultForAccounts }) => ({ id, name, defaultForAccounts: [...defaultForAccounts] }));

const getTemplate = (id) => TEMPLATES.find(t => t.id === id);

function resolveTemplate(accountName, templateId) {
  if (templateId !== undefined && templateId !== null && templateId !== '') {
    const template = getTemplate(templateId);
    return template ? { template } : { error: '未知模板：' + templateId };
  }
  const template = TEMPLATES.find(t => t.defaultForAccounts.includes(accountName)) || getTemplate('crossing');
  return { template };
}

// 发布全文：只有 tailBlocks 的模板才拼推荐阅读、会员群、评论有奖
function renderForPublish(template, parsed, { recommendHtml = '', tailHtml = '' } = {}) {
  return template.tailBlocks
    ? template.render(parsed, { appendHtml: recommendHtml + tailHtml })
    : template.render(parsed, {});
}

module.exports = { listTemplates, getTemplate, resolveTemplate, renderForPublish };
