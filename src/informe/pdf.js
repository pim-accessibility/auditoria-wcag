'use strict';
// Dois PDF a partir do mesmo HTML: o relatório principal, curto, e os anexos, com as fichas completas e o detalhe técnico.
const fs = require('fs');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

// Aproveita o browser da auditoria («navegador»); só abre outro se não o receber ou se já tiver caído
async function generar({ rutaHtml, rutaPdf, rutaAnexos, chrome, titulo, navegador }) {
  const seu = !!navegador && navegador.isConnected(), b = seu ? navegador : await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) });
  let p = null;
  try {
    p = await b.newPage();
    await p.goto(pathToFileURL(rutaHtml).href, { waitUntil: 'load' });
    // Em papel não há nada para abrir nem ficheiros locais para seguir: tudo aberto, e das capturas fica o nome do ficheiro
    await p.evaluate(() => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); document.querySelectorAll('a[href]:not([href^="#"])').forEach((a) => { if (!/^https?:/i.test(a.getAttribute('href'))) a.replaceWith(...a.childNodes); }); });
    const nome = titulo.replace(/[<>&]/g, ''), rotuloAnexos = await p.evaluate(() => (document.querySelector('.titulo-anexos') || { textContent: '' }).textContent);
    const imprimir = async (anexos) => {
      await p.evaluate((x) => document.body.classList.toggle('pdf-anexos', x), anexos);
      return p.pdf({ format: 'A4', printBackground: true, margin: { top: '16mm', bottom: '16mm', left: '14mm', right: '14mm' }, displayHeaderFooter: true,
        headerTemplate: '<span></span>', footerTemplate: `<div style="font-size:8px;width:100%;text-align:center;color:#444">${nome}${anexos ? rotuloAnexos : ''} · <span class="pageNumber"></span>/<span class="totalPages"></span></div>`, tagged: true, outline: true });
    };
    // Em papel uma ligação não leva a lado nenhum: a primeira passagem diz em que página está cada parte, e a segunda escreve-o no índice e nas remissões, incluindo as que apontam para o outro ficheiro
    const fichas = (l) => p.evaluate((ps) => { const m = new Map(ps), e = document.querySelector('.so-papel'); if (!e) return; const pag = document.documentElement.lang.startsWith('es') ? 'pág.' : 'p.'; e.hidden = false; e.textContent = `${e.dataset.rotulo}: ${e.dataset.fichas.split('|').map((x) => { const ids = x.split(' '); return `${ids.join(', ')}, ${pag} ${m.get(`t-${ids[0]}`) || '00'}`; }).join('; ')}.`; }, l);
    const escrever = async (principal, anexos) => {
      if (!principal.size) await p.evaluate(() => { const e = document.querySelector('.so-papel'); if (e) e.hidden = true; }); else await fichas([...principal]);
      await p.evaluate(([l1, l2]) => {
        const es = document.documentElement.lang.startsWith('es'), pag = es ? 'pág.' : 'p.', m = { principal: new Map(l1), anexos: new Map(l2) }, outro = { principal: es ? 'PDF de anexos' : 'PDF dos anexos', anexos: es ? 'informe principal' : 'relatório principal' };
        document.querySelectorAll('.pag-principal,.pag-anexos').forEach((x) => x.remove()); if (!l1.length || !l2.length) return;
        document.querySelectorAll('nav a[href^="#"], a[href^="#d-"], #resumen ~ ol a[href^="#t-"]').forEach((a) => {
          const id = decodeURIComponent(a.getAttribute('href').slice(1));
          for (const k of ['principal', 'anexos']) { const n = m[k].get(id), q = m[k === 'principal' ? 'anexos' : 'principal'].get(id); if (!n && !q) continue; const x = document.createElement('span'); x.className = `pag-${k}`; x.textContent = n ? `, ${pag} ${n}` : `, ${outro[k]}, ${pag} ${q}`; a.append(x); }
        });
      }, [[...principal], [...anexos]]);
    };
    // Escrever os números pode empurrar texto para a página seguinte: volta-se a medir até os números escritos serem os do ficheiro que sai
    const igual = (a, b) => JSON.stringify([...a]) === JSON.stringify([...b]); let lidos = [new Map(), new Map()], saem = null;
    await fichas([]);
    for (let volta = 0; ; volta++) {
      const b1 = await imprimir(false), b2 = await imprimir(true), agora = [paginasDe(b1), paginasDe(b2)];
      if (volta && igual(agora[0], lidos[0]) && igual(agora[1], lidos[1])) { saem = [b1, b2]; break; }
      if (volta === 5) { await escrever(new Map(), new Map()); saem = [await imprimir(false), await imprimir(true)]; break; } // não estabiliza: antes sem números do que com números errados
      await escrever(...agora); lidos = agora;
    }
    fs.writeFileSync(rutaPdf, saem[0]); if (rutaAnexos) fs.writeFileSync(rutaAnexos, saem[1]);
  } finally { if (!seu) await b.close(); else if (p) await p.close().catch(() => {}); }
}

// Página de cada âncora, lida dos destinos com nome do PDF que o Chromium gera. Se o formato mudar, fica vazio e o PDF sai sem números
function paginasDe(pdf) {
  const s = pdf.toString('latin1'), paginas = new Map(), m = new Map(), tipos = new Map([...s.matchAll(/(\d+) 0 obj\s*<<([\s\S]*?)endobj/g)].map((x) => [x[1], x[2]]));
  const ver = (id) => { const o = tipos.get(id) || ''; if (/\/Type\s*\/Pages\b/.test(o)) for (const k of ((/\/Kids\s*\[([^\]]*)\]/.exec(o) || [])[1] || '').matchAll(/(\d+) 0 R/g)) ver(k[1]); else if (/\/Type\s*\/Page\b/.test(o)) paginas.set(id, paginas.size + 1); };
  const raiz = /\/Type\s*\/Catalog[\s\S]*?\/Pages (\d+) 0 R/.exec(s) || /\/Pages (\d+) 0 R/.exec(s); if (raiz) ver(raiz[1]);
  for (const x of s.matchAll(/\/([\w#-]+)\s*\[(\d+) 0 R\s*\/XYZ/g)) if (paginas.has(x[2])) m.set(x[1].replace(/#([\da-f]{2})/gi, (q, h) => String.fromCharCode(parseInt(h, 16))), paginas.get(x[2]));
  return m;
}

module.exports = { generar, paginasDe };
