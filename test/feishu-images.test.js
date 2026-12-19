// 复现公开飞书长文。图片离屏被卸载时，页面会马上回收旧的临时地址。
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crawler = require('../parsers/crawler');
const { createClient } = require('../wechat-api');
const code = fs.readFileSync(path.join(__dirname, '../parsers/feishu-parser.js'), 'utf8');
const data = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P8//8/AwAI/AL+XnqdkwAAAABJRU5ErkJggg==';
after(() => crawler.closeBrowser());

async function withPage(fn) {
  const browser = await crawler.ensureBrowser();
  const context = await browser.newContext();
  try { return await fn(await context.newPage()); }
  finally { await context.close(); }
}
const collect = page => page.evaluate(async src => { eval(src); return scrollAndCollect(); }, code);

test('飞书虚拟滚动，第一屏卸载后仍有原图、图注和原始顺序', async () => withPage(async page => {
  await page.setContent('<div id="sc" style="height:300px;overflow:auto"><div data-block-type="page" style="position:relative;height:1200px"></div></div>');
  const originals = await page.evaluate(() => {
    const sc = document.getElementById('sc'), root = sc.firstElementChild;
    const urls = [], encoded = [];
    for (let n = 0; n < 4; n++) {
      const c = document.createElement('canvas');
      c.width = c.height = 30;
      const ctx = c.getContext('2d');
      ctx.fillStyle = ['red','blue','black','green'][n];
      ctx.fillRect(0,0,30,30);
      encoded.push(c.toDataURL());
      urls.push(URL.createObjectURL(new Blob([Uint8Array.from(atob(encoded[n].split(',')[1]), c => c.charCodeAt(0))], {type:'image/png'})));
    }
    let last = -1;
    function render() {
      const i = Math.floor(sc.scrollTop/300);
      if (i === last) return;
      if (last >= 0) URL.revokeObjectURL(urls[last]);
      last = i;
      root.innerHTML = '<div data-block-type="image" data-block-id="i'+i+'" style="position:absolute;top:'+i*300+'px"><img src="'+urls[i]+'"><figcaption>图'+i+'</figcaption></div>';
    }
    sc.addEventListener('scroll',render);
    render();
    return encoded;
  });
  const {blocks} = await collect(page);
  assert.deepStrictEqual(blocks.map(b=>b.caption), ['图0','图1','图2','图3']);
  assert.deepStrictEqual(blocks.map(b=>b.url), originals);
}));

test('飞书图片延迟挂载，保留图注和相同图片的多个位置', async () => withPage(async page => {
  await page.setContent('<div data-block-type="page"><div data-block-id="a" data-block-type="image" style="height:50px"></div><div data-block-id="b" data-block-type="image"><img src="'+data+'"></div></div>');
  await page.evaluate(src => setTimeout(() => {
    document.querySelector('[data-block-id=a]').innerHTML = '<img src="'+src+'"><figcaption>后到</figcaption>';
  }, 320), data);
  const {blocks} = await collect(page);
  assert.deepStrictEqual(blocks.map(b=>b.url),[data,data]);
  assert.equal(blocks[0].caption,'后到');
}));

test('飞书空图片块没有被静默丢弃，指出具体的缺图位置', async () => withPage(async page => {
  await page.setContent('<div data-block-type="page"><div data-block-type="image" style="height:30px"><img src="'+data+'"></div><div data-block-type="image"></div></div>');
  await assert.rejects(collect(page), /第 2 张/);
}));

test('微信收图失败阻止建草稿，指出编号，不能误报成功', async t => {
  const calls=[];
  t.mock.method(global,'fetch',async u=>{
    const p=new URL(u).pathname;
    calls.push(p);
    if(p.endsWith('/token'))return Response.json({access_token:'test',expires_in:7200});
    if(p.endsWith('/uploadimg'))return Response.json({errcode:40005,errmsg:'invalid file type'});
    return Response.json({media_id:'unexpected'});
  });
  const client=createClient('test','test');
  const html='<img src="'+data+'"><img src="'+data+'">';
  await assert.rejects(client.publishArticle({html, requiredImages:[data,data]}), /第 1、2 张/);
  assert.equal(calls.filter(p=>p.endsWith('/uploadimg')).length,1);
  assert.ok(!calls.some(p=>p.endsWith('/add_material')||p.endsWith('/draft/add')));
});

test('排版丢了重复图片的第二处时，不发起上传',async t=>{
  const mock=t.mock.method(global,'fetch',async()=>Response.json({errcode:1}));
  const client=createClient('test','test');
  await assert.rejects(client.publishArticle({html:'<img src="'+data+'">',requiredImages:[data,data]}),/第 2 张/);
  assert.equal(mock.mock.callCount(),0);
});

const { watchFeishuImages } = require('../parsers/feishu-images');

test('飞书访客图片只能在页面里读，复用同一图片的响应和原始字节', async () => withPage(async page => {
  const materialize = watchFeishuImages(page);
  const url = 'https://internal-api-drive-stream.feishu.cn/space/device/test.jpg';
  let requests = 0;
  await page.route(url, route => {
    requests++;
    return route.fulfill({ status: 200, contentType:'image/png', body:Buffer.from(data.split(',')[1], 'base64') });
  });
  await page.setContent('<img src="'+url+'">');
  const blocks = [{type:'image',url},{type:'paragraph',content:'正文'},{type:'image',url}];
  await materialize(blocks);
  assert.equal(requests,1);
  assert.deepStrictEqual(blocks.map(b => b.url),[data,undefined,data]);
}));

test('不能把登录页当图片，限制补取域名，访客请求失败时标清编号', async () => {
  const requests=[];
  const page={
    on(){}, url:()=> 'https://workspace.feishu.cn/docx/example',
    context:()=>({request:{get:async (url,opts)=>{
      requests.push(url);
      assert.equal(opts.maxRedirects,0);
      return {ok:()=>true,headers:()=>({'content-type':'text/html'}),body:async()=>Buffer.from('sign in'),dispose:async()=>{}};
    }}}),
  };
  const good='https://internal-api-drive-stream.feishu.cn/file';
  const blocks=[data,good,'blob:invalid','https://feishu.cn.invalid/x',good].map(url=>({type:'image',url}));
  await assert.rejects(watchFeishuImages(page)(blocks),/第 2、3、4、5 张/);
  assert.deepStrictEqual(requests,[good]);
});

test('封面和正文用同一份原图，重复图只上传一次、两处都保留', async t=>{
  let uploads=0,content;
  t.mock.method(global,'fetch',async (url,opts)=>{
    const p=new URL(url).pathname;
    if(p.endsWith('/token'))return Response.json({access_token:'test',expires_in:7200});
    if(p.endsWith('/uploadimg')){uploads++;return Response.json({url:'https://mmbiz.qpic.cn/test.png'});}
    if(p.endsWith('/draft/add'))content=JSON.parse(opts.body).articles[0].content;
    return Response.json({media_id:'test'});
  });
  const client=createClient('test','test');
  const html='<img src="'+data+'"><p>中间文字</p><img src="'+data+'">';
  await client.publishArticle({html,requiredImages:[data,data]});
  assert.equal(uploads,1);
  assert.equal(content,html.replaceAll(data,'https://mmbiz.qpic.cn/test.png'));
});
