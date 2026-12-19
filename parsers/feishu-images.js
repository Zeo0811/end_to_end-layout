// 公开飞书文档里的部分图片仍需访客会话。优先复用页面已成功加载的图片响应，
// 避免离开浏览器再用没有会话的服务器请求飞书内部下载接口。
function watchFeishuImages(page) {
  const responses = new Map();
  page.on('response', response => {
    if (!response.ok() || response.request().resourceType() !== 'image') return;
    for (let r = response.request(); r; r = r.redirectedFrom()) {
      if (/^https?:/.test(r.url())) responses.set(r.url(), response);
    }
  });

  async function read(url) {
    const response = responses.get(url);
    if (response) {
      const data = await asDataUrl(response).catch(() => null);
      if (data) return data;
    }
    // 只重取飞书自己的 HTTPS 地址。Playwright 按域名自动使用原浏览器上下文的 cookie。
    const u = new URL(url);
    if (u.protocol !== 'https:' || !/(^|\.)(feishu\.cn|larksuite\.com)$/i.test(u.hostname)) return null;
    const retry = await page.context().request.get(url, {
      headers: { Referer: new URL(page.url()).origin + '/' }, timeout: 10000, maxRedirects: 0,
    });
    try { return await asDataUrl(retry); }
    finally { await retry.dispose(); }
  }

  return async blocks => {
    const images = blocks.filter(b => b.type === 'image');
    const missing = [];
    const cache = new Map();
    for (const [i, block] of images.entries()) {
      const src = block.url;
      if (/^data:image\/[^;,]+;base64,.+/i.test(src)) continue;
      if (!cache.has(src)) cache.set(src, await read(src).catch(() => null));
      const data = cache.get(src);
      if (data) block.url = data;
      else missing.push(i + 1);
    }
    if (missing.length) throw new Error('飞书第 ' + missing.join('、') + ' 张图片读取失败，请重试。未创建草稿。');
    console.log(`[Crawler] 飞书正文图片已就绪 ${images.length}/${images.length}`);
  };
}

async function asDataUrl(response) {
  const mime = (response.headers()['content-type'] || '').split(';')[0].trim();
  if (!response.ok() || !/^image\/[a-z0-9.+-]+$/i.test(mime)) return null;
  const bytes = await response.body();
  return bytes.length ? `data:${mime};base64,${bytes.toString('base64')}` : null;
}

module.exports = { watchFeishuImages };
