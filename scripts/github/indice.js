'use strict';
// Refaz indice.json a partir das fichas guardadas no ramo «relatorios» (da mais recente para a mais antiga).
const fs = require('fs');
const path = require('path');
function indice(raiz) {
  const fichas = fs.readdirSync(raiz, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => {
    try { return JSON.parse(fs.readFileSync(path.join(raiz, e.name, 'ficha.json'), 'utf8')); } catch (x) { return null; }
  }).filter(Boolean).sort((a, b) => b.criada.localeCompare(a.criada));
  fs.writeFileSync(path.join(raiz, 'indice.json'), JSON.stringify({ auditorias: fichas }));
  return fichas;
}
if (require.main === module) console.log(`${indice(process.argv[2]).length} auditoria(s) no índice`);
module.exports = { indice };
