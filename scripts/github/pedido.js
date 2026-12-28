'use strict';
// Lê o pedido de auditoria (issue ou formulário do Actions) e valida-o. O texto do pedido nunca passa pela linha de comandos do shell.
const fs = require('fs');
const crypto = require('crypto');
const MAX_URLS = 10;

function validar(bruto) {
  const urls = [];
  for (const u of Array.isArray(bruto.urls) ? bruto.urls : String(bruto.urls || '').split(/[\s,]+/)) {
    const s = String(u).trim(); if (!s) continue;
    let x; try { x = new URL(s); } catch (e) { throw new Error(`Endereço inválido: ${s.slice(0, 200)}`); }
    if (!/^https?:$/.test(x.protocol)) throw new Error(`Só são aceites endereços http:// ou https://: ${s.slice(0, 200)}`);
    if (x.username || x.password) throw new Error('O endereço contém um utilizador ou uma palavra-passe. O repositório é público: retire-os.');
    if (!urls.includes(x.href)) urls.push(x.href);
  }
  if (!urls.length) throw new Error('Indique pelo menos um endereço.');
  if (urls.length > MAX_URLS) throw new Error(`Indique no máximo ${MAX_URLS} endereços por auditoria.`);
  const projeto = String(bruto.projeto || '').replace(/[\r\n\u0000-\u001f]+/g, ' ').trim().slice(0, 120) || new URL(urls[0]).hostname;
  const pedido = /^[a-z0-9]{6,40}$/.test(bruto.pedido || '') ? bruto.pedido : null;
  return { urls, projeto, idioma: bruto.idioma === 'pt' ? 'pt' : 'es', leitor: String(bruto.leitor) !== 'false', nvda: String(bruto.nvda) !== 'false', pedido };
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
// 0: a fase final faz tudo sozinha (pedido inválido, ou pequeno e sem NVDA). Com NVDA há sempre um lote, para analisar enquanto o Windows lê.
const PAGINAS_POR_LOTE = 3, MAX_LOTES = 4;
function numeroDeLotes(p) {
  if (p.erro || !p.urls.length) return 0;
  const n = Math.min(MAX_LOTES, Math.ceil(p.urls.length / PAGINAS_POR_LOTE));
  return n > 1 || p.nvda ? n : 0;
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
  p.lotes = numeroDeLotes(p);
  fs.writeFileSync(saida, JSON.stringify(p, null, 1));
  console.log(JSON.stringify(p, null, 1));
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `nvda=${!p.erro && p.nvda}\nlotes=${JSON.stringify(Array.from({ length: p.lotes }, (_, i) => i + 1))}\n`);
}
module.exports = { validar, daIssue, doEvento, novoId, numeroDeLotes };
