'use strict';
// Encontra os PDF ligados nas páginas auditadas e transfere-os, para os validar à parte. Só lê: um GET por ligação.
// Um PDF reconhece-se pelo conteúdo (%PDF), não pelo endereço: muitos sites servem-nos sem «.pdf» no nome.
const fs = require('fs'); const path = require('path');
const carregar = require('../carregar');

const LIMITES = { candidatos: 200, pdfs: 150, bytes: 30 * 1024 * 1024, total: 400 * 1024 * 1024, prazo: 45000, duracao: 8 * 60000, simultaneos: 4 };
const PISTA_URL = /\.pdf(?:$|[?#])|\/(?:files?|downloads?|descargas?|transferencias?|attachments?|adjuntos?|anexos?|documentos?|documents?)(?:\/|$|\?)|[?&](?:file|download|attachment|doc)=/i;
const PISTA_TEXTO = /\bpdf\b|descargar|descarregar|transferir|download/i, OUTRO = /\.(?:jpe?g|png|gif|svg|webp|zip|rar|docx?|xlsx?|pptx?|odt|ods|mp[34]|css|js|xml|ics|epub)(?:$|[?#])/i;

const LER = () => ({ lingua: document.documentElement.lang || '', ligacoes: [
  ...[...document.querySelectorAll('a[href],area[href]')].map((a) => ({ url: a.href, texto: (a.textContent || a.getAttribute('aria-label') || a.title || '').replace(/\s+/g, ' ').trim().slice(0, 120), tipo: a.type || '' })),
  ...[...document.querySelectorAll('embed[src],iframe[src],object[data]')].map((e) => ({ url: e.src || e.data, texto: e.title || '', tipo: e.type || '' }))] });
const provavel = (l) => /^application\/pdf/i.test(l.tipo) || (!OUTRO.test(l.url) && (PISTA_URL.test(l.url) || PISTA_TEXTO.test(l.texto)));

// Junta as ligações iguais de várias páginas
function candidatos(porPagina) {
  const m = new Map();
  for (const p of porPagina) for (const l of p.ligacoes) {
    if (!/^https?:/i.test(l.url)) continue; const url = l.url.split('#')[0], c = m.get(url) || { url, texto: '', paginas: [], prov: false };
    if (provavel(l)) c.prov = true; if (!c.texto && l.texto) c.texto = l.texto; if (!c.paginas.includes(p.url)) c.paginas.push(p.url); m.set(url, c);
  }
  return [...m.values()].filter((c) => c.prov).map(({ prov, ...c }) => c);
}

// Transfere só se os primeiros bytes forem de um PDF. Devolve { bytes } | { outro: true } | { erro }
async function transferir(url, limites, cookies) {
  const parar = AbortSignal.timeout(limites.prazo);
  try {
    const r = await fetch(url, { signal: parar, redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (compatible; auditoria-wcag)', accept: 'application/pdf,*/*;q=0.5', ...(cookies ? { cookie: cookies } : {}) } });
    if (!r.ok) { if (r.body) await r.body.cancel(); return { erro: `http ${r.status}`, tipo: r.headers.get('content-type') || '' }; }
    if (/^text\/html/i.test(r.headers.get('content-type') || '')) { await r.body.cancel(); return { outro: true }; }
    // Nome do ficheiro anunciado pelo servidor: ajuda quando a ligação só diz «Descargar»
    const cd = r.headers.get('content-disposition') || '', nf = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(cd) || /filename="?([^";]+)/i.exec(cd); let nomeServidor = nf ? nf[1].trim() : ''; try { nomeServidor = decodeURIComponent(nomeServidor); } catch (e) { /* fica como veio */ }
    const partes = []; let n = 0, visto = false;
    for await (const x of r.body) {
      partes.push(x); n += x.length;
      if (!visto && n >= 1024) { if (!Buffer.concat(partes).subarray(0, 1024).includes('%PDF-')) return { outro: true }; visto = true; }
      if (n > limites.bytes) return { erro: 'grande' };
    }
    const bytes = Buffer.concat(partes); return visto || bytes.subarray(0, 1024).includes('%PDF-') ? { bytes, nomeServidor: nomeServidor.slice(0, 150) } : { outro: true };
  } catch (e) { return { erro: /abort|timeout/i.test(`${e.name} ${e.message}`) ? 'tempo' : carregar.curto(e) }; }
}

/** paginas: [url]; contexto: contexto do browser; pasta: onde ficam os PDF. Devolve { pdfs, falhas, paginasFalhadas, limites, lingua } */
async function recolher({ urls, contexto, pasta, limites: l = {}, progresso = () => {}, gravar = () => {} }) {
  const lim = { ...LIMITES, ...l }, porPagina = [], paginasFalhadas = [], avisos = [], linguas = [], inicio = Date.now(), resta = () => lim.duracao - (Date.now() - inicio);
  fs.mkdirSync(pasta, { recursive: true });
  for (const url of urls) {
    if (resta() <= lim.duracao / 3) { paginasFalhadas.push({ url, motivo: 'sem-tempo' }); continue; } // guarda tempo para as transferências
    const page = await contexto.newPage();
    try { await carregar.carregar(page, { url }); const d = await page.evaluate(LER); porPagina.push({ url, ligacoes: d.ligacoes }); if (d.lingua) linguas.push(d.lingua); } catch (e) { paginasFalhadas.push({ url, motivo: carregar.motivo(e, 'pt') || carregar.curto(e) }); } finally { await page.close().catch(() => {}); }
  }
  let lista = candidatos(porPagina); if (lista.length > lim.candidatos) { avisos.push({ tipo: 'candidatos', vistos: lim.candidatos, total: lista.length }); lista = lista.slice(0, lim.candidatos); }
  const res = new Array(lista.length); let i = 0, total = 0, bons = 0, cortados = 0, atrasados = 0;
  const trabalhar = async () => {
    while (i < lista.length) {
      const k = i++; if (resta() <= 0) { atrasados++; continue; }
      if (bons >= lim.pdfs || total >= lim.total) { cortados++; continue; }
      const r = await transferir(lista[k].url, { ...lim, prazo: Math.max(1000, Math.min(lim.prazo, resta())) }); res[k] = r;
      if (r.bytes) { if (bons >= lim.pdfs) { cortados++; res[k] = null; } else { bons++; total += r.bytes.length; } }
      if (r.bytes && res[k]) { r.nome = `pdf-${String(k + 1).padStart(3, '0')}.pdf`; r.n = r.bytes.length; fs.writeFileSync(path.join(pasta, r.nome), r.bytes); delete r.bytes; }
      progresso(k + 1, lista.length); gravar(juntar());
    }
  };
  // O que já se sabe em cada momento: grava-se a cada transferência, para uma interrupção não perder tudo
  const juntar = () => {
    const pdfs = [], falhas = [], limites = [...avisos];
    lista.forEach((c, k) => {
      const r = res[k]; if (r && r.nome) pdfs.push({ ...c, ficheiro: r.nome, bytes: r.n, ...(r.nomeServidor ? { nome: r.nomeServidor } : {}) });
      // «talvez»: a ligação não respondeu e nada garante que fosse um PDF. Também se declara
      else if (r && r.erro) falhas.push({ ...c, motivo: r.erro, ...(/\.pdf(?:$|\?)/i.test(c.url) || /pdf/i.test(r.tipo || '') || r.erro === 'grande' ? {} : { talvez: true }) });
    });
    if (cortados) limites.push({ tipo: 'pdfs', vistos: bons, porVer: cortados });
    if (atrasados) limites.push({ tipo: 'tempo', porVer: atrasados });
    const faltam = lista.length - res.filter((x) => x !== undefined).length - cortados - atrasados; if (faltam > 0) limites.push({ tipo: 'interrompida', porVer: faltam });
    return { pdfs, falhas, paginasFalhadas, limites, lingua: linguas[0] || '' };
  };
  gravar(juntar());
  await Promise.all(Array.from({ length: lim.simultaneos }, trabalhar));
  const fim = juntar(); gravar(fim); return fim;
}

module.exports = { recolher, candidatos, transferir, LIMITES };
