'use strict';
// Grava um ficheiro de uma só vez: escreve ao lado e troca. Uma paragem a meio deixa o ficheiro anterior inteiro, nunca meio escrito
const fs = require('fs');
function gravar(f, texto) {
  const t = `${f}.tmp`;
  try { fs.writeFileSync(t, texto); fs.renameSync(t, f); } catch (e) { try { fs.rmSync(t, { force: true }); } catch (x) { /* fica o erro original */ } throw e; }
}
module.exports = { gravar };
