'use strict';
// O que a validação (site/validar.html e o relatório do auditor) precisa de saber de uma auditoria.
// «chave» identifica esta execução: as decisões de uma auditoria nunca se aplicam a outra, mesmo do mesmo site e do mesmo dia.
const crypto = require('crypto');
const { titulo, entradas } = require('./titulos');

function dadosValidacao(r) {
  const daFicha = { es: {}, pt: {}, classe: {} }; // o mesmo título do relatório, também quando a ficha junta vários códigos
  for (const i of ['es', 'pt']) for (const e of entradas(r.patrones, i)) for (const g of e.gs) { daFicha[i][g.id] = e.nome; daFicha.classe[g.id] = e.classe; }
  const patrones = r.patrones.filter((g) => g.estado !== 'descartado').map((g) => ({ id: g.id, uid: g.uid, huella: g.huella, estado: g.estado, criterios: g.criterios, nombre: { es: daFicha.es[g.id] || titulo(g, 'es'), pt: daFicha.pt[g.id] || titulo(g, 'pt') }, classe: daFicha.classe[g.id], veces: g.ocurrencias.length }));
  return {
    chave: crypto.createHash('sha256').update(JSON.stringify([r.proyecto, r.fecha, patrones.map((g) => [g.id, g.uid, g.huella, g.estado])])).digest('hex').slice(0, 16),
    proyecto: r.proyecto, idioma: r.idioma, fecha: r.fecha,
    incompleta: r.resumen.incompleta, // motores que faltaram, para a checklist o dizer
    // Auditorias antigas regeneradas: número G antigo → uid (null se a correspondência não é exata)
    ...(r.migracao ? { migracao: Object.fromEntries(Object.entries(r.migracao).map(([id, m]) => [id, { uid: m.uid, huella: m.huella, criterios: m.criterios, nombre: m.regla ? { es: titulo({ reglas: [m.regla], criterios: m.criterios }, 'es'), pt: titulo({ reglas: [m.regla], criterios: m.criterios }, 'pt') } : null }])) } : {}),
    paginas: r.paginas.map((p) => ({ nombre: p.nombre, url: p.mostrar && p.mostrar !== p.url ? null : p.url || null, falha: !!p.falha })),
    criterios: r.criterios.map((c) => ({ id: c.id, nivel: c.nivel, nombre: c.nombre, estado: c.estado })),
    patrones
  };
}
module.exports = { dadosValidacao };
