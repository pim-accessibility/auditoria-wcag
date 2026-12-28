'use strict';
// Excel: primeiro as cinco secções do relatório, com o mesmo conteúdo (modelo.js); depois o detalhe técnico, com uma linha por problema e página, por ocorrência e por resultado bruto.
const ExcelJS = require('exceljs');
const TEXTOS = require('./textos');
const { POR_ID } = require('../mapeo');
const { nombreRegla, linhasIncompleta, faltanTexto } = require('./html');
const { modelo } = require('./modelo');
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
    for (const f of filas) h.addRow(f);
    // Todas as células partilham o mesmo objeto de estilo: o ExcelJS só o converte uma vez
    h.eachRow((row, i) => { if (i > 1) { row.alignment = ESTILO.alignment; row.eachCell((c) => { c.style = ESTILO; }); } });
    h.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columnas.length } };
    return h;
  };
  const lista = (h, col, valores) => { for (let i = 2; i <= Math.max(h.rowCount, 2); i++) h.getCell(`${col}${i}`).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${valores.join(',')}"`] }; };

  // Resumen
  hoja(t.excel.resumen, [['', 'k', 44], ['', 'v', 60]], [
    ...(resumen.incompleta ? [{ k: t.incompleta.t.toUpperCase(), v: `${t.incompleta.x}\n${linhasIncompleta(datos, paginas, t).map((l) => l.join(': ')).join('\n')}`.slice(0, 32000) }, { k: '', v: '' }] : []),
    { k: t.proyecto, v: proyecto }, { k: t.fecha, v: fecha }, { k: t.paginas, v: resumen.paginas }, { k: t.leitor.np, v: paginas.filter((p) => p.falha).map((p) => `${p.nombre}: ${motivoFalha(p.falha, idioma)}`).join('\n') || 0 },
    ...(resumen.incompleta ? [] : (datos.avisosPagina || []).filter((a) => (a.limites || []).length).map((a) => ({ k: `${t.incompleta.lim}: ${nomPag(a.pagina)}`, v: a.limites.join('\n') }))),
    { k: t.secciones.confirmados, v: m.confirmados.length }, { k: r.porValidar, v: m.validar.length }, { k: r.titulos.naoTestados, v: m.naoTestados.length },
    { k: '', v: '' }, { k: t.aviso, v: '' }
  ]);

  // As outras secções do relatório, com o mesmo conteúdo
  const ligacao = (f) => (f ? { text: f, hyperlink: f } : '');
  hoja(r.titulos.problemas, [[r.ids, 'id', 14], [r.soProblema, 'nome', 40], [r.estado, 'est', 18], [r.criterio, 'crit', 36], [r.onde, 'onde', 50], [`${r.errado} / ${r.verificar}`, 'que', 60], [r.fazer, 'fazer', 50], [t.colCaptura, 'cap', 30]],
    [...m.confirmados, ...m.validar].map((p) => ({ id: p.ids.join(', '), nome: p.nome, est: r.estados[p.estado], crit: p.criterios.join('\n'), onde: [p.paginas, ...p.elementos.map((x) => `• ${x}`)].join('\n'), que: [...p.que, ...p.notas].join('\n'), fazer: p.fazer, cap: ligacao(p.captura && p.captura.archivo) })));
  hoja(r.titulos.testes, [[r.prova, 'p', 20], [r.resultado, 'res', 34], [r.estado, 'est', 18], [r.detalheCol, 'd', 90], [t.colCaptura, 'cap', 30]], m.provas.flatMap((p) => {
    const l = [...p.achados.map((a) => ({ est: r.estados[a.estado], d: a.id ? `${a.id} · ${a.texto}` : a.anuncio ? `${a.fonte}: «${a.anuncio}», ${a.texto}` : a.texto })), ...[p.mais, ...p.falhas, ...p.notas].filter(Boolean).map((d) => ({ d })), ...p.vistas.flatMap((v) => v.ligacoes.map((x) => ({ d: `${v.texto} ${x.texto}${x.nota ? ` (${x.nota})` : ''}`, cap: ligacao(x.archivo) })))];
    return (l.length ? l : [{}]).map((x) => ({ p: p.nome, res: p.resultado, ...x }));
  }));
  hoja(t.excel.limpos, [[r.criterio, 'c', 50], [r.notaCol, 's', 50], [t.col.justificacion, 'm', 60]], m.semProblemas.flatMap((g) => g.criterios.map((c) => ({ c, s: g.titulo, m: g.motivo || '' }))));
  hoja(t.excel.naoTestados, [[r.criterio, 'c', 50], [r.estado, 'e', 20]], m.naoTestados.map((c) => ({ c, e: t.estadosCriterio['no-testado'] })));

  // Criterios
  const hc = hoja(t.excel.criterios, [[t.col.criterio, 'c', 40], [t.col.nivel, 'n', 7], [t.col.cobertura, 'cob', 15], [t.col.estado, 'e', 32], [t.col.confirmados, 'conf', 11], [t.col.aValidar, 'val', 10], [t.col.descartados, 'des', 11], [t.col.reglas, 'r', 50], [t.col.validacion, 'va', 30], [t.extra.como, 'g', 60], ...(resumen.incompleta ? [[t.incompleta.col, 'f', 50]] : [])],
    criterios.map((c) => ({ c: `${c.id} ${c.nombre[idioma]}`, n: c.nivel, cob: t.cobertura[c.cobertura], e: t.estadosCriterio[c.estado], conf: c.confirmados, val: c.aValidar, des: c.descartados, r: c.reglasEjecutadas.join(', '), va: '', g: GUIA[c.id][idioma], f: faltanTexto(c, paginas, t) })));
  lista(hc, 'I', idioma === 'es' ? ['Validado: cumple', 'Validado: no cumple', 'No aplica', 'Pendiente'] : ['Validado: cumpre', 'Validado: não cumpre', 'Não se aplica', 'Pendente']);

  // Problemas (campos del informe acordado)
  const filaProblema = (p) => {
    const c0 = POR_ID[p.criterios[0]]; const o = p.ocurrencias[0] || {};
    return {
      id: p.id, pat: p.patron || '', crit: p.criterios.map((c) => `${c} ${POR_ID[c].nombre[idioma]}`).join('\n'), niv: p.nivel, pag: nomPag(p.pagina),
      comp: o.xpath || o.selector || t.sinElementos, prob: p.reglas.map((r) => nombreRegla(r, idioma)).join('\n'), evid: (o.html || '').slice(0, 1000) + (o.medida ? `\n${t.medidaTexto(o.medida)}` : ''),
      imp: c0.impacto[idioma], rec: c0.recomendacion[idioma], sev: t.severidad[p.severidad], est: t.estadosProblema[p.estado], trab: t.estadosTrabajo[p.estadoTrabajo] || '—',
      herr: [...new Set(p.reglas.map((r) => r.herramienta))].join(', '), regla: p.reglas.map((r) => r.regla).join('\n'), ver: [...new Set(p.reglas.map((r) => r.version).filter(Boolean))].join('\n'),
      dec: p.motivos.map((m) => t.motivos[m] || m).join(' ') + p.sugerencias.map((s) => ' ' + t.sugerencias[s]).join(''), just: p.justificaciones.length ? p.justificaciones[0][idioma] : '', n: p.ocurrencias.length,
      cap: (() => { const f = buscarEvidencia(ev, p.pagina, p.grupo, o.xpath); return f ? { text: f, hyperlink: f } : ''; })()
    };
  };
  const colsProblema = [[t.col.id, 'id', 12], [idioma === 'es' ? 'Patrón' : 'Padrão', 'pat', 9], [t.col.criterio, 'crit', 30], [t.col.nivel, 'niv', 7], [t.col.pagina, 'pag', 24], [t.col.componente, 'comp', 40], [t.col.problema, 'prob', 36], [t.col.evidencia, 'evid', 50], [t.col.impacto, 'imp', 40], [t.col.recomendacion, 'rec', 40], [t.col.severidad, 'sev', 10], [t.col.estado, 'est', 16], [t.estadoTrabajo, 'trab', 14], [t.col.herramienta, 'herr', 14], [t.col.regla, 'regla', 26], [t.col.version, 'ver', 30], [t.col.decision, 'dec', 40], [t.col.justificacion, 'just', 40], [t.col.ocurrencias, 'n', 11], [t.colCaptura, 'cap', 30]];
  const hp = hoja(t.excel.problemas, colsProblema, problemas.filter((p) => p.estado !== 'descartado').map(filaProblema));
  lista(hp, 'K', Object.values(t.severidad)); lista(hp, 'M', t.listaTrabajo);
  hoja(t.excel.descartados, colsProblema, problemas.filter((p) => p.estado === 'descartado').map(filaProblema));

  // Ocurrencias
  hoja(t.excel.ocurrencias, [[t.col.id, 'id', 12], [t.col.estado, 'est', 16], [t.col.pagina, 'pag', 24], [t.col.componente, 'comp', 50], [t.col.evidencia, 'evid', 60], [t.col.medida, 'med', 40], [t.col.fuentes, 'fue', 60]],
    problemas.flatMap((p) => p.ocurrencias.map((o) => ({ id: p.id, est: t.estadosProblema[p.estado], pag: nomPag(p.pagina), comp: o.xpath || o.selector || '', evid: (o.html || '').slice(0, 1500), med: o.medida ? t.medidaTexto(o.medida) : '', fue: o.fuentes.map((f) => `${f.herramienta} ${f.regla} [${f.resultado || ''}]: ${f.mensaje || ''}`).join('\n') }))));

  // Buenas prácticas
  hoja(t.excel.bp, [[t.col.pagina, 'pag', 24], [t.col.herramienta, 'h', 12], [t.col.regla, 'r', 22], [t.col.problema, 'n', 40], [t.col.decision, 'd', 40], [t.col.componente, 'c', 50], [t.col.evidencia, 'e', 60]],
    registro.filter((r) => r.decision.estado === 'buena-practica').map((r) => ({ pag: nomPag(r.pagina), h: r.herramienta, r: r.regla, n: r.nombreRegla, d: t.motivos[r.decision.motivo], c: r.elemento.xpath || r.elemento.selector || '', e: (r.elemento.html || '').slice(0, 1000) })));

  // Registro completo: cada resultado bruto con su decisión
  hoja(t.excel.registro, [['ID', 'id', 10], [t.col.pagina, 'pag', 22], [t.col.herramienta, 'h', 11], [t.col.version, 'v', 30], [t.col.regla, 'r', 22], [t.col.problema, 'n', 36], ['ACT', 'act', 9], [t.col.resultado, 'ver', 10], ['Código', 'cod', 8], [t.col.mensaje, 'msg', 50], [t.col.criterio, 'crit', 14], ['Vía', 'via', 8], [t.col.decision, 'dec', 16], [t.col.justificacion, 'mot', 50], [t.col.sugerencia, 'sug', 30], [t.col.id + ' problema', 'prob', 12], ['XPath', 'xp', 50], [t.col.evidencia, 'html', 60], [t.col.medida, 'med', 40]],
    registro.map((r) => ({ id: r.id, pag: nomPag(r.pagina), h: r.herramienta, v: r.version, r: r.regla, n: r.nombreRegla, act: r.act || '', ver: r.veredicto, cod: r.codigoResultado || '', msg: (r.mensaje || '').slice(0, 1000), crit: (r.criterios || []).join(', '), via: r.viaCriterio || '', dec: r.decision.estado === 'buena-practica' ? t.secciones.bp : t.estadosProblema[r.decision.estado], mot: (t.motivos[r.decision.motivo] || r.decision.motivo) + (r.decision.justificacion ? ' ' + r.decision.justificacion[idioma] : '') + (r.decision.categoria ? ` [${r.decision.categoria}]` : ''), sug: r.decision.sugerencia ? t.sugerencias[r.decision.sugerencia] : '', prob: r.problema || '', xp: r.elemento.xpath || r.elemento.selector || '', html: (r.elemento.html || '').slice(0, 1500), med: r.medida ? t.medidaTexto(r.medida) : '' })));

  // Lector de pantalla virtual: transcripción completa, con los indicios marcados
  if ((datos.lecturas || []).length) hoja(t.leitor.l, [[t.col.pagina, 'pag', 24], ['N', 'n', 7], [t.leitor.an, 'f', 60], [t.leitor.tp, 'i', 36], [t.col.componente, 'x', 50], [t.col.evidencia, 'h', 60]],
    datos.lecturas.flatMap((l) => l.frases.map((f, k) => ({ pag: nomPag(l.pagina), n: k + 1, f: f.frase, i: f.indicio ? (f.indicio === 'sem-nome' ? t.leitor.sn : t.leitor.ng) : '', x: f.xpath || '', h: f.html || '' }))));

  const x = t.extra; const AVISO = { ordem: x.ordem, invisivel: x.invisivel, retirado: x.retirado, 'sem-nome': x.semnome };
  if ((datos.teclados || []).length) hoja(x.tec, [[t.col.pagina, 'pag', 24], ['N', 'n', 7], [x.papel, 'p', 16], [x.nom, 'nom', 50], [x.avi, 'a', 18], ['XPath', 'x', 60]],
    datos.teclados.flatMap((k) => k.pasos.map((f, i) => ({ pag: nomPag(k.pagina), n: i + 1, p: f.papel, nom: f.nombre, a: f.aviso ? AVISO[f.aviso] : '', x: f.xpath }))));
  if (datos.nvda && datos.nvda.paginas.length) hoja('NVDA', [[t.col.pagina, 'pag', 24], [x.vis, 'v', 22], ['N', 'n', 7], [t.leitor.an, 'f', 70], [t.leitor.tp, 'i', 36]],
    datos.nvda.paginas.flatMap((p) => [[x.nvl, p.lectura], [x.nvt, p.tabulacion], [x.nvh, p.titulos.map((f) => ({ frase: f }))]].flatMap(([v, l]) => l.map((f, i) => ({ pag: nomPag(p.pagina), v, n: i + 1, f: f.frase, i: f.indicio ? (f.indicio === 'sem-nome' ? t.leitor.sn : t.leitor.ng) : '' })))));

  // Reglas ejecutadas (para saber qué se probó realmente)
  hoja(t.excel.ejecucion, [[t.col.pagina, 'pag', 24], [t.col.herramienta, 'h', 11], [t.col.regla, 'r', 28], [t.col.criterio, 'c', 16], [t.col.resultado, 'res', 14], ['N', 'n', 40]],
    ejecucion.map((e) => ({ pag: nomPag(e.pagina), h: e.herramienta, r: e.regla, c: (e.criterios || []).join(', '), res: e.resultado, n: JSON.stringify(e.n || {}) })));

  hoja(t.excel.versiones, [['', 'k', 30], ['', 'v', 70]], [
    { k: 'QualWeb', v: `${versiones.qualweb} · playwright-driver ${versiones.driver}` }, { k: 'axe-core', v: versiones.axe }, { k: 'Playwright', v: versiones.playwright }, { k: 'auditoria-wcag', v: versiones.herramienta }
  ]);

  await wb.xlsx.writeFile(ruta);
}

module.exports = { generar };
