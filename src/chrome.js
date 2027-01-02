'use strict';
// Escolhe o browser: --chrome, CHROME_PATH, o que a instalação provou que abre, Chromium do Playwright (undefined) ou um Chrome/Chromium/Edge do sistema.
const fs = require('fs');
const os = require('os');
const path = require('path');

function candidatos(plataforma = process.platform, env = process.env, casa = os.homedir()) {
  if (plataforma === 'darwin') return ['Google Chrome', 'Chromium', 'Microsoft Edge'].flatMap((n) => ['/Applications', path.posix.join(casa, 'Applications')].map((d) => `${d}/${n}.app/Contents/MacOS/${n}`));
  if (plataforma === 'win32') {
    const bases = [env.ProgramFiles || 'C:\\Program Files', env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', env.LOCALAPPDATA].filter(Boolean);
    return ['Google\\Chrome\\Application\\chrome.exe', 'Chromium\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe'].flatMap((n) => bases.map((b) => `${b}\\${n}`));
  }
  return ['google-chrome', 'google-chrome-stable', 'microsoft-edge', 'microsoft-edge-stable', 'chromium', 'chromium-browser'].map((n) => `/usr/bin/${n}`).concat('/snap/bin/chromium');
}
// Em snap, o Chromium não vê as pastas temporárias e muitas vezes não abre. No Ubuntu, /usr/bin/chromium-browser é só um guião que encaminha para lá
function ehSnap(p) {
  if (/^\/snap\//.test(p)) return true;
  try { const real = fs.realpathSync(p); return /^\/snap\/|\/snapd?$/.test(real) || (fs.statSync(real).size < 64 * 1024 && /\/snap\/bin\/|snap install/.test(fs.readFileSync(real, 'utf8'))); } catch (e) { return false; }
}
// Um snap só serve depois de provado pela instalação: aqui não se escolhe
const doSistema = (existe = fs.existsSync, lista = candidatos(), snap = ehSnap) => lista.find((p) => existe(p) && !snap(p)) || null;
function doPlaywright(existe = fs.existsSync) { try { return existe(require('playwright').chromium.executablePath()); } catch (e) { return false; } }

// O browser que «npm run instalar» abriu com sucesso: { playwright: true } ou { caminho }. Fica em node_modules: o git ignora-o e cada instalação volta a prová-lo
const ESCOLHA = path.join(__dirname, '..', 'node_modules', '.auditoria-browser.json');
function lerEscolha(ficheiro = ESCOLHA) { try { const e = JSON.parse(fs.readFileSync(ficheiro, 'utf8')); return e && (e.playwright === true || (typeof e.caminho === 'string' && e.caminho)) ? e : null; } catch (e) { return null; } }
const gravarEscolha = (caminho, ficheiro = ESCOLHA) => fs.writeFileSync(ficheiro, JSON.stringify(caminho ? { caminho } : { playwright: true }));

// Abre mesmo o browser, carrega uma página mínima e fecha-o. Devolve null se correu bem, ou o que falhou.
// O Chromium do Playwright são dois programas, um sem janela (análise) e outro com janela (login): têm de abrir os dois
async function provar(caminho, { prazo = 60000, playwright = () => require('playwright') } = {}) {
  let chromium; try { chromium = playwright().chromium; } catch (e) { return `O Playwright não está instalado: ${e.message}`; }
  const abrir = async (executablePath) => {
    let t = null, b = null, expirou = false; const fora = new Promise((ok, no) => { t = setTimeout(() => { expirou = true; no(new Error('O browser não respondeu a tempo.')); }, prazo); });
    const arranque = chromium.launch({ headless: true, timeout: prazo, ...(executablePath ? { executablePath } : {}) });
    arranque.then((x) => { if (expirou) x.close().catch(() => {}); }, () => {}); // abriu tarde demais: não fica esquecido
    try {
      b = await Promise.race([arranque, fora]);
      const titulo = await Promise.race([(async () => { const p = await b.newPage(); await p.goto('data:text/html,<title>prova</title><p>ok'); return p.title(); })(), fora]);
      if (titulo !== 'prova') throw new Error('O browser abriu, mas não carregou uma página.');
    } finally { clearTimeout(t); if (b) await Promise.race([b.close().catch(() => {}), new Promise((ok) => setTimeout(ok, 5000).unref())]); }
  };
  try { await abrir(caminho); if (!caminho) await abrir(chromium.executablePath()); return null; } catch (e) { return String(e.message || e) || 'O browser não abriu.'; }
}
// O Chromium está lá, mas o Linux não tem as bibliotecas de que ele precisa
const faltamBibliotecas = (erro) => /missing dependencies|missing libraries|shared librar|install-deps/i.test(erro || '');

function chromeDisponivel(pedido, { existe = fs.existsSync, env = process.env, escolha = lerEscolha() } = {}) {
  if (pedido) return pedido;
  if (env.CHROME_PATH) return env.CHROME_PATH;
  if (escolha && escolha.caminho && existe(escolha.caminho)) return escolha.caminho;
  if (doPlaywright(existe)) return undefined;
  const p = doSistema(existe); if (p) return p;
  throw new Error('Não encontrei nenhum Chrome, Chromium ou Edge. Instale o Google Chrome (google.com/chrome), corra «npm run instalar» ou indique --chrome <caminho>.');
}

module.exports = { chromeDisponivel, candidatos, doSistema, doPlaywright, ehSnap, provar, faltamBibliotecas, lerEscolha, gravarEscolha };
