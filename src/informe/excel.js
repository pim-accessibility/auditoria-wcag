'use strict';
// Excel: primeiro o resumo, B, C, C4 e os testes, com o mesmo conteúdo do relatório (modelo.js); depois o detalhe técnico, com uma linha por problema e página, por ocorrência e por resultado bruto.
const ExcelJS = require('exceljs');
const TEXTOS = require('./textos');
const { reais } = require('../motores/nvda');
const { POR_ID } = require('../mapeo');
const { nombreRegla, linhasIncompleta, faltanTexto } = require('./html');
const { modelo } = require('./modelo');
const { descrever, zona } = require('./elemento');
const { motivo: motivoFalha } = require('../carregar');
const GUIA = require('../../config/guia.json');
const { buscar: buscarEvidencia } = require('../evidencias');

const ESTILO = { alignment: { vertical: 'top', wrapText: true } };

async function generar({ datos, paginas, idioma, proyecto, fecha, versiones, ruta, evidencias: ev = {} }) {
  const t = TEXTOS[idioma];
  const { problemas, criterios, registro, ejecucion, resumen } = datos;
  const nomPag = (i) => (i == null ? t.varias : paginas[i].nombre);
  const m = modelo({ datos, paginas, idioma, evidencias: ev }), { r } = m;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'auditoria-wcag'; wb.created = new Date();

  const hoja = (nombre, columnas, filas) => {
    const h = wb.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 1 }] });
    h.columns = columnas.map(([header, key, width]) => ({ header, key, width: width || 18 }));
    h.getRow(1).font = { bold: true }; h.getRow(1).alignment = { vertical: 'top', wrapText: true };
    // O Excel não abre células com mais de 32 767 caracteres
    for (const f of filas) h.addRow(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, typeof v === 'string' && v.length > 32000 ? `${v.slice(0, 32000)}…` : v])));
    // Todas as células partilham o mesmo objeto de estilo: o ExcelJS só o converte uma vez
    h.eachRow((row, i) => { if (i > 1) { row.alignment = ESTILO.alignment; row.eachCell((c) => { c.style = ESTILO; }); } });
    h.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columnas.length } };
    return h;
  };
  const lista = (h, col, valores) => { for (let i = 2; i <= Math.max(h.rowCount, 2); i++) h.getCell(`${col}${i}`).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${valores.join(',')}"`] }; };

  // Letra da coluna com esta chave: as listas de opções não dependem da ordem das colunas
  const letra = (h, chave) => h.getColumn(chave).letter;
  // Resumo: os mesmos números do relatório
  const c = m.contagem, ligacao = (f) => (f ? { text: f, hyperlink: f } : '');
  hoja(t.excel.resumen, [['', 'k', 44], ['', 'v', 90]], [
    ...(resumen.incompleta ? [{ k: t.incompleta.t.toUpperCase(), v: `${t.incompleta.x}\n${linhasIncompleta(datos, paginas, t).map((l) => l.join(': ')).join('\n')}`.slice(0, 32000) }, { k: '', v: '' }] : []),
    { k: t.proyecto, v: proyecto }, { k: t.fecha, v: fecha }, { k: t.paginas, v: resumen.paginas }, { k: t.secciones.paginasLista, v: m.analisadas.map((i) => paginas[i].mostrar || paginas[i].url || paginas[i].nombre).join('\n') }, { k: t.leitor.np, v: paginas.filter((p) => p.falha).map((p) => `${p.nombre}: ${motivoFalha(p.falha, idioma)}`).join('\n') || 0 }, { k: r.situacao, v: m.situacao },
    { k: r.estados.confirmado, v: c.confirmados }, { k: r.estados.validar, v: c.validar }, { k: r.estados.forte, v: c.fortes }, { k: r.estados.alarme, v: c.alarmes }, { k: r.grupos.criterios, v: c.rever },
    ...m.porEstado.map((g) => ({ k: `${t.secciones.criterios}: ${g.titulo}`, v: g.criterios.length })), { k: '', v: '' },
    ...m.conclusao.podeDizer.map((x) => ({ k: r.podeDizer, v: x })), ...m.conclusao.naoPode.map((x) => ({ k: r.naoPode, v: x })), ...m.conclusao.passos.map((x, i) => ({ k: r.passos, v: `${i + 1}. ${x}` })), { k: '', v: '' },
    ...m.limites.map((l) => ({ k: r.limites, v: `${l.onde}: ${l.texto}` })), ...r.legenda.map(([a, b]) => ({ k: a, v: b })), { k: '', v: '' }, { k: t.aviso, v: '' }
  ]);

  // B e C: as fichas do relatório, com colunas para a decisão do auditor
  const texto = (x) => (x.lingua ? `${r.original} ${x.texto}` : x.texto), ondeTexto = (p) => [...p.onde.grupos.map((g) => `• ${g.paginas}${g.zona ? `, ${g.zona}` : ''}${g.exemplos.length ? `: ${r.elementos(g.n)}, ${g.exemplos.join(', ')}${g.mais ? `, ${r.mais(g.mais)}` : ''}` : ''}`), ...(p.onde.mais ? [r.mais(p.onde.mais)] : [])].join('\n');
  const relacionados = (p) => p.relacionados.map((q) => `${q.codigo} · ${q.nome} (${q.motivo})`).join('\n');
  // No Excel, o Anexo 2 é a folha das ocorrências
  const daqui = (x) => (typeof x === 'string' ? x.replace(/\b(no|en el|o|el) Anexo 2/g, (q, a) => `${{ no: 'na folha', o: 'a folha', el: 'la hoja' }[a] || 'en la hoja'} «${t.excel.ocurrencias}»`) : x), base = (p0) => Object.fromEntries(Object.entries(linha(p0)).map(([k, v]) => [k, daqui(v)])), linha = (p) => ({ id: p.codigo, nome: p.nome, est: p.estado, crit: p.criterios.join('\n'), sev: t.severidad[p.severidade], onde: ondeTexto(p), n: p.nElementos, casos: p.nCasos, acontece: p.acontece, quem: p.quem.join(' '), evid: p.evidencia.map(texto).join('\n'), test: p.testado.join('\n'), fazer: p.corrigir, prog: p.programar, rel: relacionados(p), cap: ligacao(p.captura.archivo), dec: '', aud: '', data: '', nota: '' });
  const inicio = (nome) => [[r.ids, 'id', 12], [nome, 'nome', 40], [r.estado, 'est', 22]], decisao = [[r.decisao, 'dec', 18], [r.auditor, 'aud', 16], [r.data, 'data', 12], [r.nota, 'nota', 40]], fim = [[r.criterio, 'crit', 34], [r.severidade, 'sev', 11], [r.relacionado, 'rel', 40], [r.programar, 'prog', 44], [t.colCaptura, 'cap', 26], ...decisao], onde = [[r.onde, 'onde', 50], [r.nElementos, 'n', 11], [r.nCasos, 'casos', 11]];
  const hb = hoja(r.folhas.confirmados, [...inicio(r.problema), [r.acontece, 'acontece', 40], [r.afeta, 'quem', 34], ...onde, [r.evidencia, 'evid', 50], [r.testado, 'test', 44], [r.fazer, 'fazer', 44], ...fim], m.confirmados.map(base));
  lista(hb, letra(hb, 'dec'), r.opcoesConfirmado);
  const GRUPO = { forte: r.grupos.forte, validar: r.grupos.validar, alarme: r.grupos.alarme };
  const hv = hoja(r.folhas.confirmar, [[r.grupo, 'grupo', 24], ...inicio(r.pergunta), [r.viu, 'acontece', 40], [r.afetaria, 'quem', 34], ...onde, [r.evidencia, 'evid', 50], [r.testado, 'test', 44], [r.porque, 'porque', 36], [r.verificar, 'passos', 50], [r.confirme, 'conf', 36], [r.afaste, 'afa', 36], [r.fazerSe, 'fazer', 44], ...fim],
    [...m.fortes, ...m.restantes, ...m.alarmes].map((p) => ({ ...base(p), grupo: GRUPO[p.classe], porque: p.porque.join(' '), passos: daqui(p.passos.map((x, i) => `${i + 1}. ${x}`).join('\n')), conf: p.confirme, afa: p.afaste })));
  lista(hv, letra(hv, 'dec'), r.opcoes);
  const hr = hoja(r.folhas.criterios, [[r.tarefa, 'tar', 28], [r.criterio, 'c', 44], [t.col.nivel, 'n', 7], [r.estado, 'e', 36], [r.verificar, 'como', 60], [r.ids, 'ids', 18], [t.col.justificacion, 'm', 44], ...decisao], m.porTarefa.flatMap((g) => g.criterios.map((x) => ({ tar: g.titulo, c: x.nome, n: x.nivel, e: x.estado, como: x.como, ids: x.codigos.map((q) => q.codigo).join(', '), m: x.notaCompleta, dec: '', aud: '', data: '', nota: '' }))));
  lista(hr, letra(hr, 'dec'), r.opcoesCriterio);
  hoja(r.folhas.testes, [[r.prova, 'p', 20], [r.resultado, 'res', 34], [r.estado, 'est', 24], [r.detalheCol, 'd', 90], [t.colCaptura, 'cap', 30]], m.provas.flatMap((p) => {
    const l = [...p.achados.map((a) => ({ est: a.estado, d: a.id ? `${a.id} · ${a.texto}` : a.anuncio ? `${a.fonte}: «${a.anuncio}», ${a.texto}` : a.texto })), ...[p.mais, ...p.falhas, ...p.notas].filter(Boolean).map((d) => ({ d })), ...p.vistas.flatMap((v) => v.ligacoes.map((x) => ({ d: `${v.texto} ${x.texto}${x.nota ? ` (${x.nota})` : ''}`, cap: ligacao(x.archivo) })))];
    return (l.length ? l : [{}]).map((x) => ({ p: p.nome, res: p.resultado, ...x }));
  }));

  // A medição aponta para um lado, mas quem dá o estado é a ficha: a justificação nunca diz outro estado
  const textoSugestao = r.sugestao;
  const sugestaoDe = (p) => p.sugerencias.map((q) => ` (${r.sugestao[q]})`).join('');
  // Do código G à ficha: o mesmo nome e o mesmo estado em todas as folhas
  const fichaDeG = new Map(m.problemas.flatMap((p) => p.ids.map((id) => [id, p]))), estadoDe = (p) => { const f = p.estado !== 'descartado' && fichaDeG.get(p.patron); return f ? f.estado : t.estadosProblema[p.estado]; };
  const numeroDe = new Map(); for (const p of m.problemas) p.e.registos.forEach((o, i) => { for (const q of o.paginas) for (const k of [`${o.g}|${q}|${o.xpath || o.selector || ''}|${o.html || ''}`, `${o.g}|${q}|${o.xpath || o.selector || ''}`]) if (!numeroDe.has(k)) numeroDe.set(k, i + 1); for (const x of o.otras || []) numeroDe.set(`${o.g}|${x.pagina}|${x.xpath || ''}`, i + 1); });

  // Criterios
  const hc = hoja(t.excel.criterios, [[t.col.criterio, 'c', 40], [t.col.nivel, 'n', 7], [t.col.cobertura, 'cob', 15], [t.col.estado, 'e', 32], [t.col.confirmados, 'conf', 11], [t.col.aValidar, 'val', 10], [t.col.descartados, 'des', 11], [t.col.reglas, 'r', 50], [t.col.validacion, 'va', 30], [t.extra.como, 'g', 60], ...(resumen.incompleta ? [[t.incompleta.col, 'f', 50]] : [])],
    criterios.map((c) => ({ c: `${c.id} ${c.nombre[idioma]}`, n: c.nivel, cob: t.cobertura[c.cobertura], e: t.estadosCriterio[c.estado], conf: c.confirmados, val: c.aValidar, des: c.descartados, r: c.reglasEjecutadas.join(', '), va: '', g: GUIA[c.id][idioma], f: faltanTexto(c, paginas, t) })));
  lista(hc, letra(hc, 'va'), idioma === 'es' ? ['Validado: cumple', 'Validado: no cumple', 'No aplica', 'Pendiente'] : ['Validado: cumpre', 'Validado: não cumpre', 'Não se aplica', 'Pendente']);

  // Problemas (campos del informe acordado)
  const filaProblema = (p) => {
    const c0 = POR_ID[p.criterios[0]]; const o = p.ocurrencias[0] || {};
    return {
      id: p.id, pat: p.patron || '', crit: p.criterios.map((c) => `${c} ${POR_ID[c].nombre[idioma]}`).join('\n'), niv: p.nivel, pag: nomPag(p.pagina),
      comp: o.xpath || o.selector || t.sinElementos, prob: p.reglas.map((r) => nombreRegla(r, idioma)).join('\n'), evid: (o.html || '').slice(0, 1000) + (o.medida ? `\n${t.medidaTexto(o.medida)}` : ''),
      imp: c0.impacto[idioma], rec: c0.recomendacion[idioma], sev: t.severidad[p.severidad], est: estadoDe(p), trab: t.estadosTrabajo[p.estadoTrabajo] || '—',
      herr: [...new Set(p.reglas.map((r) => r.herramienta))].join(', '), regla: p.reglas.map((r) => r.regla).join('\n'), ver: [...new Set(p.reglas.map((r) => r.version).filter(Boolean))].join('\n'),
      dec: p.motivos.map((m) => t.motivos[m] || m).join(' ') + sugestaoDe(p), just: p.justificaciones.length ? p.justificaciones[0][idioma] : '', n: p.ocurrencias.length,
      cap: (() => { const f = buscarEvidencia(ev, p.pagina, p.grupo, o.xpath); return f ? { text: f, hyperlink: f } : ''; })()
    };
  };
  const colsProblema = [[t.col.id, 'id', 12], [idioma === 'es' ? 'Patrón' : 'Padrão', 'pat', 9], [t.col.criterio, 'crit', 30], [t.col.nivel, 'niv', 7], [t.col.pagina, 'pag', 24], [t.col.componente, 'comp', 40], [t.col.problema, 'prob', 36], [t.col.evidencia, 'evid', 50], [t.col.impacto, 'imp', 40], [t.col.recomendacion, 'rec', 40], [t.col.severidad, 'sev', 10], [t.col.estado, 'est', 16], [t.estadoTrabajo, 'trab', 14], [t.col.herramienta, 'herr', 14], [t.col.regla, 'regla', 26], [t.col.version, 'ver', 30], [t.col.decision, 'dec', 40], [t.col.justificacion, 'just', 40], [t.col.ocurrencias, 'n', 11], [t.colCaptura, 'cap', 30]];
  const hp = hoja(t.excel.problemas, colsProblema, problemas.filter((p) => p.estado !== 'descartado').map(filaProblema));
  lista(hp, letra(hp, 'sev'), Object.values(t.severidad)); lista(hp, letra(hp, 'trab'), t.listaTrabajo);
  hoja(t.excel.descartados, colsProblema, problemas.filter((p) => p.estado === 'descartado').map(filaProblema));

  // Ocorrências: uma linha por elemento e página, com o código G, o nome e o número que têm no relatório
  hoja(t.excel.ocurrencias, [[r.ids, 'g', 9], [r.problema, 'nome', 40], [r.numero, 'num', 9], [t.col.estado, 'est', 22], [t.col.pagina, 'pag', 30], [r.zona, 'zona', 16], [r.elemento, 'ele', 40], [t.col.criterio, 'crit', 34], [t.col.componente, 'comp', 50], [`${r.codigo} HTML`, 'evid', 60], [t.col.regla, 'regla', 26], [t.col.decision, 'dec', 40], [t.col.medida, 'med', 40], [t.col.fuentes, 'fue', 60], [t.col.id, 'id', 12]],
    problemas.flatMap((p) => { const f = p.estado !== 'descartado' ? fichaDeG.get(p.patron) : null; return p.ocurrencias.map((o0) => { const o = m.completo({ ...o0, paginas: [p.pagina] }), x = o.xpath || o.selector || '', k = `${p.patron}|${p.pagina}|${x}`; return { g: p.patron || '', nome: f ? f.nome : nombreRegla(p.reglas[0], idioma), num: f ? numeroDe.get(`${k}|${o.html || ''}`) || numeroDe.get(`${k}|${o0.html || ''}`) || numeroDe.get(k) || '' : '', est: estadoDe(p), pag: nomPag(p.pagina), zona: p.pagina == null ? '' : zona(o, idioma), ele: descrever(o.html, idioma, !f || f.nomeEmCausa) || t.sinElementos, crit: p.criterios.map((c) => `${c} ${POR_ID[c].nombre[idioma]} (${POR_ID[c].nivel})`).join('\n'), comp: x, evid: (o.html || '').slice(0, 1500), regla: [...new Set(o.fuentes.map((q) => q.regla))].join('\n'), dec: p.motivos.map((q) => t.motivos[q] || q).join(' ') + sugestaoDe(p), med: o.medida ? t.medidaTexto(o.medida) : '', fue: o.fuentes.map((q) => `${q.herramienta} ${q.regla} [${q.resultado || ''}]: ${q.mensaje || ''}`).join('\n'), id: p.id }; }); }));

  // Buenas prácticas
  hoja(t.excel.bp, [[t.col.pagina, 'pag', 24], [t.col.herramienta, 'h', 12], [t.col.regla, 'r', 22], [t.col.problema, 'n', 40], [t.col.decision, 'd', 40], [t.col.componente, 'c', 50], [t.col.evidencia, 'e', 60]],
    registro.filter((r) => r.decision.estado === 'buena-practica').map((r) => ({ pag: nomPag(r.pagina), h: r.herramienta, r: r.regla, n: r.nombreRegla, d: t.motivos[r.decision.motivo], c: r.elemento.xpath || r.elemento.selector || '', e: (r.elemento.html || '').slice(0, 1000) })));

  // Registro completo: cada resultado bruto con su decisión
  hoja(t.excel.registro, [['ID', 'id', 10], [t.col.pagina, 'pag', 22], [t.col.herramienta, 'h', 11], [t.col.version, 'v', 30], [t.col.regla, 'r', 22], [t.col.problema, 'n', 36], ['ACT', 'act', 9], [t.col.resultado, 'ver', 10], ['Código', 'cod', 8], [t.col.mensaje, 'msg', 50], [t.col.criterio, 'crit', 14], ['Vía', 'via', 8], [t.col.decision, 'dec', 16], [t.col.justificacion, 'mot', 50], [t.col.sugerencia, 'sug', 30], [t.col.id + ' problema', 'prob', 12], ['XPath', 'xp', 50], [t.col.evidencia, 'html', 60], [t.col.medida, 'med', 40]],
    registro.map((r) => ({ id: r.id, pag: nomPag(r.pagina), h: r.herramienta, v: r.version, r: r.regla, n: r.nombreRegla, act: r.act || '', ver: (t.veredictos || {})[r.veredicto] || r.veredicto, cod: r.codigoResultado || '', msg: (r.mensaje || '').slice(0, 1000), crit: (r.criterios || []).join(', '), via: r.viaCriterio === 'regla' ? t.viaRegra : r.viaCriterio || '', dec: r.decision.estado === 'buena-practica' ? t.secciones.bp : t.estadosProblema[r.decision.estado], mot: (t.motivos[r.decision.motivo] || r.decision.motivo) + (r.decision.justificacion ? ' ' + r.decision.justificacion[idioma] : '') + (r.decision.categoria ? ` [${r.decision.categoria}]` : ''), sug: r.decision.sugerencia ? textoSugestao[r.decision.sugerencia] : '', prob: r.problema || '', xp: r.elemento.xpath || r.elemento.selector || '', html: (r.elemento.html || '').slice(0, 1500), med: r.medida ? t.medidaTexto(r.medida) : '' })));

  // Lector de pantalla virtual: transcripción completa, con los indicios marcados
  if ((datos.lecturas || []).length) hoja(t.leitor.l, [[t.col.pagina, 'pag', 24], ['N', 'n', 7], [t.leitor.an, 'f', 60], [t.leitor.tp, 'i', 36], [t.col.componente, 'x', 50], [t.col.evidencia, 'h', 60]],
    datos.lecturas.flatMap((l) => l.frases.map((f, k) => ({ pag: nomPag(l.pagina), n: k + 1, f: f.frase, i: f.indicio ? (f.indicio === 'sem-nome' ? t.leitor.sn : f.indicio === 'endereco' ? t.leitor.ed : t.leitor.ng) : '', x: f.xpath || '', h: f.html || '' }))));

  const x = t.extra; const AVISO = { ordem: x.ordem, invisivel: x.invisivel, retirado: x.retirado, 'sem-nome': x.semnome };
  if ((datos.teclados || []).length) hoja(x.tec, [[t.col.pagina, 'pag', 24], ['N', 'n', 7], [x.papel, 'p', 16], [x.nom, 'nom', 50], [x.avi, 'a', 18], ['XPath', 'x', 60]],
    datos.teclados.flatMap((k) => k.pasos.map((f, i) => ({ pag: nomPag(k.pagina), n: i + 1, p: f.papel, nom: f.nombre, a: f.aviso ? AVISO[f.aviso] : '', x: f.xpath }))));
  for (const { nome, dados } of reais(datos)) if (dados.paginas.length) hoja(nome, [[t.col.pagina, 'pag', 24], [x.vis, 'v', 22], ['N', 'n', 7], [t.leitor.an, 'f', 70], [t.leitor.tp, 'i', 36]],
    dados.paginas.flatMap((p) => [[x.nvl, p.lectura], [x.nvt, p.tabulacion], [nome === 'NVDA' ? x.nvh : x.voh, p.titulos.map((f) => ({ frase: f }))]].flatMap(([v, l]) => l.map((f, i) => ({ pag: nomPag(p.pagina), v, n: i + 1, f: f.frase, i: f.indicio ? (f.indicio === 'sem-nome' ? t.leitor.sn : f.indicio === 'endereco' ? t.leitor.ed : t.leitor.ng) : '' })))));

  // Reglas ejecutadas (para saber qué se probó realmente)
  hoja(t.excel.ejecucion, [[t.col.pagina, 'pag', 24], [t.col.herramienta, 'h', 11], [t.col.regla, 'r', 28], [t.col.criterio, 'c', 16], [t.col.resultado, 'res', 14], ['N', 'n', 40]],
    ejecucion.map((e) => ({ pag: nomPag(e.pagina), h: e.herramienta, r: e.regla, c: (e.criterios || []).join(', '), res: e.resultado, n: JSON.stringify(e.n || {}) })));

  hoja(t.excel.versiones, [['', 'k', 30], ['', 'v', 70]], [
    { k: 'QualWeb', v: `${versiones.qualweb} · playwright-driver ${versiones.driver}` }, { k: 'axe-core', v: versiones.axe }, { k: 'Playwright', v: versiones.playwright }, { k: 'auditoria-wcag', v: versiones.herramienta },
    ...(versiones.regeneracion ? [{ k: `auditoria-wcag (${idioma === 'es' ? 'informe generado de nuevo' : 'relatório gerado de novo'})`, v: `${versiones.regeneracion.herramienta} · ${versiones.regeneracion.fecha}` }] : [])
  ]);

  await wb.xlsx.writeFile(ruta);
}

module.exports = { generar };
