'use strict';
// Relatório HTML autónomo e acessível: identificação, resumo executivo, problemas, critérios, validação humana e conclusão.
// O conteúdo vem de modelo.js, partilhado com o Excel. O detalhe técnico de cada problema fica recolhido (details); o completo, com descartados e transcrições, no Excel e em resultados.json.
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

function generar({ datos, paginas, idioma, proyecto, fecha, versiones, evidencias = {} }) {
  const t = TEXTOS[idioma], m = modelo({ datos, paginas, idioma, evidencias }), { r } = m;
  const lista = (l) => `<ul>${l.map((x) => `<li>${x}</li>`).join('')}</ul>`, sello = (classe, texto) => `<strong class="sello sello-${classe}">${esc(texto)}</strong>`;
  const estadoDe = (e) => sello(e, r.estados[e]);

  const campo = (k, v) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`;
  const cod = (s) => `<code>${esc(s)}</code>`;
  const tecnico = (p) => `<details><summary>${esc(r.detalheTecnico)}<span class="oculto">: ${esc(p.nome)}</span></summary><dl>${campo(r.regrasUsadas, p.tecnico.regras.map(cod).join(', '))}${p.tecnico.motivos.length ? campo(r.decisao, esc(p.tecnico.motivos.join(' '))) : ''}</dl><p>${esc(r.casos(p.tecnico.total, p.tecnico.casos.length))}</p><ol>${p.tecnico.casos.map((c) => `<li>${esc(c.paginas)}${c.local ? `<br>${esc(r.local)}: ${cod(c.local)}` : ''}${c.html ? `<br>${esc(r.codigo)}: ${cod(c.html)}` : ''}${c.mensagem ? `<br>${esc(r.mensagem)}: <span lang="${c.lingua}">${esc(c.mensagem)}</span>` : ''}</li>`).join('')}</ol></details>`;
  const ficha = (p) => `<article class="problema estado-${p.estado}" aria-labelledby="t-${esc(p.ids[0])}">
<h4 id="t-${esc(p.ids[0])}">${esc(p.ids[0])}${p.ids.slice(1).map((id) => `, <span id="t-${esc(id)}">${esc(id)}</span>`).join('')} · ${esc(p.nome)}</h4>
<dl>${campo(r.estado, p.provavel ? sello('validar', r.estados.provavel) : estadoDe(p.estado))}
${campo(r.severidade, esc(t.severidad[p.severidade]))}
${campo(r.criterio, p.criterios.map(esc).join('<br>'))}
${campo(r.onde, `${esc(p.paginas)}${lista(p.elementos.map(esc))}${esc(p.comuns)}`)}
${campo(p.estado === 'confirmado' ? r.errado : r.verificar, p.que.length > 1 ? lista(p.que.map(esc)) : esc(p.que[0]))}
${p.notas.length ? campo(r.evidencia, p.notas.map(esc).join(' ')) : ''}
${campo(r.fazer, esc(p.fazer))}</dl>${p.captura ? `<p class="captura"><a href="${esc(p.captura.archivo)}"><img src="${esc(p.captura.archivo)}" alt="${esc(p.captura.texto)}"></a></p>` : ''}${tecnico(p)}</article>`;
  const grupo = (tit, l) => (l.length ? `<h3>${esc(tit)} (${l.length})</h3>${l.map(ficha).join('\n')}` : '');

  const achado = (a) => `${estadoDe(a.estado)} ${a.id ? `<a href="#t-${esc(a.id)}">${esc(a.id)} · ${esc(a.texto)}</a>` : a.anuncio ? `${esc(a.fonte)}: «<span lang="en">${esc(a.anuncio)}</span>», ${esc(a.texto)}` : esc(a.texto)}`;
  const prova = (p) => `<h4>${esc(p.nome)}</h4><p>${esc(r.resultado)}: ${sello(p.estado, p.resultado)}</p>${p.achados.length ? `<ul class="achados">${[...p.achados.map(achado), ...(p.mais ? [esc(p.mais)] : [])].map((x) => `<li>${x}</li>`).join('')}</ul>` : ''}${p.falhas.map((n) => `<p class="falta">${esc(n)}</p>`).join('')}${[...p.vistas.map((v) => `${esc(v.texto)} ${v.ligacoes.map((l) => `<a href="${esc(l.archivo)}">${esc(l.texto)}</a>${l.nota ? ` (${esc(l.nota)})` : ''}`).join(', ')}.`), ...p.notas.map(esc)].map((n) => `<p>${n}</p>`).join('')}`;
  const colunas = (l) => `<ul class="criterios">${l.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`, comCriterios = (tit, l) => (l.length ? `<h3>${esc(tit)} (${l.length})</h3>${colunas(l)}` : '');
  const cifra = (l, texto) => `<li><strong>${l.length}</strong> ${esc(texto(l.length))}</li>`;
  const ligacoes = (l) => `<ol>${l.map((p) => `<li><a href="#t-${esc(p.ids[0])}">${esc(p.nome)}</a> (${esc(p.criterios.map((c) => c.split(' ')[0]).join(', '))})</li>`).join('')}</ol>`;

  const nPag = m.analisadas.length, C = r.conclusao, provaveis = m.validar.filter((p) => p.provavel).length;
  const veredicto = m.confirmados.length ? C.falha(m.confirmados.length, m.comFalhas.length, m.comFalhas.map((c) => c.split(' ')[0]).join(', ')) : C.semFalha;
  const v = versiones || {}, ferramentas = [v.qualweb && `QualWeb ${v.qualweb}`, v.axe && `axe-core ${v.axe}`, v.playwright && `Playwright ${v.playwright}`, datos.nvda && !datos.nvda.erro && `NVDA${datos.nvda.version ? ` ${datos.nvda.version}` : ''}`].filter(Boolean).join(', ');
  const listaPaginas = lista(m.analisadas.map((i) => { const p = paginas[i], u = p.mostrar || p.url; return `${esc(p.nombre)}${u && u !== p.nombre ? `: ${esc(u)}` : ''}${p.redirecionada ? `. ${esc(t.leitor.red)} ${esc(p.redirecionada)}` : ''}`; }));

  // Só as secções que têm conteúdo. A da validação humana aparece sempre: o resultado de cada teste tem de ficar dito
  const seccoes = [
    ['identificacion', r.seccoes.ident, `<dl>${campo(t.proyecto, esc(proyecto))}${campo(t.fecha, esc(fecha))}${campo(r.norma, esc(r.normaValor))}${ferramentas ? campo(r.ferramentas, esc(ferramentas)) : ''}${campo(r.situacao, esc(datos.resumen.incompleta ? r.parcial : r.completa))}${campo(`${t.paginas} (${nPag})`, listaPaginas)}</dl>${m.limitadas ? `<p class="falta">${esc(m.limitadas)}</p>` : ''}`],
    ['resumen', r.seccoes.resumo, `<p>${esc(veredicto)}</p><ul class="cifras">${cifra(m.confirmados, r.cifras.confirmados)}${cifra(m.validar, r.cifras.validar)}${cifra(m.naoTestados, r.cifras.naoTestados)}</ul><p>${esc(r.porque)}</p>${m.confirmados.length ? `<h3>${esc(r.prioritarios)}</h3>${ligacoes(m.confirmados.slice(0, 5))}` : ''}`],
    m.problemas.length && ['problemas', r.seccoes.problemas, grupo(r.grupoConfirmados, m.confirmados) + grupo(r.porValidar, m.validar)],
    ['criterios', r.seccoes.criterios, `${comCriterios(r.porEstado.falhas, m.comFalhas)}${comCriterios(r.porEstado.validar, m.porValidar)}${m.semProblemas.length ? `<p>${esc(r.naoConforme)}</p>` : ''}${m.semProblemas.map((g) => `<h3>${esc(g.titulo)} (${g.criterios.length})</h3>${g.motivo ? `<p class="falta">${esc(g.motivo)}</p>` : ''}${colunas(g.criterios)}`).join('')}${m.naoTestados.length ? `<h3>${esc(r.titulos.naoTestados)} (${m.naoTestados.length})</h3><p>${esc(r.naoAvaliados)}</p>${colunas(m.naoTestados)}` : ''}`],
    ['validacion', r.seccoes.humana, `<h3>${esc(r.testesFeitos)}</h3><p>${esc(r.explicaTestes)}</p>${m.provas.map(prova).join('')}${m.humanos.length ? `<h3>${esc(r.oQueRever)}</h3><p>${esc(r.humanaIntro(m.humanos.length))}</p><details data-imprimir><summary>${esc(r.verLista(m.humanos.length))}</summary><ul>${m.humanos.map((h) => `<li><strong>${esc(h.nome)}</strong> (${esc(h.estado)}): ${esc(h.como)}</li>`).join('')}</ul></details>` : ''}`],
    ['conclusion', r.seccoes.conclusao, `<p>${esc(veredicto)}</p>${lista([m.validar.length && C.validar(m.validar.length, provaveis), m.humanos.length && C.humana(m.humanos.length), datos.resumen.incompleta && C.incompleta, C.ambito(nPag)].filter(Boolean).map(esc))}`]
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
  .oculto { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  details { margin: .75rem 0 0; } summary { cursor: pointer; padding: .25rem 0; font-weight: 600; } summary:focus-visible { outline: 3px solid var(--foco); outline-offset: 2px; } details li { margin: .4rem 0; } code { font: .9em ui-monospace, Menlo, Consolas, monospace; background: var(--suave); }
  .criterios { columns: 18rem 2; column-gap: 2rem; } .criterios li { break-inside: avoid; }
  @media (max-width: 40em) { dl > div { grid-template-columns: 1fr; } }
  @media print { .salto, nav, .problema details { display: none; } header, main, footer { max-width: none; padding: 0; } body { font-size: 10.5pt; } a { color: inherit; } h2, h3, h4 { break-after: avoid; } .problema { break-inside: avoid; } }
  `;

  return `<!DOCTYPE html>
<html lang="${t.idioma}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(t.titulo)} · ${esc(proyecto)}</title><style>${css}</style></head>
<body>
<a class="salto" href="#contenido">${esc(r.saltar)}</a>
<header><p class="sec">${esc(proyecto)}</p><h1>${esc(t.titulo)}</h1>
<p class="aviso" role="note">${esc(t.aviso)}</p>${bloqueIncompleta}${bloqueFalhadas}</header>
<nav aria-labelledby="indice"><h2 id="indice">${esc(t.secciones.indice)}</h2><ol>${seccoes.map(([id, tit]) => `<li><a href="#${id}">${esc(tit)}</a></li>`).join('')}</ol></nav>
<main id="contenido" tabindex="-1">
${seccoes.map(([id, tit, corpo], i) => `<section aria-labelledby="${id}"><h2 id="${id}">${i + 1}. ${esc(tit)}</h2>${corpo}</section>`).join('\n')}
</main>
<footer><p class="sec">${esc(r.detalhe)}</p></footer>
</body></html>`;
}

module.exports = { generar, nombreRegla, linhasIncompleta, faltanTexto };
