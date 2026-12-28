'use strict';
// Conteúdo do relatório, em texto simples, partilhado pelo HTML (e pelo PDF) e pelo Excel, para os dois dizerem sempre o mesmo.
// Estados: «erro confirmado» (há prova da falha), «por validar» (indício que uma pessoa tem de confirmar) e «não foi identificado problema».
// Um critério não testado nunca entra nos critérios sem problemas.
const { buscar: buscarEvidencia } = require('../evidencias');
const TEXTOS = require('./textos');
const { titulo, correcao, entradas } = require('./titulos');
const { descrever } = require('./elemento');
const { POR_ID } = require('../mapeo');
const GUIA = require('../../config/guia.json');

const MAX_ELEMENTOS = 3, MAX_INDICIOS = 5;
// Regras que correm nos testes de teclado e de ampliação
const DE_TECLADO = new Set(['trampa-teclado', 'foco-sin-indicador', 'foco-tapado', 'solo-raton', 'orden-foco', 'foco-invisible', 'foco-retirado', 'cambio-al-foco', 'saltar-contenido', 'atajo-global'].map((r) => `playwright:${r}`));
const DE_AMPLIACAO = new Set(['reflow-320', 'barras-fijas-320x256', 'zoom-200', 'texto-200', 'espaciado-texto'].map((r) => `playwright:${r}`));

// O que faltou em cada critério
const faltanTexto = (c, paginas, t) => { const l = (is) => is.map((i) => paginas[i].nombre).join(', '); return c.faltan && !['con-errores', 'por-validar'].includes(c.estado) ? t.incompleta.faltan(l(c.faltan.qualweb), l(c.faltan.navegador), l(c.faltan.parcial || []), l(c.faltan.paginas || [])) : ''; };

function modelo({ datos, paginas, idioma, evidencias: ev = {} }) {
  const t = TEXTOS[idioma], r = t.relatorio;
  const nomPag = (i) => (i == null ? t.varias : paginas[i].nombre), nomes = (is) => is.map(nomPag).join(', ');
  const analisadas = paginas.map((p, i) => i).filter((i) => !paginas[i].falha);
  const emPaginas = (is) => (is.length > 1 && is.length === analisadas.length ? r.todas(is.length) : nomes(is));

  // ---------- problemas
  // Comparações entre páginas (3.2.3, 3.2.4 e 3.2.6): o que muda e em que páginas
  const entrePaginas = (o) => { const f = (o.fuentes || [])[0]; if (!f || !/^playwright:(ayuda|navegacion|identificacion)-coherente$/.test(f.regla)) return null; const m = String(f.mensaje || '').replace(/^Páginas: /, '').replace(/: orden distinto al de .*$/, ''), h = String(o.html || ''); return `${idioma === 'es' ? h : h.replace(/(^|\| )pie: /g, '$1rodapé: ').replace(/(^|\| )cabecera: /g, '$1cabeçalho: ')} · ${m}`; };
  // Elementos diferentes entre si, descritos por palavras; os repetidos contam uma vez
  const elementos = (ocs) => { const vistos = [...new Set(ocs.map((o) => entrePaginas(o) || descrever(o.html, idioma) || t.sinElementos))], inteira = descrever('<html>', idioma), n = ocs.filter((o) => descrever(o.html, idioma) !== inteira).length + (vistos.includes(inteira) ? 1 : 0), mais = n - Math.min(vistos.length, MAX_ELEMENTOS); return [...vistos.slice(0, MAX_ELEMENTOS), ...(mais > 0 ? [r.mais(mais)] : [])]; };
  const medida = (e) => { const c = e.ocs.map((o) => o.medida).filter((m) => m && !m.inconclusa && typeof m.p90 === 'number').map((m) => m.p90); return [c.length ? r.contraste(Math.min(...c), Math.max(...c)) : '', e.ocs.some((o) => o.medida && o.medida.inconclusa) ? (c.length ? r.contrasteParte : r.contrasteInconcluso) : ''].filter(Boolean); };
  // Só elementos concretos: a página inteira não mostra o problema. A mesma captura não se repete noutro problema
  const usadas = new Set(), captura = (e) => { for (const o of e.ocs) { const k = `${o.paginas[0]}|${o.xpath}`; if (!/\/body\[1\]\/|>>>/.test(o.xpath || '') || usadas.has(k)) continue; const f = buscarEvidencia(ev, o.paginas[0], o.grupo, o.xpath); if (f) { usadas.add(k); return { archivo: f, texto: r.captura(e.nome, nomPag(o.paginas[0])) }; } } return null; };
  const problemas = entradas(datos.patrones || [], idioma).map((e) => {
    const c0 = POR_ID[e.criterios[0]], conf = e.estado === 'confirmado', ss = [...new Set(e.gs.flatMap((g) => g.sugerencias || []))];
    const sugestoes = ss.length && (ss.length > 1 || e.gs.some((g) => !(g.sugerencias || []).length)) ? [r.sugestoesDiferentes] : ss.map((s) => t.sugerencias[s]);
    return { ids: e.gs.map((g) => g.id), nome: e.nome, estado: e.estado, regras: e.regras, criterios: e.criterios.map((c) => `${c} ${POR_ID[c].nombre[idioma]} (${POR_ID[c].nivel})`),
      paginas: emPaginas(e.paginas), elementos: elementos(e.ocs), que: conf ? [`${e.nome}. ${c0.impacto[idioma]}`] : e.criterios.map((c) => GUIA[c][idioma]), notas: [...medida(e), ...(conf ? [] : sugestoes)],
      fazer: `${conf ? '' : `${r.seConfirmar} `}${correcao(e.gs[0], idioma) || c0.recomendacion[idioma]}`, captura: captura(e) };
  });
  const confirmados = problemas.filter((p) => p.estado === 'confirmado'), validar = problemas.filter((p) => p.estado === 'validar');

  // ---------- testes de teclado, ampliação e leitor de ecrã: resultado e só o que se encontrou
  // Achado: { estado, texto, id?, anuncio? }. O que não vem de um problema já classificado é sempre «por validar»
  const deRegras = (regras) => problemas.filter((p) => [...p.regras].some((x) => regras.has(x))).map((p) => ({ estado: p.estado, id: p.ids[0], texto: p.nome }));
  const indicio = (texto, extra) => ({ estado: 'validar', texto, ...extra });
  // O que correu sai do registo de execução: «feita» se correu alguma regra do teste; completa se correram todas e nenhuma ficou a meio
  const execucao = (regras) => { const m = new Map(); for (const x of datos.ejecucion || []) if (x.pagina != null && regras.has(x.regla)) { const p = m.get(x.pagina) || { regras: new Set(), cortada: false }; p.regras.add(x.regla); if (x.n && x.n.truncado) p.cortada = true; m.set(x.pagina, p); } return { feitas: [...m.keys()], parciais: [...m].filter(([, p]) => p.cortada || p.regras.size < regras.size).map(([k]) => k) }; };
  const unir = (...l) => [...new Set(l.flat())].sort((a, b) => a - b);
  // Uma parte por fazer nunca se apresenta como resultado limpo
  const prova = (nome, feitas, parciais, achados, notas = [], mais = null) => {
    const faltam = analisadas.filter((i) => !feitas.includes(i)), falhas = [...(feitas.length && faltam.length ? [r.naoFeitoEm(nomes(faltam))] : []), ...(parciais.length ? [r.cortadoEm(nomes(parciais))] : [])];
    const nc = achados.filter((a) => a.estado === 'confirmado').length, estado = nc ? 'confirmados' : achados.length ? 'indicios' : !feitas.length ? 'naoFeito' : falhas.length ? 'incompleto' : 'limpo';
    return { nome, estado, resultado: r.provas[estado], achados, mais, falhas, notas, vistas: [] };
  };
  const teclados = datos.teclados || [], execT = execucao(DE_TECLADO), execA = execucao(DE_AMPLIACAO);
  const teclado = prova(r.teclado, execT.feitas, unir(execT.parciais, teclados.filter((k) => k.cortado).map((k) => k.pagina)), [...deRegras(DE_TECLADO),
    ...teclados.flatMap((k) => { const n = k.pasos.filter((f) => f.aviso === 'sem-nome').length; return [k.pasos.length ? '' : r.semFoco, k.cambio && !problemas.some((p) => p.regras.has('playwright:cambio-al-foco')) ? t.extra.cambio : '', n ? r.focoSemNome(n) : ''].filter(Boolean).map((x) => indicio(`${nomPag(k.pagina)}: ${x}`)); })]);
  const escalas = (datos.escalas || []).filter((e) => e.vistas.length), desborda = new Map();
  for (const e of escalas) for (const v of e.vistas) if (v.id !== 'base' && v.desborda) desborda.set(v.id, [...(desborda.get(v.id) || []), `${nomPag(e.pagina)} (${v.desborda} px)`]);
  const ampliacao = prova(r.ampliacao, execA.feitas, execA.parciais, [...deRegras(DE_AMPLIACAO), ...[...desborda].map(([v, l]) => indicio(r.desborda(t.extra.vistas[v], l.join(', '))))]);
  // Capturas das vistas ampliadas: só ligações, para não repetir imagens
  ampliacao.vistas = escalas.map((e) => ({ texto: r.capturas(nomPag(e.pagina)), ligacoes: (paginas[e.pagina].escala || []).map((c) => { const v = e.vistas.find((x) => x.id === c.id); return { archivo: c.archivo, texto: t.extra.vistas[c.id], nota: v && c.id !== 'base' && v.cortados ? r.cortados(v.cortados) : '' }; }) })).filter((x) => x.ligacoes.length);
  // Leitor de ecrã: diz-se sempre se o resultado é do NVDA ou do simulador. Anúncios iguais contam uma vez, com o número de vezes e as páginas
  const nv = datos.nvda, comNvda = ((nv && nv.paginas) || []).filter((p) => !p.erro), virtuais = datos.lecturas || [];
  const leituras = [...virtuais.map((l) => ({ fonte: r.simulador, pagina: l.pagina, cortado: l.cortado, l: l.indicios })), ...comNvda.map((p) => ({ fonte: 'NVDA', pagina: p.pagina, cortado: p.cortado, l: [...p.lectura, ...p.tabulacion].filter((f) => f.indicio) }))];
  const anuncios = new Map();
  for (const x of leituras) for (const f of x.l) { const k = `${x.fonte}|${f.indicio}|${f.frase}`, a = anuncios.get(k) || { ...f, fonte: x.fonte, n: 0, paginas: new Set() }; a.n++; a.paginas.add(x.pagina); anuncios.set(k, a); }
  const as = [...anuncios.values()].sort((a, b) => (b.fonte === 'NVDA') - (a.fonte === 'NVDA') || b.n - a.n), semNvda = analisadas.filter((i) => !comNvda.some((p) => p.pagina === i));
  const leitor = prova(r.leitor, unir(leituras.map((x) => x.pagina)), unir(leituras.filter((x) => x.cortado).map((x) => x.pagina), nv ? semNvda : []),
    as.slice(0, MAX_INDICIOS).map((a) => indicio(`${r.indicios[a.indicio]} (${r.vezes(a.n)}; ${emPaginas([...a.paginas].sort((x, y) => x - y))})`, { fonte: a.fonte, anuncio: a.frase })),
    nv ? [...(nv.erro ? [`${t.extra.nve}: ${nv.erro}`] : []), ...nv.paginas.filter((p) => p.erro).map((p) => `${t.extra.nve}: ${nomPag(p.pagina)} (${p.erro})`), ...(semNvda.length ? [r.semNvda(nomes(semNvda))] : [])] : [virtuais.length ? r.soSimulador : t.extra.nvn], as.length > MAX_INDICIOS ? r.maisAnuncios(as.length - MAX_INDICIOS) : null);

  // ---------- critérios
  const criterios = [...datos.criterios].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })), nome = (c) => `${c.id} ${c.nombre[idioma]}`;
  const limpos = criterios.filter((c) => ['sin-errores-auto', 'sin-contenido', 'revision-pendiente'].includes(c.estado)), incompleto = (c) => !!(c.faltan || c.truncado);
  const semProblemas = ['sin-errores-auto', 'sin-contenido', 'revision-pendiente'].map((e) => ({ titulo: r.semProblemas[e], criterios: limpos.filter((c) => c.estado === e && !incompleto(c)).map(nome) })).filter((g) => g.criterios.length);
  // Quase sempre falta o mesmo em todos os critérios: o motivo diz-se uma vez por grupo
  const motivos = new Map(); for (const c of limpos.filter(incompleto)) { const m = [faltanTexto(c, paginas, t), c.truncado ? r.soParte : ''].filter(Boolean).join(' '); motivos.set(m, [...(motivos.get(m) || []), nome(c)]); }
  for (const [motivo, l] of motivos) semProblemas.push({ titulo: r.semProblemas.incompleto, motivo, criterios: l });
  const naoTestados = criterios.filter((c) => c.estado === 'no-testado').map(nome);
  const limitadas = (datos.avisosPagina || []).filter((a) => (a.limites || []).length).map((a) => a.pagina);
  return { t, r, problemas, confirmados, validar, provas: [teclado, ampliacao, leitor], semProblemas, naoTestados, analisadas, limitadas: datos.resumen.incompleta || !limitadas.length ? '' : r.limitada(nomes(limitadas)) };
}

module.exports = { modelo, faltanTexto };
