#!/usr/bin/env node
// Tandi Ghosts demo proxy with web viewer.
// Forwards Claude Code → api.anthropic.com and exposes a live web UI at :9001.
//
// Usage:
//   node proxy.mjs
//   ANTHROPIC_BASE_URL=http://localhost:9000 claude    (other terminal)
//   open http://localhost:9001                          (the viewer)
//
// Env:
//   PORT=9000           proxy port (Claude points here)
//   VIEWER_PORT=9001    web UI port
//   UPSTREAM_HOST=api.anthropic.com
//   CAPTURE_DIR=        if set, write raw req/res bodies to this dir
//   STDOUT=brief|silent default brief (one line per request, one per response)

import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PORT = Number(process.env.PORT || 9000);
const VIEWER_PORT = Number(process.env.VIEWER_PORT || 9001);
const UPSTREAM_HOST = process.env.UPSTREAM_HOST || 'api.anthropic.com';
const CAPTURE_DIR = process.env.CAPTURE_DIR || '';
const STDOUT = process.env.STDOUT || 'brief';
const MAX_EXCHANGES = 200;

if (CAPTURE_DIR) fs.mkdirSync(CAPTURE_DIR, { recursive: true });

let counter = 0;
const exchanges = [];
const subscribers = new Set();

const c = {
  reset: '\x1b[0m', dim: '\x1b[2m', bold: '\x1b[1m',
  amber: '\x1b[38;5;179m', cyan: '\x1b[36m', green: '\x1b[32m',
  red: '\x1b[31m', gray: '\x1b[90m', blue: '\x1b[94m',
};
const out = (s) => process.stdout.write(s);
const ts = () => new Date().toTimeString().slice(0, 8);

function recordExchange(ex) {
  const idx = exchanges.findIndex(x => x.id === ex.id);
  if (idx >= 0) exchanges[idx] = ex;
  else {
    exchanges.push(ex);
    if (exchanges.length > MAX_EXCHANGES) exchanges.shift();
  }
  const payload = `data: ${JSON.stringify(ex)}\n\n`;
  for (const sub of subscribers) {
    try { sub.write(payload); } catch {}
  }
}

function parseSseBuffer(buf, state) {
  let idx;
  while ((idx = buf.indexOf('\n\n')) !== -1) {
    const event = buf.slice(0, idx);
    buf = buf.slice(idx + 2);
    const dataLine = event.split('\n').find(l => l.startsWith('data: '));
    if (!dataLine) continue;
    try {
      const data = JSON.parse(dataLine.slice(6));
      if (data.type === 'message_start' && data.message?.usage) {
        state.usage = { ...data.message.usage };
      }
      if (data.type === 'content_block_start' && data.content_block?.type === 'tool_use') {
        state.toolUses.push({ name: data.content_block.name, input: '', id: data.content_block.id });
      }
      if (data.type === 'content_block_delta') {
        if (data.delta?.type === 'text_delta') state.text += data.delta.text || '';
        if (data.delta?.type === 'input_json_delta' && state.toolUses.length) {
          state.toolUses[state.toolUses.length - 1].input += data.delta.partial_json || '';
        }
      }
      if (data.type === 'message_delta') {
        if (data.delta?.stop_reason) state.stopReason = data.delta.stop_reason;
        if (data.usage) state.usage = { ...state.usage, ...data.usage };
      }
    } catch { /* partial event */ }
  }
  return buf;
}

function firstUserPreview(body) {
  const messages = body?.messages || [];
  const last = messages[messages.length - 1];
  if (!last) return '';
  if (typeof last.content === 'string') return last.content;
  if (Array.isArray(last.content)) {
    const text = last.content.find(p => p.type === 'text');
    if (text) return text.text;
    if (last.content.find(p => p.type === 'tool_result')) return '↳ tool_result';
  }
  return '';
}

function logRequest(ex) {
  if (STDOUT === 'silent') return;
  const body = ex.request.body || {};
  const model = (body.model || '?').replace(/^claude-/, '');
  const preview = (firstUserPreview(body) || '').replace(/\s+/g, ' ').slice(0, 50);
  out(`${c.dim}#${String(ex.id).padStart(3)} ${ts()}  ${c.cyan}${model.padEnd(22)}${c.reset}  ${c.dim}► ${preview}${c.reset}\n`);
}

function logResponse(ex) {
  if (STDOUT === 'silent') return;
  const r = ex.response?.bodyParsed;
  let result;
  if (r?.toolUses?.length) {
    result = `${c.blue}→ ${r.toolUses.map(t => t.name).join(',')}${c.reset}`;
  } else if (r?.text) {
    const snippet = r.text.replace(/\s+/g, ' ').slice(0, 50);
    result = `${c.green}→ ${snippet}${c.reset}`;
  } else {
    result = `${c.dim}→ ${ex.response?.status || '?'}${c.reset}`;
  }
  const usage = r?.usage ? `${c.dim} ${r.usage.input_tokens || 0}→${r.usage.output_tokens || 0}t${c.reset}` : '';
  const stop = r?.stopReason ? `${c.dim} ${r.stopReason}${c.reset}` : '';
  out(`${c.dim}#${String(ex.id).padStart(3)} ${ts()}  ${' '.repeat(22)}  ${c.reset}${result}${stop}${usage}\n`);
}

// ===== Proxy server =====
const proxyServer = http.createServer((req, res) => {
  const id = ++counter;
  const chunks = [];
  req.on('data', d => chunks.push(d));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    let parsedBody;
    if (body.length && req.headers['content-type']?.includes('json')) {
      try { parsedBody = JSON.parse(body.toString('utf8')); } catch {}
    }

    const exchange = {
      id,
      timestamp: Date.now(),
      request: { method: req.method, url: req.url, body: parsedBody },
      response: null,
    };
    recordExchange(exchange);
    logRequest(exchange);

    if (CAPTURE_DIR && body.length) {
      fs.writeFileSync(path.join(CAPTURE_DIR, `req-${String(id).padStart(4, '0')}.json`), body);
    }

    const headers = { ...req.headers };
    delete headers['host'];
    delete headers['content-length'];
    delete headers['accept-encoding']; // no gzip → readable bodies in viewer/disk
    headers.host = UPSTREAM_HOST;

    const upstream = https.request({
      hostname: UPSTREAM_HOST,
      port: 443,
      path: req.url,
      method: req.method,
      headers,
    }, (up) => {
      res.writeHead(up.statusCode || 502, up.headers);
      const isSse = String(up.headers['content-type'] || '').includes('event-stream');

      if (isSse) {
        let sseBuf = '';
        const state = { text: '', toolUses: [], stopReason: '', usage: null };
        const cap = CAPTURE_DIR ? fs.createWriteStream(path.join(CAPTURE_DIR, `res-${String(id).padStart(4, '0')}.sse`)) : null;

        up.on('data', chunk => {
          res.write(chunk);
          if (cap) cap.write(chunk);
          sseBuf += chunk.toString('utf8');
          sseBuf = parseSseBuffer(sseBuf, state);
        });
        up.on('end', () => {
          res.end();
          if (cap) cap.end();
          for (const t of state.toolUses) {
            try { t.input = JSON.parse(t.input); } catch {}
          }
          exchange.response = { status: up.statusCode, isStream: true, bodyParsed: state };
          recordExchange(exchange);
          logResponse(exchange);
        });
      } else {
        const respChunks = [];
        up.on('data', d => { respChunks.push(d); res.write(d); });
        up.on('end', () => {
          res.end();
          const respBody = Buffer.concat(respChunks).toString('utf8');
          if (CAPTURE_DIR) {
            fs.writeFileSync(path.join(CAPTURE_DIR, `res-${String(id).padStart(4, '0')}.json`), respBody);
          }
          let parsed;
          try {
            const obj = JSON.parse(respBody);
            const content = Array.isArray(obj.content) ? obj.content : [];
            parsed = {
              text: content.filter(p => p.type === 'text').map(p => p.text).join(''),
              toolUses: content.filter(p => p.type === 'tool_use').map(p => ({ name: p.name, input: p.input, id: p.id })),
              stopReason: obj.stop_reason,
              usage: obj.usage,
            };
          } catch {}
          exchange.response = {
            status: up.statusCode,
            isStream: false,
            bodyRaw: respBody.length < 100000 ? respBody : null,
            bodyParsed: parsed,
          };
          recordExchange(exchange);
          logResponse(exchange);
        });
      }
    });

    upstream.on('error', err => {
      out(`${c.red}#${id} upstream error: ${err.message}${c.reset}\n`);
      exchange.response = { status: 502, error: err.message };
      recordExchange(exchange);
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' });
      res.end(`proxy upstream error: ${err.message}`);
    });
    if (body.length) upstream.write(body);
    upstream.end();
  });
});

// ===== Viewer server =====
const VIEWER_HTML_PATH = path.join(__dirname, 'viewer.html');

const viewerServer = http.createServer((req, res) => {
  if (req.url === '/' || req.url === '/viewer.html') {
    fs.readFile(VIEWER_HTML_PATH, (err, data) => {
      if (err) {
        res.writeHead(500, { 'content-type': 'text/plain' });
        res.end(`viewer.html not found at ${VIEWER_HTML_PATH}\n${err.message}`);
      } else {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(data);
      }
    });
    return;
  }
  if (req.url === '/exchanges') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(exchanges));
    return;
  }
  if (req.url === '/events') {
    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      'connection': 'keep-alive',
    });
    res.write(': open\n\n');
    subscribers.add(res);
    const ka = setInterval(() => { try { res.write(': ka\n\n'); } catch { clearInterval(ka); } }, 30000);
    req.on('close', () => { subscribers.delete(res); clearInterval(ka); });
    return;
  }
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('not found');
});

// ===== boot =====
proxyServer.listen(PORT, '127.0.0.1', () => {
  viewerServer.listen(VIEWER_PORT, '127.0.0.1', () => {
    const w = process.stdout.columns || 80;
    out(`${c.dim}${'─'.repeat(Math.max(0, w - 22))}${c.amber} tandi-ghosts demo ${c.dim}─${c.reset}\n`);
    out(`${c.dim}proxy:    ${c.reset}http://127.0.0.1:${PORT}    ${c.dim}→ https://${UPSTREAM_HOST}${c.reset}\n`);
    out(`${c.dim}viewer:   ${c.reset}http://127.0.0.1:${VIEWER_PORT}\n`);
    out(`${c.dim}claude:   ${c.reset}ANTHROPIC_BASE_URL=http://localhost:${PORT} claude\n`);
    if (CAPTURE_DIR) out(`${c.dim}captures: ${path.resolve(CAPTURE_DIR)}${c.reset}\n`);
    out(`${c.dim}${'─'.repeat(w)}${c.reset}\n`);
  });
});

process.on('SIGINT', () => { out(`\n${c.dim}bye${c.reset}\n`); process.exit(0); });
