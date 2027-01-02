'use strict';
// Relatório do auditor: um só ficheiro HTML para rever, decidir e criar o relatório final para o cliente.
// Vistas: resumo · problemas · critérios WCAG · fechar revisão. Sem JavaScript, tudo se lê seguido.
// O conteúdo vem de modelo.js, como o relatório automático e o Excel. As decisões usam site/validacao-nucleo.js: no mesmo site, partilham-se com a página dos testes manuais.
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const TEXTOS = require('./textos');
const { reais } = require('../motores/nvda');
const TA = require('./textos-auditor');
const { modelo } = require('./modelo');
const { POR_ID } = require('../mapeo');
const { QUEM_POR_ID } = require('./fichas');
const { dadosValidacao } = require('./validacao');
const { semDuvida, CONTRA } = require('./afirmativas');
const { linhasIncompleta } = require('./html');
const { motivo: motivoFalha } = require('../carregar');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ler = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const lista = (l, tag = 'ul', cls = '') => (l.length ? `<${tag}${cls ? ` class="${cls}"` : ''}>${l.map((x) => `<li>${x}</li>`).join('')}</${tag}>` : '');
// Em ecrãs estreitos a tabela passa a um bloco por linha (auditor.css): os papéis explícitos mantêm-na uma tabela para o leitor de ecrã
const papeis = (h) => h.replace(/<table/g, '<table role="table"').replace(/<(thead|tbody)/g, '<$1 role="rowgroup"').replace(/<tr/g, '<tr role="row"').replace(/<td/g, '<td role="cell"').replace(/<th([^>]*scope="col")/g, '<th role="columnheader"$1').replace(/<th([^>]*scope="row(?:group)?")/g, '<th role="rowheader"$1');
const una = (l) => (l.length > 1 ? lista(l) : l[0] ? `<p>${l[0]}</p>` : '');
const cod = (x) => `<code>${esc(x)}</code>`, loc = (x) => `<code class="local">${esc(x)}</code>`;
const EST = { 'con-errores': 'conf', 'por-validar': 'sit', 'revision-pendiente': 'sem', 'sin-contenido': 'nada', 'no-testado': 'nt', 'sin-errores-auto': 'auto' };
const MEDIA = ['1.2.1', '1.2.2', '1.2.3', '1.2.4', '1.2.5', '1.4.2'];

// Data da auditoria (AAAA-MM-DD HH:MM) no formato da língua
const dataTexto = (f) => { const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}))?(?: (\(UTC[+-]\d{2}:\d{2}\)))?/.exec(f || ''); return m ? `${m[3]}/${m[2]}/${m[1]}${m[4] ? `, ${m[4]}` : ''}${m[5] ? ` ${m[5]}` : ''}` : f || ''; };

function generar({ datos, paginas, idioma, proyecto, fecha, versiones, evidencias = {}, saida, migracao }) {
  const t = TEXTOS[idioma], a = TA[idioma], es = idioma === 'es', m = modelo({ datos, paginas, idioma, evidencias }), { r } = m;
  // No relatório automático a lista completa é o Anexo 2; aqui está na própria ficha e, no relatório final, no anexo C
  const refs = (s, no, o) => String(s).replace(/\bno Anexo 2/g, no).replace(/\ben el Anexo 2/g, no).replace(/\b(?:o|el) Anexo 2/g, o);
  const EM = `${es ? 'en' : 'em'} «${a.todosEl}»`, NO_C = es ? 'en el anexo C' : 'no anexo C';
  const aqui = (s) => refs(s, EM, `«${a.todosEl}»`), final = (s) => refs(s, NO_C, es ? 'el anexo C' : 'o anexo C');
  const sel = (classe, texto) => `<span class="sel ${classe}">${esc(texto)}</span>`;
  const url = (i) => { const p = paginas[i] || {}, u = p.mostrar || p.url; return /^https?:/i.test(u || '') ? u : ''; };
  const nome = (i) => (i == null ? a.entrePaginas : m.nomPag(i));
  const liga = (i, texto) => (url(i) ? `<a href="${esc(url(i))}" target="_blank" rel="noopener">${esc(texto)}<span class="oculto"> ${esc(a.novoSep)}</span></a>` : esc(texto));

  // As capturas vão dentro do ficheiro: o relatório pode mudar de pasta ou seguir por correio sem perder imagens
  const dentro = new Map();
  const imagem = (f) => { if (!dentro.has(f)) { let d = f; try { d = `data:image/jpeg;base64,${fs.readFileSync(path.join(saida, f)).toString('base64')}`; } catch (e) { /* fica a ligação */ } dentro.set(f, d); } return dentro.get(f); };
  const figura = (p) => (p.captura.archivo ? `<figure><img src="${esc(imagem(p.captura.archivo))}" alt="${esc(p.captura.texto)}"><figcaption>${esc(p.captura.explica)}</figcaption></figure>` : '');

  const linha = (x) => (x.lingua ? `${esc(r.original)} <span lang="${x.lingua}">${esc(x.texto)}</span>` : esc(x.texto));
  // Observações que só mudam nos números dizem-se uma vez; todas estão, elemento a elemento, em «Todos os elementos»
  const juntas = (l) => { const g = new Map(); for (const x of l) { const k = `${x.lingua || ''}|${x.texto.replace(/\d+(?:[.,]\d+)?/g, '#')}`; if (!g.has(k)) g.set(k, []); g.get(k).push(x); } return [...g.values()].flatMap((v) => (v.length < 3 ? v : [v[0], { texto: a.iguais(v.length - 1) }])); };
  const grupoOnde = (g) => `${esc(g.paginas)}${g.zona ? `, ${esc(g.zona)}` : ''}${g.exemplos.length ? `: ${esc(r.elementos(g.n))}, ${g.exemplos.map(esc).join(', ')}${g.mais ? `, ${esc(r.mais(g.mais))}` : ''}` : ''}`;
  const onde = (p) => `${lista([...p.onde.grupos.map(grupoOnde), ...(p.onde.mais ? [esc(r.mais(p.onde.mais))] : [])])}${p.nCasos > p.nElementos ? `<p>${esc(r.casos(p.nElementos, p.nCasos))}. ${esc(p.comuns)}</p>` : ''}`;
  const critNome = new Map(m.criterios.map((c) => [c.id, `${c.nome} (${c.nivel})`]));

  // Elementos por página, primeiro os que estão em mais páginas. Tirar um elemento só conta quando a decisão é «É erro»
  const porPagina = (p) => { const g = new Map(); for (const o of p.tecnico.ocorrencias) { if (!g.has(o.paginas)) g.set(o.paginas, { titulo: o.paginas, n: o.pags.length, l: [] }); g.get(o.paginas).l.push(o); } return [...g.values()].sort((x, y) => y.n - x.n); };
  const mensagem = (x) => `${cod(x.regra)}: <span lang="${x.lingua}">${esc(x.texto)}</span>`;
  const marca = (o) => crypto.createHash('sha256').update(o.marca).digest('hex').slice(0, 12); // só dados da página: a mesma marca em qualquer geração e nas duas línguas
  const marcar = (l) => { const vistas = new Map(); for (const o of l) { const k = marca(o), i = `${o.g}|${k}`, n = vistas.get(i) || 0; vistas.set(i, n + 1); o.k = n ? crypto.createHash('sha256').update(`${k}|${n}`).digest('hex').slice(0, 12) : k; } }; // duas ocorrências iguais no mesmo código distinguem-se pela ordem
  const evidDe = (o) => o.evid.map((x) => final(semDuvida(x))).filter(Boolean).join(' ');
  const ocorrencia = (p) => (o) => `<li data-n="${o.n}" data-k="${o.k}" data-ev="${esc(evidDe(o))}"${o.evid.some((x) => CONTRA.test(x)) ? ' data-contraria' : ''} data-g="${esc(o.g)}" data-pags="${o.pags.map((x) => (x == null ? '' : x)).join(' ')}"><label class="inc js" hidden><input type="checkbox" checked data-inc aria-label="${esc(`${a.incluir}: ${o.elemento}${o.n ? `, ${o.n}` : ''}`)}"></label><div><strong>${p.ids.length > 1 ? `${esc(o.g)} · ` : ''}${esc(o.elemento)}</strong>${o.zona ? `, ${esc(o.zona)}` : ''}${o.indica ? `. ${esc(r.indica)}: ${esc(o.indica)}` : ''}<div class="cod">${o.local ? `${esc(r.local)}: ${loc(o.local)}` : ''}${o.outras.map((x) => `${x.local ? `<br>${esc(r.localEm(x.pagina))}: ${loc(x.local)}` : ''}${x.codigo ? `<br>${esc(r.codigoEm(x.pagina))}: ${cod(x.codigo)}` : ''}`).join('')}${o.codigo ? `<br>${esc(r.codigo)}: ${cod(o.inteiro)}${/^<[^>]*$|<[^>]*$/.test(o.inteiro) ? ` ${esc(a.d.codCortado)}` : ''}` : ''}${o.regras.length !== p.tecnico.regras.length ? `<br>${esc(r.regras)}: ${o.regras.map(cod).join(', ')}` : ''}${o.medida ? `<br>${esc(r.medicao)}: ${esc(o.medida)}` : ''}${o.mensagens.map((x) => `<br>${esc(r.mensagem)}, ${mensagem(x)}`).join('')}</div></div></li>`;
  const elementos = (p) => { marcar(p.tecnico.ocorrencias); return `<details class="todos"><summary>${esc(a.todosElN(p.tecnico.ocorrencias.length))}</summary><p class="js" hidden><button type="button" data-a="cod" aria-pressed="false">${esc(a.mostrarCod)}</button></p>${tecnico(p)}${porPagina(p).map((g) => `<div class="gp"><h5>${esc(g.titulo)} (${g.l.length})</h5><ul class="occ">${g.l.map(ocorrencia(p)).join('')}</ul></div>`).join('')}</details>`; };
  const def = (k, v) => (v ? `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>` : '');
  const relacao = (p) => [...new Set(p.relacionados.map((q) => q.motivo))].map((k) => `${esc(k.charAt(0).toUpperCase() + k.slice(1))}: ${p.relacionados.filter((q) => q.motivo === k).map((q) => `<a href="#${esc(q.id)}">${esc(q.codigo)} · ${esc(q.nome)}</a>`).join('; ')}`).join('<br>');
  // O que não ajuda a decidir fica junto do código, num só sítio, e também no Excel
  const tecnico = (p) => `<dl class="cod">${p.confirmado ? '' : def(a.testado, una(p.testado.map(esc)))}${def(a.porque, esc(p.porque.join(' ')))}${def(r.regras, p.tecnico.regras.map(cod).join(', '))}${def(r.porqueEstado, esc(p.tecnico.motivos.join(' ')))}${p.tecnico.mensagens.length ? def(r.mensagemTodos, una(p.tecnico.mensagens.map(mensagem))) : ''}${p.captura.archivo ? def(a.ficheiro, esc(p.captura.archivo)) : ''}</dl>`;
  // O que o relatório final diz deste problema: afirmações, sem perguntas nem instruções para quem audita. O anexo dos elementos sai da própria ficha
  const evidFinal = (p) => juntas(p.evidencia.filter((x) => !x.lingua).map((x) => final(semDuvida(x.texto))).filter(Boolean).map((texto) => ({ texto }))).map((x) => x.texto.replace(EM, NO_C)).join('\n');
  const paraFinal = (p) => `<template><div data-f="quem">${esc(p.quem.join(' '))}</div><div data-f="onde">${final(onde(p))}</div><div data-f="fig">${p.captura.archivo ? `<figure><img src="${esc(imagem(p.captura.archivo))}" alt="${esc(p.captura.texto)}"></figure>` : ''}</div><div data-f="fix">${esc(p.corrigir)}</div><div data-f="dev">${p.programar === p.corrigir ? '' : esc(p.programar)}</div></template>`;
  const alarmes = (p) => p.e.gs.filter((g) => (g.sugerencias || []).includes('probable-falso-positivo')).map((g) => g.id), contraria = (p) => p.evidencia.some((x) => CONTRA.test(x.texto) && !/^G\d+:/.test(x.texto));
  const ops = (nomeGrupo, l) => `<div class="ops">${l.map(([v, x]) => `<label><input type="radio" name="${esc(nomeGrupo)}" value="${v}"> ${esc(x)}</label>`).join('')}</div>`;

  const ficha = (p) => { const id = p.ids[0], conf = p.confirmado; return `<article class="ficha" id="${esc(id)}" aria-labelledby="h-${esc(id)}"><div class="ler">
<p class="meta">${sel(p.classe, p.estado)}<span>${esc(r.severidade)}: ${esc(t.severidad[p.severidade].toLowerCase())}</span><span>${p.idsCriterios.map((c) => `<a href="#c-${c}">${esc(critNome.get(c))}</a>`).join('; ')}</span></p>
<h3 id="h-${esc(id)}">${esc(p.codigo)} · ${esc(p.nome)}</h3>
<p class="lead">${esc(p.acontece)}</p><p class="sec">${esc(conf ? a.afeta : a.afetaria)}: ${esc(p.quem.join(' ').replace(/^./, (x) => x.toLowerCase()))}</p>
<div class="alerta js" data-mudou hidden></div>
<h4>${esc(a.onde)}</h4>${aqui(onde(p))}${p.paginas.some((i) => i != null && url(i)) ? `<p class="abrir"><span>${esc(a.abrir)}:</span> ${p.paginas.filter((i) => i != null && url(i)).map((i) => liga(i, m.nomPag(i))).join(' · ')}</p>` : ''}
<div class="par"><div><h4>${esc(a.evidencia)}</h4>${una(juntas(p.evidencia).map((x) => (x.lingua ? linha(x) : esc(aqui(x.texto))))) || `<p>${esc(p.acontece)}</p>`}${conf && p.testado.length ? `<h4>${esc(a.testado)}</h4>${una(p.testado.map(esc))}` : ''}</div><div>${figura(p) || `<p class="sec">${esc(p.captura.explica || '')}</p>`}</div></div>
<h4>${esc(a.verificar)}</h4>${lista(p.rever.passos.map((x) => esc(aqui(x))), 'ol')}
<div class="regra"><p><strong>${esc(a.eErro)}</strong> ${esc(p.rever.confirme)}</p><p><strong>${esc(a.naoErro)}</strong> ${esc(p.rever.afaste)}</p></div></div>
<div class="dec js" hidden><fieldset><legend>${esc(a.aSua)}</legend>${ops(`p-${id}`, [['erro', a.rp.erro], ['nao', a.rp.nao], ['nv', a.rp.nv]])}</fieldset>
<div data-se="erro" hidden>${p.idsCriterios.length > 1 ? `<fieldset class="crits"><legend>${esc(a.critsFalham)}</legend>${p.idsCriterios.map((c) => `<label><input type="checkbox" data-crit="${c}" checked> ${esc(critNome.get(c))}</label>`).join('')}</fieldset>` : ''}<p data-inc-conta role="status"></p><p class="alerta" data-contra role="status"></p><p class="sec" data-ev-mudou hidden>${esc(a.evidMudou)}</p><p class="alerta" data-ev-velha hidden>${esc(a.evidVelha)} <button type="button" data-a="evid">${esc(a.evidCerta)}</button></p>${p.tecnico.ocorrencias.length > 1 ? `<p class="sec">${esc(a.escolher)}</p>` : ''}</div>
<label for="n-${esc(id)}" data-rot-nota>${esc(a.notaOp)}</label><textarea id="n-${esc(id)}" data-c="nota" maxlength="5000"></textarea>
<details data-se="erro" class="cliente" hidden><summary>${esc(a.paraCliente)}</summary><p class="sec">${esc(a.duasLinguas)}</p><label for="tt-${esc(id)}">${esc(a.tituloFinal)}</label><input type="text" id="tt-${esc(id)}" data-c="titulo" maxlength="300" data-origem="${esc(p.final.titulo)}"><label for="tx-${esc(id)}">${esc(a.textoFinal)}</label><textarea id="tx-${esc(id)}" data-c="texto" maxlength="5000" data-origem="${esc(p.final.texto)}"></textarea><label for="ev-${esc(id)}">${esc(a.evidFinal)}</label><textarea id="ev-${esc(id)}" data-c="evid" maxlength="5000" data-origem="${esc(evidFinal(p))}"></textarea><label for="sv-${esc(id)}">${esc(a.sevFinal)}</label><select id="sv-${esc(id)}" data-c="sev"><option value="">${esc(a.sevFerr(t.severidad[p.severidade].toLowerCase()))}</option>${Object.entries(a.sev).map(([k, x]) => `<option value="${k}">${esc(x)}</option>`).join('')}</select></details>
<div class="passos"><button type="button" class="pri" data-a="pend">${esc(a.seguintePend)}</button><button type="button" data-a="ant">${esc(a.anterior)}</button><button type="button" data-a="seg">${esc(a.seguinte)}</button><button type="button" data-a="limpar">${esc(a.limpar)}</button></div></div>
<div class="resto"><h4>${esc(conf ? a.corrigir : a.corrigirSe)}</h4><p>${esc(p.corrigir)}</p><p><strong>${esc(a.programar)}:</strong> ${esc(p.programar)}</p>
${p.relacionados.length ? `<h4>${esc(a.relacionados)}</h4><p>${relacao(p)}</p>` : ''}${elementos(p)}</div>${paraFinal(p)}</article>`; };

  // ---------- visão rápida
  const CLASSES = ['confirmado', 'forte', 'validar', 'alarme'], c = m.contagem, falhadas = paginas.map((p, i) => [p, i]).filter(([p]) => p.falha);
  const tabela = m.problemas.length ? papeis(`<div class="rol" tabindex="0" role="region" aria-label="${esc(a.prioridade)}"><table id="tab"><caption class="oculto">${esc(a.prioridade)}</caption><thead><tr><th scope="col">${esc(a.problema)}</th><th scope="col">${esc(a.onde)}</th><th scope="col">${esc(a.elementos)}</th><th scope="col">${esc(a.severidade)}</th><th scope="col">${esc(a.criterio)}</th><th scope="col" class="js" hidden>${esc(a.decisao)}</th></tr></thead>${CLASSES.map((k) => [k, m.problemas.filter((p) => p.classe === k)]).filter(([, l]) => l.length).map(([k, l]) => `<tbody><tr><th colspan="6" scope="rowgroup"><strong>${esc(a.grupos[k])} (${l.length})</strong> <span class="sec">${esc(a.gruposX[k])}</span></th></tr>${l.map((p) => `<tr data-id="${esc(p.ids[0])}"><th scope="row"><a href="#${esc(p.ids[0])}">${esc(p.codigo)} · ${esc(p.nome)}</a></th><td data-r="${esc(a.onde)}">${esc(m.emPaginas(p.paginas))}</td><td class="n" data-r="${esc(a.elementos)}">${p.nElementos}</td><td class="n" data-r="${esc(a.severidade)}">${esc(t.severidad[p.severidade])}</td><td class="n" data-r="${esc(a.criterio)}">${p.idsCriterios.join('<br>')}</td><td class="n js" data-r="${esc(a.decisao)}" hidden data-dec="${esc(p.ids[0])}"></td></tr>`).join('')}</tbody>`).join('')}</table></div>`) : `<p>${esc(a.semProblemas)}</p>`;
  const select = (id, rotulo, l) => `<div><label for="${id}">${esc(rotulo)}</label><select id="${id}">${l.map(([v, x]) => `<option value="${esc(v)}">${esc(x)}</option>`).join('')}</select></div>`;
  const filtros = m.problemas.length ? `<div class="filtros js" hidden>${select('fpag', a.pagina, [['', a.todas], ...m.analisadas.map((i) => [i, m.nomPag(i)]), ...(m.problemas.some((p) => p.paginas.includes(null)) ? [['x', a.entrePaginas]] : [])])}${select('fest', a.estado, [['', a.todos], ...CLASSES.filter((k) => m.problemas.some((p) => p.classe === k)).map((k) => [k, a.grupos[k]])])}${select('fdec', a.decisao, [['', a.todos], ['pend', a.porDecidir], ['feito', a.decididos]])}<span id="conta" role="status"></span></div>` : '';
  const avisos = `${datos.resumen.incompleta ? `<div class="alerta" id="incompleta"><p><strong>${esc(t.incompleta.t)}</strong></p><p>${esc(t.incompleta.x)}</p>${lista(linhasIncompleta(datos, paginas, t).map(([k, v]) => `<strong>${esc(k)}</strong>: ${esc(v)}`))}</div>` : ''}${falhadas.length ? `<div class="alerta" id="falhadas"><p><strong>${esc(a.falhadas(falhadas.length))}</strong></p>${lista(falhadas.map(([p]) => `${esc(p.nombre)}: ${esc(motivoFalha(p.falha, idioma))}`))}</div>` : ''}`;
  const naoTestados = m.criterios.filter((x) => x.chave === 'no-testado');
  const limites = lista([...(naoTestados.length ? [esc(a.criteriosNt(naoTestados.map((x) => x.nome).join('; ')))] : []), ...m.limites.map((l) => `${esc(l.onde)}: ${esc(l.texto)}`)]);
  const listaPaginas = lista(m.analisadas.map((i) => { const p = paginas[i], u = p.mostrar || p.url; return `${liga(i, u || p.nombre)}${p.redirecionada ? `. ${esc(t.leitor.red)} ${esc(p.redirecionada)}` : ''}`; }));
  const achado = (x) => `${sel(x.classe, x.estado)} ${x.id ? `<a href="#${esc(x.id)}">${esc(x.id)} · ${esc(x.texto)}</a>` : x.anuncio ? `${esc(x.fonte)}: «<span lang="en">${esc(x.anuncio)}</span>», ${esc(x.texto)}` : esc(x.texto)}`;
  const prova = (p) => `<h4>${esc(p.nome)}</h4><p>${esc(r.resultado)}: ${esc(p.resultado)}.</p>${lista([...p.achados.map(achado), ...(p.mais ? [esc(p.mais)] : [])], 'ul', 'achados')}${[...p.falhas, ...p.notas].map((n) => `<p>${esc(n)}</p>`).join('')}${p.vistas.length ? lista(p.vistas.map((v) => `${esc(v.texto)} ${v.ligacoes.map((l) => `<a href="${esc(l.archivo)}">${esc(l.texto)}</a>${l.nota ? ` (${esc(l.nota)})` : ''}`).join(', ')}.`)) : ''}`;
  const v = versiones || {}, ferramentas = [v.qualweb && `QualWeb ${v.qualweb}`, v.axe && `axe-core ${v.axe}`, v.playwright && `Playwright ${v.playwright}`, ...reais(datos).filter((l) => !l.dados.erro).map((l) => `${l.nome}${l.dados.version ? ` ${l.dados.version}` : ''}`)].filter(Boolean).join(', ');
  const numero = (n, x, cls = '') => `<li${cls ? ` class="${cls}"` : ''}><strong>${n}</strong> ${esc(x)}</li>`, nConf = m.criterios.filter((x) => x.chave === 'con-errores').length;
  const visao = `<section id="visao"><h2>${esc(a.visao)}</h2>${avisos}<p class="veredicto">${esc(m.veredicto)}</p><p class="sec">${esc(a.naoAfirma)}</p>
<ul class="num">${numero(c.confirmados, a.numeros.confirmados(c.confirmados), 'confirmado')}${numero(c.validar, a.numeros.validar(c.validar, c.fortes), 'validar')}${c.alarmes ? numero(c.alarmes, a.numeros.alarmes(c.alarmes)) : ''}${numero(m.criterios.length, a.numeros.criterios(nConf))}</ul><div class="comecar js" hidden><a class="bt pri" id="comecar" href="#criterios"></a>${m.problemas.length ? `<p class="sec">${esc(a.comoUsar)}</p>` : ''}</div>
<h3>${esc(a.prioridade)}</h3>${filtros}${tabela}<p id="vazio" hidden>${esc(a.nenhumFiltro)}</p>
${limites ? `<h3>${esc(a.porTestar)}</h3><p>${esc(a.porTestarX)}</p><div id="limites">${limites}</div>` : ''}
<details><summary>${esc(a.paginasAn(m.analisadas.length))}</summary><div id="paginas">${listaPaginas}</div></details><details><summary>${esc(r.comoLer)}</summary>${lista(r.legenda.map(([k, x]) => `<strong>${esc(k)}</strong>: ${esc(x)}`))}</details><details><summary>${esc(r.seccoes.testes)}</summary><p>${esc(r.explicaTestes)}</p>${m.provas.map(prova).join('')}</details><details><summary>${esc(r.como)}</summary><p>${esc(r.normaValor)}. <span id="ferramentas">${esc(ferramentas)}</span></p>${v.regeneracion ? `<p>${esc(r.regenerado(v.regeneracion.fecha, v.regeneracion.herramienta, v.herramienta))}</p>` : ''}<p>${esc(r.foraRelatorio)}</p></details></section>`;

  // ---------- rever problemas
  const problemas = `<section id="rever"><h2>${esc(a.rever)}</h2>${m.problemas.length ? `<div><details class="lista js" hidden><summary><span id="posicao"></span> <span class="ver">${esc(a.mudarProblema)}</span></summary><nav aria-label="${esc(a.listaProblemas)}">${CLASSES.map((k) => [k, m.problemas.filter((p) => p.classe === k)]).filter(([, l]) => l.length).map(([k, l]) => `<div data-grupo><h3>${esc(a.grupos[k])}</h3><ul>${l.map((p) => `<li><a href="#${esc(p.ids[0])}" data-id="${esc(p.ids[0])}"><span aria-hidden="true" class="ic">○</span><span>${esc(p.ids[0])} · ${esc(p.nome)}<span class="oculto est"></span></span></a></li>`).join('')}</ul></div>`).join('')}</nav></details><p id="filtrado" hidden></p><div id="fichas">${m.problemas.map(ficha).join('\n')}</div></div>` : `<p>${esc(a.semProblemas)}</p><p><a class="bt" href="#criterios">${esc(a.irCriterios)}</a></p>`}</section>`;

  // ---------- rever critérios
  const porId = new Map(m.problemas.map((p) => [p.ids[0], p]));
  const criterio = (x) => `<div class="crit" id="c-${x.id}" data-c="${x.id}" data-est="${EST[x.chave]}"><div><h4>${esc(x.nome)} (${esc(x.nivel)})</h4><p>${esc(x.como)}</p><p class="sec"><span class="sel ${x.chave === 'con-errores' ? 'confirmado' : x.chave === 'por-validar' ? 'validar' : ''}">${esc(a.estC[EST[x.chave]])}</span> ${esc(x.notaCompleta)}</p>${lista(x.codigos.map((g) => `<a href="#${esc(g.id)}">${esc(g.codigo)} · ${esc(porId.get(g.id).nome)}</a> <span class="js" hidden data-dec="${esc(g.id)}"></span>`))}<ul class="meus js" hidden></ul></div>
<div class="js" hidden><fieldset><legend class="oculto">${esc(a.resultadoDe(x.id))}</legend>${ops(`c-${x.id}`, Object.entries({ cumpre: a.rc.cumpre, falha: a.rc.falha, na: a.rc.na, nv: a.rc.nv }))}</fieldset><p class="deriva" role="status"></p><div class="nota" hidden><label for="cn-${x.id}">${esc(a.notaSobre(x.id))}</label><textarea id="cn-${x.id}" maxlength="5000"></textarea></div><p class="mini"><button type="button" data-a="nota">${esc(a.nota)}<span class="oculto">: ${x.id}</span></button><button type="button" data-a="novo">${esc(a.acrescentar)}<span class="oculto">${esc(a.acrescentarEm(x.id))}</span></button><button type="button" data-a="limpar">${esc(a.limpar)}<span class="oculto">: ${x.id}</span></button></p></div></div>`;
  const feitos = m.criterios.filter((x) => ['con-errores', 'sin-errores-auto'].includes(x.chave));
  const tarefa = (titulo, l, aberto) => `<details class="tarefa"${aberto ? ' open' : ''}><summary><h3>${esc(titulo)}</h3> <span class="sec" data-feitos></span></summary>${l.some((x) => MEDIA.includes(x.id)) && aberto ? `<p class="js" hidden><button type="button" data-a="media">${esc(a.semMedia)}</button> <span class="sec">${esc(a.semMediaX)}</span></p>` : ''}${l.map(criterio).join('')}</details>`;
  const criterios = `<section id="criterios"><h2>${esc(a.criterios)}</h2><p>${esc(a.criteriosX)}</p><p id="guiados" hidden><a href="#">${esc(a.guiados)}</a>. ${esc(a.guiadosX)}</p><div class="filtros js" hidden>${select('fcri', a.mostrar, [['', a.todos], ['pend', a.semDecisao], ...Object.entries(a.estC).filter(([k]) => m.criterios.some((x) => EST[x.chave] === k))])}<span id="contac" role="status"></span></div>${m.porTarefa.map((g) => tarefa(g.titulo, g.criterios, true)).join('')}${feitos.length ? tarefa(a.jaCom, feitos, false) : ''}</section>`;

  // ---------- relatório final
  const campo = (id, rotulo, html, extra = '') => `<div${extra}><label for="${id}">${esc(rotulo)}</label>${html}</div>`;
  const fim = `<section id="final"><div class="noprint"><h2>${esc(a.final)}</h2><div id="falta"></div><div class="form js" hidden>${campo('auditor', a.auditor, '<input type="text" id="auditor" autocomplete="name" maxlength="120">')}${campo('data', a.dataRev, '<input type="date" id="data">')}${campo('metodo', a.metodo, `<p class="sec" id="metodo-x">${esc(a.metodoX)}</p><textarea id="metodo" maxlength="5000" aria-describedby="metodo-x"></textarea>`, ' class="todo"')}${campo('obs', a.obs, '<textarea id="obs" maxlength="5000"></textarea>', ' class="todo"')}</div>
<div class="js" hidden><p><label class="cx"><input type="checkbox" id="todos" checked> ${esc(a.incluirEl)}</label></p><div class="passos"><button type="button" class="pri" data-a="html">${esc(a.descarregar)}</button><button type="button" data-a="imprimir">${esc(a.imprimir)}</button></div><details><summary>${esc(a.abrirCopia)}</summary><p><label for="abrir">${esc(a.abrirCopiaX)}</label><br><input type="file" id="abrir" accept=".json,application/json"></p></details><h3>${esc(a.previsao)}</h3></div></div><div id="relatorio"></div></section>`;
  const novo = `<dialog id="novo" aria-labelledby="t-novo"><form method="dialog"><h2 id="t-novo">${esc(a.novoP)}</h2>${campo('q-titulo', a.nTitulo, '<input type="text" id="q-titulo" maxlength="300" required>')}${campo('q-texto', a.nTexto, '<textarea id="q-texto" maxlength="5000" required></textarea>')}${campo('q-crit', a.nCriterio, `<select id="q-crit">${m.criterios.map((x) => `<option value="${x.id}">${esc(critNome.get(x.id))}</option>`).join('')}</select>`)}${campo('q-pag', a.nPagina, `<select id="q-pag" required>${[...(m.analisadas.length > 1 ? [['', a.escolha], ['todas', a.todasPag]] : []), ...m.analisadas.map((i) => [i, m.nomPag(i)])].map(([k, x]) => `<option value="${k}">${esc(x)}</option>`).join('')}</select>`)}${campo('q-onde', a.nOnde, '<input type="text" id="q-onde" maxlength="5000">')}${campo('q-fix', a.nCorrigir, '<textarea id="q-fix" maxlength="5000"></textarea>')}${campo('q-sev', a.nSev, `<select id="q-sev">${Object.entries(a.sev).map(([k, x]) => `<option value="${k}"${k === 'media' ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>`)}${campo('q-img', a.nImg, '<input type="file" id="q-img" accept="image/*"><div id="q-ver"></div>')}<p id="q-msg" role="alert"></p><div class="passos"><button type="submit" class="pri" value="ok">${esc(a.guardar)}</button><button type="button" data-a="fechar">${esc(a.cancelar)}</button></div></form></dialog>`;

  // ---------- dados para o programa da página
  const D = {
    idioma, projeto: proyecto, fecha, data: dataTexto(fecha), ferramentas,
    dados: dadosValidacao({ ...datos, paginas, proyecto, fecha, idioma, migracao }),
    testes: JSON.parse(ler('../../site/testes.json')).map((x) => ({ id: x.id, nome: x.nome, criterios: x.criterios })),
    analisadas: m.analisadas, paginas: paginas.map((p, i) => m.nomPag(i)), media: MEDIA, crit: Object.fromEntries(critNome), sevCrit: Object.fromEntries(m.criterios.map((x) => [x.id, POR_ID[x.id].severidad === 'baja' ? 'baixa' : POR_ID[x.id].severidad])), quem: Object.fromEntries(m.criterios.map((x) => [x.id, QUEM_POR_ID[x.id][idioma]])),
    problemas: m.problemas.map((p) => ({ id: p.ids[0], ids: p.ids, codigo: p.codigo, nome: p.nome, alarmes: p.confirmado ? [] : alarmes(p), contraria: !p.confirmado && contraria(p), classe: p.classe, criterios: p.idsCriterios, paginas: p.paginas, sev: p.severidade, n: p.tecnico.ocorrencias.length })),
    todas: r.todas(m.analisadas.length)
  };
  const programa = [ler('../../site/validacao-nucleo.js'), ler('textos-auditor.js'), ler('auditor-cliente.js')].join('\n');
  if (/<\/script/i.test(programa)) throw new Error('o programa do relatório não pode conter «</script»');
  const nP = m.analisadas.length, titulo = `${a.titulo} · ${proyecto}`;
  return `<!DOCTYPE html>
<html lang="${es ? 'es' : 'pt-PT'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(titulo)}</title><style>${ler('auditor.css')}</style><noscript><style>.cod{display:block}</style></noscript></head>
<body><a class="salto" href="#conteudo">${esc(a.saltar)}</a>
<header><div class="larg"><div><h1>${esc(titulo)}</h1><p>${esc(a.sub(nP, D.data))}</p></div><div class="guardar js" hidden><span id="guardado" role="status">${esc(a.semAlteracoes)}</span> <button type="button" data-a="copia">${esc(a.guardarCopia)}</button></div></div></header>
<nav id="nav" class="js" hidden aria-label="${esc(a.passos)}"><div class="larg"><ul><li><a href="#visao">1. ${esc(a.visao)}</a></li><li><a href="#rever">2. ${esc(a.rever)} <small id="np"></small></a></li><li><a href="#criterios">3. ${esc(a.criterios)} <small id="nc"></small></a></li><li><a href="#final">4. ${esc(a.final)}</a></li></ul></div></nav>
<main class="larg" id="conteudo" tabindex="-1"><noscript><p class="alerta">${esc(a.semJs)}</p></noscript><div id="alerta" role="alert"></div><p id="msg" role="status"></p>
${visao}
${problemas}
${criterios}
${fim}
</main>${novo}
<script type="application/json" id="dados">${JSON.stringify(D).replace(/</g, '\\u003c')}</script>
<script>${programa}</script></body></html>`;
}

module.exports = { generar };
