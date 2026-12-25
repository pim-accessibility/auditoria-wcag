'use strict';
// Asociación de cada regla a los criterios WCAG 2.2 A/AA, a partir de los metadatos de las propias herramientas.
// Orden: 1) criterio de la regla; 2) regla compuesta del QualWeb que agrupa la atómica; 3) criterio de la regla axe
// con el mismo ID ACT; 4) sin criterio → buena práctica. Nunca se inventa un criterio.
const path = require('path');
const axe = require('axe-core');
const CRITERIOS = require('../config/criterios.json').criterios;

const IDS = new Set(CRITERIOS.map((c) => c.id));
const OBSOLETOS = new Set(['4.1.1']); // obsoleto en WCAG 2.2

function scDeEtiqueta(t) { const m = /^wcag(\d)(\d)(\d+)$/.exec(t); return m ? `${m[1]}.${m[2]}.${m[3]}` : null; }

// Reglas axe: criterios (etiquetas wcagXYZ) e IDs ACT
const AXE = {};
const AXE_POR_ACT = {};
for (const r of axe._audit.rules) {
  const sc = r.tags.map(scDeEtiqueta).filter(Boolean);
  AXE[r.id] = { criterios: sc, act: r.actIds || [], experimental: r.tags.includes('experimental') };
  for (const a of r.actIds || []) (AXE_POR_ACT[a] = AXE_POR_ACT[a] || new Set()) && sc.forEach((s) => AXE_POR_ACT[a].add(s));
}

// Reglas compuestas del QualWeb (las atómicas se ocultan: su resultado ya está en la compuesta)
const dirAct = path.join(path.dirname(require.resolve('@qualweb/act-rules')), '..', 'lib');
const compuestas = require(path.join(dirAct, 'mappingComposite.js'));
const COMPUESTA_DE = {};
for (const [padre, def] of Object.entries(compuestas.default || compuestas)) for (const hija of def.rules) COMPUESTA_DE[hija] = padre;

/**
 * Devuelve { criterios: [ids 2.2 A/AA], via: 'regla'|'compuesta'|'act'|null, obsoletos: [] }
 * @param {string[]} propios criterios declarados por la regla
 * @param {string|null} act ID ACT de la regla (QualWeb: mapping; axe: actIds[0])
 */
function resolverCriterios(propios, act) {
  const obsoletos = propios.filter((c) => OBSOLETOS.has(c));
  let lista = propios.filter((c) => IDS.has(c));
  let via = lista.length ? 'regla' : null;
  // Regla que declara solo criterios AAA (o solo 4.1.1): fuera del alcance A/AA; no se hereda nada por ACT
  const soloAAA = propios.length > 0 && !lista.length && propios.some((c) => !OBSOLETOS.has(c));
  if (soloAAA) return { criterios: [], via: null, obsoletos, soloAAA: true };
  if (!lista.length && !propios.length && act && AXE_POR_ACT[act]) {
    lista = [...AXE_POR_ACT[act]].filter((c) => IDS.has(c));
    if (lista.length) via = 'act';
  }
  return { criterios: [...new Set(lista)], via, obsoletos };
}

const POR_ID = Object.fromEntries(CRITERIOS.map((c) => [c.id, c]));
module.exports = { CRITERIOS, POR_ID, AXE, AXE_POR_ACT, COMPUESTA_DE, resolverCriterios };
