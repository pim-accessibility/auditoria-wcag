'use strict';
// Conteúdo do relatório, em texto simples, partilhado pelo HTML (e pelo PDF) e pelo Excel, para dizerem sempre o mesmo.
// Estrutura: A resumo · B problemas confirmados · C por confirmar (C1 indício forte, C2 outras, C3 prováveis falsos alarmes, C4 critérios) · D conclusão · anexos.
// Nada se corta sem dizer onde está completo: a ficha resume, o Anexo 2 lista todos os elementos.
const { clave: claveEvidencia } = require('../evidencias');
const TEXTOS = require('./textos');
const { reais } = require('../motores/nvda');
const { correcao, entradas, fichaDe, tituloDaRegra } = require('./titulos');
const { afirmativa } = require('./afirmativas');
const { descrever, zona } = require('./elemento');
const { observacoes, traduzir, limpo } = require('./observacoes');
const { QUEM_POR_ID, TESTES, VE_SE, TEMAS, curta } = require('./fichas');
const { limites: traduzirLimites, traduzir: traduzirLimite } = require('./limites');
const { POR_ID } = require('../mapeo');
const { textoProprio } = require('../decisao');
const GUIA = require('../../config/guia.json');

const MAX_EXEMPLOS = 4, MAX_GRUPOS = 7, MAX_INDICIOS = 5, MAX_CORES = 6, MAX_CODIGO = 300;
const PESO = { alta: 3, media: 2, baja: 1 };
// Regras que correm nos testes de teclado e de ampliação
const DE_TECLADO = new Set(['trampa-teclado', 'foco-sin-indicador', 'foco-tapado', 'solo-raton', 'orden-foco', 'foco-invisible', 'foco-retirado', 'cambio-al-foco', 'saltar-contenido', 'atajo-global'].map((r) => `playwright:${r}`));
// Provas de interação: mostram-se no teste de teclado, mas uma auditoria antiga, que não as tinha, não fica incompleta por isso
// O texto existe no código mas continua escondido com o elemento à vista
const TEXTO_OCULTO = (f) => /-sin-nombre-visible$/.test(f.regla) && f.veredicto === 'fallo' && !/no tiene texto/.test(f.mensaje || '');
const TAMBEM_TECLADO = new Set([...DE_TECLADO, 'playwright:menu-raton', 'playwright:menu-foco-detras']);
const DE_AMPLIACAO = new Set(['reflow-320', 'barras-fijas-320x256', 'zoom-200', 'texto-200', 'espaciado-texto'].map((r) => `playwright:${r}`));
// Regras em que o que está em causa é o nome do elemento
const DE_NOME = /-name$|-alt$|R1[12]$|R1[679]$|R21$|T21$|R6$|R42$/;
// Tarefa de revisão de cada critério
const TAREFAS = { teclado: '2.1.1 2.1.2 2.1.4 2.4.1 2.4.3 2.4.7 2.4.11 3.2.1', leitor: '1.1.1 1.3.1 1.3.2 2.4.2 2.4.4 2.4.6 2.5.3 3.1.1 3.1.2 4.1.2 4.1.3', ampliacao: '1.3.4 1.4.3 1.4.4 1.4.10 1.4.11 1.4.12 2.5.1 2.5.2 2.5.4 2.5.7 2.5.8', formularios: '1.3.5 3.2.2 3.3.1 3.3.2 3.3.3 3.3.4 3.3.7 3.3.8', conteudo: '1.2.1 1.2.2 1.2.3 1.2.4 1.2.5 1.3.3 1.4.1 1.4.2 1.4.5 1.4.13 2.2.1 2.2.2 2.3.1 2.4.5 3.2.3 3.2.4 3.2.6' };
const TAREFA_DE = Object.fromEntries(Object.entries(TAREFAS).flatMap(([k, l]) => l.split(' ').map((c) => [c, k])));
const ORDEM_ESTADOS = ['con-errores', 'por-validar', 'revision-pendiente', 'sin-contenido', 'no-testado', 'sin-errores-auto'];

// O que faltou em cada critério
const faltanTexto = (c, paginas, t) => { const l = (is) => is.map((i) => paginas[i].nombre).join(', '); return c.faltan && !['con-errores', 'por-validar'].includes(c.estado) ? t.incompleta.faltan(l(c.faltan.qualweb), l(c.faltan.navegador), l(c.faltan.parcial || []), l(c.faltan.paginas || [])) : ''; };

// Nome curto: só o caminho, quando todas as páginas são do mesmo site. O endereço completo está na lista de páginas
function nomesCurtos(paginas) {
  const us = paginas.map((p) => { try { const u = new URL(p.nombre); return /^https?:$/.test(u.protocol) ? u : null; } catch (e) { return null; } });
  const mesmo = us.length > 0 && us.every((u) => u && u.origin === us[0].origin), l = us.map((u, i) => (mesmo ? u.pathname + u.search + u.hash : paginas[i].nombre));
  return new Set(l).size === l.length ? l : paginas.map((p) => p.nombre);
}

function modelo({ datos, paginas, idioma, evidencias: ev = {} }) {
  const t = TEXTOS[idioma], r = t.relatorio, I = idioma === 'es' ? 0 : 1, curtos = nomesCurtos(paginas);
  const nomPag = (i) => (i == null ? t.varias : curtos[i]), nomes = (is) => is.map(nomPag).join(', ');
  const analisadas = paginas.map((p, i) => i).filter((i) => !paginas[i].falha);
  const emPaginas = (is) => {
    if (is.length > 1 && is.length === analisadas.length) return r.todas(is.length);
    const fora = analisadas.filter((i) => !is.includes(i)); return analisadas.length >= 5 && fora.length <= 2 && !is.includes(null) ? r.quase(is.length, analisadas.length, nomes(fora)) : nomes(is);
  };
  const nomeCrit = (id) => `${id} ${POR_ID[id].nombre[idioma]}`;

  // Há ferramentas que guardam o elemento sem o conteúdo («<a …></a>»). Se outra o viu inteiro no mesmo sítio, usa-se esse código
  const VAZIO = /^<(\w+)\b[^>]*>\s*<\/\1>$/, inteiros = new Map();
  for (const [p, x, h] of [...(datos.registro || []).map((q) => [q.pagina, q.elemento && q.elemento.xpath, q.elemento && q.elemento.html]), ...(datos.lecturas || []).flatMap((l) => (l.indicios || []).map((f) => [l.pagina, f.xpath, f.html]))]) if (x && h && !VAZIO.test(h.trim()) && h.length > (inteiros.get(`${p}|${x}`) || '').length) inteiros.set(`${p}|${x}`, h);
  const completo = (o) => { if (!o.xpath || !VAZIO.test(String(o.html || '').trim())) return o; const h = (o.paginas || []).map((p) => inteiros.get(`${p}|${o.xpath}`)).find(Boolean), etiqueta = (x) => (/^\s*<([\w-]+)/.exec(x) || [])[1]; return h && etiqueta(h) === etiqueta(o.html) ? { ...o, html: h } : o; };
  // ---------- fichas dos problemas
  // Comparações entre páginas (3.2.3, 3.2.4 e 3.2.6): o que muda e em que páginas
  const entrePaginas = (o) => { const f = (o.fuentes || [])[0]; if (!f || !/^playwright:(ayuda|navegacion|identificacion)-coherente$/.test(f.regla)) return null; const m = String(f.mensaje || '').replace(/^Páginas: /, '').replace(/: orden distinto al de .*$/, ''), h = String(o.html || ''); return `${idioma === 'es' ? h : h.replace(/(^|\| )pie: /g, '$1rodapé: ').replace(/(^|\| )cabecera: /g, '$1cabeçalho: ')} · ${m}`; };
  const deNome = (e) => [...e.regras].some((x) => DE_NOME.test(curta(x)));
  const elemento = (e, o) => entrePaginas(o) || descrever(o.html, idioma, deNome(e)) || t.sinElementos;
  const casosDe = (o) => Math.max(1, new Set(o.paginas || []).size);
  // Onde: um grupo por conjunto de páginas e zona, com o número de elementos e exemplos
  const onde = (e) => {
    const m = new Map();
    for (const o of e.ocs) { const ps = [...new Set(o.paginas)].sort((a, b) => a - b), z = ps.includes(null) ? '' : zona(o, idioma), k = `${ps.join()}|${z}`; if (!m.has(k)) m.set(k, { ps, z, els: [] }); m.get(k).els.push(elemento(e, o)); }
    const l = [...m.values()].sort((a, b) => b.ps.length - a.ps.length || b.els.length - a.els.length).map((g) => { const d = [...new Set(g.els)], v = d.slice(0, MAX_EXEMPLOS), resto = g.els.length - v.length; const inteira = g.z === zona({}, idioma); return { paginas: emPaginas(g.ps), zona: g.z, n: g.els.length, exemplos: inteira ? [] : v, mais: inteira || d.length <= MAX_EXEMPLOS ? 0 : resto }; });
    const v = l.slice(0, MAX_GRUPOS); return { grupos: v, mais: l.slice(MAX_GRUPOS).reduce((n, g) => n + g.n, 0) };
  };
  const medida = (e) => { const ms = e.ocs.map((o) => o.medida).filter(Boolean), c = ms.filter((m) => !m.inconclusa && typeof m.p90 === 'number'), min = [...new Set(c.map((m) => m.minimo).filter(Boolean))].sort((a, b) => b - a).map((x) => `${String(x).replace('.', ',')}:1`).join(I ? ' ou ' : ' o '); return [c.length ? r.contraste(Math.min(...c.map((m) => m.p90)), Math.max(...c.map((m) => m.p90)), min || '4,5:1') : '', ms.some((m) => m.inconclusa) ? (c.length ? r.contrasteParte : r.contrasteInconcluso) : ''].filter(Boolean); };
  // Pares de cores que falham: é o que se corrige, uma vez, na folha de estilos
  const cores = (e) => {
    const m = new Map(); for (const o of e.ocs) for (const f of o.fuentes || []) { const x = /contrast of ([\d.]+) \(foreground color: (#\w+), background color: (#\w+)/.exec(f.mensaje || ''); if (x && e.regras.has('axe:color-contrast')) { const k = `${x[2]}|${x[3]}`, a = m.get(k) || { texto: x[2], fundo: x[3], razon: x[1], n: 0 }; a.n++; m.set(k, a); break; } }
    return [...m.values()].sort((a, b) => b.n - a.n);
  };
  // Zonas de toque: os limites do conjunto em vez de uma frase por elemento
  const tamanhos = (e) => { const l = e.ocs.map((o) => (o.fuentes || []).map((f) => /insufficient size \(([\d.]+)px by ([\d.]+)px/.exec(f.mensaje || '')).find(Boolean)).filter(Boolean); if (l.length < 2) return []; const f = (i) => { const n = l.map((m) => +m[i]), a = Math.min(...n), b = Math.max(...n); return (a === b ? [a] : [a, b]).map((x) => String(x).replace('.', ',')).join(' a '); }; return [r.tamanhos(f(1), f(2))]; };
  // Elementos que se repetem em todas as páginas: cabeçalho, menus e rodapé, corrigem-se num só sítio
  const comuns = (e) => { const n = e.ocs.filter((o) => new Set(o.paginas).size === analisadas.length).length; return analisadas.length > 1 && n && e.ocs.length > 1 ? r.comuns(n, e.ocs.length) : ''; };
  // Quando os elementos da mesma ficha não apontam para o mesmo lado, diz-se código a código
  const sugestoes = (e) => { const ss = new Set(e.gs.map((g) => (g.sugerencias || [])[0] || 'nenhuma')); return e.estado === 'confirmado' || ss.size < 2 ? [] : e.gs.map((g) => r.porCodigo(g.id, g.ocurrencias.length, r.sugestao[(g.sugerencias || [])[0] || 'nenhuma'])); };

  // Uma captura por problema. A mesma imagem não se repete: diz-se onde está
  const usadas = new Map();
  // Sem captura, o motivo é o do índice. Havendo vários, conta primeiro o que não diz nada sobre o elemento: a auditoria ter parado
  const semCaptura = (ms) => (ms.some((m) => /parou antes desta captura/.test(m)) ? r.semCapturaParou : ms.length && ms.every((m) => /^elemento não visível/.test(m)) ? r.semCapturaVisivel : r.semCaptura);
  const captura = (e, id) => {
    const motivos = e.ocs.flatMap((o) => (o.paginas || []).map((p) => ev[claveEvidencia(p, o.grupo, o.xpath)])).filter((x) => x && !x.archivo && x.motivo).map((x) => String(x.motivo));
    if ((e.principal.motivos || []).every((k) => k === 'texto-no-leido') && (e.principal.motivos || []).length) return { archivo: null, explica: motivos.length ? semCaptura(motivos) : r.semCapturaTexto };
    let noutra = null; const ve = [...e.regras].some((x) => VE_SE.has(curta(x)));
    for (const o of e.ocs) for (const p of o.paginas || []) {
      const inteira = !/\/body\[1\]\/|>>>/.test(o.xpath || ''), reflow = e.regras.has('playwright:reflow-320'); if (inteira && !reflow) continue;
      const reg = ev[claveEvidencia(p, o.grupo, o.xpath)]; if (!reg || !reg.archivo) continue;
      const k = `${p}|${o.xpath}`; if (!inteira && usadas.has(k)) { noutra = noutra || r.capturaEm(usadas.get(k)); continue; }
      usadas.set(k, id); const vista = (reg.vista || '').replace('×', ' × ');
      return { archivo: reg.archivo, texto: r.captura(inteira ? (I ? 'página' : 'página') : elemento(e, o), nomPag(p), vista), explica: inteira ? (e.estado === 'confirmado' ? r.capturaInteiraProva : r.capturaInteira) : ve ? r.capturaProva : r.capturaLocal };
    }
    return { archivo: null, explica: noutra || (e.ocs.every((o) => !/\/body\[1\]\/|>>>/.test(o.xpath || '')) ? r.semCapturaPagina : semCaptura(motivos)) };
  };

  const testado = (e) => {
    const rs = [...e.regras].map(curta), proprias = rs.filter((x) => e.regras.has(`playwright:${x}`) && x !== 'contraste-pixeles'), outras = [...e.regras].filter((x) => !/^playwright:/.test(x));
    const semTexto = proprias.filter((x) => !TESTES[x]);
    return [...proprias.filter((x) => TESTES[x]).map((x) => TESTES[x][idioma]), ...(semTexto.length ? [r.testeProprio(semTexto.join(', '))] : []), ...(outras.length ? [r.testeRegra(outras.map((x) => `${/^axe/.test(x) ? 'axe-core' : 'QualWeb'} ${curta(x)}`).join(', '))] : []), ...(e.ocs.some((o) => o.medida) ? [r.testePixeis] : [])];
  };

  const leitoresDe = (l) => [...new Set(l.map((v) => v.leitor || 'NVDA'))].sort();
  // A evidência de um só elemento, para quando o auditor exclui os outros
  const porElemento = (e, o) => {
    if (entrePaginas(o)) return [];
    const s = { ...e, ocs: [o], registos: [o] }, cs = cores(s), l = [...medida(s), ...(cs.length ? [r.cores(cs.map(r.par).join('; '), 0, false)] : [])];
    const obs = observacoes([{ ...o, fuentes: (o.fuentes || []).filter((f) => !TEXTO_OCULTO(f)) }], idioma, { original: false, tamanhos: true }).lista.map((x) => x.texto), nvda = [...new Set((o.nvda || []).map((v) => v.frase))];
    return [...l, ...obs, ...(nvda.length ? [r.nvdaEndereco(nvda.slice(0, 3), nvda.length - 3, emPaginas([...new Set(o.nvda.map((v) => v.pagina))].sort((a, b) => a - b)), leitoresDe(o.nvda))] : [])];
  };

  // Detalhe técnico: todos os elementos, com o texto original das ferramentas
  const tecnico = (e) => {
    const msgs = (o) => [...new Map((o.fuentes || []).filter((f) => f.mensaje).map((f) => [`${f.regla}|${f.mensaje}`, { regra: f.regla, texto: limpo(f.mensaje).slice(0, 600), lingua: /^playwright:/.test(f.regla) ? 'es' : 'en' }])).values()], todas = e.registos.map(msgs), id = (m) => `${m.regra}|${m.texto}`;
    const iguais = e.registos.length > 1 ? (todas[0] || []).filter((m) => todas.every((l) => l.some((x) => id(x) === id(m)))) : [], ja = new Set(iguais.map(id)), indica = new Map(e.gs.map((g) => [g.id, (g.sugerencias || [])[0]]));
    return { regras: [...e.regras], motivos: [...new Set(e.gs.flatMap((g) => g.motivos || []))].map((x) => t.motivos[x]).filter(Boolean), mensagens: iguais,
      ocorrencias: e.registos.map((o, i) => { const h = (o.html || '').replace(/\s+/g, ' ').trim(); return { n: i + 1, g: o.g, paginas: emPaginas([...new Set(o.paginas)]), zona: (o.paginas || []).includes(null) ? '' : zona(o, idioma), elemento: elemento(e, o), pags: [...new Set(o.paginas)], local: o.xpath || o.selector || '', outras: (o.otras || []).filter((x) => x.xpath).map((x) => ({ pagina: nomPag(x.pagina), local: x.xpath === o.xpath ? '' : x.xpath, codigo: x.html ? x.html.replace(/\s+/g, ' ').trim().slice(0, MAX_CODIGO) : '' })), inteiro: h, evid: porElemento(e, o), marca: JSON.stringify([[...new Set(o.paginas)], o.xpath || o.selector || '', h]), codigo: h.slice(0, MAX_CODIGO), cortado: h.length > MAX_CODIGO || /^<[^>]*$|<[^>]*$/.test(h), regras: [...new Set((o.fuentes || []).map((f) => f.regla))], mensagens: todas[i].filter((m) => !ja.has(id(m))), medida: o.medida ? t.medidaTexto(o.medida) : '', indica: indica.get(o.g) && e.gs.length > 1 ? r.sugestao[indica.get(o.g)] : '' }; }) };
  };

  const fichas = entradas(datos.patrones || [], idioma).map((e0) => {
    // Dois códigos podem apontar o mesmo elemento: os registos ficam todos no Anexo 2, mas o elemento conta-se uma vez
    const vistos = new Set(), todas = e0.ocs.map(completo), unicas = todas.filter((o) => { const k = o.xpath ? `${o.xpath}|${[...new Set(o.paginas)].sort().join()}` : null; if (e0.gs.length > 1 && k && vistos.has(k)) return false; vistos.add(k); return true; });
    const e = { ...e0, ocs: unicas, registos: todas };
    const f = fichaDe(e.principal), c0 = POR_ID[e.criterios[0]], conf = e.classe === 'confirmado', x = (k) => (f[k] ? f[k][I] : null);
    const cs = cores(e), alvos = tamanhos(e), notas = [...medida(e), ...alvos, ...(cs.length ? [r.cores(cs.slice(0, MAX_CORES).map(r.par).join('; '), cs.length - MAX_CORES, conf)] : []), ...sugestoes(e)].map((s) => ({ texto: s }));
    const obs = e.ocs.some(entrePaginas) ? { lista: [], mais: 0 } : observacoes(e.ocs.map((o) => ({ ...o, fuentes: (o.fuentes || []).filter((f) => !TEXTO_OCULTO(f)) })), idioma, { original: !notas.length, tamanhos: !alvos.length });
    const doNvda = new Map(); for (const o of e.ocs) for (const v of o.nvda || []) { const a = doNvda.get(v.frase) || new Set(); a.add(v.pagina); doNvda.set(v.frase, a); }
    const semLer = (e.principal.motivos || []).includes('texto-no-leido'), ditos = [...doNvda.keys()];
    // Medido com o elemento à vista: diz-se de que elementos se fala, porque os outros da ficha podem não ter texto nenhum
    const medidos = e.ocs.filter((o) => (o.fuentes || []).some(TEXTO_OCULTO));
    if (medidos.length) { const l = [...new Set(medidos.map((o) => elemento(e, o)))]; notas.push({ texto: r.textoEscondido(l.slice(0, 3).join(', '), l.length - 3, emPaginas([...new Set(medidos.flatMap((o) => o.paginas))].sort((a, b) => a - b))) }); }
    if (semLer) { obs.lista = []; obs.mais = 0; notas.push({ texto: r.textoNaoLido([...new Set(e.ocs.map((o) => elemento(e, o)))].slice(0, 3).join(', ')) }); const hs = new Set(e.ocs.flatMap((o) => [o.html, ...(o.otras || []).map((q) => q.html)]).filter(Boolean)), sim = (datos.lecturas || []).filter((l) => (l.indicios || []).some((q) => q.indicio === 'sem-nome' && hs.has(q.html))).map((l) => l.pagina); if (sim.length) notas.push({ texto: r.simuladorNaoLeu(emPaginas(sim)) }); }
    if (ditos.length) notas.push({ texto: r.nvdaEndereco(ditos.slice(0, 3), ditos.length - 3, emPaginas([...new Set([...doNvda.values()].flatMap((s) => [...s]))].sort((a, b) => a - b)), leitoresDe(e.ocs.flatMap((o) => o.nvda || []))) + (semLer ? ` ${r.nvdaRepetir}` : '') });
    if (cs.length) { const n = e.ocs.length - cs.reduce((a, x) => a + x.n, 0); if (n > 0) notas.push({ texto: r.semCores(n) }); }
    const curtos = e.ocs.filter((o) => (o.fuentes || []).some((f) => /too short to determine if it is actual text/.test(f.mensaje || ''))).length; if (conf && curtos) notas.push({ texto: r.textosCurtos(curtos) });
    const evidencia = [...notas, ...obs.lista, ...(obs.mais ? [{ texto: r.maisNotas(obs.mais) }] : [])];
    return { e, nomeEmCausa: deNome(e), ids: e.gs.map((g) => g.id), codigo: e.gs.map((g) => g.id).join(', '), nome: e.nome, classe: e.classe, estado: r.estados[e.classe], confirmado: conf, regras: e.regras,
      criterios: e.criterios.map((c) => `${nomeCrit(c)} (${POR_ID[c].nivel})`), idsCriterios: e.criterios, severidade: e.criterios.map((c) => POR_ID[c].severidad).sort((a, b) => PESO[b] - PESO[a])[0],
      acontece: conf ? x('a') || c0.impacto[idioma] : x('i') || r.indicioGeral(e.ocs.length), quem: [...new Set((e.criterios.some((c) => !c.startsWith('1.2.')) ? e.criterios.filter((c) => !c.startsWith('1.2.')) : e.criterios).map((c) => QUEM_POR_ID[c][idioma]))].slice(0, 2),
      paginas: e.paginas, onde: onde(e), nElementos: e.ocs.length, nCasos: e.ocs.reduce((n, o) => n + casosDe(o), 0), comuns: comuns(e), evidencia, testado: testado(e),
      porque: conf ? [] : [...new Set([...(x('w') ? [x('w')] : []), ...e.gs.flatMap((g) => g.motivos || []).filter((k) => !(x('w') && ['herramienta-no-decide', 'otro-acceso-posible', 'otro-acceso-visto', 'regla-sensible'].includes(k))).map((k) => r.porques[k]).filter(Boolean), ...(sugestoes(e).length ? [r.misto] : [])])], passos: conf ? [] : e.ocs.some((o) => o.medida && o.medida.motivo === 'texto transparente') ? [...x('v'), r.passoTransparente] : x('v') || [r.passoLocalizar, ...e.criterios.map((c) => GUIA[c][idioma])], confirme: x('c') || r.confirmeGeral, afaste: x('d') || r.afasteGeral,
      // Rever e decidir (relatório do auditor), também nos confirmados; e a redação afirmativa para o relatório final
      rever: { passos: x('v') || [r.passoLocalizar, ...e.criterios.map((c) => GUIA[c][idioma])], confirme: x('c') || r.confirmeGeral, afaste: x('d') || r.afasteGeral }, final: { titulo: x('n') || afirmativa(f, idioma, e.principal).titulo || tituloDaRegra(e.principal, idioma), texto: x('a') || afirmativa(f, idioma, e.principal).texto || c0.impacto[idioma] },
      corrigir: x('f') || correcao(e.principal, idioma) || c0.recomendacion[idioma], programar: x('p') || correcao(e.principal, idioma) || c0.recomendacion[idioma], nRegistos: e.registos.length, tecnico: tecnico(e) };
  });
  const ORDEM = { confirmado: 0, forte: 1, validar: 2, alarme: 3 };
  const problemas = fichas.map((p, i) => [p, i]).sort((a, b) => ORDEM[a[0].classe] - ORDEM[b[0].classe] || PESO[b[0].severidade] - PESO[a[0].severidade] || b[0].paginas.length - a[0].paginas.length || a[1] - b[1]).map((x) => x[0]);
  for (const p of problemas) p.captura = captura(p.e, p.codigo);
  // Relacionados: apontam o mesmo elemento, o mesmo bloco fixo ou são do mesmo tema. Continuam fichas separadas, cada uma com o seu estado
  const elementosDe = new Map(problemas.map((p) => [p, new Set(p.e.ocs.filter((o) => /\/body\[1\]\//.test(o.xpath || '')).flatMap((o) => o.paginas.map((q) => `${q}|${o.xpath}`)))]));
  const blocos = new Map(problemas.map((p) => [p, new Set(p.e.ocs.flatMap((o) => [...(p.regras.has('playwright:foco-tapado') ? (o.fuentes || []).map((f) => (/por <\w+ id="([^"]+)"/.exec(f.mensaje || '') || [])[1]) : []), ...(p.regras.has('playwright:barras-fijas-320x256') ? [(/^\s*<[^>]*\sid="([^"]+)"/.exec(o.html || '') || [])[1]] : [])]).filter(Boolean))]));
  const partilha = (a, b) => [...a].some((x) => b.has(x));
  // «Mesmo elemento» só quando é uma parte importante dos dois: um elemento comum entre dezenas não ajuda ninguém. O que uma barra tapa relaciona-se com a barra
  const mesmos = (p, q) => { if (p.regras.has('playwright:foco-tapado') || q.regras.has('playwright:foco-tapado')) return false; const a = elementosDe.get(p), b = elementosDe.get(q), n = [...a].filter((x) => b.has(x)).length; return n > 0 && n / Math.max(a.size, b.size) >= 0.2; };
  const noTema = (p, s) => [...p.regras].every((x) => s.has(curta(x)));
  for (const p of problemas) p.relacionados = problemas.filter((q) => q !== p).map((q) => { const motivo = mesmos(p, q) ? r.mesmoElemento : partilha(blocos.get(p), blocos.get(q)) ? r.tapadoPor : TEMAS.some(([, s]) => noTema(p, s) && noTema(q, s)) ? r.mesmoTema : ''; return motivo && { id: q.ids[0], codigo: q.codigo, nome: q.nome, estado: q.estado, motivo }; }).filter(Boolean);
  const de = (c) => problemas.filter((p) => p.classe === c), confirmados = de('confirmado'), fortes = de('forte'), restantes = de('validar'), alarmes = de('alarme'), validar = [...fortes, ...restantes];

  // ---------- testes de teclado, ampliação e leitor de ecrã: resultado e só o que se encontrou
  // Achado: { classe, estado, texto, id?, anuncio? }. O que não vem de um problema já classificado é sempre «por confirmar»
  const deRegras = (regras) => problemas.filter((p) => [...p.regras].some((x) => regras.has(x))).map((p) => ({ classe: p.classe, estado: p.estado, id: p.ids[0], texto: p.nome }));
  // Um elemento sem nome que já tem ficha aparece com o estado dessa ficha: o mesmo elemento nunca tem dois estados
  const donoDoNome = new Map(), porHtml = new Map(); for (const p of problemas) if ([...p.regras].some((x) => DE_NOME.test(x))) for (const o of p.e.ocs) { for (const h of [o.html, ...(o.otras || []).map((q) => q.html)]) if (h) porHtml.set(h, p); for (const i of o.paginas) { const outra = (o.otras || []).find((x) => x.pagina === i), k = `${i}|${outra ? outra.xpath : o.xpath}`; if (o.xpath && (!donoDoNome.has(k) || p.confirmado)) donoDoNome.set(k, p); } }
  const dono = (pagina, f) => (f.xpath && ['sem-nome', 'endereco'].includes(f.aviso || f.indicio) && (donoDoNome.get(`${pagina}|${f.xpath}`) || (f.html && porHtml.get(f.html)))) || null;
  const indicio = (texto, extra) => ({ classe: 'validar', estado: r.estados.validar, texto, ...extra });
  // O que correu sai do registo de execução: «feita» se correu alguma regra do teste; completa se correram todas e nenhuma ficou a meio
  const execucao = (regras) => { const m = new Map(); for (const x of datos.ejecucion || []) if (x.pagina != null && regras.has(x.regla)) { const p = m.get(x.pagina) || { regras: new Set(), cortada: false }; p.regras.add(x.regla); if (x.n && x.n.truncado) p.cortada = true; m.set(x.pagina, p); } return { feitas: [...m.keys()], parciais: [...m].filter(([, p]) => p.cortada || p.regras.size < regras.size).map(([k]) => k) }; };
  const unir = (...l) => [...new Set(l.flat())].sort((a, b) => a - b);
  // Uma parte por fazer nunca se apresenta como resultado limpo
  const PORCLASSE = ['confirmado', 'forte', 'validar', 'alarme'], prova = (nome, feitas, parciais, soltos, notas = [], mais = null) => {
    const achados = [...soltos].sort((a, b) => PORCLASSE.indexOf(a.classe) - PORCLASSE.indexOf(b.classe));
    const faltam = analisadas.filter((i) => !feitas.includes(i)), falhas = [...(feitas.length && faltam.length ? [r.naoFeitoEm(emPaginas(faltam))] : []), ...(parciais.length ? [r.cortadoEm(emPaginas(parciais))] : [])];
    const nc = achados.filter((a) => a.classe === 'confirmado').length, estado = nc ? 'confirmados' : achados.length ? 'indicios' : !feitas.length ? 'naoFeito' : falhas.length ? 'incompleto' : 'limpo';
    return { nome, estado, resultado: r.provas[estado], achados, mais, falhas, notas, vistas: [] };
  };
  // A mesma observação em várias páginas diz-se uma vez
  const juntarPaginas = (l) => { const m = new Map(); for (const [p, x] of l) m.set(x, [...(m.get(x) || []), p]); return [...m].map(([x, ps]) => indicio(`${emPaginas(ps)}: ${x}`)); };
  const teclados = datos.teclados || [], execT = execucao(DE_TECLADO), execA = execucao(DE_AMPLIACAO);
  const comFicha = (l) => { const ids = new Set(l.map((p) => p.ids[0])); return problemas.filter((p) => ids.has(p.ids[0]) && !TAMBEM_TECLADO.has([...p.regras][0])).map((p) => ({ classe: p.classe, estado: p.estado, id: p.ids[0], texto: p.nome })); };
  const teclado = prova(r.teclado, execT.feitas, unir(execT.parciais, teclados.filter((k) => k.cortado).map((k) => k.pagina)), [...deRegras(TAMBEM_TECLADO), ...comFicha(teclados.flatMap((k) => k.pasos.map((f) => dono(k.pagina, f)).filter(Boolean))),
    ...juntarPaginas(teclados.flatMap((k) => { const n = k.pasos.filter((f) => f.aviso === 'sem-nome' && !dono(k.pagina, f)).length; return [k.pasos.length ? '' : r.semFoco, k.cambio && !problemas.some((p) => p.regras.has('playwright:cambio-al-foco')) ? t.extra.cambio : '', n ? r.focoSemNome(n) : ''].filter(Boolean).map((x) => [k.pagina, x]); }))]);
  const escalas = (datos.escalas || []).filter((e) => e.vistas.length), desborda = new Map();
  for (const e of escalas) for (const v of e.vistas) if (v.id !== 'base' && v.desborda) desborda.set(v.id, [...(desborda.get(v.id) || []), `${nomPag(e.pagina)} (${v.desborda} px)`]);
  const ampliacao = prova(r.ampliacao, execA.feitas, execA.parciais, [...deRegras(DE_AMPLIACAO), ...[...desborda].map(([v, l]) => indicio(r.desborda(t.extra.vistas[v], l.join(', '))))]);
  // Capturas das vistas ampliadas: só ligações, para não repetir imagens
  ampliacao.vistas = escalas.map((e) => ({ texto: r.capturas(nomPag(e.pagina)), ligacoes: (paginas[e.pagina].escala || []).map((c) => { const v = e.vistas.find((x) => x.id === c.id); return { archivo: c.archivo, texto: t.extra.vistas[c.id], nota: v && c.id !== 'base' && v.cortados ? r.cortados(v.cortados) : '' }; }) })).filter((x) => x.ligacoes.length);
  if (ampliacao.vistas.length) ampliacao.notas.push(r.explicaCapturas);
  // Leitor de ecrã: diz-se sempre se o resultado é do NVDA, do VoiceOver ou do simulador. Anúncios iguais contam uma vez, com o número de vezes e as páginas
  const lr = reais(datos).map((l) => ({ ...l, sem: analisadas.filter((i) => !l.lidas.some((p) => p.pagina === i)) })), virtuais = datos.lecturas || [];
  const leituras = [...virtuais.map((l) => ({ fonte: r.simulador, pagina: l.pagina, cortado: l.cortado, l: l.indicios })), ...lr.flatMap((q) => q.lidas.map((p) => ({ fonte: q.nome, pagina: p.pagina, cortado: p.cortado, l: [...p.lectura, ...p.tabulacion].filter((f) => f.indicio) })))];
  const anuncios = new Map();
  const donos = []; for (const x of leituras) for (const f of x.l) { const d = dono(x.pagina, f); if (d) { donos.push(d); continue; } const lido = f.indicio === 'sem-nome' && textoProprio(f.html), k = `${x.fonte}|${f.indicio}|${f.frase}|${lido}`, a = anuncios.get(k) || { ...f, lido, fonte: x.fonte, n: 0, paginas: new Set() }; a.n++; a.paginas.add(x.pagina); anuncios.set(k, a); }
  const as = [...anuncios.values()].sort((a, b) => (a.fonte === r.simulador) - (b.fonte === r.simulador) || b.n - a.n);
  const leitor = prova(r.leitor, unir(leituras.map((x) => x.pagina)), unir(leituras.filter((x) => x.cortado).map((x) => x.pagina), unir(lr.flatMap((q) => q.sem), [])),
    [...comFicha(donos), ...as.slice(0, MAX_INDICIOS).map((a) => indicio(`${a.lido ? r.indicioComTexto(descrever(a.html, idioma)) : r.indicios[a.indicio]} (${r.vezes(a.n)}; ${emPaginas([...a.paginas].sort((x, y) => x - y))})`, { fonte: a.fonte, anuncio: a.frase, ...(a.lido ? { classe: 'alarme', estado: r.estados.alarme } : {}) }))],
    lr.length ? lr.flatMap(({ nome, dados: nv, lidas: comNvda, sem }) => [...(comNvda.length ? [r.leitorLeu(nome, comNvda.length, comNvda.reduce((n, p) => n + p.lectura.length + p.tabulacion.length, 0), comNvda.reduce((n, p) => n + [...p.lectura, ...p.tabulacion].filter((f) => f.indicio).length, 0))] : []), ...(nv.erro ? [`${r.leitorErro(nome)}: ${traduzirLimite(nv.erro, idioma)}`] : []), ...nv.paginas.filter((p) => p.erro).map((p) => `${r.leitorErro(nome)}: ${nomPag(p.pagina)} (${p.erro})`), ...(sem.length ? [r.semLeitor(nome, nomes(sem))] : [])]) : [virtuais.length ? r.soSimulador : t.extra.nvn], as.length > MAX_INDICIOS ? r.maisAnuncios(as.length - MAX_INDICIOS, t.leitor.l) : null);

  // ---------- critérios: os 55, cada um num só estado
  const fichasDe = (id) => problemas.filter((p) => p.idsCriterios.includes(id));
  const criterios = [...datos.criterios].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })).map((c) => ({ id: c.id, chave: c.estado, nome: `${c.id} ${c.nombre[idioma]}`, nivel: POR_ID[c.id].nivel, estado: t.estadosCriterio[c.estado], como: GUIA[c.id][idioma], tarefa: TAREFA_DE[c.id], codigos: fichasDe(c.id).map((p) => ({ id: p.ids[0], codigo: p.codigo })), notaCompleta: [faltanTexto(c, paginas, t), c.truncado ? r.parte : ''].filter(Boolean).join(' ') }));
  // Quase sempre falta o mesmo em muitos critérios: o motivo diz-se uma vez, numerado
  const vezesNota = new Map(); for (const c of criterios) if (c.notaCompleta) vezesNota.set(c.notaCompleta, (vezesNota.get(c.notaCompleta) || 0) + 1);
  const notas = [...vezesNota].filter(([x, n]) => n > 2 && x !== r.parte).map(([x]) => x); for (const c of criterios) c.nota = notas.includes(c.notaCompleta) ? r.verNota(notas.indexOf(c.notaCompleta) + 1) : c.notaCompleta;
  const porEstado = ORDEM_ESTADOS.map((k) => ({ chave: k, titulo: t.estadosCriterio[k], criterios: criterios.filter((c) => c.chave === k) })).filter((g) => g.criterios.length);
  // Precisam de uma pessoa todos menos os que têm problemas confirmados e os que passaram os testes automáticos
  const rever = criterios.filter((c) => !['con-errores', 'sin-errores-auto'].includes(c.chave)), porTarefa = Object.keys(TAREFAS).map((k) => ({ chave: k, titulo: r.tarefas[k], criterios: rever.filter((c) => c.tarefa === k) })).filter((g) => g.criterios.length);
  const somaRever = porEstado.filter((g) => !['con-errores', 'sin-errores-auto'].includes(g.chave)).map((g) => r.somaEstados[g.chave](g.criterios.length)).join(', ');
  const comFalhas = criterios.filter((c) => c.chave === 'con-errores');

  // ---------- página a página
  // Só os códigos que existem mesmo naquela página: uma ficha pode juntar vários
  const naPagina = (l, i) => l.flatMap((p) => p.e.gs.filter((g) => g.paginas.includes(i)).map((g) => g.id)), linhaPagina = (nome, i) => ({ nome, confirmados: naPagina(confirmados, i), validar: naPagina(validar, i), alarmes: naPagina(alarmes, i) });
  const porPagina = analisadas.map((i) => linhaPagina(nomPag(i), i)); if (problemas.some((p) => p.paginas.includes(null))) porPagina.push(linhaPagina(r.entrePaginas, null));
  // Limites: iguais em várias páginas dizem-se uma vez
  const limites = traduzirLimites([...(datos.avisosPagina || []).flatMap((a) => (a.limites || []).map((x) => ({ pagina: a.pagina, texto: x }))), ...(datos.limitesGenerales || []).map((x) => ({ pagina: null, texto: x }))], idioma).map((l) => ({ onde: emPaginas(l.paginas), texto: l.texto }));

  // ---------- conclusão
  const C = r.conclusao, nPag = analisadas.length, incompleta = !!datos.resumen.incompleta;
  const veredicto = confirmados.length ? C.falha(confirmados.length, comFalhas.length, comFalhas.map((c) => c.id).join(', ')) : C.semFalha;
  const conclusao = { podeDizer: [veredicto, C.ambito(nPag)], naoPode: [validar.length && C.validar(validar.length), C.cumpre, incompleta ? C.incompleta : limites.length && C.limitada, C.resto].filter(Boolean), passos: [confirmados.length && C.p1(confirmados.length), validar.length && C.p2(validar.length, fortes.length), rever.length && C.p3(rever.length), confirmados.length && C.p4].filter(Boolean) };
  const contagem = { confirmados: confirmados.length, validar: validar.length, fortes: fortes.length, alarmes: alarmes.length, rever: rever.length };
  return { t, r, completo, problemas, confirmados, fortes, restantes, validar, alarmes, contagem, provas: [teclado, ampliacao, leitor], criterios, porEstado, rever, porTarefa, notas, parciais: criterios.filter((c) => c.chave === 'con-errores' && c.notaCompleta), somaRever, porPagina, limites, analisadas, nomPag, emPaginas, veredicto, conclusao, situacao: incompleta ? r.parcial : limites.length ? r.comLimites : r.completa };
}

module.exports = { modelo, faltanTexto, traduzir };
