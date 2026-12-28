'use strict';
const { buscar: buscarEvidencia } = require('../evidencias');
// Informe HTML autónomo y accesible (formato principal). El PDF se imprime a partir de este HTML.
const TEXTOS = require('./textos');
const { POR_ID } = require('../mapeo');
const { PW } = require('../motores/navegador');
const { motivo: motivoFalha } = require('../carregar');
const GUIA = require('../../config/guia.json');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAX_OCURRENCIAS = 10;

function nombreRegla(r, idioma) {
  if (r.regla.startsWith('playwright:')) { const k = r.regla.slice(11); return PW[k] ? PW[k].nombre[idioma] : k; }
  return r.nombre || r.regla;
}
function enlaceCriterio(id, idioma) {
  const c = POR_ID[id];
  return `<a href="https://www.w3.org/WAI/WCAG22/Understanding/${c.slug}" hreflang="en">${esc(id)} ${esc(c.nombre[idioma])}</a>`;
}

// Texto do que faltou em cada página e em cada critério (HTML e Excel)
const avisosDe = (a, t) => (a ? [a.qualweb ? `${t.incompleta.qw}: ${a.qualweb}` : '', a.navegador ? `${t.incompleta.nav}: ${a.navegador}` : '', ...a.avisos.map((x) => `${t.incompleta.av}: ${x}`), ...(a.limites || []).map((x) => `${t.incompleta.lim}: ${x}`)].filter(Boolean) : []);
const faltanTexto = (c, paginas, t) => { const l = (is) => is.map((i) => paginas[i].nombre).join(', '); return c.faltan && !['con-errores', 'por-validar'].includes(c.estado) ? t.incompleta.faltan(l(c.faltan.qualweb), l(c.faltan.navegador), l(c.faltan.parcial || []), l(c.faltan.paginas || [])) : ''; };

// Linhas do aviso de auditoria incompleta: [rótulo, texto]
const linhasIncompleta = (datos, paginas, t) => { const np = datos.resumen.incompleta.paginas || []; return [...(np.length ? [[t.incompleta.np, np.map((i) => paginas[i].nombre).join(', ')]] : []), ...(datos.avisosPagina || []).map((a) => [paginas[a.pagina].nombre, avisosDe(a, t).join('; ')])]; };

function generar({ datos, paginas, idioma, proyecto, fecha, versiones, config, evidencias: ev = {} }) {
  const t = TEXTOS[idioma];
  const { problemas, criterios, registro, resumen } = datos;
  const nomPag = (i) => (i == null ? t.varias : paginas[i].nombre);
  const porEstado = (e) => problemas.filter((p) => p.estado === e);

  const patrones = datos.patrones || [];
  // Captura de ecrã guardada como evidência (pasta evidencias/ junto ao relatório)
  const captura = (pi, grupo, xpath) => {
    const f = buscarEvidencia(ev, pi, grupo, xpath);
    return f ? `<p class="captura"><a href="${esc(f)}"><img src="${esc(f)}" alt="${esc(t.captura(nomPag(pi)))}"></a></p>` : '';
  };
  const fichaPatron = (g) => {
    const c0 = POR_ID[g.criterios[0]];
    const reglas = g.reglas.map((r) => `<li><span class="h">${esc(r.herramienta)}</span> · <code>${esc(r.regla.replace(/^\w+:/, ''))}</code> ${esc(nombreRegla(r, idioma))}${r.version ? ` <span class="sec">(${esc(r.version)})</span>` : ''}${r.act ? ` <span class="sec">· ACT ${esc(r.act)}</span>` : ''}</li>`).join('');
    const pags = g.paginas.map((pi, k) => `${esc(nomPag(pi))} <span class="sec">(${esc(g.problemas[k])})</span>`).join(' · ');
    const ocs = g.ocurrencias.slice(0, MAX_OCURRENCIAS).map((o) => `<tr>
        <td>${o.xpath || o.selector ? `<code>${esc(o.xpath || o.selector)}</code>` : esc(t.sinElementos)}<p class="sec">${esc(t.apareceEn(o.paginas.length))}</p></td>
        <td>${o.html ? `<code class="html">${esc(o.html.slice(0, 400))}</code>` : '—'}${o.medida ? `<p class="medida">${esc(t.medidaTexto(o.medida))}</p>` : ''}${captura(o.paginas[0], g.grupo, o.xpath)}</td>
        <td><ul class="fuentes">${o.fuentes.map((f) => `<li><span class="h">${esc(f.herramienta)}</span> <code>${esc(f.regla.replace(/^\w+:/, ''))}</code>${f.codigo ? ` (${esc(f.codigo)})` : ''}: ${esc((f.mensaje || '').slice(0, 300))}</li>`).join('')}</ul></td>
      </tr>`).join('');
    const mas = g.ocurrencias.length > MAX_OCURRENCIAS ? `<p class="sec">${esc(t.masOcurrencias(g.ocurrencias.length - MAX_OCURRENCIAS))}</p>` : '';
    return `<article class="problema estado-${g.estado}" id="g-${esc(g.id)}" aria-labelledby="t-${esc(g.id)}">
      <h4 id="t-${esc(g.id)}">${esc(g.id)} · ${esc(nombreRegla(g.reglas[0], idioma))}</h4>
      <dl class="ficha">
        <div><dt>${t.col.criterio}</dt><dd>${g.criterios.map((c) => enlaceCriterio(c, idioma)).join('<br>')}</dd></div>
        <div><dt>${t.col.nivel}</dt><dd>${esc(g.nivel)}</dd></div>
        <div><dt>${t.col.estado}</dt><dd><span class="sello sello-${g.estado}">${esc(t.estadosProblema[g.estado])}</span></dd></div>
        <div><dt>${t.col.severidad}</dt><dd>${esc(t.severidad[g.severidad])}</dd></div>
        <div class="ancho"><dt>${t.paginas} (${g.paginas.length})</dt><dd>${pags}</dd></div>
        <div class="ancho"><dt>${t.col.decision}</dt><dd>${g.motivos.map((m) => esc(t.motivos[m] || m)).join(' ')}${g.sugerencias.map((x) => ` <strong>${esc(t.sugerencias[x])}</strong>`).join('')}${g.justificaciones && g.justificaciones.length ? ` ${esc(g.justificaciones[0][idioma])}` : ''}</dd></div>
        <div class="ancho"><dt>${t.col.impacto}</dt><dd>${esc(c0.impacto[idioma])}</dd></div>
        <div class="ancho"><dt>${t.col.recomendacion}</dt><dd>${esc(c0.recomendacion[idioma])}</dd></div>
        <div class="ancho"><dt>${t.col.reglas}</dt><dd><ul class="reglas">${reglas}</ul></dd></div>
      </dl>
      <table class="ocurrencias"><caption>${esc(g.id)} · ${t.col.ocurrencias} (${esc(t.distintas)}): ${g.ocurrencias.length}</caption>
        <thead><tr><th scope="col">${t.col.componente}</th><th scope="col">${t.col.evidencia}</th><th scope="col">${t.col.fuentes}</th></tr></thead>
        <tbody>${ocs}</tbody></table>${mas}
    </article>`;
  };

  const seccionProblemas = (estado, idSec, titulo) => {
    const gs = patrones.filter((g) => g.estado === estado);
    const nProb = porEstado(estado).length;
    if (!gs.length) return `<section aria-labelledby="${idSec}"><h2 id="${idSec}">${esc(titulo)} (0)</h2><p>${esc(t.ninguno)}</p></section>`;
    const porCrit = new Map(); for (const g of gs) { const k = g.criterios[0]; porCrit.set(k, [...(porCrit.get(k) || []), g]); }
    return `<section aria-labelledby="${idSec}"><h2 id="${idSec}">${esc(titulo)} (${gs.length})</h2>
      <p>${esc(t.explicaPatrones(gs.length, nProb))}</p>
      ${[...porCrit].map(([c, l]) => `<h3>${enlaceCriterio(c, idioma)} <span class="sec">(${l.length})</span></h3>${l.map(fichaPatron).join('')}`).join('')}</section>`;
  };

  const bp = registro.filter((r) => r.decision.estado === 'buena-practica');
  const bpGrupo = new Map(); for (const r of bp) { const g = bpGrupo.get(r.regla) || { regla: r.regla, nombre: r.nombreRegla, herramienta: r.herramienta, motivo: r.decision.motivo, n: 0, paginas: new Set() }; g.n++; g.paginas.add(r.pagina); bpGrupo.set(r.regla, g); }

  const filasCriterios = criterios.map((c) => `<tr class="crit-${c.estado}">
      <th scope="row">${enlaceCriterio(c.id, idioma)}</th><td>${c.nivel}</td><td>${esc(t.cobertura[c.cobertura])}</td>
      <td><span class="sello sello-c-${c.estado}">${esc(t.estadosCriterio[c.estado])}</span>${faltanTexto(c, paginas, t) ? `<p class="sec falta">${esc(faltanTexto(c, paginas, t))}</p>` : ''}</td>
      <td>${c.confirmados}</td><td>${c.aValidar}</td><td>${c.descartados}</td><td>${c.reglasEjecutadas.length}</td></tr>`).join('');

  // Páginas que não foi possível analisar e avisos por página
  const falhadas = paginas.filter((p) => p.falha);
  const bloqueFalhadas = falhadas.length ? `<section class="aviso" aria-labelledby="nao-analisadas"><h2 id="nao-analisadas" style="border:0;margin:0;break-before:auto">${esc(t.leitor.np)} (${falhadas.length})</h2><p>${esc(t.leitor.npx)}</p><ul>${falhadas.map((p) => `<li><strong>${esc(p.nombre)}</strong>: ${esc(motivoFalha(p.falha, idioma))}</li>`).join('')}</ul></section>` : '';
  const avisosPagina = datos.avisosPagina || [], inc = resumen.incompleta;
  const bloqueIncompleta = inc ? `<section class="aviso" id="incompleta" aria-labelledby="t-incompleta"><h2 id="t-incompleta" style="border:0;margin:0;break-before:auto">${esc(t.incompleta.t)}</h2><p>${esc(t.incompleta.x)}</p><ul>${linhasIncompleta(datos, paginas, t).map(([k, v]) => `<li><strong>${esc(k)}</strong>: ${esc(v)}</li>`).join('')}</ul></section>` : '';
  const notaPagina = (p, i) => (p.falha ? `${t.leitor.np}: ${motivoFalha(p.falha, idioma)}` : [p.redirecionada ? `${t.leitor.red} ${p.redirecionada}` : '', ...avisosDe(avisosPagina.find((a) => a.pagina === i), t)].filter(Boolean).join('. ') || '—');

  // Leitor de ecrã virtual
  const lecturas = datos.lecturas || [];
  const nomeIndicio = { 'sem-nome': t.leitor.sn, 'nome-generico': t.leitor.ng };
  const seccionLeitor = `<section aria-labelledby="leitor"><h2 id="leitor">${esc(t.leitor.l)}</h2>
    <p>${esc(lecturas.length ? t.leitor.ex : t.leitor.nl)}</p>${lecturas.map((l) => `<h3>${esc(nomPag(l.pagina))}</h3>
    ${l.cortado ? `<p class="aviso">${esc(t.leitor.cor)}</p>` : ''}
    <h4>${esc(t.leitor.ind)} (${l.indicios.length})</h4>
    ${l.indicios.length ? `<table><caption>${esc(t.leitor.ind)} · ${esc(nomPag(l.pagina))}</caption><thead><tr><th scope="col">${esc(t.leitor.an)}</th><th scope="col">${esc(t.leitor.tp)}</th><th scope="col">${esc(t.col.componente)}</th></tr></thead><tbody>${l.indicios.map((i) => `<tr><td lang="en">${esc(i.frase)}</td><td>${esc(nomeIndicio[i.indicio])}</td><td><code>${esc(i.xpath)}</code><code class="html">${esc(i.html)}</code></td></tr>`).join('')}</tbody></table>` : `<p>${esc(t.leitor.no)}</p>`}
    <h4>${esc(t.leitor.tit)} (${l.titulos.length})</h4>${l.titulos.length ? `<ol>${l.titulos.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : `<p>${esc(t.ninguno)}</p>`}
    <h4>${esc(t.leitor.zo)} (${l.zonas.length})</h4>${l.zonas.length ? `<ol>${l.zonas.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : `<p>${esc(t.ninguno)}</p>`}
    <details><summary>${esc(t.leitor.tr)} (${l.frases.length})<span class="oculto"> · ${esc(nomPag(l.pagina))}</span></summary><ol class="lectura">${l.frases.map((f) => `<li>${esc(f.frase)}${f.indicio ? ` <strong>(${esc(nomeIndicio[f.indicio])})</strong>` : ''}</li>`).join('')}</ol></details>`).join('')}</section>`;

  const x = t.extra; const AVISO = { ordem: x.ordem, invisivel: x.invisivel, retirado: x.retirado, 'sem-nome': x.semnome };
  const seccionTeclado = `<section aria-labelledby="teclado"><h2 id="teclado">${esc(x.tec)}</h2><p>${esc(x.tecx)}</p>${(datos.teclados || []).map((k) => `<h3>${esc(nomPag(k.pagina))}</h3>${k.cambio ? `<p class="aviso">${esc(x.cambio)}</p>` : ''}${k.pasos.length ? `<details><summary>${esc(x.tec)} (${k.pasos.length})${k.pasos.some((f) => f.aviso) ? ` · ${esc(x.avi)}: ${k.pasos.filter((f) => f.aviso).length}` : ''}<span class="oculto"> · ${esc(nomPag(k.pagina))}</span></summary><table><caption>${esc(x.tec)} · ${esc(nomPag(k.pagina))}</caption><thead><tr><th scope="col">N</th><th scope="col">${esc(x.papel)}</th><th scope="col">${esc(x.nom)}</th><th scope="col">${esc(x.avi)}</th></tr></thead><tbody>${k.pasos.map((f, i) => `<tr><td>${i + 1}</td><td><code>${esc(f.papel)}</code></td><td>${esc(f.nombre || '—')}</td><td>${f.aviso ? `<strong>${esc(AVISO[f.aviso])}</strong>` : '—'}</td></tr>`).join('')}</tbody></table></details>` : `<p>${esc(x.nada)}</p>`}`).join('')}</section>`;
  const seccionEscala = `<section aria-labelledby="escala"><h2 id="escala">${esc(x.esc)}</h2><p>${esc(x.escx)}</p>${(datos.escalas || []).map((e) => `<h3>${esc(nomPag(e.pagina))}</h3><table><caption>${esc(x.esc)} · ${esc(nomPag(e.pagina))}</caption><thead><tr><th scope="col">${esc(x.vis)}</th><th scope="col">${esc(x.cort)}</th><th scope="col">${esc(x.desb)}</th><th scope="col">${esc(x.alt)}</th></tr></thead><tbody>${e.vistas.map((v) => { const f = (paginas[e.pagina].escala || []).find((c) => c.id === v.id); return `<tr><th scope="row">${esc(x.vistas[v.id])}</th><td>${v.id === 'base' ? '—' : v.cortados}</td><td>${v.id === 'base' ? '—' : v.desborda ? `${v.desborda} px` : '0'}</td><td>${f ? `<a href="${esc(f.archivo)}"><img class="vista" loading="lazy" src="${esc(f.archivo)}" alt="${esc(`${x.alt}: ${x.vistas[v.id]}, ${nomPag(e.pagina)}`)}"></a>` : '—'}</td></tr>`; }).join('')}</tbody></table>`).join('')}</section>`;
  const listaNvda = (titulo, l, pag) => `<details><summary>${esc(titulo)} (${l.length})<span class="oculto"> · ${esc(pag)}</span></summary><ol class="lectura">${l.map((f) => `<li>${esc(f.frase === undefined ? f : f.frase)}${f.indicio ? ` <strong>(${esc(nomeIndicio[f.indicio])})</strong>` : ''}</li>`).join('')}</ol></details>`;
  const nv = datos.nvda;
  const seccionNvda = `<section aria-labelledby="nvda"><h2 id="nvda">${esc(x.nv)}</h2><p>${esc(nv ? x.nvx : x.nvn)}</p>${nv && nv.erro ? `<p class="aviso">${esc(x.nve)}: ${esc(nv.erro)}</p>` : ''}${nv ? nv.paginas.map((p) => { const ind = [...p.lectura, ...p.tabulacion].filter((f) => f.indicio); const n = nomPag(p.pagina); return `<h3>${esc(n)}</h3>${p.erro ? `<p class="aviso">${esc(x.nve)}: ${esc(p.erro)}</p>` : `${p.cortado ? `<p class="aviso">${esc(t.leitor.cor)}</p>` : ''}<h4>${esc(t.leitor.tp)} (${ind.length})</h4>${ind.length ? `<ul>${[...new Set(ind.map((f) => `${f.frase}: ${nomeIndicio[f.indicio]}`))].map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : `<p>${esc(t.leitor.no)}</p>`}${listaNvda(x.nvl, p.lectura, n)}${listaNvda(x.nvt, p.tabulacion, n)}${listaNvda(x.nvh, p.titulos, n)}`}`; }).join('') : ''}</section>`;
  const seccionGuia = `<section aria-labelledby="guia"><h2 id="guia">${esc(x.guia)}</h2><p>${esc(x.guiax)}</p><table><caption>${esc(x.guia)}</caption><thead><tr><th scope="col">${t.col.criterio}</th><th scope="col">${t.col.estado}</th><th scope="col">${esc(x.como)}</th></tr></thead><tbody>${criterios.map((c) => `<tr><th scope="row">${enlaceCriterio(c.id, idioma)} (${c.nivel})</th><td>${esc(t.estadosCriterio[c.estado])}</td><td>${esc(GUIA[c.id][idioma])}</td></tr>`).join('')}</tbody></table></section>`;

  const css = `
  :root { --texto:#1a1a1a; --sec:#4d4d4d; --borde:#8a8a8a; --fondo:#fff; --suave:#f3f3f1; --foco:#0b57d0;
          --conf:#a1221b; --conf-f:#fbe9e7; --val:#7a4a00; --val-f:#fff3dc; --desc:#3d4b5c; --desc-f:#e9eef4; --ok:#1d5e3a; --ok-f:#e6f2ea; }
  * { box-sizing: border-box; }
  body { font: 1rem/1.55 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--texto); background: var(--fondo); margin: 0; overflow-wrap: anywhere; }
  .salto { position: absolute; left: -999px; } .salto:focus { left: 1rem; top: 1rem; background: #fff; padding: .5rem 1rem; z-index: 9; }
  header, main, footer { max-width: 72rem; margin: 0 auto; padding: 1rem 1.5rem; }
  h1 { font-size: 1.9rem; line-height: 1.2; margin: 1rem 0 .5rem; } h2 { font-size: 1.45rem; margin: 2.5rem 0 1rem; border-bottom: 2px solid var(--texto); padding-bottom: .25rem; }
  h3 { font-size: 1.15rem; margin: 2rem 0 .75rem; } h4 { font-size: 1.05rem; margin: 0 0 .5rem; }
  a { color: #0b4f9e; } a:focus-visible, summary:focus-visible { outline: 3px solid var(--foco); outline-offset: 2px; }
  .aviso { border-left: 6px solid var(--val); background: var(--val-f); padding: .75rem 1rem; }
  .sec { color: var(--sec); font-weight: normal; }
  table { border-collapse: collapse; width: 100%; margin: .5rem 0 1rem; font-size: .95rem; }
  caption { text-align: left; font-weight: 600; padding: .25rem 0; }
  th, td { border: 1px solid var(--borde); padding: .4rem .55rem; vertical-align: top; text-align: left; }
  thead th { background: var(--suave); }
  code { font-family: ui-monospace, Consolas, monospace; font-size: .85em; overflow-wrap: anywhere; }
  code.html { display: block; background: var(--suave); padding: .35rem .5rem; white-space: pre-wrap; }
  .sello { display: inline-block; padding: .05rem .5rem; border: 1px solid; border-radius: .25rem; font-weight: 600; font-size: .9em; }
  .sello-confirmado, .sello-c-con-errores { color: var(--conf); background: var(--conf-f); }
  .sello-validar, .sello-c-por-validar, .sello-c-revision-pendiente { color: var(--val); background: var(--val-f); }
  .sello-descartado, .sello-c-no-testado, .sello-c-sin-contenido { color: var(--desc); background: var(--desc-f); }
  .sello-c-sin-errores-auto { color: var(--ok); background: var(--ok-f); }
  .problema { border: 1px solid var(--borde); border-left-width: 6px; padding: 1rem; margin: 0 0 1.25rem; break-inside: avoid-page; }
  .estado-confirmado { border-left-color: var(--conf); } .estado-validar { border-left-color: var(--val); } .estado-descartado { border-left-color: var(--desc); }
  .ficha { display: grid; grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr)); gap: .5rem 1.25rem; margin: 0 0 .75rem; }
  .ficha .ancho { grid-column: 1 / -1; } .ficha dt { font-weight: 600; font-size: .9rem; color: var(--sec); } .ficha dd { margin: 0; }
  .reglas, .fuentes { margin: 0; padding-left: 1.1rem; } .h { font-weight: 600; }
  .falta { margin: .35rem 0 0; font-size: .9rem; }
  .medida { margin: .35rem 0 0; font-size: .9rem; }
  .cifras { display: flex; flex-wrap: wrap; gap: 1rem; padding: 0; list-style: none; }
  .cifras li { border: 1px solid var(--borde); padding: .6rem 1rem; min-width: 11rem; } .cifras strong { display: block; font-size: 1.6rem; }
  .tabla { overflow-x: auto; margin: .5rem 0 1rem; } .tabla table { margin: 0; min-width: 36rem; } .tabla:focus-visible { outline: 3px solid var(--foco); }
  .captura { margin: .5rem 0 0; } .captura img { display: block; max-width: 100%; max-height: 14rem; height: auto; border: 1px solid #767676; }
  nav ol { columns: 2; } summary { cursor: pointer; padding: .4rem 0; font-weight: 600; } .lectura li { margin: .15rem 0; }
  .vista { display: block; width: 100%; max-width: 22rem; height: auto; border: 1px solid #767676; }
  .oculto { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  @media (max-width: 40em) { nav ol { columns: 1; } .ficha { grid-template-columns: 1fr; } table { font-size: .85rem; } }
  @media print { .salto, nav { display: none; } body { font-size: 10.5pt; } a { color: inherit; } h2 { break-before: page; } .problema { break-inside: avoid; } }
  `;

  return envolverTablas(idioma === 'es' ? 'Tabla' : 'Tabela', `<!DOCTYPE html>
<html lang="${t.idioma}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(t.titulo)} · ${esc(proyecto)}</title><style>${css}</style></head>
<body>
<a class="salto" href="#contenido">${idioma === 'es' ? 'Saltar al contenido' : 'Saltar para o conteúdo'}</a>
<header><p class="sec">${esc(proyecto)}</p><h1>${esc(t.titulo)}</h1>
<p>${esc(t.fecha)}: ${esc(fecha)} · ${esc(t.paginas)}: ${paginas.length - falhadas.length}${falhadas.length ? ` / ${paginas.length}` : ''}</p>
<p class="aviso" role="note">${esc(t.aviso)}</p>${bloqueIncompleta}${bloqueFalhadas}</header>
<nav aria-label="${esc(t.secciones.indice)}"><div style="max-width:72rem;margin:0 auto;padding:0 1.5rem"><h2 style="border:0;margin-top:1rem">${esc(t.secciones.indice)}</h2><ol>
<li><a href="#resumen">${esc(t.resumen)}</a></li><li><a href="#criterios">${esc(t.secciones.criterios)}</a></li>
<li><a href="#confirmados">${esc(t.secciones.confirmados)}</a></li><li><a href="#validar">${esc(t.secciones.validar)}</a></li>
<li><a href="#teclado">${esc(x.tec)}</a></li><li><a href="#escala">${esc(x.esc)}</a></li>
<li><a href="#nvda">${esc(x.nv)}</a></li><li><a href="#leitor">${esc(t.leitor.l)}</a></li>
<li><a href="#descartados">${esc(t.secciones.descartados)}</a></li><li><a href="#bp">${esc(t.secciones.bp)}</a></li>
<li><a href="#paginas">${esc(t.secciones.paginasLista)}</a></li><li><a href="#guia">${esc(x.guia)}</a></li><li><a href="#metodo">${esc(t.secciones.metodo)}</a></li></ol></div></nav>
<main id="contenido" tabindex="-1">
<section aria-labelledby="resumen"><h2 id="resumen">${esc(t.resumen)}</h2>
<ul class="cifras">
<li><strong>${resumen.patrones ? resumen.patrones.confirmado : resumen.problemas.confirmado}</strong>${esc(t.secciones.confirmados)}</li>
<li><strong>${resumen.patrones ? resumen.patrones.validar : resumen.problemas.validar}</strong>${esc(t.secciones.validar)}</li>
<li><strong>${resumen.patrones ? resumen.patrones.descartado : resumen.problemas.descartado}</strong>${esc(t.secciones.descartados)}</li>
<li><strong>${resumen.criterios['con-errores']}</strong>${esc(t.estadosCriterio['con-errores'])}</li>
<li><strong>${resumen.criterios['no-testado']}</strong>${esc(t.estadosCriterio['no-testado'])}</li></ul>
<table><caption>${esc(t.resumen)} · ${esc(t.secciones.criterios)}</caption><thead><tr><th scope="col">${esc(t.col.estado)}</th><th scope="col">N</th><th scope="col">${esc(t.col.justificacion)}</th></tr></thead><tbody>
${Object.entries(resumen.criterios).map(([e, n]) => `<tr><th scope="row">${esc(t.estadosCriterio[e])}</th><td>${n}</td><td>${esc(t.explicacionEstados[e])}</td></tr>`).join('')}
</tbody></table></section>
<section aria-labelledby="criterios"><h2 id="criterios">${esc(t.secciones.criterios)}</h2>
<table><caption>${esc(t.secciones.criterios)}</caption><thead><tr><th scope="col">${t.col.criterio}</th><th scope="col">${t.col.nivel}</th><th scope="col">${t.col.cobertura}</th><th scope="col">${t.col.estado}</th><th scope="col">${t.col.confirmados}</th><th scope="col">${t.col.aValidar}</th><th scope="col">${t.col.descartados}</th><th scope="col">${t.col.reglas}</th></tr></thead>
<tbody>${filasCriterios}</tbody></table></section>
${seccionProblemas('confirmado', 'confirmados', t.secciones.confirmados)}
${seccionProblemas('validar', 'validar', t.secciones.validar)}
${seccionTeclado}
${seccionEscala}
${seccionNvda}
${seccionLeitor}
${seccionProblemas('descartado', 'descartados', t.secciones.descartados)}
<section aria-labelledby="bp"><h2 id="bp">${esc(t.secciones.bp)} (${bp.length})</h2>
<table><caption>${esc(t.secciones.bp)}</caption><thead><tr><th scope="col">${t.col.herramienta}</th><th scope="col">${t.col.regla}</th><th scope="col">${t.col.decision}</th><th scope="col">${t.col.ocurrencias}</th><th scope="col">${t.paginas}</th></tr></thead><tbody>
${[...bpGrupo.values()].map((g) => `<tr><td>${esc(g.herramienta)}</td><th scope="row"><code>${esc(g.regla.replace(/^\w+:/, ''))}</code> ${esc(g.nombre)}</th><td>${esc(t.motivos[g.motivo])}</td><td>${g.n}</td><td>${g.paginas.size}</td></tr>`).join('')}
</tbody></table></section>
<section aria-labelledby="paginas"><h2 id="paginas">${esc(t.secciones.paginasLista)}</h2>
<table><caption>${esc(t.secciones.paginasLista)}</caption><thead><tr><th scope="col">#</th><th scope="col">${t.col.pagina}</th><th scope="col">URL</th><th scope="col">${esc(t.leitor.av)}</th></tr></thead><tbody>
${paginas.map((p, i) => `<tr><td>${i + 1}</td><th scope="row">${esc(p.nombre)}</th><td><code>${esc(p.mostrar || p.url || 'HTML')}</code></td><td>${esc(notaPagina(p, i))}</td></tr>`).join('')}
</tbody></table></section>
${seccionGuia}
<section aria-labelledby="metodo"><h2 id="metodo">${esc(t.secciones.metodo)}</h2>
<ul>${t.metodo.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
<table><caption>${esc(t.excel.versiones)}</caption><tbody>
<tr><th scope="row">QualWeb</th><td>${esc(versiones.qualweb)} · driver ${esc(versiones.driver)}</td></tr>
<tr><th scope="row">axe-core</th><td>${esc(versiones.axe)}</td></tr>
<tr><th scope="row">Playwright</th><td>${esc(versiones.playwright)}</td></tr>
<tr><th scope="row">${esc(t.leitor.l)}</th><td>${esc(versiones.leitor || '—')}</td></tr>
<tr><th scope="row">NVDA</th><td>${esc((nv && nv.version) || '—')}</td></tr>
<tr><th scope="row">auditoria-wcag</th><td>${esc(versiones.herramienta)}</td></tr>
<tr><th scope="row">${esc(t.col.reglas)}</th><td>${esc(config)}</td></tr>
</tbody></table></section>
</main>
<footer><p class="sec">${esc(t.aviso)}</p></footer>
</body></html>`);
}

// Cada tabla en una región desplazable con teclado: a 320 px la página no se desplaza en horizontal (1.4.10)
function envolverTablas(palabra, h) {
  return h.replace(/<table([^>]*)>(<caption>([\s\S]*?)<\/caption>)?/g, (m, a, cap, txt) => `<div class="tabla" role="region" tabindex="0" aria-label="${palabra}: ${(txt || '').replace(/<[^>]+>/g, '').replace(/"/g, '')}"><table${a}>${cap || ''}`).replace(/<\/table>/g, '</table></div>');
}

module.exports = { generar, nombreRegla, linhasIncompleta, faltanTexto };
