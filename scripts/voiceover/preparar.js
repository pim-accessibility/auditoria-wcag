'use strict';
// Prepara o VoiceOver na versão instalada: browser de testes e ficheiros do Guidepup. Não altera definições do Mac.
// O browser fica dentro desta pasta (PLAYWRIGHT_BROWSERS_PATH=0): na pasta comum, as auditorias normais passariam a usá-lo.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

// O Playwright não oferece o Chrome para testes em macOS 13, mas a versão do macOS 14 funciona a partir do 13.0
function ambiente({ versao = os.release(), arq = process.arch, env = process.env } = {}) {
  const antigo = parseInt(versao, 10) === 22 ? { PLAYWRIGHT_HOST_PLATFORM_OVERRIDE: arq === 'arm64' ? 'mac14-arm64' : 'mac14' } : {};
  return { ...antigo, ...env, PLAYWRIGHT_BROWSERS_PATH: '0' };
}
function preparar() {
  const env = ambiente(), bin = (n) => path.join(__dirname, 'node_modules/.bin', n);
  for (const [cmd, ...a] of [[bin('playwright'), 'install', '--no-shell', 'chromium'], [bin('guidepup'), 'install', 'voiceover']]) if (spawnSync(cmd, a, { stdio: 'inherit', cwd: __dirname, env }).status !== 0) return 1;
  // Só com tudo instalado é que a ferramenta o dá como preparado
  fs.writeFileSync(path.join(__dirname, 'node_modules/.preparado'), '');
  console.log('\nVoiceOver preparado. Falta a permissão indicada em INSTRUCOES.md.');
  return 0;
}
if (require.main === module) process.exitCode = process.platform === 'darwin' ? preparar() : (console.error('O VoiceOver só existe em Mac.'), 1);
module.exports = { ambiente };
