'use strict';
// Consolidación: cada resultado bruto recibe criterio, decisión y justificación; los iguales se fusionan
// en un problema con varias fuentes. Nada se borra: todo queda en el registro. Nunca se declara conformidad.
const crypto = require('crypto');
const { CRITERIOS, POR_ID, resolverCriterios } = require('./mapeo');
const { contarEntradas } = require('./informe/titulos');
const { decidir, rematar } = require('./decisao');

const CONTRASTE = new Set(['qualweb:QW-ACT-R37', 'qualweb:QW-ACT-R76', 'qualweb:QW-WCAG-T31', 'axe:color-contrast', 'axe:color-contrast-enhanced', 'playwright:contraste-pixeles']);
const SEV = { alta: 3, media: 2, baja: 1 };
const CONDICIONES = {
  'siempre': () => true,
  'tabla-aria-con-nombre': (r) => /role=["'](grid|table|treegrid)["']/.test(r.elemento.html || '') && /aria-(labelledby|label)=/.test(r.elemento.html || '')
};

// Reglas propias que solo dan indicios. Los brutos.json antiguos las guardaron como «fallo»: no se confirman al regenerar
const SOLO_INDICIO = new Set(['playwright:trampa-teclado', 'playwright:pegar-bloqueado']);
// 1.4.10 exceptúa lo que necesita dos dimensiones (mismo criterio que src/motores/reflow.js, a partir del HTML guardado)
function excepcionReflow(h) {
  const m = /^\s*<(table|img|video|iframe|canvas|svg|math)\b[^>]*/i.exec(h || '');
  return !!m && !(/^table$/i.test(m[1]) && /\srole\s*=\s*["']?(presentation|none)\b/i.test(m[0]));
}

function limpiarHtml(h, base) {
  if (!h) return h;
  let x = h.replace(/ qw-[a-z-]+="[^"]*"/g, '').replace(/ _documentSelector="[^"]*"/g, '');
  if (base) x = x.split(base).join('/');
  return x;
}

// ---- Motores que faltaram. Um motor que correu deixa sempre a lista de regras executadas: sem ela, não houve análise
const SEM_RESULTADOS = 'sin detalle / sem detalhe';
const navVazio = (falha) => ({ resultados: [], ejecucion: [], correctos: [], xpaths: {}, medidas: {}, ayuda: [], avisos: [], falha: falha || SEM_RESULTADOS });
const qwVazio = (falha) => ({ resultados: [], ejecucion: [], correctos: [], falha: falha || SEM_RESULTADOS });
const falhaQualweb = (pp, pagina) => pp.qw.falha || (pp.qw.ejecucion.length ? null : (pagina && pagina.semQualweb) || SEM_RESULTADOS);
const falhaNavegador = (pp) => pp.nav.falha || (pp.nav.ejecucion.some((e) => e.herramienta === 'axe') ? null : 'axe-core');

// ---- Identificação estável dos padrões
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
// uid: depende só da própria chave. Se dois resumos curtos coincidirem, ambos passam a usar o resumo completo
function uids(claves, largo = 12) {
  const n = {}; for (const c of claves) { const h = sha(c).slice(0, largo); n[h] = (n[h] || 0) + 1; }
  return claves.map((c) => { const h = sha(c); return `P${n[h.slice(0, largo)] > 1 ? h : h.slice(0, largo)}`; });
}
// huella: conjunto das ocorrências (página, elemento e HTML), sem depender da ordem
const huellaDe = (problemas) => sha(problemas.flatMap((p) => p.ocurrencias.map((o) => JSON.stringify([p.pagina, o.xpath || o.selector || '', (o.html || '').replace(/\s+/g, ' ')]))).sort().join('\n')).slice(0, 16);

// Auditorias antigas: G antigo → uid, só com a mesma chave e as mesmas ocorrências. As restantes ficam sem uid (a reconfirmar)
function migrarIds(anterior, patrones) {
  if (anterior.migracao) return anterior.migracao;
  const antigos = anterior.patrones || []; if (!antigos.length || antigos.some((g) => g.uid)) return null;
  const porClave = new Map(patrones.map((g) => [g.clave, g])), porId = new Map((anterior.problemas || []).map((p) => [p.id, p]));
  return Object.fromEntries(antigos.map((g) => {
    const novo = porClave.get(g.clave), probs = (g.problemas || []).map((id) => porId.get(id));
    const exata = novo && probs.length && probs.every(Boolean) && huellaDe(probs) === novo.huella;
    return [g.id, { ...(exata ? { uid: novo.uid, huella: novo.huella } : { uid: null }), criterios: g.criterios, regla: g.reglas && g.reglas[0] ? g.reglas[0] : null }];
  }));
}

// Sem nome, o NVDA lê a última parte do endereço da ligação («aviso-legal top»). Marca esses anúncios e guarda a prova no padrão
// Mesma posição, destino, texto e contraste: o mesmo elemento, mesmo que mude uma classe
const mesmoSitio = (o) => (o.xpath && o.html ? [o.xpath, (/^\s*<([\w-]+)/.exec(o.html) || [])[1], (/\shref\s*=\s*["']([^"']*)/i.exec(o.html) || [])[1], o.html.replace(/<[^>]*(>|$)/g, ' ').replace(/\s+/g, ' ').trim(), o.medida ? o.medida.p90 : ''].join('|') : null);
const SEM_NOME = /(^|:)(link-name|QW-ACT-R12|enlace-sin-nombre-visible)$/;
function pedacoDoEndereco(html, urlPagina) {
  const h = /^\s*<a\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(html || ''); if (!h) return null;
  try { const u = new URL((h[1] ?? h[2]).replace(/&amp;/g, '&'), urlPagina), s = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '').replace(/\.\w+$/, ''); return s ? [s, u.hash.slice(1)].filter(Boolean).join(' ') : null; } catch (e) { return null; }
}
// NVDA: «0 top, same page, link». VoiceOver: «link aviso-legal 2 of 6»
const partes = (frase, leitor) => { if (leitor === 'NVDA') return frase.split(/,\s*/); const m = /^(?:visited )?(?:link|hiperligação|ligação|enlace)\s+(.+?)(?:\s+\d+ (?:of|de) \d+)?$/i.exec(frase.trim()); return m ? ['link', m[1]] : []; };
function marcarEnderecos(patrones, nvdaPaginas, paginas, leitor = 'NVDA') {
  for (const x of nvdaPaginas.filter((q) => !q.erro)) for (const g of patrones) if (/^(confirmado|validar)$/.test(g.estado) && g.reglas.some((r) => SEM_NOME.test(r.regla))) for (const o of g.ocurrencias) {
    // Um elemento que aparece e desaparece pode ter escapado à regra nesta página, mas não ao NVDA
    if (!o.paginas.includes(x.pagina) && !g.motivos.includes('texto-no-leido')) continue;
    const s = pedacoDoEndereco(o.html, paginas[x.pagina].url || paginas[x.pagina].mostrar || 'http://x/'); if (!s) continue;
    for (const f of [...x.lectura, ...x.tabulacion]) { const l = partes(String(f.frase || ''), leitor); if (l.includes('link') && l.some((q) => q === s || (q.length > 12 && q.endsWith('...') && s.startsWith(q.slice(0, -3))))) { f.indicio = 'endereco'; f.xpath = o.xpath; (o.nvda = o.nvda || []).push({ pagina: x.pagina, frase: s, ...(leitor === 'NVDA' ? {} : { leitor }) }); g.nvdaEndereco = true; } }
  }
}
// Páginas que se pueden comparar entre sí: el mismo anfitrión y la misma lengua. Una página sin lengua conocida (también las auditorías antiguas)
// va con las demás de su sitio si todas las conocidas son de la misma lengua
function gruposComparables(paginas, porPagina) {
  const host = (p) => { for (const u of [p.redirecionada, p.url]) try { return new URL(u).host; } catch (e) { /* sin dirección */ } return ''; };
  const lengua = (pp) => (/^([a-z]{2,3})(?![a-z])/i.exec((pp.nav.lengua || '').trim()) || ['', ''])[1].toLowerCase();
  const sitios = new Map(); for (const pp of porPagina) { const h = host(paginas[pp.indice]); sitios.set(h, [...(sitios.get(h) || []), pp]); }
  return [...sitios.values()].flatMap((l) => {
    const conocidas = new Set(l.map(lengua).filter(Boolean)), m = new Map();
    for (const pp of l) { const k = conocidas.size === 1 ? '' : lengua(pp); m.set(k, [...(m.get(k) || []), pp]); }
    return [...m.values()];
  });
}
function consolidar({ paginas, porPagina, sensibles, descartes, base, nvda, voiceover = null }) {
  const registro = [];
  // O QualWeb pode trazer o XPath já resolvido (mesmo null); senão, resolve-se pelo seletor
  const xpathDe = (pp, q) => (q.elemento.xpath !== undefined ? q.elemento.xpath : (pp.nav.xpaths || {})[q.elemento.selector] || null);
  let n = 0;
  const id = (p, k) => `${p}-${String(++n).padStart(4, '0')}`;

  // 1. Registro bruto con XPath canónico
  for (const pp of porPagina) {
    for (const q of pp.qw.resultados) registro.push({ ...q, id: id('R'), elemento: { ...q.elemento, html: limpiarHtml(q.elemento.html, base), xpath: xpathDe(pp, q) } });
    for (const x of pp.nav.resultados) registro.push({ ...x, id: id('R'), elemento: { ...x.elemento, html: limpiarHtml(x.elemento.html, base) } });
  }
  // Índice de resultados correctos (para detectar desacuerdos entre herramientas por ID ACT)
  const correctos = new Set();
  for (const pp of porPagina) {
    for (const c of pp.qw.correctos) { const xp = xpathDe(pp, c); if (xp && c.act) correctos.add(`${c.pagina}|${xp}|${c.act}|qualweb`); }
    for (const c of pp.nav.correctos) if (c.act && c.elemento.xpath) correctos.add(`${c.pagina}|${c.elemento.xpath}|${c.act}|axe`);
  }
  const medidas = Object.fromEntries(porPagina.map((pp) => [pp.indice, pp.nav.medidas || {}]));

  // Uma medida inconclusiva não prova que não há imagem, salvo se o disser
  const sinMedidaFiable = (m) => !m || m.sobreImagen || (m.inconclusa && m.sobreImagen !== false);

  // Los brutos antiguos listan también lo que hay dentro del contenido exceptuado (filas, celdas): es la misma causa
  const exceptuados = registro.filter((r) => r.regla === 'playwright:reflow-320' && r.elemento.xpath && excepcionReflow(r.elemento.html));
  const exceptuadosPorPagina = new Map(); for (const x of exceptuados) { if (!exceptuadosPorPagina.has(x.pagina)) exceptuadosPorPagina.set(x.pagina, new Set()); exceptuadosPorPagina.get(x.pagina).add(x.elemento.xpath); }
  // Procura o próprio elemento e cada antepassado (o XPath cortado em cada «/»)
  const dentroDe = (xpath, xs) => { const x = `${xpath}/`; for (let i = x.indexOf('/'); i >= 0; i = x.indexOf('/', i + 1)) if (xs.has(x.slice(0, i))) return true; return false; };
  const conExcepcion = (r) => r.regla === 'playwright:reflow-320' && (excepcionReflow(r.elemento.html) || (exceptuadosPorPagina.has(r.pagina) && dentroDe(r.elemento.xpath, exceptuadosPorPagina.get(r.pagina))));

  // Comprobaciones propias que se ejecutaron enteras en cada página
  const completas = new Set(porPagina.flatMap((pp) => pp.nav.ejecucion.filter((e) => e.herramienta === 'playwright' && !(e.n && e.n.truncado)).map((e) => `${pp.indice}|${e.regla}`)));

  // 2. Decisión por resultado
  for (const r of registro) {
    const m = resolverCriterios(r.criteriosPropios || [], r.act);
    // A técnica F30 serve a imagens e a áudio ou vídeo: numa imagem, 1.2.1 não se aplica
    if (r.regla === 'qualweb:QW-WCAG-T8' && /^\s*<img\b/i.test(r.elemento.html || '')) m.criterios = m.criterios.filter((c) => c !== '1.2.1');
    r.criterios = m.criterios; r.viaCriterio = m.via;
    r.medida = r.elemento.xpath && CONTRASTE.has(r.regla) ? medidas[r.pagina][r.elemento.xpath] || null : null;
    if (!m.criterios.length) {
      r.decision = { estado: 'buena-practica', motivo: m.soloAAA ? 'solo-aaa' : m.obsoletos.length ? 'criterio-obsoleto' : 'sin-criterio' };
      continue;
    }
    // Desacuerdo: otra herramienta da correcto el mismo elemento en la misma regla ACT
    const otra = r.herramienta === 'qualweb' ? 'axe' : 'qualweb', desacuerdo = !!(r.act && r.elemento.xpath && correctos.has(`${r.pagina}|${r.elemento.xpath}|${r.act}|${otra}`));
    if (desacuerdo) r.desacuerdo = true;
    const prueba = decidir(r, { completas, desacuerdo, contraste: CONTRASTE.has(r.regla) });
    if (prueba) { r.decision = prueba; continue; }
    const cat = sensibles.categorias.find((c) => c.reglas.includes(r.regla) && (!c.condicion || (c.condicion === 'sobre-imagen' && sinMedidaFiable(r.medida))));
    if (cat) {
      r.decision = { estado: 'validar', motivo: 'regla-sensible', categoria: cat.id };
      if (r.medida && !r.medida.inconclusa) r.decision.sugerencia = r.medida.p90 >= r.medida.minimo ? 'probable-falso-positivo' : 'probable-fallo';
      continue;
    }
    const d = descartes.descartes.find((x) => x.regla === r.regla && CONDICIONES[x.condicion] && CONDICIONES[x.condicion](r));
    if (d) { r.decision = { estado: 'descartado', motivo: 'descarte-configurado', justificacion: d.justificacion, condicion: d.condicion }; continue; }
    if (r.veredicto === 'revisar' || SOLO_INDICIO.has(r.regla) || conExcepcion(r)) { r.decision = { estado: 'validar', motivo: 'herramienta-no-decide', ...(r.probable ? { sugerencia: 'probable-fallo' } : {}) }; continue; }
    // Técnicas WCAG: solo una técnica de fallo (F…) demuestra un incumplimiento. No usar una técnica suficiente (G, H, C, SCR, ARIA) no lo demuestra
    if (r.modulo === 'wcag-techniques' && r.tecnica && !/^F\d/.test(r.tecnica)) { r.decision = { estado: 'validar', motivo: 'tecnica-suficiente', tecnica: r.tecnica }; continue; }
    // Las buenas prácticas del QualWeb con criterio asociado indican un indicio, no un incumplimiento
    if (r.modulo === 'best-practices') { r.decision = { estado: 'validar', motivo: 'regla-buena-practica' }; continue; }
    if (desacuerdo) { r.decision = { estado: 'validar', motivo: 'desacuerdo', otra }; continue; }
    // Una medición que no se pudo hacer con rigor no permite confirmar el fallo (sin medición, decide la regla)
    if (r.medida && r.medida.inconclusa) { r.decision = { estado: 'validar', motivo: 'medicion-inconclusa' }; continue; }
    // Contraste sin imagen: la medición en píxeles que contradice el fallo pasa a validar
    if (r.medida && r.medida.p90 >= r.medida.minimo) { r.decision = { estado: 'validar', motivo: 'medicion-contradice' }; continue; }
    r.decision = { estado: 'confirmado', motivo: 'regla-automatica' };
  }

  rematar(registro);

  // 3. Fusión en problemas: misma página + criterios + grupo (ID ACT o regla) + estado
  const grupos = new Map();
  for (const r of registro) {
    if (r.decision.estado === 'buena-practica' || r.decision.estado === 'recordatorio') continue;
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

  // Solo se comparan páginas del mismo sitio y de la misma lengua: las versiones en otra lengua u otro dominio tienen sus propios menús y nombres
  const grupos4 = gruposComparables(paginas, porPagina), ejecucionExtra = [], limitesGenerales = [], MAX_CASOS = 50;

  // 4. Ayuda coherente (3.2.6): comparar la secuencia entre páginas
  const ayudas = grupos4.map((l) => l.filter((pp) => pp.nav.ayuda && pp.nav.ayuda.length).map((pp) => ({ pagina: pp.indice, s: pp.nav.ayuda.join(' | ') }))).filter((seq) => seq.length > 1).map((seq) => ({ seq, distintas: [...new Set(seq.map((x) => x.s))] }));
  if (ayudas.length) {
    const varias = ayudas.filter((x) => x.distintas.length > 1);
    ejecucionExtra.push({ pagina: null, herramienta: 'playwright', regla: 'playwright:ayuda-coherente', criteriosPropios: ['3.2.6'], resultado: varias.length ? 'warning' : 'passed', n: { paginas: ayudas.reduce((n, x) => n + x.seq.length, 0), secuencias: ayudas.reduce((n, x) => n + x.distintas.length, 0) } });
    if (varias.length) problemas.push({ clave: 'ayuda', pagina: null, criterios: ['3.2.6'], grupo: 'playwright:ayuda-coherente', estado: 'validar', motivos: ['herramienta-no-decide'], categoria: null, reglas: [{ herramienta: 'playwright', regla: 'playwright:ayuda-coherente', nombre: 'Orden de la ayuda entre páginas' }], ocurrencias: varias.flatMap(({ seq, distintas }) => distintas.map((s) => ({ xpath: null, selector: null, html: s, fuentes: [{ herramienta: 'playwright', regla: 'playwright:ayuda-coherente', mensaje: `Páginas: ${seq.filter((x) => x.s === s).map((x) => paginas[x.pagina].nombre).join(', ')}` }] }))), sugerencias: [], justificaciones: [] });
  }

  // 4b. Navegación (3.2.3) e identificación (3.2.4) coherentes entre páginas del mismo sitio
  const navs = grupos4.map((l) => l.filter((pp) => pp.nav.navegacion && pp.nav.navegacion.length > 1)).filter((l) => l.length > 1);
  const entrePaginas = (regla, criterio, casos, comparadas) => {
    ejecucionExtra.push({ pagina: null, herramienta: 'playwright', regla: `playwright:${regla}`, criteriosPropios: [criterio], resultado: casos.length ? 'warning' : 'passed', n: { paginas: comparadas, casos: casos.length } });
    if (casos.length > MAX_CASOS) limitesGenerales.push(`${regla}: só se listam os primeiros ${MAX_CASOS} de ${casos.length} casos`);
    if (casos.length) problemas.push({ clave: regla, pagina: null, criterios: [criterio], grupo: `playwright:${regla}`, estado: 'validar', motivos: ['herramienta-no-decide'], categoria: null, reglas: [{ herramienta: 'playwright', regla: `playwright:${regla}` }], ocurrencias: casos.slice(0, MAX_CASOS).map((c) => ({ xpath: null, selector: null, html: c.texto, fuentes: [{ herramienta: 'playwright', regla: `playwright:${regla}`, mensaje: c.mensaje }] })), sugerencias: [], justificaciones: [] });
  };
  if (navs.length) {
    const orden = [], iguales = [], comparadas = navs.reduce((n, l) => n + l.length, 0);
    const unicos = (pp) => [...new Map(pp.nav.navegacion.map((x) => [x.h, x.n])).keys()];
    for (const l of navs) {
      const primera = unicos(l[0]);
      for (const pp of l.slice(1)) { const u = unicos(pp); const com = primera.filter((h) => u.includes(h)); const aqui = u.filter((h) => com.includes(h)); if (com.length > 1 && com.join() !== aqui.join()) orden.push({ texto: aqui.join(' → '), mensaje: `${paginas[pp.indice].nombre}: orden distinto al de ${paginas[l[0].indice].nombre}.` }); }
      const nombres = new Map();
      for (const pp of l) for (const x of pp.nav.navegacion) { if (!nombres.has(x.h)) nombres.set(x.h, new Map()); const m = nombres.get(x.h); const k = x.n.toLowerCase(); if (!m.has(k)) m.set(k, { n: x.n, p: new Set() }); m.get(k).p.add(pp.indice); }
      // Solo si ninguna página usa los dos nombres: dentro de una misma página puede ser intencionado
      const dif = [...nombres].filter(([, m]) => m.size > 1 && [...m.values()].some((a) => [...m.values()].some((b) => a !== b && ![...a.p].some((i) => b.p.has(i)))));
      iguales.push(...dif.map(([h, m]) => ({ texto: h, mensaje: [...m.values()].map((v) => `«${v.n.slice(0, 80)}» (${[...v.p].map((i) => paginas[i].nombre).join(', ')})`).join(' / ') })));
    }
    entrePaginas('navegacion-coherente', '3.2.3', orden, comparadas);
    entrePaginas('identificacion-coherente', '3.2.4', iguales, comparadas);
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
  const porClaveProblema = new Map(problemas.map((p) => [p.clave, p]));
  for (const r of registro) { const p = porClaveProblema.get(r.problemaClave); r.problema = p ? p.id : null; delete r.problemaClave; }

  // 5b. Patrones: el mismo problema repetido en varias páginas (cabecera, pie, componentes comunes) se revisa una sola vez
  const patrones = new Map();
  const sitios = new Map(); // elemento (posição, destino, texto) → ocorrências já juntas, para não percorrer todas de cada vez
  for (const p of problemas) {
    const k = `${p.criterios.join(',')}|${p.grupo}|${p.estado}|${p.categoria || ''}|${p.sugerencias.slice().sort().join(',')}`;
    let g = patrones.get(k);
    if (!g) { g = { clave: k, criterios: p.criterios, grupo: p.grupo, estado: p.estado, categoria: p.categoria, sugerencias: p.sugerencias, motivos: new Set(), reglas: new Map(), problemas: [], paginas: [], ocurrencias: new Map(), justificaciones: p.justificaciones, severidad: p.severidad, nivel: p.nivel }; patrones.set(k, g); }
    p.motivos.forEach((m) => g.motivos.add(m)); p.reglas.forEach((r) => g.reglas.set(r.regla, r));
    g.problemas.push(p.id); g.paginas.push(p.pagina);
    // A k-ésima repetição numa página agrupa com a k-ésima das outras: elementos iguais na mesma página contam todos
    const vezes = new Map();
    for (const o of p.ocurrencias) {
      const igual = (o.html || o.xpath || '').replace(/\s+/g, ' ').slice(0, 300), k = (vezes.get(igual) || 0) + 1; vezes.set(igual, k);
      let firma = `${k}|${igual}`; const sitio = mesmoSitio(o);
      if (!g.ocurrencias.has(firma)) { const m = sitio && (sitios.get(`${g.clave}¦${sitio}`) || []).find((f) => !g.ocurrencias.get(f).paginas.includes(p.pagina)); if (m) firma = m; } else if (g.ocurrencias.get(firma).paginas.includes(p.pagina)) firma += '|b';
      const u = g.ocurrencias.get(firma) || { ...o, fuentes: [...o.fuentes], paginas: [] };
      if (u.paginas.length) for (const f of o.fuentes) if (!u.fuentes.some((q) => q.regla === f.regla && q.mensaje === f.mensaje)) u.fuentes.push(f);
      // O mesmo elemento pode estar noutro sítio do código noutra página: a localização exata de cada uma fica guardada
      if (u.paginas.length && ((o.xpath || o.selector) !== (u.xpath || u.selector) || o.html !== u.html)) (u.otras = u.otras || []).push({ pagina: p.pagina, xpath: o.xpath || o.selector || null, ...(o.html !== u.html ? { html: o.html } : {}) });
      if (sitio && !g.ocurrencias.has(firma)) { const c = `${g.clave}¦${sitio}`; if (sitios.has(c)) sitios.get(c).push(firma); else sitios.set(c, [firma]); }
      u.paginas.push(p.pagina); g.ocurrencias.set(firma, u);
    }
  }
  let ng = 0;
  const lu = uids([...patrones.keys()]), porIdProblema = new Map(problemas.map((p) => [p.id, p]));
  // id (G001…) é só o rótulo visível; as decisões guardam-se por uid + huella
  const listaPatrones = [...patrones.values()].map((g, i) => ({ ...g, id: `G${String(++ng).padStart(3, '0')}`, uid: lu[i], huella: huellaDe(g.problemas.map((x) => porIdProblema.get(x))), motivos: [...g.motivos], reglas: [...g.reglas.values()], ocurrencias: [...g.ocurrencias.values()].sort((a, b) => b.paginas.length - a.paginas.length) }));
  for (const g of listaPatrones) for (const pid of g.problemas) porIdProblema.get(pid).patron = g.id;

  // As leituras com NVDA e VoiceOver entram antes das contagens: pode mudar a classe de uma ficha
  const paginasDe = (l) => (l ? l.paginas.map((x) => ({ pagina: paginas.findIndex((p) => p.url === x.url || (p.mostrar && p.mostrar === x.url)), ...x, lectura: (x.lectura || []).map((f) => ({ ...f })), tabulacion: (x.tabulacion || []).map((f) => ({ ...f })) })).filter((x) => x.pagina >= 0) : []), nvdaPaginas = paginasDe(nvda), voPaginas = paginasDe(voiceover);
  marcarEnderecos(listaPatrones, nvdaPaginas, paginas); marcarEnderecos(listaPatrones, voPaginas, paginas, 'VoiceOver');

  // 5c. Motores que faltaram e avisos de cada página: uma falha nunca pode parecer um resultado limpo
  const avisosPagina = porPagina.map((pp) => ({ pagina: pp.indice, qualweb: falhaQualweb(pp, paginas[pp.indice]), navegador: falhaNavegador(pp), avisos: pp.nav.avisos || [], limites: pp.nav.limites || [] })).filter((a) => a.qualweb || a.navegador || a.avisos.length || a.limites.length);
  // Páginas que nenhum motor analisou (bloqueadas, com erro HTTP ou com falha nos dois)
  const analisadas = new Set(porPagina.map((pp) => pp.indice)), semAnalise = paginas.map((p, i) => i).filter((i) => paginas[i].falha || !analisadas.has(i));
  const incompleta = semAnalise.length || avisosPagina.some((a) => a.qualweb || a.navegador || a.avisos.length) ? { paginas: semAnalise, qualweb: avisosPagina.filter((a) => a.qualweb).map((a) => a.pagina), navegador: avisosPagina.filter((a) => a.navegador).map((a) => a.pagina), avisos: avisosPagina.reduce((s, a) => s + a.avisos.length, 0) } : null;
  const faltan = incompleta && { qualweb: incompleta.qualweb, navegador: incompleta.navegador, parcial: avisosPagina.filter((a) => a.avisos.length).map((a) => a.pagina), paginas: semAnalise };

  // 6. Estado de cada criterio (nunca «conforme»)
  const ejecucion = [...porPagina.flatMap((pp) => [...pp.qw.ejecucion, ...pp.nav.ejecucion]), ...ejecucionExtra];
  for (const e of ejecucion) e.criterios = resolverCriterios(e.criteriosPropios || [], e.act).criterios;
  // A regra do texto alternativo só conta para 1.2.1 se encontrou áudio ou vídeo
  for (const e of ejecucion) if (e.regla === 'qualweb:QW-WCAG-T8' && !registro.some((r) => r.regla === e.regla && r.pagina === e.pagina && r.criterios.includes('1.2.1'))) e.criterios = e.criterios.filter((c) => c !== '1.2.1');
  const conRecordatorio = new Set(registro.filter((r) => r.decision.estado === 'recordatorio').flatMap((r) => r.criterios));
  const criterios = CRITERIOS.map((c) => {
    const ps = problemas.filter((p) => p.criterios.includes(c.id));
    const conf = ps.filter((p) => p.estado === 'confirmado'), val = ps.filter((p) => p.estado === 'validar'), desc = ps.filter((p) => p.estado === 'descartado');
    const ej = ejecucion.filter((e) => e.criterios.includes(c.id));
    const aplic = ej.filter((e) => e.resultado && e.resultado !== 'inapplicable');
    // Uma regra que só diz «é preciso ver isto à mão» («warning» sem nenhum resultado e sem ter ficado a meio) não avaliou o critério
    const truncado = ej.some((e) => e.n && e.n.truncado), avaliou = desc.length || truncado || aplic.some((e) => e.resultado !== 'warning');
    let estado;
    if (conf.length) estado = 'con-errores';
    else if (val.length) estado = 'por-validar';
    else if (!ej.length) estado = 'no-testado';
    else if (!aplic.length) estado = 'sin-contenido';
    else if (!avaliou) estado = 'no-testado';
    else if (conRecordatorio.has(c.id)) estado = 'revision-pendiente'; // una herramienta pide mirarlo a mano
    else if (c.cobertura === 'A') estado = 'sin-errores-auto';
    else estado = 'revision-pendiente';
    // Falhou algo, ou uma regra deste critério só viu parte da página
    if ((faltan || truncado) && (estado === 'sin-errores-auto' || estado === 'sin-contenido')) estado = 'revision-pendiente';
    return { ...c, estado, faltan, truncado, confirmados: conf.length, aValidar: val.length, descartados: desc.length, reglasEjecutadas: [...new Set(ej.map((e) => e.regla))], validacionAuditor: '' };
  });

  const resumen = {
    paginas: paginas.filter((p) => !p.falha).length,
    paginasFalhadas: paginas.filter((p) => p.falha).length,
    leitor: porPagina.some((pp) => pp.nav.lectura) ? { frases: porPagina.reduce((n, pp) => n + (pp.nav.lectura ? pp.nav.lectura.frases.length : 0), 0), indicios: porPagina.reduce((n, pp) => n + (pp.nav.lectura ? pp.nav.lectura.indicios.length : 0), 0) } : null,
    resultadosBrutos: registro.length,
    problemas: { confirmado: problemas.filter((p) => p.estado === 'confirmado').length, validar: problemas.filter((p) => p.estado === 'validar').length, descartado: problemas.filter((p) => p.estado === 'descartado').length },
    recordatorios: registro.filter((r) => r.decision.estado === 'recordatorio').length,
    buenasPracticas: registro.filter((r) => r.decision.estado === 'buena-practica').length,
    criterios: Object.fromEntries(['con-errores', 'por-validar', 'revision-pendiente', 'sin-errores-auto', 'sin-contenido', 'no-testado'].map((e) => [e, criterios.filter((c) => c.estado === e).length]))
  };
  resumen.incompleta = incompleta;
  resumen.patrones = { confirmado: listaPatrones.filter((g) => g.estado === 'confirmado').length, validar: listaPatrones.filter((g) => g.estado === 'validar').length, descartado: listaPatrones.filter((g) => g.estado === 'descartado').length };
  resumen.entradas = contarEntradas(listaPatrones); // o que o relatório mostra: o mesmo problema, separado por causa nos padrões, conta uma vez
  const lecturas = porPagina.filter((pp) => pp.nav.lectura).map((pp) => ({ pagina: pp.indice, ...pp.nav.lectura }));
  const deNav = (k) => porPagina.filter((pp) => pp.nav[k]).map((pp) => ({ pagina: pp.indice, ...pp.nav[k] }));
  const resumir = (l, ps) => ({ version: l.version, erro: l.erro, paginas: ps.filter((x) => !x.erro).length, indicios: ps.reduce((s, x) => s + [...x.lectura, ...x.tabulacion].filter((f) => f.indicio).length, 0) });
  if (nvda) resumen.nvda = resumir(nvda, nvdaPaginas);
  if (voiceover) resumen.voiceover = resumir(voiceover, voPaginas);
  return { avisosPagina, limitesGenerales, problemas, patrones: listaPatrones, criterios, registro, ejecucion, resumen, lecturas, teclados: deNav('teclado'), escalas: deNav('escala'), nvda: nvda ? { ...nvda, paginas: nvdaPaginas } : null, voiceover: voiceover ? { ...voiceover, paginas: voPaginas } : null };
}

function cmpSC(a, b) { const x = (a || '9.9.9').split('.').map(Number), y = (b || '9.9.9').split('.').map(Number); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; }

module.exports = { consolidar, cmpSC, navVazio, qwVazio, uids, huellaDe, migrarIds };
