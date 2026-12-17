/**
 * 白模工作台反向代理：/v2b/* → hai-v2b 认证中心（同源 iframe 嵌入右侧面板）。
 * - Cookie：浏览器 Cookie 与「平台登录时缓存的认证中心会话」合并注入（已登录过则免登录）
 * - HTML：注入 fetch/XHR 补丁，把 v2b SPA 的相对路径请求改写到 /v2b 前缀
 * - Set-Cookie：去掉 Domain/Secure 属性，落到本系统域名（同源 Cookie）
 */
const { Readable } = require('stream');
const authService = require('../services/authService');

const HOP_BY_HOP = new Set([
  'connection', 'keep-alive', 'transfer-encoding', 'upgrade',
  'proxy-authenticate', 'proxy-authorization', 'te', 'trailer',
]);

const FETCH_PATCH =
  '<script>(function(){function fix(u){return typeof u==="string"&&u.charAt(0)==="/"?"/v2b"+u:u}' +
  'var of=window.fetch;window.fetch=function(i,init){if(typeof i==="string")i=fix(i);' +
  'else if(i&&i.url)i=new Request(fix(String(i.url)),i);return of(i,init)};' +
  'var ox=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){arguments[1]=fix(u);' +
  'return ox.apply(this,arguments)}})();</script>';

// 错误上报补丁：iframe 内任何 JS 错误/未处理 Promise/console.error 都 postMessage 给父页面（诊断嵌入白屏）
const ERROR_REPORT_PATCH =
  '<script>(function(){function rep(m){try{parent.postMessage({__v2bErr:String(m).slice(0,500)},"*")}catch(_){}}' +
  'function repReq(m){try{parent.postMessage({__v2bReq:String(m).slice(0,300)},"*")}catch(_){}}' +
  'window.addEventListener("error",function(e){rep("JS错误: "+e.message+" @ "+(e.filename||"")+":"+e.lineno)},true);' +
  'window.addEventListener("unhandledrejection",function(e){rep("Promise拒绝: "+((e.reason&&e.reason.message)||e.reason))},true);' +
  'var oe=console.error;console.error=function(){try{rep("console.error: "+Array.prototype.map.call(arguments,function(a){return (a&&a.stack)||String(a)}).join(" | ").slice(0,500))}catch(_){}oe.apply(console,arguments)};' +
  'var of=window.fetch;window.fetch=function(i,init){var u=(typeof i==="string")?i:((i&&i.url)||"");' +
  'var m=((init&&init.method)||((typeof i==="object"&&i)&&i.method)||"GET").toUpperCase();' +
  'return of(i,init).then(function(r){repReq(m+" "+u+" -> "+r.status);return r},' +
  'function(e){repReq(m+" "+u+" -> 失败:"+(e&&e.message));throw e})}})();</script>';

function createV2bProxy(cfg, db, opts = {}) {
  // basePath: 挂载路径前缀（'/v2b' 时做资源改写；'' 时（独立端口模式）零改写，SPA 以原生根路径运行）
  const basePath = opts.basePath || '';
  const rewrite = opts.rewrite !== false && basePath !== '';
  return async function v2bProxyHandler(req, res) {
    const target = authService.authBaseUrl(cfg).replace(/\/+$/, '');
    let sub = (req.originalUrl || req.url || '');
    if (basePath) sub = sub.replace(new RegExp('^' + basePath), '');
    if (!sub.startsWith('/')) sub = '/' + sub;
    const url = target + sub;

    const headers = {};
    for (const h of ['accept', 'accept-language', 'content-type', 'user-agent', 'x-v2b', 'x-requested-with']) {
      if (req.headers[h]) headers[h] = req.headers[h];
    }
    headers.host = new URL(target).host;

    // Cookie：浏览器已有则透传；没有则注入平台登录时缓存的认证中心会话（免登录）
    let cookie = req.headers.cookie || '';
    if (!/(?:^|;\s*)v2b_session=/.test(cookie)) {
      const stored = authService.getStoredV2bSession(db, req.user && req.user.id);
      if (stored) cookie = (cookie ? cookie + '; ' : '') + 'v2b_session=' + stored;
    }
    if (cookie) headers.cookie = cookie;

    let body;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      body = Buffer.concat(chunks);
      if (body.length) headers['content-length'] = String(body.length);
    }

    try {
      const r = await fetch(url, { method: req.method, headers, body, redirect: 'manual' });

      // 重定向：改写回 /v2b 前缀
      if (r.status >= 300 && r.status < 400) {
        const loc = r.headers.get('location');
        if (loc) {
          const abs = new URL(loc, url);
          res.writeHead(r.status, { location: '/v2b' + abs.pathname + abs.search });
          return res.end();
        }
      }

      const outHeaders = {};
      r.headers.forEach((v, k) => {
        const kl = k.toLowerCase();
        if (HOP_BY_HOP.has(kl) || kl === 'content-encoding' || kl === 'content-length' ||
            kl === 'content-security-policy' || kl === 'x-frame-options' || kl === 'set-cookie') return;
        outHeaders[k] = v;
      });
      const setCookies = typeof r.headers.getSetCookie === 'function'
        ? r.headers.getSetCookie()
        : (r.headers.get('set-cookie') ? [r.headers.get('set-cookie')] : []);
      const rewrittenCookies = setCookies
        .filter(Boolean)
        .map((c) => c.replace(/;\s*domain=[^;]+/i, '').replace(/;\s*secure/i, ''));
      if (rewrittenCookies.length) outHeaders['set-cookie'] = rewrittenCookies;

      const ct = (r.headers.get('content-type') || '').toLowerCase();
      // 路径挂载模式（/v2b 前缀）：HTML 的 src/href、JS 的动态 import、CSS 的 url() 都要改写前缀；
      // 独立端口模式（basePath=''）：零改写，SPA 在原生根路径下运行
      const isJs = /javascript/i.test(ct);
      const isCss = /text\/css/i.test(ct);
      if (ct.includes('text/html') || isJs || isCss) {
        if (ct.includes('text/html')) outHeaders['cache-control'] = 'no-store';
        let text = await r.text();
        if (rewrite) {
          if (ct.includes('text/html')) {
            text = text.replace(/(src|href)=("|')(\/(?!v2b\/)[^"']*)\2/g, (m, attr, q, p) => `${attr}=${q}/v2b${p}${q}`);
            if (!text.includes(FETCH_PATCH)) {
              text = text.includes('<head>')
                ? text.replace(/<head>/i, '<head>' + FETCH_PATCH)
                : FETCH_PATCH + text;
            }
          } else if (isJs) {
            text = text.replace(/"(\/assets\/)/g, '"/v2b$1').replace(/'(\/assets\/)/g, "'/v2b$1");
          } else {
            text = text.replace(/url\((["']?)\/assets\//g, 'url($1/v2b/assets/');
          }
        }
        if (ct.includes('text/html') && !text.includes(ERROR_REPORT_PATCH)) {
          text = text.includes('<head>')
            ? text.replace(/<head>/i, '<head>' + ERROR_REPORT_PATCH)
            : ERROR_REPORT_PATCH + text;
        }
        res.writeHead(r.status, {
          ...outHeaders,
          'content-type': ct,
          'content-length': String(Buffer.byteLength(text)),
        });
        return res.end(text);
      }
      res.writeHead(r.status, outHeaders);
      if (r.body) Readable.fromWeb(r.body).pipe(res);
      else res.end();
    } catch (e) {
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: '白模工作台代理失败: ' + e.message }));
    }
  };
}

module.exports = createV2bProxy;
