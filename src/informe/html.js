'use strict';
// Relatório HTML autónomo e acessível: A resumo, B problemas confirmados, C por confirmar, D conclusão e três anexos.
// O conteúdo vem de modelo.js, partilhado com o Excel. As fichas são para quem não programa; o detalhe técnico, com todos os elementos, fica no Anexo 2.
// O PDF imprime-se a partir deste HTML.
const TEXTOS = require('./textos');
const { reais } = require('../motores/nvda');
const { modelo, faltanTexto } = require('./modelo');
const { PW } = require('../motores/navegador');
const { traduzir: traduzirLimite } = require('./limites');
const { motivo: motivoFalha } = require('../carregar');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Nome original da regra (Excel)
function nombreRegla(r, idioma) {
  if (r.regla.startsWith('playwright:')) { const k = r.regla.slice(11); return PW[k] ? PW[k].nombre[idioma] : k; }
  return r.nombre || r.regla;
}

const emPalavras = (x, t) => traduzirLimite(x, t.idioma === 'es' ? 'es' : 'pt').replace(/\.$/, '');
// Texto do que faltou em cada página (HTML e Excel)
const avisosDe = (a, t) => (a ? [a.qualweb ? `${t.incompleta.qw}: ${emPalavras(a.qualweb, t)}` : '', a.navegador ? `${t.incompleta.nav}: ${emPalavras(a.navegador, t)}` : '', ...a.avisos.map((x) => `${t.incompleta.av}: ${emPalavras(x, t)}`), ...(a.limites || []).map((x) => `${t.incompleta.lim}: ${emPalavras(x, t)}`)].filter(Boolean) : []);

// Linhas do aviso de auditoria incompleta: [rótulo, texto]
const linhasIncompleta = (datos, paginas, t) => { const np = datos.resumen.incompleta.paginas || []; return [...(np.length ? [[t.incompleta.np, np.map((i) => paginas[i].nombre).join(', ')]] : []), ...(datos.avisosPagina || []).map((a) => [paginas[a.pagina].nombre, avisosDe(a, t).join('; ')])]; };

function generar({ datos, paginas, idioma, proyecto, fecha, versiones, evidencias = {} }) {
  const t = TEXTOS[idioma], m = modelo({ datos, paginas, idioma, evidencias }), { r } = m;
  const lista = (l, tag = 'ul', classe = '') => `<${tag}${classe ? ` class="${classe}"` : ''}>${l.map((x) => `<li>${x}</li>`).join('')}</${tag}>`, sello = (classe, texto) => `<strong class="sello sello-${classe}">${esc(texto)}</strong>`;
  const campo = (k, v) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`, cod = (x) => `<code>${esc(x)}</code>`, loc = (x) => `<code class="local">${esc(x)}</code>`, linha = (x) => (x.lingua ? `${esc(r.original)} <span lang="${x.lingua}">${esc(x.texto)}</span>` : esc(x.texto)), una = (l) => (l.length > 1 ? lista(l) : l[0] || '');
  const ir = (p) => `<a href="#t-${esc(p.ids[0])}">${esc(p.codigo)}</a>`, codigos = (l) => (l.length ? l.map((id) => `<a href="#t-${esc(id)}">${esc(id)}</a>`).join(', ') : esc(r.nenhum));
  const espaco = (rotulo, largo) => `<span class="campo-papel${largo ? ' largo' : ''}">${esc(rotulo)}: <span class="traco" aria-hidden="true"></span></span>`;
  const decidir = (opcoes) => `<div class="decidir"><p><strong>${esc(r.decisao)}:</strong> ${opcoes.map((o) => `<span class="opcao"><span aria-hidden="true">☐ </span>${esc(o)}</span>`).join(' ')}</p><p>${espaco(r.auditor)} ${espaco(r.data)} ${espaco(r.nota, true)}</p></div>`;
  const grupoOnde = (g) => `${esc(g.paginas)}${g.zona ? `, ${esc(g.zona)}` : ''}${g.exemplos.length ? `: ${esc(r.elementos(g.n))}, ${g.exemplos.map(esc).join(', ')}${g.mais ? `, ${esc(r.mais(g.mais))}` : ''}` : ''}`;
  const ondeHtml = (p) => `${lista([...p.onde.grupos.map(grupoOnde), ...(p.onde.mais ? [esc(r.mais(p.onde.mais))] : [])])}${p.nCasos > 1 ? `<p>${esc(r.casos(p.nElementos, p.nCasos))}. ${esc(p.comuns)}</p>` : ''}`;
  const capturaHtml = (p) => (p.captura.archivo ? `<figure class="captura"><a href="${esc(p.captura.archivo)}"><img src="${esc(p.captura.archivo)}" alt="${esc(p.captura.texto)}"></a><figcaption>${esc(p.captura.texto)}. ${esc(p.captura.explica)} <span class="ficheiro">${esc(r.ficheiro)}: ${esc(p.captura.archivo)}</span></figcaption></figure>` : `<p class="sec">${esc(p.captura.explica)}</p>`);
  const relacao = (p) => (p.relacionados.length ? campo(r.relacionado, [...new Set(p.relacionados.map((q) => q.motivo))].map((k) => `${esc(k.charAt(0).toUpperCase() + k.slice(1))}: ${p.relacionados.filter((q) => q.motivo === k).map((q) => `<a href="#t-${esc(q.id)}">${esc(q.codigo)} · ${esc(q.nome)}</a>`).join('; ')}`).join('<br>')) : '');
  // Por confirmar: à vista, o que se viu, onde e como se decide; os passos, a evidência e a decisão abrem-se em «Ver a ficha completa»
  const breve = (h) => (p) => `<article class="problema estado-${p.classe}" aria-labelledby="t-${esc(p.ids[0])}">
<${h} id="t-${esc(p.ids[0])}">${esc(p.ids[0])}${p.ids.slice(1).map((id) => `, <span id="t-${esc(id)}">${esc(id)}</span>`).join('')} · ${esc(p.nome)}</${h}>
<dl>${campo(r.estado, sello(p.classe, p.estado))}
${campo(r.viu, esc(p.acontece))}
${campo(r.onde, `${esc(m.emPaginas(p.paginas))}, ${esc(r.elementos(p.nElementos))}`)}
${campo(r.confirme, esc(p.confirme))}
${campo(r.criterio, p.criterios.map(esc).join('<br>'))}</dl>
<details class="so-anexos" data-imprimir><summary>${esc(r.fichaCompleta)}<span class="oculto">: ${esc(p.codigo)}</span></summary><dl>${campo(r.afetaria, esc(p.quem.join(' ')))}
${campo(r.ondeExato, ondeHtml(p))}
${p.evidencia.length ? campo(r.evidencia, una(p.evidencia.map(linha))) : ''}
${campo(r.testado, una(p.testado.map(esc)))}
${p.porque.length ? campo(r.porque, esc(p.porque.join(' '))) : ''}
${campo(r.verificar, lista(p.passos.map(esc), 'ol'))}
${campo(r.afaste, esc(p.afaste))}
${campo(r.fazerSe, esc(p.corrigir))}
${campo(r.programar, esc(p.programar))}
${campo(r.severidade, esc(t.severidad[p.severidade]))}
${relacao(p)}</dl>${capturaHtml(p)}<p><a href="#d-${esc(p.ids[0])}">${esc(r.verDetalhe(p.nElementos, p.codigo))}</a></p>${decidir(r.opcoes)}</details></article>`;
  const ficha = (h) => (p) => `<article class="problema estado-${p.classe}" aria-labelledby="t-${esc(p.ids[0])}">
<${h} id="t-${esc(p.ids[0])}">${esc(p.ids[0])}${p.ids.slice(1).map((id) => `, <span id="t-${esc(id)}">${esc(id)}</span>`).join('')} · ${esc(p.nome)}</${h}>
<dl>${campo(r.estado, `${sello(p.classe, p.estado)} ${esc(r.semRevisao)}`)}
${campo(r.acontece, esc(p.acontece))}
${campo(r.afeta, esc(p.quem.join(' ')))}
${campo(r.onde, ondeHtml(p))}
${p.evidencia.length ? campo(r.evidencia, una(p.evidencia.map(linha))) : ''}
${campo(r.testado, una(p.testado.map(esc)))}
${campo(r.fazer, esc(p.corrigir))}
${campo(r.criterio, p.criterios.map(esc).join('<br>'))}
${campo(r.severidade, esc(t.severidad[p.severidade]))}
${relacao(p)}</dl>${capturaHtml(p)}
<details data-imprimir><summary>${esc(r.programar)}<span class="oculto">: ${esc(p.codigo)}</span></summary><p>${esc(p.programar)}</p><p><a href="#d-${esc(p.ids[0])}">${esc(r.verDetalhe(p.nElementos, p.codigo))}</a></p></details></article>`;

  // Anexo 2: todos os elementos de cada problema
  const mensagem = (x) => `${cod(x.regra)}: <span lang="${x.lingua}">${esc(x.texto)}</span>`;
  const ocorrencia = (p) => (o) => `${p.ids.length > 1 ? `${esc(o.g)} · ` : ''}<strong>${esc(o.elemento)}</strong>. ${esc(o.paginas)}${o.zona ? `, ${esc(o.zona)}` : ''}.${o.indica ? ` ${esc(r.indica)}: ${esc(o.indica)}.` : ''}${o.local ? `<br>${esc(r.local)}: ${loc(o.local)}` : ''}${o.outras.map((x) => `${x.local ? `<br>${esc(r.localEm(x.pagina))}: ${loc(x.local)}` : ''}${x.codigo ? `<br>${esc(r.codigoEm(x.pagina))}: ${cod(x.codigo)}` : ''}`).join('')}${o.codigo ? `<br>${esc(r.codigo)}: ${cod(o.codigo)}${o.cortado ? ` ${esc(r.cortado)}` : ''}` : ''}${o.regras.length !== p.tecnico.regras.length ? `<br>${esc(r.regras)}: ${o.regras.map(cod).join(', ')}` : ''}${o.medida ? `<br>${esc(r.medicao)}: ${esc(o.medida)}` : ''}${o.mensagens.map((x) => `<br>${esc(r.mensagem)}, ${mensagem(x)}`).join('')}`;
  const detalhe = (p) => `<details class="tecnico" data-imprimir><summary>${esc(p.codigo)} · ${esc(p.nome)} (${esc(r.elementos(p.nElementos))}${p.nRegistos > p.nElementos ? `, ${esc(r.registos(p.nRegistos))}` : ''})</summary><div id="d-${esc(p.ids[0])}"><dl>${campo(r.estado, esc(p.estado))}${campo(r.regras, p.tecnico.regras.map(cod).join(', '))}${p.tecnico.motivos.length ? campo(r.porqueEstado, esc(p.tecnico.motivos.join(' '))) : ''}${p.tecnico.mensagens.length ? campo(r.mensagemTodos, una(p.tecnico.mensagens.map(mensagem))) : ''}</dl>${p.confirmado && p.captura.archivo ? `<p>${esc(r.ficheiro)}: ${esc(p.captura.archivo)}</p>` : ''}${p.confirmado ? decidir(r.opcoesConfirmado) : ''}${lista(p.tecnico.ocorrencias.map(ocorrencia(p)), 'ol')}</div></details>`;

  const achado = (a) => `${sello(a.classe, a.estado)} ${a.id ? `<a href="#t-${esc(a.id)}">${esc(a.id)} · ${esc(a.texto)}</a>` : a.anuncio ? `${esc(a.fonte)}: «<span lang="en">${esc(a.anuncio)}</span>», ${esc(a.texto)}` : esc(a.texto)}`;
  const prova = (p) => `<h3>${esc(p.nome)}</h3><p>${esc(r.resultado)}: ${sello(p.estado, p.resultado)}</p>${p.achados.length ? lista([...p.achados.map(achado), ...(p.mais ? [esc(p.mais)] : [])], 'ul', 'achados') : ''}${p.falhas.map((n) => `<p class="falta">${esc(n)}</p>`).join('')}${p.notas.map((n) => `<p>${esc(n)}</p>`).join('')}${p.vistas.length ? lista(p.vistas.map((v) => `${esc(v.texto)} ${v.ligacoes.map((l) => `<a href="${esc(l.archivo)}">${esc(l.texto)}</a> <span class="ficheiro">(${esc(l.archivo)})</span>${l.nota ? ` (${esc(l.nota)})` : ''}`).join(', ')}.`)) : ''}`;

  const nPag = m.analisadas.length, c = m.contagem, cifra = (n, texto) => `<li><strong>${n}</strong> ${esc(texto)}</li>`;
  const v = versiones || {}, ferramentas = [v.qualweb && `QualWeb ${v.qualweb}`, v.axe && `axe-core ${v.axe}`, v.playwright && `Playwright ${v.playwright}`, ...reais(datos).filter((l) => !l.dados.erro).map((l) => `${l.nome}${l.dados.version ? ` ${l.dados.version}` : ''}`)].filter(Boolean).join(', ');
  const listaPaginas = lista(m.analisadas.map((i) => { const p = paginas[i], u = p.mostrar || p.url; return `${esc(p.nombre)}${u && u !== p.nombre ? `: ${esc(u)}` : ''}${p.redirecionada ? `. ${esc(t.leitor.red)} ${esc(p.redirecionada)}` : ''}`; }));
  const tabelaPaginas = `<table><caption class="oculto">${esc(r.porPagina)}</caption><thead><tr><th scope="col">${esc(r.pagina)}</th><th scope="col">${esc(r.estados.confirmado)}</th><th scope="col">${esc(r.estados.validar)}</th>${m.alarmes.length ? `<th scope="col">${esc(r.estados.alarme)}</th>` : ''}</tr></thead><tbody>${m.porPagina.map((p) => `<tr><th scope="row">${esc(p.nome)}</th><td>${codigos(p.confirmados)}</td><td>${codigos(p.validar)}</td>${m.alarmes.length ? `<td>${codigos(p.alarmes)}</td>` : ''}</tr>`).join('')}</tbody></table><p class="so-papel" hidden data-rotulo="${esc(r.paginasFichas)}" data-fichas="${m.problemas.map((p) => esc(p.ids.join(' '))).join('|')}"></p>`;
  const grupo = (titulo, l, intro) => `<h3>${esc(titulo)} (${l.length})</h3>${l.length ? `${intro ? `<p>${esc(intro)}</p>` : ''}${l.map(breve('h4')).join('\n')}` : `<p>${esc(r.semGrupo)}</p>`}`;
  const critRever = (x) => `<strong>${esc(x.nome)} (${esc(x.nivel)})</strong>. ${esc(x.estado)}.${x.nota ? ` ${esc(x.nota)}` : ''}<br>${esc(x.como)}${x.codigos.length ? ` ${esc(r.situacoes(''))}${x.codigos.map((g) => `<a href="#t-${esc(g.id)}">${esc(g.codigo)}</a>`).join(', ')}.` : ''}<br><span class="linha-decisao">${r.opcoesCriterio.map((o) => `<span class="opcao"><span aria-hidden="true">☐ </span>${esc(o)}</span>`).join(' ')} ${espaco(r.nota, true)}</span>`;
  // Os nomes à vista; o que verificar em cada um e o espaço para decidir, numa área expansível
  const nomes = (l, resto, titulo) => `${lista(l.map((x) => `${esc(x.nome)} (${esc(x.nivel)})${x.chave === 'no-testado' ? `. ${esc(x.estado)}` : ''}`), 'ul', 'nomes so-principal')}<details class="so-anexos" data-imprimir><summary>${esc(r.comoVerificar)}<span class="oculto">: ${esc(titulo)}</span></summary>${resto}</details>`;
  const concl = m.conclusao, notas = m.notas.map((x, i) => `<p class="falta">${esc(r.notaN(i + 1, x))}</p>`).join('');

  // [id, letra ou «Anexo n», título, corpo]
  const seccoes = [
    ['resumen', 'A.', r.seccoes.resumo, `<dl>${campo(t.proyecto, esc(proyecto))}${campo(t.fecha, esc(fecha))}${campo(`${t.paginas} (${nPag})`, listaPaginas)}${campo(r.situacao, esc(m.situacao))}</dl><ul class="cifras">${cifra(c.confirmados, r.cifras.confirmados(c.confirmados))}${cifra(c.validar, r.cifras.validar(c.validar, c.fortes))}${c.alarmes ? cifra(c.alarmes, r.cifras.alarmes(c.alarmes)) : ''}${cifra(c.rever, r.cifras.rever(c.rever))}</ul><p>${esc(m.veredicto)}</p>${m.confirmados.length ? `<h3>${esc(r.prioridades)}</h3>${lista(m.confirmados.map((p) => `${ir(p)} · ${esc(p.nome)}. ${esc(r.severidadeE(t.severidad[p.severidade]))}. ${esc(m.emPaginas(p.paginas))}, ${esc(r.elementos(p.nElementos))}`), 'ol')}` : ''}${m.problemas.length ? `<h3>${esc(r.porPagina)}</h3><p>${esc(r.explicaTabela)}</p>${tabelaPaginas}` : ''}<h3>${esc(r.limites)}</h3>${m.limites.length ? `<p>${esc(r.limitesX)}</p>${lista(m.limites.map((l) => `${esc(l.onde)}: ${esc(l.texto)}`))}` : `<p>${esc(datos.resumen.incompleta ? r.parcial : r.semLimites)}</p>`}<h3>${esc(r.comoLer)}</h3>${lista(r.legenda.map(([a, b]) => `<strong>${esc(a)}</strong>: ${esc(b)}`))}<details data-imprimir><summary>${esc(r.como)}</summary><dl>${campo(r.norma, esc(r.normaValor))}${ferramentas ? campo(r.ferramentas, esc(ferramentas)) : ''}</dl>${v.regeneracion ? `<p>${esc(r.regenerado(v.regeneracion.fecha, v.regeneracion.herramienta, v.herramienta))}</p>` : ''}</details>`],
    ['confirmados', 'B.', r.seccoes.confirmados, m.confirmados.length ? `<p>${esc(r.introConfirmados)}</p>${m.confirmados.map(ficha('h3')).join('\n')}` : `<p>${esc(r.semConfirmados)}</p>`],
    ['confirmar', 'C.', r.seccoes.confirmar, `<p>${esc(r.introConfirmar)}</p>${grupo(r.grupos.forte, m.fortes)}${grupo(r.grupos.validar, m.restantes)}${grupo(r.grupos.alarme, m.alarmes, r.introAlarme)}<h3 id="c4">${esc(r.grupos.criterios)} (${m.rever.length})</h3>${m.rever.length ? `<p>${esc(r.introCriterios(m.rever.length, m.somaRever))}</p>${notas}${m.porTarefa.map((g) => `<h4>${esc(g.titulo)} (${g.criterios.length})</h4>${nomes(g.criterios, lista(g.criterios.map(critRever), 'ul', 'rever'), g.titulo)}`).join('')}` : ''}${m.parciais.length ? `<h4>${esc(r.parciais)}</h4><p>${esc(r.faltaConfirmados)}</p>${nomes(m.parciais, lista(m.parciais.map((x) => `<strong>${esc(x.nome)} (${esc(x.nivel)})</strong>. ${esc(x.como)} ${esc(r.situacoes(''))}${x.codigos.map((g) => `<a href="#t-${esc(g.id)}">${esc(g.codigo)}</a>`).join(', ')}.`)), r.parciais)}` : ''}`],
    ['conclusion', 'D.', r.seccoes.conclusao, `<h3>${esc(r.podeDizer)}</h3>${lista(concl.podeDizer.map(esc))}<h3>${esc(r.naoPode)}</h3>${lista(concl.naoPode.map(esc))}${concl.passos.length ? `<h3>${esc(r.passos)}</h3>${lista(concl.passos.map(esc), 'ol')}` : ''}`],
    ['criterios', `${r.anexo(1)}.`, r.seccoes.criterios, `<p>${esc(r.somaCriterios)} ${esc(m.porEstado.map((g) => g.criterios.length).join(' + '))} = ${m.criterios.length}.</p>${notas}${m.porEstado.map((g) => `<h3>${esc(g.titulo)} (${g.criterios.length})</h3>${['revision-pendiente', 'sin-contenido', 'sin-errores-auto'].includes(g.chave) ? `<p>${esc(r.naoConforme)}</p>` : g.chave === 'no-testado' ? `<p>${esc(r.naoAvaliados)}</p>` : ''}${lista(g.criterios.map((x) => `${esc(x.nome)} (${esc(x.nivel)})${x.codigos.length ? `: ${x.codigos.map((q) => `<a href="#t-${esc(q.id)}">${esc(q.codigo)}</a>`).join(', ')}` : ''}${x.nota ? `. ${esc(x.nota)}` : ''}`), 'ul', 'criterios')}`).join('')}`],
    ['detalle', `${r.anexo(2)}.`, r.seccoes.detalhe, `<p>${esc(r.introDetalhe)}</p>${m.problemas.map(detalhe).join('\n') || `<p>${esc(r.nenhum)}</p>`}<p>${esc(r.foraRelatorio)}</p>`],
    ['pruebas', `${r.anexo(3)}.`, r.seccoes.testes, `<p>${esc(r.explicaTestes)}</p>${m.provas.map(prova).join('')}`]
  ];

  // No PDF: A, B e D só no relatório principal; os anexos só no ficheiro dos anexos; C nos dois, resumida num e completa no outro
  const CLASSE = { resumen: 'so-principal', confirmados: 'so-principal', conclusion: 'so-principal', criterios: 'so-anexos', detalle: 'so-anexos', pruebas: 'so-anexos' };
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
  .indice { list-style: none; padding: 0; } nav h2, nav ul { margin: .25rem 0; } nav h2 { border: 0; font-size: 1.1rem; }
  .cifras { display: flex; flex-wrap: wrap; gap: 1rem; padding: 0; list-style: none; margin: 1rem 0; }
  .cifras li { border: 1px solid var(--borde); padding: .6rem 1rem; flex: 1 1 11rem; } .cifras strong { display: block; font-size: 1.8rem; line-height: 1.2; }
  .problema { border: 1px solid var(--borde); border-left: 6px solid var(--val); padding: .9rem 1rem; margin: 0 0 1.25rem; } .problema h3 { margin-top: 0; } .estado-confirmado { border-left-color: var(--conf); } .estado-forte { border-left-style: double; } .estado-alarme { border-left-color: var(--neutro); }
  dl { margin: 0; } dl > div { display: grid; grid-template-columns: 11rem 1fr; gap: .25rem 1rem; padding: .3rem 0; } dt { font-weight: 600; } dd { margin: 0; }
  dd > ul, dd > ol { margin-top: 0; } dd p { margin: .25rem 0; }
  .captura { margin: .75rem 0 0; } .captura img { display: block; max-width: 100%; max-height: 16rem; height: auto; border: 1px solid #767676; } figcaption { font-size: .92em; margin-top: .3rem; } .ficheiro { color: var(--sec); }
  .decidir { border-top: 1px solid var(--borde); margin-top: .9rem; padding-top: .6rem; } .decidir p { margin: .35rem 0; } .opcao { white-space: nowrap; margin-right: .9rem; } .campo-papel { display: inline-flex; align-items: flex-end; gap: .35rem; margin-right: .75rem; } .traco { display: inline-block; width: 7rem; border-bottom: 1px solid var(--texto); height: 1.2em; } .largo .traco { width: 14rem; max-width: 40vw; }
  .rever { list-style: none; padding: 0; } .rever > li { border-bottom: 1px solid var(--borde); padding: .5rem 0; } .linha-decisao { display: inline-block; margin-top: .25rem; }
  .tecnico { border-top: 1px solid var(--borde); padding-top: .4rem; } .tecnico li { margin: .55rem 0; }
  table { border-collapse: collapse; width: 100%; margin: .5rem 0 1rem; font-size: .95em; } caption { text-align: left; font-weight: 600; padding: .25rem 0; } /* tabelas da validação manual */
  th, td { border: 1px solid var(--borde); padding: .4rem .55rem; vertical-align: top; text-align: left; } thead th { background: var(--suave); }
  .sello { display: inline-block; padding: .05rem .5rem; border: 1px solid; border-radius: .25rem; color: var(--neutro); background: var(--neutro-f); }
  .sello-confirmado, .sello-confirmados { color: var(--conf); background: var(--conf-f); } .sello-validar, .sello-forte, .sello-indicios, .sello-incompleto { color: var(--val); background: var(--val-f); } .sello-limpo { color: var(--ok); background: var(--ok-f); }
  .falta { border-left: 3px solid var(--val); padding-left: .6rem; }
  .oculto { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  details { margin: .75rem 0 0; } summary { cursor: pointer; padding: .25rem 0; font-weight: 600; } summary:focus-visible { outline: 3px solid var(--foco); outline-offset: 2px; } details li { margin: .4rem 0; } code { font: .9em ui-monospace, Menlo, Consolas, monospace; background: var(--suave); }
  .criterios, .nomes { columns: 18rem 2; column-gap: 2rem; } .criterios li, .nomes li { break-inside: avoid; } .nomes { margin-bottom: .5rem; }
  .titulo-anexos { display: none; }
  @media (max-width: 40em) { dl > div { grid-template-columns: 1fr; } }
  /* Impresso, o relatório principal sai sem as fichas completas nem os anexos. Com a classe «pdf-anexos» sai o resto */
  @media print { body:not(.pdf-anexos) .so-anexos, body.pdf-anexos .so-principal, body:not(.pdf-anexos) .pag-anexos, body.pdf-anexos .pag-principal, body:not(.pdf-anexos) .ficheiro, body.pdf-anexos article summary { display: none; } body:not(.pdf-anexos) .problema:not(.estado-confirmado) { break-inside: avoid; } body.pdf-anexos .titulo-anexos { display: inline; } code.local { display: inline-block; } .salto { display: none; } header, nav, main, footer { max-width: none; padding: 0; } body { font-size: 10pt; line-height: 1.4; } a { color: inherit; text-decoration: none; } h2 { break-before: page; } h2, h3, h4, summary { break-after: avoid; } header h2, nav h2, section#incompleta h2, #resumen, #conclusion { break-before: auto; } li, dl > div, figure, tr, .decidir { break-inside: avoid; } .tecnico li, .tecnico { break-inside: auto; font-size: 8.5pt; } summary { list-style: none; } summary::-webkit-details-marker { display: none; } .captura img { max-height: 5.5cm; } .problema { padding: .5rem .8rem; margin-bottom: .8rem; } .problema dl > div { padding: .15rem 0; } dl > div { grid-template-columns: 9rem 1fr; } }
  `;

  return `<!DOCTYPE html>
<html lang="${t.idioma}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(t.titulo)} · ${esc(proyecto)}</title><style>${css}</style></head>
<body>
<a class="salto" href="#contenido">${esc(r.saltar)}</a>
<header><p class="sec">${esc(proyecto)}</p><h1>${esc(t.titulo)}<span class="titulo-anexos"> · ${esc(r.anexos)}</span></h1>
<p class="aviso" role="note">${esc(t.aviso)}</p>${bloqueIncompleta}${bloqueFalhadas}</header>
<nav aria-labelledby="indice"><h2 id="indice">${esc(t.secciones.indice)}</h2><ul class="indice">${seccoes.map(([id, letra, tit]) => `<li><a href="#${id}">${esc(letra)} ${esc(tit)}</a></li>`).join('')}</ul></nav>
<main id="contenido" tabindex="-1">
${seccoes.map(([id, letra, tit, corpo]) => `<section aria-labelledby="${id}"${CLASSE[id] ? ` class="${CLASSE[id]}"` : ''}><h2 id="${id}">${esc(letra)} ${esc(tit)}</h2>${corpo}</section>`).join('\n')}
</main>
<footer><p class="sec">${esc(r.conclusao.ambito(nPag))}</p></footer>
</body></html>`;
}

module.exports = { generar, nombreRegla, linhasIncompleta, faltanTexto };
