'use strict';
// Execução em paralelo com um máximo comum a toda a auditoria: cada etapa com o seu contexto de browser ocupa um lugar.
// Quem tem um lugar nunca pode pedir outro nem esperar por quem ainda precisa de um: com o limite esgotado, ficariam os dois à espera.
const os = require('os');

const MAXIMO = 8;
// Lugares em simultâneo: o pedido (ou AUDITAR_PARALELO), entre 1 e 8; senão, conforme o processador e a memória
function capacidad(pedido) {
  for (const v of [pedido, process.env.AUDITAR_PARALELO]) { const n = v === '' || v == null ? NaN : Number(v); if (Number.isFinite(n)) return Math.min(MAXIMO, Math.max(1, Math.floor(n))); }
  const nucleos = os.availableParallelism ? os.availableParallelism() : os.cpus().length, gb = os.totalmem() / 2 ** 30;
  return Math.max(1, Math.min(4, Math.floor(nucleos * 0.75), Math.floor(gb / 3)));
}

// Devolve correr(fn): espera por um lugar, por ordem de chegada, e liberta-o sempre no fim, também em erro
function limitador(n) {
  const max = Math.max(1, Math.floor(n) || 1), fila = [];
  let ativos = 0;
  const seguinte = () => { while (ativos < max && fila.length) { ativos++; fila.shift()(); } };
  return async function correr(fn) {
    await new Promise((ok) => { fila.push(ok); seguinte(); });
    try { return await fn(); } finally { ativos--; seguinte(); }
  };
}

module.exports = { capacidad, limitador };
