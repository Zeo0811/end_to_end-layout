// 微信公众号 API 封装（多账号版本）
// 通过 createClient(appId, appSecret) 创建独立实例，各自维护 token 缓存

// 微信接口只接受 IP 白名单里的调用方，而 Railway 的出口 IP 会随部署变化。
// 配了下面两个变量，所有微信接口请求就经固定 IP 的中转机转发：
//   WECHAT_API_BASE     中转地址，如 https://aws-us.tail631227.ts.net；不配则直连 api.weixin.qq.com
//   WECHAT_RELAY_TOKEN  中转机校验的令牌，放在请求头 X-Relay-Token 里
function wechatApiBase() {
  return (process.env.WECHAT_API_BASE || 'https://api.weixin.qq.com').trim().replace(/\/+$/, '');
}

function wechatFetch(url, options = {}) {
  const token = (process.env.WECHAT_RELAY_TOKEN || '').trim();
  if (!token) return fetch(url, options);
  return fetch(url, { ...options, headers: { ...options.headers, 'X-Relay-Token': token } });
}

function createClient(appId, appSecret) {
  if (!appId || !appSecret) {
    throw new Error('未提供 appId 或 appSecret');
  }

  let tokenCache = { token: null, expiresAt: 0 };
  let tokenRefreshing = null; // 防止并发刷新

  async function getAccessToken() {
    if (tokenCache.token && Date.now() < tokenCache.expiresAt) {
      return tokenCache.token;
    }
    // 防止并发请求同时刷新 token
    if (tokenRefreshing) return tokenRefreshing;
    tokenRefreshing = _refreshToken();
    try { return await tokenRefreshing; } finally { tokenRefreshing = null; }
  }

  async function _refreshToken() {
    const url = `${wechatApiBase()}/cgi-bin/token?grant_type=client_credential&appid=${appId}&secret=${appSecret}`;
    const res  = await wechatFetch(url);
    const data = await res.json();
    if (data.errcode) {
      const hint = data.errcode === 40164 ? '（把报错里的 IP 加到公众号后台「设置与开发 → 基本配置 → IP 白名单」）' : '';
      throw new Error(`获取 access_token 失败: [${data.errcode}] ${data.errmsg}${hint}`);
    }
    tokenCache = {
      token:     data.access_token,
      expiresAt: Date.now() + (data.expires_in - 300) * 1000,
    };
    console.log(`[WeChat:${appId.slice(-4)}] access_token refreshed, expires_in: ${data.expires_in}`);
    return data.access_token;
  }

  function invalidateToken() {
    tokenCache = { token: null, expiresAt: 0 };
  }

  // 带 token 过期自动重试的 API 调用包装
  async function apiCallWithRetry(fn) {
    try {
      return await fn();
    } catch (e) {
      // 40001/42001 = token 过期/无效，刷新后重试一次
      if (e.message && /\[4000[12]\]|\[4200[12]\]/.test(e.message)) {
        console.log(`[WeChat:${appId.slice(-4)}] token 过期，刷新重试...`);
        invalidateToken();
        return await fn();
      }
      throw e;
    }
  }

  // ── multipart/form-data 构造（零依赖）──
  function buildMultipart(fields) {
    const boundary = '----WeChatUpload' + Date.now() + Math.random().toString(36).slice(2);
    const parts = [];
    for (const f of fields) {
      let header = `--${boundary}\r\nContent-Disposition: form-data; name="${f.name}"`;
      if (f.filename) {
        header += `; filename="${f.filename}"`;
        header += `\r\nContent-Type: ${f.contentType || 'application/octet-stream'}`;
      }
      header += '\r\n\r\n';
      parts.push(Buffer.from(header));
      parts.push(Buffer.isBuffer(f.value) ? f.value : Buffer.from(String(f.value)));
      parts.push(Buffer.from('\r\n'));
    }
    parts.push(Buffer.from(`--${boundary}--\r\n`));
    return {
      body:        Buffer.concat(parts),
      contentType: `multipart/form-data; boundary=${boundary}`,
    };
  }

  async function uploadArticleImage(imageBuffer, filename, mimeType) {
    return apiCallWithRetry(async () => {
      const token = await getAccessToken();
      const url   = `${wechatApiBase()}/cgi-bin/media/uploadimg?access_token=${token}`;
      const { body, contentType } = buildMultipart([
        { name: 'media', filename: filename || 'image.jpg', contentType: mimeType || 'image/jpeg', value: imageBuffer },
      ]);
      const res  = await wechatFetch(url, { method: 'POST', headers: { 'Content-Type': contentType }, body, signal: AbortSignal.timeout(30000) });
      const data = await res.json();
      if (data.errcode) throw new Error(`上传文章图片失败: [${data.errcode}] ${data.errmsg}`);
      return data.url;
    });
  }

  async function uploadPermanentImage(imageBuffer, filename, mimeType) {
    return apiCallWithRetry(async () => {
      const token = await getAccessToken();
      const url   = `${wechatApiBase()}/cgi-bin/material/add_material?access_token=${token}&type=image`;
      const { body, contentType } = buildMultipart([
        { name: 'media', filename: filename || 'thumb.jpg', contentType: mimeType || 'image/jpeg', value: imageBuffer },
      ]);
      const res  = await wechatFetch(url, { method: 'POST', headers: { 'Content-Type': contentType }, body, signal: AbortSignal.timeout(30000) });
      const data = await res.json();
      if (data.errcode) throw new Error(`上传永久素材失败: [${data.errcode}] ${data.errmsg}`);
      return { media_id: data.media_id, url: data.url };
    });
  }

  async function createDraft(articles) {
    return apiCallWithRetry(async () => {
      const token = await getAccessToken();
      const url   = `${wechatApiBase()}/cgi-bin/draft/add?access_token=${token}`;
      const res = await wechatFetch(url, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ articles }),
      });
      const data = await res.json();
      if (data.errcode) throw new Error(`创建草稿失败: [${data.errcode}] ${data.errmsg}`);
      return data.media_id;
    });
  }

  function extractImagesFromHtml(html) {
    const images = [];
    const regex = /<img\s[^>]*src="([^"]+)"[^>]*>/gi;
    let match;
    while ((match = regex.exec(html)) !== null) {
      images.push({ fullMatch: match[0], src: match[1] });
    }
    return images;
  }

  function base64ToBuffer(dataUrl) {
    const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!m) return null;
    return { buffer: Buffer.from(m[2], 'base64'), mimeType: m[1] };
  }

  function mimeToExt(mime) {
    const map = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp', 'image/svg+xml': '.svg' };
    return map[mime] || '.jpg';
  }

  // 飞书正文图片每次出现都要保留。视频封面、可选推荐等不属于这份清单。
  function checkRequiredImages(required, available, stage) {
    if (!required.length) return;
    const missing = [];
    const counts = new Map();
    for (const src of available) counts.set(src, (counts.get(src) || 0) + 1);
    for (const [i, src] of required.entries()) {
      if (!counts.get(src)) missing.push(i + 1);
      else counts.set(src, counts.get(src) - 1);
    }
    if (missing.length) throw new Error(`第 ${missing.join('、')} 张正文图片${stage}失败，请重试。未创建草稿。`);
  }

  async function processHtmlImages(html, onProgress, requiredImages = []) {
    const images = extractImagesFromHtml(html);
    checkRequiredImages(requiredImages, images.map(img => img.src), '排版');
    if (images.length === 0) return { html, firstImageBuffer: null, firstImageMime: null };

    let processedHtml    = html;
    let firstImageBuffer = null;
    let firstImageMime   = null;
    const uploaded = new Set();

    // 按 src 去重，相同图片只下载上传一次
    const uniqueSrcs = [...new Set(images.map(img => img.src))];

    // 先准备所有图片的 buffer（并发下载）
    const prepared = await Promise.all(uniqueSrcs.map(async (src) => {
      try {
        if (src.startsWith('data:')) {
          const parsed = base64ToBuffer(src);
          return parsed ? { src, buffer: parsed.buffer, mime: parsed.mimeType } : null;
        } else if (src.startsWith('http')) {
          const resp = await fetch(src, { signal: AbortSignal.timeout(15000) });
          if (!resp.ok) return null;
          return {
            src,
            buffer: Buffer.from(await resp.arrayBuffer()),
            mime: resp.headers.get('content-type') || 'image/jpeg',
          };
        }
      } catch (err) {
        console.error('图片下载失败:', src.slice(0, 80), err.message);
      }
      return null;
    }));

    // 并发上传到微信（最多 3 张同时）
    const CONCURRENCY = 3;
    const valid = prepared.filter(Boolean);

    for (let i = 0; i < valid.length; i += CONCURRENCY) {
      const batch = valid.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(batch.map(async (img, j) => {
        const idx = i + j;
        if (!firstImageBuffer) {
          firstImageBuffer = img.buffer;
          firstImageMime   = img.mime;
        }
        const filename = `img_${idx}${mimeToExt(img.mime)}`;
        const wechatUrl = await uploadArticleImage(img.buffer, filename, img.mime);
        if (!/^https?:\/\//i.test(wechatUrl)) throw new Error('微信没有返回有效的图片地址');
        return { src: img.src, wechatUrl };
      }));

      for (const r of results) {
        if (r.status === 'fulfilled' && r.value) {
          // replaceAll 确保同一张图多次出现都被替换
          processedHtml = processedHtml.split(r.value.src).join(r.value.wechatUrl);
          uploaded.add(r.value.src);
        } else if (r.status === 'rejected') {
          console.error('图片上传失败:', r.reason?.message);
        }
      }
      if (onProgress) onProgress(uploaded.size, valid.length);
    }

    checkRequiredImages(requiredImages, images.filter(img => uploaded.has(img.src)).map(img => img.src), '上传微信');
    return { html: processedHtml, firstImageBuffer, firstImageMime };
  }

  async function uploadVideo(videoBuffer, filename, title, description) {
    const token = await getAccessToken();
    const url   = `${wechatApiBase()}/cgi-bin/material/add_material?access_token=${token}&type=video`;
    const descJson = JSON.stringify({ title: title || '视频', introduction: description || '' });
    const { body, contentType } = buildMultipart([
      { name: 'media',       filename: filename || 'video.mp4', contentType: 'video/mp4', value: videoBuffer },
      { name: 'description', value: descJson },
    ]);
    const res  = await wechatFetch(url, { method: 'POST', headers: { 'Content-Type': contentType }, body });
    const data = await res.json();
    if (data.errcode) throw new Error(`上传视频失败: [${data.errcode}] ${data.errmsg}`);
    console.log('[WeChat] 视频上传成功, media_id:', data.media_id);
    return data.media_id;
  }

  async function processHtmlVideos(html) {
    const videoRegex = /<section\s[^>]*data-video-src="([^"]*)"[^>]*>[\s\S]*?<\/section>/gi;
    const matches = [];
    let match;
    while ((match = videoRegex.exec(html)) !== null) {
      const videoUrl = match[1];
      if (!videoUrl) continue;
      const thumbMatch = match[0].match(/data-video-thumb="([^"]*)"/);
      const cookiesMatch = match[0].match(/data-video-cookies="([^"]*)"/);
      matches.push({
        fullMatch: match[0],
        videoUrl,
        thumbUrl: thumbMatch ? thumbMatch[1] : '',
        cookies: cookiesMatch ? cookiesMatch[1] : '',
      });
    }

    if (matches.length === 0) return html;

    let processedHtml = html;
    for (const m of matches) {
      try {
        console.log('[WeChat] 下载视频:', m.videoUrl.slice(0, 100));
        const fetchHeaders = {};
        if (m.cookies) fetchHeaders['Cookie'] = m.cookies;
        const resp = await fetch(m.videoUrl, { redirect: 'follow', signal: AbortSignal.timeout(120000), headers: fetchHeaders });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const videoBuffer = Buffer.from(await resp.arrayBuffer());
        const sizeMB = (videoBuffer.length / 1024 / 1024).toFixed(1);
        console.log(`[WeChat] 视频大小: ${sizeMB}MB`);

        if (videoBuffer.length > 20 * 1024 * 1024) {
          console.warn('[WeChat] 视频超过 20MB 限制，跳过上传');
          continue;
        }

        const mediaId = await uploadVideo(videoBuffer, 'video.mp4', '视频', '');

        let thumbCoverUrl = '';
        if (m.thumbUrl && m.thumbUrl.startsWith('http')) {
          try {
            const thumbResp = await fetch(m.thumbUrl);
            if (thumbResp.ok) {
              const thumbBuf  = Buffer.from(await thumbResp.arrayBuffer());
              const thumbMime = thumbResp.headers.get('content-type') || 'image/jpeg';
              thumbCoverUrl = await uploadArticleImage(thumbBuf, 'video_cover.jpg', thumbMime);
            }
          } catch (e) {
            console.warn('[WeChat] 视频封面上传失败:', e.message);
          }
        }

        const embedHtml = `<mpvideo vid="${mediaId}" cover="${thumbCoverUrl}" title="视频" desc=""></mpvideo>`;
        processedHtml = processedHtml.replace(m.fullMatch, embedHtml);
        console.log('[WeChat] 视频嵌入成功, media_id:', mediaId);
      } catch (err) {
        console.error('[WeChat] 视频处理失败:', err.message);
      }
    }

    return processedHtml;
  }

  async function publishArticle({ title, author, html, digest, thumbBuffer, thumbMime, requiredImages = [] }) {
    console.log('[WeChat] 开始处理正文图片...');
    const { html: imgProcessedHtml, firstImageBuffer, firstImageMime } = await processHtmlImages(html, null, requiredImages);

    console.log('[WeChat] 开始处理正文视频...');
    const processedHtml = await processHtmlVideos(imgProcessedHtml);

    let thumbMediaId;
    const coverBuffer = thumbBuffer || firstImageBuffer;
    const coverMime   = thumbMime   || firstImageMime;
    if (coverBuffer) {
      console.log('[WeChat] 上传封面图...');
      const thumbResult = await uploadPermanentImage(coverBuffer, 'thumb' + mimeToExt(coverMime), coverMime);
      thumbMediaId = thumbResult.media_id;
    } else {
      throw new Error('没有可用的封面图片，请确保文章中包含至少一张图片');
    }

    console.log('[WeChat] 创建草稿...');
    const article = {
      title:              title || '未命名文章',
      author:             author || '',
      content:            processedHtml,
      digest:             digest || '',
      thumb_media_id:     thumbMediaId,
      need_open_comment:  0,
      only_fans_can_comment: 0,
    };
    const mediaId = await createDraft([article]);
    console.log('[WeChat] 草稿创建成功, media_id:', mediaId);
    return { media_id: mediaId };
  }

  // 把草稿箱里那篇的正文原样取回来。用于排查微信到底剥掉了哪些样式 ——
  // 我们发过去的 HTML 和微信存下来的 HTML 一 diff 就清楚了，不用猜。
  async function getDraft(mediaId) {
    return apiCallWithRetry(async () => {
      const token = await getAccessToken();
      const url   = `${wechatApiBase()}/cgi-bin/draft/get?access_token=${token}`;
      const res = await wechatFetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ media_id: mediaId }),
      });
      const data = await res.json();
      if (data.errcode) throw new Error(`读取草稿失败: [${data.errcode}] ${data.errmsg}`);
      return data;
    });
  }

  async function deleteDraft(mediaId) {
    return apiCallWithRetry(async () => {
      const token = await getAccessToken();
      const url   = `${wechatApiBase()}/cgi-bin/draft/delete?access_token=${token}`;
      const res = await wechatFetch(url, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ media_id: mediaId }),
      });
      const data = await res.json();
      if (data.errcode) throw new Error(`删除草稿失败: [${data.errcode}] ${data.errmsg}`);
      console.log('[WeChat] 草稿已删除, media_id:', mediaId);
    });
  }

  // 拉取已群发文章列表。offset 从 0 开始，count 上限 20。
  async function getFreePublishList(offset = 0, count = 20) {
    return apiCallWithRetry(async () => {
      const token = await getAccessToken();
      const url   = `${wechatApiBase()}/cgi-bin/freepublish/batchget?access_token=${token}`;
      const res = await wechatFetch(url, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ offset, count, no_content: 0 }),
      });
      const data = await res.json();
      if (data.errcode) throw new Error(`拉取已发布文章失败: [${data.errcode}] ${data.errmsg}`);
      return data;
    });
  }

  // 拉取永久素材里的图文。当账号没有「发布能力」权限（48001）时的退路，
  // 走的是「素材管理」权限组。返回结构与 freepublish 接近，但没有 thumb_url，
  // 封面要靠正文第一张图兜底；也可能含未群发的图文（url 为空，后续会被过滤）。
  async function getMaterialNewsList(offset = 0, count = 20) {
    return apiCallWithRetry(async () => {
      const token = await getAccessToken();
      const url   = `${wechatApiBase()}/cgi-bin/material/batchget_material?access_token=${token}`;
      const res = await wechatFetch(url, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ type: 'news', offset, count }),
      });
      const data = await res.json();
      if (data.errcode) throw new Error(`拉取永久素材图文失败: [${data.errcode}] ${data.errmsg}`);
      return data;
    });
  }

  // 各类永久素材的数量。用来判断素材库里到底有多少图文，
  // 区分「接口只翻到一页」和「素材库本来就这么少」。
  async function getMaterialCount() {
    return apiCallWithRetry(async () => {
      const token = await getAccessToken();
      const url   = `${wechatApiBase()}/cgi-bin/material/get_materialcount?access_token=${token}`;
      const res   = await wechatFetch(url);
      const data  = await res.json();
      if (data.errcode) throw new Error(`获取素材数量失败: [${data.errcode}] ${data.errmsg}`);
      return data;
    });
  }

  return {
    getAccessToken,
    getFreePublishList,
    getMaterialNewsList,
    getMaterialCount,
    uploadArticleImage,
    uploadPermanentImage,
    uploadVideo,
    createDraft,
    getDraft,
    deleteDraft,
    processHtmlImages,
    processHtmlVideos,
    publishArticle,
  };
}

module.exports = { createClient };
