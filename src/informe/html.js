'use strict';
// Relatório HTML autónomo e acessível, virado para a ação: resumo, problemas, testes manuais, critérios sem problemas e critérios não testados.
// O conteúdo vem de modelo.js, partilhado com o Excel. O detalhe técnico (seletores, HTML, regras, mensagens, descartados e transcrições) fica no Excel e em resultados.json.
// O PDF imprime-se a partir deste HTML.
const TEXTOS = require('./textos');
const { modelo, faltanTexto } = require('./modelo');
const { PW } = require('../motores/navegador');
const { motivo: motivoFalha } = require('../carregar');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Nome original da regra (Excel)
function nombreRegla(r, idioma) {
  if (r.regla.startsWith('playwright:')) { const k = r.regla.slice(11); return PW[k] ? PW[k].nombre[idioma] : k; }
  return r.nombre || r.regla;
}

// Texto do que faltou em cada página (HTML e Excel)
const avisosDe = (a, t) => (a ? [a.qualweb ? `${t.incompleta.qw}: ${a.qualweb}` : '', a.navegador ? `${t.incompleta.nav}: ${a.navegador}` : '', ...a.avisos.map((x) => `${t.incompleta.av}: ${x}`), ...(a.limites || []).map((x) => `${t.incompleta.lim}: ${x}`)].filter(Boolean) : []);

// Linhas do aviso de auditoria incompleta: [rótulo, texto]
const linhasIncompleta = (datos, paginas, t) => { const np = datos.resumen.incompleta.paginas || []; return [...(np.length ? [[t.incompleta.np, np.map((i) => paginas[i].nombre).join(', ')]] : []), ...(datos.avisosPagina || []).map((a) => [paginas[a.pagina].nombre, avisosDe(a, t).join('; ')])]; };

function generar({ datos, paginas, idioma, proyecto, fecha, evidencias = {} }) {
  const t = TEXTOS[idioma], m = modelo({ datos, paginas, idioma, evidencias }), { r } = m;
  const lista = (l) => `<ul>${l.map((x) => `<li>${x}</li>`).join('')}</ul>`, sello = (classe, texto) => `<strong class="sello sello-${classe}">${esc(texto)}</strong>`;
  const estadoDe = (e) => sello(e, r.estados[e]);

  const campo = (k, v) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`;
  const ficha = (p) => `<article class="problema estado-${p.estado}" aria-labelledby="t-${esc(p.ids[0])}">
<h4 id="t-${esc(p.ids[0])}">${esc(p.ids[0])}${p.ids.slice(1).map((id) => `, <span id="t-${esc(id)}">${esc(id)}</span>`).join('')} · ${esc(p.nome)}</h4>
<dl>${campo(r.estado, estadoDe(p.estado))}
${campo(r.criterio, p.criterios.map(esc).join('<br>'))}
${campo(r.onde, `${esc(p.paginas)}${lista(p.elementos.map(esc))}`)}
${campo(p.estado === 'confirmado' ? r.errado : r.verificar, `${p.que.length > 1 ? lista(p.que.map(esc)) : esc(p.que[0])}${p.notas.map((n) => ` ${esc(n)}`).join('')}`)}
${campo(r.fazer, esc(p.fazer))}</dl>${p.captura ? `<p class="captura"><a href="${esc(p.captura.archivo)}"><img src="${esc(p.captura.archivo)}" alt="${esc(p.captura.texto)}"></a></p>` : ''}</article>`;
  const grupo = (tit, l) => (l.length ? `<h3>${esc(tit)} (${l.length})</h3>${l.map(ficha).join('\n')}` : '');

  const achado = (a) => `${estadoDe(a.estado)} ${a.id ? `<a href="#t-${esc(a.id)}">${esc(a.id)} · ${esc(a.texto)}</a>` : a.anuncio ? `${esc(a.fonte)}: «<span lang="en">${esc(a.anuncio)}</span>», ${esc(a.texto)}` : esc(a.texto)}`;
  const prova = (p) => `<h3>${esc(p.nome)}</h3><p>${esc(r.resultado)}: ${sello(p.estado, p.resultado)}</p>${p.achados.length ? `<ul class="achados">${[...p.achados.map(achado), ...(p.mais ? [esc(p.mais)] : [])].map((x) => `<li>${x}</li>`).join('')}</ul>` : ''}${p.falhas.map((n) => `<p class="falta">${esc(n)}</p>`).join('')}${[...p.vistas.map((v) => `${esc(v.texto)} ${v.ligacoes.map((l) => `<a href="${esc(l.archivo)}">${esc(l.texto)}</a>${l.nota ? ` (${esc(l.nota)})` : ''}`).join(', ')}.`), ...p.notas.map(esc)].map((n) => `<p>${n}</p>`).join('')}`;
  const colunas = (l) => `<ul class="criterios">${l.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`;
  const cifra = (l, texto) => `<li><strong>${l.length}</strong> ${esc(texto(l.length))}</li>`;

  // Só as secções que têm conteúdo. A dos testes aparece sempre: o resultado de cada um tem de ficar dito
  const seccoes = [
    ['resumen', r.titulos.resumo, `<ul class="cifras">${cifra(m.confirmados, r.cifras.confirmados)}${cifra(m.validar, r.cifras.validar)}${cifra(m.naoTestados, r.cifras.naoTestados)}</ul>
<p>${esc(t.paginas)} (${m.analisadas.length}):</p>${lista(m.analisadas.map((i) => { const p = paginas[i], u = p.mostrar || p.url; return `${esc(p.nombre)}${u && u !== p.nombre ? `: ${esc(u)}` : ''}${p.redirecionada ? `. ${esc(t.leitor.red)} ${esc(p.redirecionada)}` : ''}`; }))}${m.limitadas ? `<p class="falta">${esc(m.limitadas)}</p>` : ''}`],
    m.problemas.length && ['problemas', r.titulos.problemas, grupo(t.secciones.confirmados, m.confirmados) + grupo(r.porValidar, m.validar)],
    ['testes', r.titulos.testes, `<p>${esc(r.explicaTestes)}</p>${m.provas.map(prova).join('')}`],
    m.semProblemas.length && ['sem-problemas', r.titulos.semProblemas, `<p>${esc(r.naoConforme)}</p>${m.semProblemas.map((g) => `<h3>${esc(g.titulo)} (${g.criterios.length})</h3>${g.motivo ? `<p class="falta">${esc(g.motivo)}</p>` : ''}${colunas(g.criterios)}`).join('')}`],
    m.naoTestados.length && ['nao-testados', r.titulos.naoTestados, `<p>${esc(r.naoAvaliados)}</p>${colunas(m.naoTestados)}`]
  ].filter(Boolean);

  const falhadas = paginas.filter((p) => p.falha);
  const bloqueIncompleta = datos.resumen.incompleta ? `<section class="aviso" id="incompleta" aria-labelledby="t-incompleta"><h2 id="t-incompleta">${esc(t.incompleta.t)}</h2><p>${esc(t.incompleta.x)}</p>${lista(linhasIncompleta(datos, paginas, t).map(([k, v]) => `<strong>${esc(k)}</strong>: ${esc(v)}`))}</section>` : '';
  const bloqueFalhadas = falhadas.length ? `<section class="aviso" aria-labelledby="nao-analisadas"><h2 id="nao-analisadas">${esc(t.leitor.np)} (${falhadas.length})</h2><p>${esc(t.leitor.npx)}</p>${lista(falhadas.map((p) => `<strong>${esc(p.nombre)}</strong>: ${esc(motivoFalha(p.falha, idioma))}`))}</section>` : '';

  const css = `
  :root { --texto:#1a1a1a; --sec:#4d4d4d; --borde:#8a8a8a; --suave:#f3f3f1; --foco:#0b57d0; --conf:#a1221b; --conf-f:#fbe9e7; --val:#7a4a00; --val-f:#fff3dc; --neutro:#3d4b5c; --neutro-f:#e9eef4; --ok:#1d5e3a; --ok-f:#e6f2ea; }
  * { box-sizing: border-box; }
  body { font: 1rem/1.55 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--texto); background: #fff; margin: 0; overflow-wrap: anywhere; }
  .salto { position: absolute; left: -999px; } .salto:focus { left: 1rem; top: 1rem; background: #fff; padding: .5rem 1rem; z-index: 9; }
  header, nav, main, footer { max-width: 60rem; margin: 0 auto; padding: .75rem 1.5rem; }
  h1 { font-size: 1.9rem; line-height: 1.2; margin: .5rem 0; } h2 { font-size: 1.45rem; margin: 2.5rem 0 1rem; border-bottom: 2px solid var(--texto); padding-bottom: .25rem; }
  h3 { font-size: 1.15rem; margin: 1.75rem 0 .6rem; } h4 { font-size: 1.05rem; margin: 0 0 .6rem; }
  a { color: #0b4f9e; } a:focus-visible { outline: 3px solid var(--foco); outline-offset: 2px; }
  ul { margin: .25rem 0; padding-left: 1.25rem; }
  .aviso { border-left: 6px solid var(--val); background: var(--val-f); padding: .75rem 1rem; margin: 1rem 0; } .aviso h2 { border: 0; margin: 0; padding: 0; font-size: 1.2rem; } .aviso p { margin: .25rem 0; }
  .sec { color: var(--sec); }
  nav h2, nav ol { margin: .25rem 0; } nav h2 { border: 0; font-size: 1.1rem; }
  .cifras { display: flex; flex-wrap: wrap; gap: 1rem; padding: 0; list-style: none; margin: 1rem 0; }
  .cifras li { border: 1px solid var(--borde); padding: .6rem 1rem; flex: 1 1 11rem; } .cifras strong { display: block; font-size: 1.8rem; line-height: 1.2; }
  .problema { border: 1px solid var(--borde); border-left: 6px solid var(--val); padding: .9rem 1rem; margin: 0 0 1rem; } .estado-confirmado { border-left-color: var(--conf); }
  dl { margin: 0; } dl > div { display: grid; grid-template-columns: 11rem 1fr; gap: .25rem 1rem; padding: .3rem 0; } dt { font-weight: 600; } dd { margin: 0; }
  .captura { margin: .6rem 0 0; } .captura img { display: block; max-width: 100%; max-height: 14rem; height: auto; border: 1px solid #767676; }
  table { border-collapse: collapse; width: 100%; margin: .5rem 0 1rem; font-size: .95rem; } caption { text-align: left; font-weight: 600; padding: .25rem 0; } /* tabelas da validação manual */
  th, td { border: 1px solid var(--borde); padding: .4rem .55rem; vertical-align: top; text-align: left; } thead th { background: var(--suave); }
  .sello { display: inline-block; padding: .05rem .5rem; border: 1px solid; border-radius: .25rem; color: var(--neutro); background: var(--neutro-f); }
  .sello-confirmado, .sello-confirmados { color: var(--conf); background: var(--conf-f); } .sello-validar, .sello-indicios, .sello-incompleto { color: var(--val); background: var(--val-f); } .sello-limpo { color: var(--ok); background: var(--ok-f); }
  .falta { border-left: 3px solid var(--val); padding-left: .6rem; }
  .criterios { columns: 18rem 2; column-gap: 2rem; } .criterios li { break-inside: avoid; }
  @media (max-width: 40em) { dl > div { grid-template-columns: 1fr; } }
  @media print { .salto, nav { display: none; } header, main, footer { max-width: none; padding: 0; } body { font-size: 10.5pt; } a { color: inherit; } h2, h3, h4 { break-after: avoid; } .problema { break-inside: avoid; } }
  `;

  return `<!DOCTYPE html>
<html lang="${t.idioma}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(t.titulo)} · ${esc(proyecto)}</title><style>${css}</style></head>
<body>
<a class="salto" href="#contenido">${esc(r.saltar)}</a>
<header><p class="sec">${esc(proyecto)}</p><h1>${esc(t.titulo)}</h1>
<p>${esc(t.fecha)}: ${esc(fecha)}</p><p class="aviso" role="note">${esc(t.aviso)}</p>${bloqueIncompleta}${bloqueFalhadas}</header>
<nav aria-labelledby="indice"><h2 id="indice">${esc(t.secciones.indice)}</h2><ol>${seccoes.map(([id, tit]) => `<li><a href="#${id}">${esc(tit)}</a></li>`).join('')}</ol></nav>
<main id="contenido" tabindex="-1">
${seccoes.map(([id, tit, corpo], i) => `<section aria-labelledby="${id}"><h2 id="${id}">${i + 1}. ${esc(tit)}</h2>${corpo}</section>`).join('\n')}
</main>
<footer><p class="sec">${esc(r.detalhe)}</p></footer>
</body></html>`;
}

module.exports = { generar, nombreRegla, linhasIncompleta, faltanTexto };
