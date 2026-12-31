'use strict';
// Prepara o VoiceOver na versão instalada: browser de testes e ficheiros do Guidepup. Não altera definições do Mac.
// O browser fica dentro desta pasta (PLAYWRIGHT_BROWSERS_PATH=0): na pasta comum, as auditorias normais passariam a usá-lo.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { ambiente } = require('../../src/motores/voiceover');

function preparar() {
  const env = ambiente(), bin = (n) => path.join(__dirname, 'node_modules/.bin', n);
  for (const [cmd, ...a] of [[bin('playwright'), 'install', '--no-shell', 'chromium'], [bin('guidepup'), 'install', 'voiceover']]) if (spawnSync(cmd, a, { stdio: 'inherit', cwd: __dirname, env }).status !== 0) return 1;
  // Só com tudo instalado é que a ferramenta o dá como preparado
  fs.writeFileSync(path.join(__dirname, 'node_modules/.preparado'), '');
  console.log('\nVoiceOver preparado. Falta a permissão indicada em INSTRUCOES.md.');
  return 0;
}
if (require.main === module) process.exitCode = process.platform === 'darwin' ? preparar() : (console.error('O VoiceOver só existe em Mac.'), 1);
