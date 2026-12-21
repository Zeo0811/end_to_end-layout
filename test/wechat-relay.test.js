// 微信接口中转：配了 WECHAT_API_BASE / WECHAT_RELAY_TOKEN 就走中转，不配就直连。
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createClient } = require('../wechat-api');

const realFetch = global.fetch;
let calls;

beforeEach(() => {
  calls = [];
  delete process.env.WECHAT_API_BASE;
  delete process.env.WECHAT_RELAY_TOKEN;
  global.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    const body = String(url).includes('/cgi-bin/token')
      ? { access_token: 'AT', expires_in: 7200 }
      : { media_id: 'MID' };
    return { json: async () => body };
  };
});

afterEach(() => {
  global.fetch = realFetch;
  delete process.env.WECHAT_API_BASE;
  delete process.env.WECHAT_RELAY_TOKEN;
});

test('不配中转时直连 api.weixin.qq.com，不带令牌头', async () => {
  const client = createClient('wxid', 'secret');
  await client.createDraft([{ title: 't' }]);
  assert.equal(calls.length, 2);
  assert.ok(calls[0].url.startsWith('https://api.weixin.qq.com/cgi-bin/token?'));
  assert.ok(calls[1].url.startsWith('https://api.weixin.qq.com/cgi-bin/draft/add?access_token=AT'));
  for (const c of calls) assert.equal(c.options.headers?.['X-Relay-Token'], undefined);
});

test('配了中转后，换 token 和建草稿都走中转并带令牌，原有请求头保留', async () => {
  process.env.WECHAT_API_BASE = 'https://relay.example.com/';
  process.env.WECHAT_RELAY_TOKEN = 'tok';
  const client = createClient('wxid', 'secret');
  await client.createDraft([{ title: 't' }]);
  assert.ok(calls[0].url.startsWith('https://relay.example.com/cgi-bin/token?'));
  assert.ok(calls[1].url.startsWith('https://relay.example.com/cgi-bin/draft/add?access_token=AT'));
  assert.equal(calls[0].options.headers['X-Relay-Token'], 'tok');
  assert.equal(calls[1].options.headers['X-Relay-Token'], 'tok');
  assert.equal(calls[1].options.headers['Content-Type'], 'application/json');
});

test('40164 报错带上加白名单的提示', async () => {
  global.fetch = async () => ({ json: async () => ({ errcode: 40164, errmsg: 'invalid ip 1.2.3.4, not in whitelist' }) });
  const client = createClient('wxid', 'secret');
  await assert.rejects(client.getAccessToken(), /\[40164\].*IP 白名单/);
});
