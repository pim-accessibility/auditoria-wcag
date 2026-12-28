'use strict';
// Escolhe o browser: --chrome, CHROME_PATH, Chromium do Playwright (undefined) ou um Chrome/Chromium/Edge do sistema.
const fs = require('fs');
const os = require('os');
const path = require('path');

function candidatos(plataforma = process.platform, env = process.env, casa = os.homedir()) {
  if (plataforma === 'darwin') return ['Google Chrome', 'Chromium', 'Microsoft Edge'].flatMap((n) => ['/Applications', path.posix.join(casa, 'Applications')].map((d) => `${d}/${n}.app/Contents/MacOS/${n}`));
  if (plataforma === 'win32') {
    const bases = [env.ProgramFiles || 'C:\\Program Files', env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', env.LOCALAPPDATA].filter(Boolean);
    return ['Google\\Chrome\\Application\\chrome.exe', 'Chromium\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe'].flatMap((n) => bases.map((b) => `${b}\\${n}`));
  }
  return ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable'].map((n) => `/usr/bin/${n}`).concat('/snap/bin/chromium');
}
const doSistema = (existe = fs.existsSync, lista = candidatos()) => lista.find((p) => existe(p)) || null;
function doPlaywright(existe = fs.existsSync) { try { return existe(require('playwright').chromium.executablePath()); } catch (e) { return false; } }

function chromeDisponivel(pedido, { existe = fs.existsSync, env = process.env } = {}) {
  if (pedido) return pedido;
  if (env.CHROME_PATH) return env.CHROME_PATH;
  if (doPlaywright(existe)) return undefined;
  const p = doSistema(existe); if (p) return p;
  throw new Error('Não encontrei nenhum Chrome, Chromium ou Edge. Instale o Google Chrome (google.com/chrome), corra «npx playwright install chromium» ou indique --chrome <caminho>.');
}

module.exports = { chromeDisponivel, candidatos, doSistema, doPlaywright };
