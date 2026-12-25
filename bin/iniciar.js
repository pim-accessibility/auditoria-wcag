#!/usr/bin/env node
'use strict';
// Launcher: se a ferramenta já está aberta, só abre o browser; senão arranca o servidor em segundo plano e abre o browser.
// Nunca arranca uma segunda instância (a porta funciona como trinco).
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');

const PORTA = Number(process.env.AUDITORIA_PORTA) || 4787;
const URL_APP = `http://127.0.0.1:${PORTA}/`;
const DADOS = path.resolve(process.env.AUDITORIA_DADOS || path.join(os.homedir(), 'Auditorias-WCAG'));
const SEM_BROWSER = process.argv.includes('--sem-browser');

function pedir(metodo, caminho, corpo) {
  return new Promise((ok, falha) => {
    const req = http.request({ host: '127.0.0.1', port: PORTA, path: caminho, method: metodo, timeout: 2000, headers: { 'X-Auditoria': '1', 'Content-Type': 'application/json' } }, (res) => {
      let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => { try { ok({ codigo: res.statusCode, dados: JSON.parse(t) }); } catch (e) { ok({ codigo: res.statusCode, dados: null }); } });
    });
    req.on('error', falha); req.on('timeout', () => req.destroy(new Error('timeout')));
    if (corpo) req.write(JSON.stringify(corpo));
    req.end();
  });
}
async function estado() {
  try { const r = await pedir('GET', '/api/identidade'); return r.dados && r.dados.app === 'auditoria-wcag' ? 'nossa' : 'outra'; }
  catch (e) { return e.code === 'ECONNREFUSED' ? 'livre' : 'outra'; }
}
function abrirBrowser() {
  if (SEM_BROWSER) return;
  if (process.platform === 'darwin') execFile('open', [URL_APP]);
  else if (process.platform === 'win32') execFile('cmd', ['/c', 'start', '""', URL_APP], { windowsHide: true });
  else execFile('xdg-open', [URL_APP]).on('error', () => console.log(`Abra ${URL_APP} no browser.`));
}
// Aviso visível mesmo quando o launcher corre a partir de um atalho (sem terminal)
function avisar(texto) {
  console.error(texto);
  try {
    if (process.platform === 'darwin') execFile('osascript', ['-e', `display alert "Auditoria WCAG" message ${JSON.stringify(texto)}`]);
    else if (process.platform === 'win32') execFile('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show(${JSON.stringify(texto).replace(/"/g, "'")}, 'Auditoria WCAG')`], { windowsHide: true });
    else execFile('notify-send', ['Auditoria WCAG', texto]).on('error', () => {});
  } catch (e) { /* sem forma de avisar além da consola */ }
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function iniciar() {
  const e = await estado();
  if (e === 'nossa') { console.log(`A ferramenta já está aberta em ${URL_APP}`); abrirBrowser(); return; }
  if (e === 'outra') { avisar(`A porta ${PORTA} está ocupada por outro programa. Feche-o ou defina outra porta na variável AUDITORIA_PORTA.`); process.exitCode = 1; return; }
  fs.mkdirSync(DADOS, { recursive: true });
  const log = fs.openSync(path.join(DADOS, 'interface.log'), 'a');
  const filho = spawn(process.execPath, [path.join(__dirname, 'interface.js')], { detached: true, stdio: ['ignore', log, log], windowsHide: true, env: process.env });
  filho.unref();
  for (let i = 0; i < 40; i++) {
    await esperar(250);
    if (await estado() === 'nossa') { console.log(`Ferramenta aberta em ${URL_APP}`); abrirBrowser(); return; }
    if (filho.exitCode !== null) break;
  }
  avisar(`A ferramenta não arrancou. Veja o ficheiro ${path.join(DADOS, 'interface.log')}.`);
  process.exitCode = 1;
}

async function parar() {
  const forcar = process.argv.includes('--forcar');
  try {
    const r = await pedir('POST', '/api/encerrar', { cancelar: forcar });
    if (r.codigo === 409) { console.log(`${r.dados.erro} Use «npm run parar -- --forcar» para cancelar e fechar.`); process.exitCode = 1; }
    else console.log('Ferramenta fechada.');
  } catch (e) { console.log('A ferramenta não está aberta.'); }
}

(process.argv.includes('--parar') ? parar() : iniciar()).catch((e) => { avisar(`Erro: ${e.message}`); process.exitCode = 1; });
