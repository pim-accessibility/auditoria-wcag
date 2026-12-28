'use strict';
// Servidor HTTP estático temporal: el QualWeb no acepta file://. Vive solo mientras dura la auditoría.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.cjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.vtt': 'text/vtt', '.txt': 'text/plain; charset=utf-8', '.pdf': 'application/pdf'
};

// Ficheiro pedido, já sem ligações simbólicas; devolve um código HTTP se não puder ser servido,
// ou { mover } se for uma pasta pedida sem a barra final (os recursos relativos da página falhariam)
function localizar(base, pedido) {
  let rel;
  try { rel = decodeURIComponent(pedido.split('?')[0].split('#')[0]); } catch (e) { return 400; }
  if (!rel.startsWith('/') || rel.includes('\0')) return 400;
  const dentro = (p) => p === base || p.startsWith(base.endsWith(path.sep) ? base : base + path.sep);
  let p = path.resolve(base, `.${rel}`);
  if (!dentro(p)) return 403;
  try {
    let mover = null;
    if (fs.statSync(p).isDirectory()) {
      // Caminho já normalizado e codificado, por segmentos: nunca aponta para outro anfitrião
      if (!rel.endsWith('/')) mover = `/${path.relative(base, p).split(path.sep).filter(Boolean).map((s) => `${encodeURIComponent(s)}/`).join('')}`;
      p = path.join(p, 'index.html');
    }
    p = fs.realpathSync(p);
    if (!dentro(p)) return 403;
    if (!fs.statSync(p).isFile()) return 404;
    return mover ? { mover } : p;
  } catch (e) { return e.code === 'EACCES' || e.code === 'EPERM' ? 403 : 404; }
}

function iniciar(raiz) {
  const base = fs.realpathSync(path.resolve(raiz));
  let hosts = new Set(); const emFalta = []; // [{ caminho, pagina }]: recursos pedidos por uma página que não existem
  const srv = http.createServer((req, res) => {
    const fim = (codigo, extra = {}) => { res.writeHead(codigo, { 'X-Content-Type-Options': 'nosniff', ...extra }); res.end(); };
    if (!hosts.has(req.headers.host)) return fim(403); // DNS rebinding
    if (req.method !== 'GET' && req.method !== 'HEAD') return fim(405, { Allow: 'GET, HEAD' });
    const p = localizar(base, req.url);
    if (typeof p === 'number') {
      let pagina = null; try { pagina = new URL(req.headers.referer).pathname; } catch (e) { /* sem referência */ }
      const caminho = req.url.split('?')[0]; if (p === 404 && pagina && caminho !== '/favicon.ico' && !emFalta.some((x) => x.caminho === caminho && x.pagina === pagina)) emFalta.push({ caminho, pagina });
      return fim(p);
    }
    if (p.mover) return fim(301, { Location: p.mover + ((/\?[^#]*/.exec(req.url) || [''])[0]).replace(/[^\x21-\x7e]/g, encodeURIComponent), 'Cache-Control': 'no-store' });
    fs.open(p, 'r', (e, fd) => {
      if (e) return fim(e.code === 'ENOENT' ? 404 : e.code === 'EACCES' || e.code === 'EPERM' ? 403 : 500);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      if (req.method === 'HEAD') { fs.close(fd, () => {}); return res.end(); }
      pipeline(fs.createReadStream(p, { fd }), res, () => {}); // em erro, o pipeline fecha o ficheiro e a ligação
    });
  });
  const cerrar = () => new Promise((r) => { srv.close(() => r()); srv.closeAllConnections(); });
  return new Promise((ok, falha) => {
    srv.once('error', falha);
    srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]); ok({ url: `http://127.0.0.1:${port}/`, cerrar, emFalta }); });
  });
}

module.exports = { iniciar };
