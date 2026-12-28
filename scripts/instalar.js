#!/usr/bin/env node
'use strict';
// Segundo passo de «npm run instalar» (depois do npm ci): browser e atalho.
// O Playwright deixou de suportar o Chromium em sistemas antigos (por exemplo macOS 13): nesse caso serve o Chrome já instalado.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { doSistema } = require('../src/chrome');

// O instalador do Playwright sem passar pelo npx: não depende da consola nem do PATH
const correr = (...a) => spawnSync(process.execPath, a, { stdio: 'inherit', cwd: path.resolve(__dirname, '..') }).status === 0;
const instalarChromium = () => correr(path.join(path.dirname(require.resolve('playwright/package.json')), 'cli.js'), 'install', 'chromium');
const criarAtalho = () => correr(path.join(__dirname, 'instalar-atalho.js'));

function instalar({ chromium = instalarChromium, sistema = doSistema, atalho = criarAtalho, env = process.env, avisar = console.log } = {}) {
  if (!chromium()) {
    const doAmbiente = env.CHROME_PATH && fs.existsSync(env.CHROME_PATH) ? env.CHROME_PATH : null;
    const browser = doAmbiente || sistema();
    if (!browser) {
      avisar('\nNão foi possível instalar o Chromium do Playwright e não há Chrome, Chromium nem Edge neste computador.\nInstale o Google Chrome (https://www.google.com/chrome/) e volte a correr «npm run instalar».\nSe já tem um Chrome noutra pasta, indique-o na variável CHROME_PATH. Se foi uma falha de rede, tente outra vez.');
      return 1;
    }
    avisar(`\nO Chromium do Playwright não ficou instalado (sistema não suportado ou falha de rede).\nVai ser usado o browser deste computador: ${browser}`);
    if (doAmbiente) avisar('A variável CHROME_PATH tem de estar definida também quando abrir a ferramenta.');
  }
  if (!atalho()) { avisar('\nNão foi possível criar o atalho. A ferramenta funciona na mesma: abra-a com «npm run iniciar», ou repita com «npm run atalho».'); return 1; }
  return 0;
}

if (require.main === module) process.exitCode = instalar();
module.exports = { instalar };
