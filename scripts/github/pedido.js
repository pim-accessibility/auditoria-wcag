'use strict';
// Lê o pedido de auditoria (issue ou formulário do Actions) e valida-o. O texto do pedido nunca passa pela linha de comandos do shell.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const FicheiroHtml = require('../../site/ficheiro-html');
const MAX_URLS = 10, MAX_HTML = 5 * 1024 * 1024;

// Ficheiro HTML enviado no próprio pedido, comprimido (gzip) e em base64url. O nome nunca é usado como caminho
function lerHtml(h) {
  const nome = path.basename(String(h.nome || '').replace(/\\/g, '/')).replace(/[\u0000-\u001f\u007f"<>|:*?]+/g, '').trim().slice(-100);
  let bytes; try { bytes = zlib.gunzipSync(Buffer.from(String(h.gz || ''), 'base64url'), { maxOutputLength: MAX_HTML }); } catch (e) {
    throw new Error(e.code === 'ERR_BUFFER_TOO_LARGE' ? `O ficheiro HTML é demasiado grande. O máximo é ${FicheiroHtml.tamanho(MAX_HTML)}.` : 'O ficheiro HTML do pedido chegou incompleto ou alterado. Repita o pedido.');
  }
  const r = FicheiroHtml.validar(bytes, nome, { maximo: MAX_HTML }); if (r.erro) throw new Error(r.erro);
  return { nome, texto: r.texto };
}
// Grava o ficheiro sozinho numa pasta, para ser servido sem expor mais nada. Devolve o caminho
function gravarHtml(html, pasta) { fs.mkdirSync(pasta, { recursive: true }); const f = path.join(pasta, html.nome); fs.writeFileSync(f, html.texto); return f; }

function validar(bruto) {
  const html = bruto.html ? lerHtml(bruto.html) : null, urls = [];
  for (const u of html ? [] : Array.isArray(bruto.urls) ? bruto.urls : String(bruto.urls || '').split(/[\s,]+/)) {
    const s = String(u).trim(); if (!s) continue;
    let x; try { x = new URL(s); } catch (e) { throw new Error(`Endereço inválido: ${s.slice(0, 200)}`); }
    if (!/^https?:$/.test(x.protocol)) throw new Error(`Só são aceites endereços http:// ou https://: ${s.slice(0, 200)}`);
    if (x.username || x.password) throw new Error('O endereço contém um utilizador ou uma palavra-passe. O repositório é público: retire-os.');
    if (!urls.includes(x.href)) urls.push(x.href);
  }
  if (!html && !urls.length) throw new Error('Indique pelo menos um endereço.');
  if (urls.length > MAX_URLS) throw new Error(`Indique no máximo ${MAX_URLS} endereços por auditoria.`);
  const projeto = String(bruto.projeto || '').replace(/[\r\n\u0000-\u001f]+/g, ' ').trim().slice(0, 120) || (html ? html.nome : new URL(urls[0]).hostname);
  const pedido = /^[a-z0-9]{6,40}$/.test(bruto.pedido || '') ? bruto.pedido : null;
  return { urls, ...(html ? { html } : {}), projeto, idioma: bruto.idioma === 'pt' ? 'pt' : 'es', leitor: String(bruto.leitor) !== 'false', nvda: String(bruto.nvda) !== 'false', voiceover: String(bruto.voiceover) !== 'false', pdfs: !html && String(bruto.pdfs) !== 'false', pedido };
}

function daIssue(corpo) {
  const m = /```json\s*([\s\S]*?)```/.exec(corpo || '');
  if (!m) throw new Error('O pedido não tem o bloco de dados criado pela página de auditoria.');
  let j; try { j = JSON.parse(m[1]); } catch (e) { throw new Error('Os dados do pedido foram alterados e já não são válidos.'); }
  return validar(j);
}

function novoId(agora = new Date()) { return `${agora.toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-')}-${crypto.randomBytes(3).toString('hex')}`; }

function doEvento(ev) { return ev.issue ? { ...daIssue(ev.issue.body), issue: ev.issue.number } : validar(ev.inputs || {}); }

// Em quantas máquinas repartir a análise. Preparar cada uma demora cerca de um minuto, por isso só compensa a partir de 4 páginas.
// 0: a fase final faz tudo sozinha (pedido inválido, ou pequeno, sem leitores reais e sem PDF). Com eles há sempre um lote, para analisar enquanto essas tarefas correm.
const PAGINAS_POR_LOTE = 3, MAX_LOTES = 4;
function numeroDeLotes(p) {
  if (p.erro || !p.urls.length) return 0;
  const n = Math.min(MAX_LOTES, Math.ceil(p.urls.length / PAGINAS_POR_LOTE));
  return n > 1 || p.nvda || p.voiceover || p.pdfs ? n : 0;
}

if (require.main === module) {
  const saida = process.argv[2];
  const ev = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const id = novoId();
  let p;
  try { p = { id, ...doEvento(ev) }; } catch (e) {
    const m = /"pedido"\s*:\s*"([a-z0-9]{6,40})"/.exec((ev.issue && ev.issue.body) || '');
    p = { id, erro: e.message, urls: [], projeto: 'Pedido inválido', idioma: 'es', pedido: m ? m[1] : null, issue: ev.issue ? ev.issue.number : null };
  }
  p.lotes = numeroDeLotes(p); p.inicio = new Date().toISOString();
  fs.writeFileSync(saida, JSON.stringify(p, null, 1));
  console.log(JSON.stringify({ ...p, html: p.html && p.html.nome }, null, 1)); // o registo é público: sem o conteúdo do ficheiro
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `nvda=${!p.erro && p.nvda}\nvoiceover=${!p.erro && !!p.voiceover}\npdfs=${!p.erro && !!p.pdfs}\nlotes=${JSON.stringify(Array.from({ length: p.lotes }, (_, i) => i + 1))}\n`);
}
module.exports = { gravarHtml, validar, daIssue, doEvento, novoId, numeroDeLotes };
