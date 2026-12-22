// Local-only static preview + same-origin bridge for the Zhipu model API.
// The key stays in the browser; the bridge only forwards the request/response.
// It is intentionally tiny and has no third-party proxy dependency.
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const host = '127.0.0.1';
const port = Number(process.env.PORT || 8788);
const zhipuBase = 'https://open.bigmodel.cn/api/paas/v4';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  const requestUrl = new URL(req.url ?? '/', `http://${host}:${port}`);
  if (requestUrl.pathname.startsWith('/zhipu-api/')) {
    if (req.method !== 'POST' || !requestUrl.pathname.endsWith('/chat/completions')) {
      sendJson(res, 405, { error: { message: 'Only POST /zhipu-api/chat/completions is bridged.' } });
      return;
    }
    const target = new URL(zhipuBase + requestUrl.pathname.slice('/zhipu-api'.length));
    target.search = requestUrl.search;
    const upstream = https.request(
      target,
      {
        method: 'POST',
        headers: {
          'Content-Type': req.headers['content-type'] || 'application/json',
          ...(req.headers.authorization ? { Authorization: req.headers.authorization } : {}),
          'Content-Length': req.headers['content-length'] || 0,
        },
      },
      (response) => {
        res.writeHead(response.statusCode || 502, {
          'Content-Type': response.headers['content-type'] || 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        response.pipe(res);
      },
    );
    upstream.on('error', (error) => {
      if (!res.headersSent) sendJson(res, 502, { error: { message: `Zhipu bridge: ${error.message}` } });
      else res.destroy();
    });
    req.pipe(upstream);
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: { message: 'Method not allowed.' } });
    return;
  }
  const relative = requestUrl.pathname === '/' ? 'index.html' : requestUrl.pathname.replace(/^\/+/, '');
  const candidate = path.resolve(root, relative);
  if (!candidate.startsWith(root + path.sep) || !fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) {
    if (requestUrl.pathname.includes('.')) {
      sendJson(res, 404, { error: { message: 'Not found.' } });
    } else {
      // Hash routes are client-side; unknown extensionless paths go to the shell.
      const shell = path.join(root, 'index.html');
      res.writeHead(200, { 'Content-Type': types['.html'], 'Cache-Control': 'no-cache' });
      if (req.method === 'HEAD') res.end(); else fs.createReadStream(shell).pipe(res);
    }
    return;
  }
  res.writeHead(200, {
    'Content-Type': types[path.extname(candidate)] || 'application/octet-stream',
    'Cache-Control': candidate.endsWith('index.html') ? 'no-cache' : 'public, max-age=3600',
  });
  if (req.method === 'HEAD') res.end(); else fs.createReadStream(candidate).pipe(res);
});

server.listen(port, host, () => {
  console.log(`Youju Agent local preview: http://${host}:${port}`);
  console.log('Zhipu bridge: /zhipu-api/chat/completions → https://open.bigmodel.cn/api/paas/v4/chat/completions');
});
