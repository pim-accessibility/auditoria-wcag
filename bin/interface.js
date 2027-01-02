#!/usr/bin/env node
'use strict';
// Servidor da interface local (normalmente arrancado pelo launcher bin/iniciar.js)
const { iniciar, PORTA, DADOS } = require('../src/interface/servidor');
const trinco = require('../src/interface/trinco');

// Primeiro a pasta, depois a porta: arrumar os restos de uma utilização anterior só é seguro com a pasta reservada
trinco.obter(DADOS, PORTA).then(iniciar).then(({ url, dados }) => {
  console.log(`Interface de auditoria em ${url} (só acessível a partir deste computador)`);
  console.log(`Auditorias guardadas em ${dados}`);
}).catch((e) => {
  if (e.code === 'EADDRINUSE') console.error('A porta já está a ser usada: a ferramenta já deve estar aberta (use o atalho para a abrir no browser).');
  else console.error('Erro ao arrancar a interface:', e.message);
  process.exit(1);
});
