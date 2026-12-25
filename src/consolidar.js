'use strict';
// Consolidación: cada resultado bruto recibe criterio, decisión y justificación; los iguales se fusionan
// en un problema con varias fuentes. Nada se borra: todo queda en el registro. Nunca se declara conformidad.
const { CRITERIOS, POR_ID, resolverCriterios } = require('./mapeo');

const CONTRASTE = new Set(['qualweb:QW-ACT-R37', 'qualweb:QW-ACT-R76', 'qualweb:QW-WCAG-T31', 'axe:color-contrast', 'axe:color-contrast-enhanced', 'playwright:contraste-pixeles']);
const SEV = { alta: 3, media: 2, baja: 1 };
const CONDICIONES = {
  'siempre': () => true,
  'tabla-aria-con-nombre': (r) => /role=["'](grid|table|treegrid)["']/.test(r.elemento.html || '') && /aria-(labelledby|label)=/.test(r.elemento.html || '')
};

function limpiarHtml(h, base) {
  if (!h) return h;
  let x = h.replace(/ qw-[a-z-]+="[^"]*"/g, '').replace(/ _documentSelector="[^"]*"/g, '');
  if (base) x = x.split(base).join('/');
  return x;
}

function consolidar({ paginas, porPagina, sensibles, descartes, base, nvda }) {
  const registro = [];
  let n = 0;
  const id = (p, k) => `${p}-${String(++n).padStart(4, '0')}`;

  // 1. Registro bruto con XPath canónico
  for (const pp of porPagina) {
    for (const q of pp.qw.resultados) registro.push({ ...q, id: id('R'), elemento: { ...q.elemento, html: limpiarHtml(q.elemento.html, base), xpath: pp.nav.xpaths[q.elemento.selector] || null } });
    for (const x of pp.nav.resultados) registro.push({ ...x, id: id('R'), elemento: { ...x.elemento, html: limpiarHtml(x.elemento.html, base) } });
  }
  // Índice de resultados correctos (para detectar desacuerdos entre herramientas por ID ACT)
  const correctos = new Set();
  for (const pp of porPagina) {
    for (const c of pp.qw.correctos) { const xp = pp.nav.xpaths[c.elemento.selector]; if (xp && c.act) correctos.add(`${c.pagina}|${xp}|${c.act}|qualweb`); }
    for (const c of pp.nav.correctos) if (c.act && c.elemento.xpath) correctos.add(`${c.pagina}|${c.elemento.xpath}|${c.act}|axe`);
  }
  const medidas = Object.fromEntries(porPagina.map((pp) => [pp.indice, pp.nav.medidas || {}]));

  // 2. Decisión por resultado
  for (const r of registro) {
    const m = resolverCriterios(r.criteriosPropios || [], r.act);
    r.criterios = m.criterios; r.viaCriterio = m.via;
    r.medida = r.elemento.xpath && CONTRASTE.has(r.regla) ? medidas[r.pagina][r.elemento.xpath] || null : null;
    if (!m.criterios.length) {
      r.decision = { estado: 'buena-practica', motivo: m.soloAAA ? 'solo-aaa' : m.obsoletos.length ? 'criterio-obsoleto' : 'sin-criterio' };
      continue;
    }
    const cat = sensibles.categorias.find((c) => c.reglas.includes(r.regla) && (!c.condicion || (c.condicion === 'sobre-imagen' && (!r.medida || r.medida.sobreImagen))));
    if (cat) {
      r.decision = { estado: 'validar', motivo: 'regla-sensible', categoria: cat.id };
      if (r.medida) r.decision.sugerencia = r.medida.p90 >= r.medida.minimo ? 'probable-falso-positivo' : 'probable-fallo';
      continue;
    }
    const d = descartes.descartes.find((x) => x.regla === r.regla && CONDICIONES[x.condicion] && CONDICIONES[x.condicion](r));
    if (d) { r.decision = { estado: 'descartado', motivo: 'descarte-configurado', justificacion: d.justificacion, condicion: d.condicion }; continue; }
    if (r.veredicto === 'revisar') { r.decision = { estado: 'validar', motivo: 'herramienta-no-decide' }; continue; }
    // Técnicas WCAG: solo una técnica de fallo (F…) demuestra un incumplimiento. No usar una técnica suficiente (G, H, C, SCR, ARIA) no lo demuestra
    if (r.modulo === 'wcag-techniques' && r.tecnica && !/^F\d/.test(r.tecnica)) { r.decision = { estado: 'validar', motivo: 'tecnica-suficiente', tecnica: r.tecnica }; continue; }
    // Las buenas prácticas del QualWeb con criterio asociado indican un indicio, no un incumplimiento
    if (r.modulo === 'best-practices') { r.decision = { estado: 'validar', motivo: 'regla-buena-practica' }; continue; }
    // Desacuerdo: otra herramienta da correcto el mismo elemento en la misma regla ACT
    const otra = r.herramienta === 'qualweb' ? 'axe' : 'qualweb';
    if (r.act && r.elemento.xpath && correctos.has(`${r.pagina}|${r.elemento.xpath}|${r.act}|${otra}`)) { r.decision = { estado: 'validar', motivo: 'desacuerdo', otra }; continue; }
    // Contraste sin imagen: la medición en píxeles que contradice el fallo pasa a validar
    if (r.medida && r.medida.p90 >= r.medida.minimo) { r.decision = { estado: 'validar', motivo: 'medicion-contradice' }; continue; }
    r.decision = { estado: 'confirmado', motivo: 'regla-automatica' };
  }

  // 3. Fusión en problemas: misma página + criterios + grupo (ID ACT o regla) + estado
  const grupos = new Map();
  for (const r of registro) {
    if (r.decision.estado === 'buena-practica') continue;
    const grupo = r.act ? `act:${r.act}` : r.regla;
    const clave = `${r.pagina}|${r.criterios.slice().sort().join(',')}|${grupo}|${r.decision.estado}|${r.decision.categoria || ''}|${r.decision.sugerencia || ''}`;
    let p = grupos.get(clave);
    if (!p) { p = { clave, pagina: r.pagina, criterios: r.criterios.slice().sort(cmpSC), grupo, estado: r.decision.estado, motivos: new Set(), categoria: r.decision.categoria || null, reglas: new Map(), ocurrencias: new Map(), sugerencias: new Set(), justificaciones: [] }; grupos.set(clave, p); }
    p.motivos.add(r.decision.motivo);
    if (r.decision.sugerencia) p.sugerencias.add(r.decision.sugerencia);
    if (r.decision.justificacion && !p.justificaciones.length) p.justificaciones.push(r.decision.justificacion);
    p.reglas.set(r.regla, { herramienta: r.herramienta, regla: r.regla, nombre: r.nombreRegla, version: r.version, act: r.act, via: r.viaCriterio });
    const k = r.elemento.xpath || r.elemento.selector || `sin-elemento-${r.id}`;
    const o = p.ocurrencias.get(k) || { xpath: r.elemento.xpath, selector: r.elemento.selector, html: r.elemento.html, fuentes: [], medida: null };
    o.fuentes.push({ resultado: r.id, herramienta: r.herramienta, regla: r.regla, veredicto: r.veredicto, mensaje: r.mensaje, codigo: r.codigoResultado || null, impacto: r.impacto || null });
    if (r.medida) o.medida = r.medida;
    if (!o.html && r.elemento.html) o.html = r.elemento.html;
    p.ocurrencias.set(k, o);
    r.problemaClave = clave;
  }
  const problemas = [...grupos.values()].map((p) => ({ ...p, motivos: [...p.motivos], reglas: [...p.reglas.values()], ocurrencias: [...p.ocurrencias.values()], sugerencias: [...p.sugerencias] }));

  // 4. Ayuda coherente (3.2.6): comparar la secuencia entre páginas
  const seq = porPagina.filter((pp) => pp.nav.ayuda && pp.nav.ayuda.length).map((pp) => ({ pagina: pp.indice, s: pp.nav.ayuda.join(' | ') }));
  const distintas = [...new Set(seq.map((x) => x.s))];
  const ejecucionExtra = [];
  if (seq.length > 1) {
    ejecucionExtra.push({ pagina: null, herramienta: 'playwright', regla: 'playwright:ayuda-coherente', criteriosPropios: ['3.2.6'], resultado: distintas.length > 1 ? 'warning' : 'passed', n: { paginas: seq.length, secuencias: distintas.length } });
    if (distintas.length > 1) problemas.push({ clave: 'ayuda', pagina: null, criterios: ['3.2.6'], grupo: 'playwright:ayuda-coherente', estado: 'validar', motivos: ['herramienta-no-decide'], categoria: null, reglas: [{ herramienta: 'playwright', regla: 'playwright:ayuda-coherente', nombre: 'Orden de la ayuda entre páginas' }], ocurrencias: distintas.map((s) => ({ xpath: null, selector: null, html: s, fuentes: [{ herramienta: 'playwright', regla: 'playwright:ayuda-coherente', mensaje: `Páginas: ${seq.filter((x) => x.s === s).map((x) => paginas[x.pagina].nombre).join(', ')}` }] })), sugerencias: [], justificaciones: [] });
  }

  // 4b. Navegación (3.2.3) e identificación (3.2.4) coherentes entre páginas del mismo sitio
  const navs = porPagina.filter((pp) => pp.nav.navegacion && pp.nav.navegacion.length > 1);
  const entrePaginas = (regla, criterio, casos, comparadas) => {
    ejecucionExtra.push({ pagina: null, herramienta: 'playwright', regla: `playwright:${regla}`, criteriosPropios: [criterio], resultado: casos.length ? 'warning' : 'passed', n: { paginas: comparadas, casos: casos.length } });
    if (casos.length) problemas.push({ clave: regla, pagina: null, criterios: [criterio], grupo: `playwright:${regla}`, estado: 'validar', motivos: ['herramienta-no-decide'], categoria: null, reglas: [{ herramienta: 'playwright', regla: `playwright:${regla}` }], ocurrencias: casos.slice(0, 50).map((c) => ({ xpath: null, selector: null, html: c.texto, fuentes: [{ herramienta: 'playwright', regla: `playwright:${regla}`, mensaje: c.mensaje }] })), sugerencias: [], justificaciones: [] });
  };
  if (navs.length > 1) {
    const orden = [];
    const unicos = (pp) => [...new Map(pp.nav.navegacion.map((x) => [x.h, x.n])).keys()];
    const primera = unicos(navs[0]);
    for (const pp of navs.slice(1)) { const l = unicos(pp); const com = primera.filter((h) => l.includes(h)); const aqui = l.filter((h) => com.includes(h)); if (com.length > 1 && com.join() !== aqui.join()) orden.push({ texto: aqui.join(' → '), mensaje: `${paginas[pp.indice].nombre}: orden distinto al de ${paginas[navs[0].indice].nombre}.` }); }
    entrePaginas('navegacion-coherente', '3.2.3', orden, navs.length);
    const nombres = new Map();
    for (const pp of navs) for (const x of pp.nav.navegacion) { if (!nombres.has(x.h)) nombres.set(x.h, new Map()); const m = nombres.get(x.h); const k = x.n.toLowerCase(); if (!m.has(k)) m.set(k, { n: x.n, p: new Set() }); m.get(k).p.add(pp.indice); }
    // Solo si ninguna página usa los dos nombres: dentro de una misma página puede ser intencionado
    const dif = [...nombres].filter(([, m]) => m.size > 1 && [...m.values()].some((a) => [...m.values()].some((b) => a !== b && ![...a.p].some((i) => b.p.has(i)))));
    entrePaginas('identificacion-coherente', '3.2.4', dif.map(([h, m]) => ({ texto: h, mensaje: [...m.values()].map((v) => `«${v.n.slice(0, 80)}» (${[...v.p].map((i) => paginas[i].nombre).join(', ')})`).join(' / ') })), navs.length);
  }

  // 5. Identificadores, severidad propuesta y estado de trabajo
  problemas.sort((a, b) => cmpSC(a.criterios[0], b.criterios[0]) || (a.pagina ?? -1) - (b.pagina ?? -1));
  const cont = {};
  for (const p of problemas) {
    const c0 = p.criterios[0]; cont[c0] = (cont[c0] || 0) + 1;
    p.id = `${c0}-${String(cont[c0]).padStart(3, '0')}`;
    p.severidad = p.criterios.map((c) => POR_ID[c].severidad).sort((a, b) => SEV[b] - SEV[a])[0];
    p.estadoTrabajo = p.estado === 'confirmado' ? 'Por corregir' : p.estado === 'validar' ? 'Validar' : '—';
    p.nivel = p.criterios.some((c) => POR_ID[c].nivel === 'A') ? 'A' : 'AA';
  }
  for (const r of registro) { const p = problemas.find((x) => x.clave === r.problemaClave); r.problema = p ? p.id : null; delete r.problemaClave; }

  // 5b. Patrones: el mismo problema repetido en varias páginas (cabecera, pie, componentes comunes) se revisa una sola vez
  const patrones = new Map();
  for (const p of problemas) {
    const k = `${p.criterios.join(',')}|${p.grupo}|${p.estado}|${p.categoria || ''}|${p.sugerencias.slice().sort().join(',')}`;
    let g = patrones.get(k);
    if (!g) { g = { clave: k, criterios: p.criterios, grupo: p.grupo, estado: p.estado, categoria: p.categoria, sugerencias: p.sugerencias, motivos: new Set(), reglas: new Map(), problemas: [], paginas: [], ocurrencias: new Map(), justificaciones: p.justificaciones, severidad: p.severidad, nivel: p.nivel }; patrones.set(k, g); }
    p.motivos.forEach((m) => g.motivos.add(m)); p.reglas.forEach((r) => g.reglas.set(r.regla, r));
    g.problemas.push(p.id); g.paginas.push(p.pagina);
    for (const o of p.ocurrencias) {
      const firma = (o.html || o.xpath || '').replace(/\s+/g, ' ').slice(0, 300);
      const u = g.ocurrencias.get(firma) || { ...o, paginas: [] };
      u.paginas.push(p.pagina); g.ocurrencias.set(firma, u);
    }
  }
  let ng = 0;
  const listaPatrones = [...patrones.values()].map((g) => ({ ...g, id: `G${String(++ng).padStart(3, '0')}`, motivos: [...g.motivos], reglas: [...g.reglas.values()], ocurrencias: [...g.ocurrencias.values()].sort((a, b) => b.paginas.length - a.paginas.length) }));
  for (const g of listaPatrones) for (const pid of g.problemas) { const p = problemas.find((x) => x.id === pid); p.patron = g.id; }

  // 6. Estado de cada criterio (nunca «conforme»)
  const ejecucion = [...porPagina.flatMap((pp) => [...pp.qw.ejecucion, ...pp.nav.ejecucion]), ...ejecucionExtra];
  for (const e of ejecucion) e.criterios = resolverCriterios(e.criteriosPropios || [], e.act).criterios;
  const criterios = CRITERIOS.map((c) => {
    const ps = problemas.filter((p) => p.criterios.includes(c.id));
    const conf = ps.filter((p) => p.estado === 'confirmado'), val = ps.filter((p) => p.estado === 'validar'), desc = ps.filter((p) => p.estado === 'descartado');
    const ej = ejecucion.filter((e) => e.criterios.includes(c.id));
    const aplic = ej.filter((e) => e.resultado && e.resultado !== 'inapplicable');
    let estado;
    if (conf.length) estado = 'con-errores';
    else if (val.length) estado = 'por-validar';
    else if (!ej.length) estado = 'no-testado';
    else if (!aplic.length) estado = 'sin-contenido';
    else if (c.cobertura === 'A') estado = 'sin-errores-auto';
    else estado = 'revision-pendiente';
    return { ...c, estado, confirmados: conf.length, aValidar: val.length, descartados: desc.length, reglasEjecutadas: [...new Set(ej.map((e) => e.regla))], validacionAuditor: '' };
  });

  const resumen = {
    paginas: paginas.filter((p) => !p.falha).length,
    paginasFalhadas: paginas.filter((p) => p.falha).length,
    leitor: porPagina.some((pp) => pp.nav.lectura) ? { frases: porPagina.reduce((n, pp) => n + (pp.nav.lectura ? pp.nav.lectura.frases.length : 0), 0), indicios: porPagina.reduce((n, pp) => n + (pp.nav.lectura ? pp.nav.lectura.indicios.length : 0), 0) } : null,
    resultadosBrutos: registro.length,
    problemas: { confirmado: problemas.filter((p) => p.estado === 'confirmado').length, validar: problemas.filter((p) => p.estado === 'validar').length, descartado: problemas.filter((p) => p.estado === 'descartado').length },
    buenasPracticas: registro.filter((r) => r.decision.estado === 'buena-practica').length,
    criterios: Object.fromEntries(['con-errores', 'por-validar', 'revision-pendiente', 'sin-errores-auto', 'sin-contenido', 'no-testado'].map((e) => [e, criterios.filter((c) => c.estado === e).length]))
  };
  resumen.patrones = { confirmado: listaPatrones.filter((g) => g.estado === 'confirmado').length, validar: listaPatrones.filter((g) => g.estado === 'validar').length, descartado: listaPatrones.filter((g) => g.estado === 'descartado').length };
  const lecturas = porPagina.filter((pp) => pp.nav.lectura).map((pp) => ({ pagina: pp.indice, ...pp.nav.lectura }));
  const deNav = (k) => porPagina.filter((pp) => pp.nav[k]).map((pp) => ({ pagina: pp.indice, ...pp.nav[k] }));
  const nvdaPaginas = nvda ? nvda.paginas.map((x) => ({ pagina: paginas.findIndex((p) => p.url === x.url), ...x })).filter((x) => x.pagina >= 0) : [];
  if (nvda) resumen.nvda = { version: nvda.version, erro: nvda.erro, paginas: nvdaPaginas.filter((x) => !x.erro).length, indicios: nvdaPaginas.reduce((s, x) => s + [...x.lectura, ...x.tabulacion].filter((f) => f.indicio).length, 0) };
  return { problemas, patrones: listaPatrones, criterios, registro, ejecucion, resumen, lecturas, teclados: deNav('teclado'), escalas: deNav('escala'), nvda: nvda ? { ...nvda, paginas: nvdaPaginas } : null };
}

function cmpSC(a, b) { const x = (a || '9.9.9').split('.').map(Number), y = (b || '9.9.9').split('.').map(Number); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; }

module.exports = { consolidar, cmpSC };
