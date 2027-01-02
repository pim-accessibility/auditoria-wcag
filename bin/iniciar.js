#!/usr/bin/env node
'use strict';
// Launcher: se a ferramenta já está aberta, só abre o browser; senão arranca o servidor em segundo plano e abre o browser.
// Nunca arranca uma segunda instância na mesma porta nem na mesma pasta de dados (ver src/interface/trinco.js).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { pedir, estado } = require('../src/interface/porta');
const trinco = require('../src/interface/trinco');
const linux = require('../src/interface/abrir');

const PORTA = Number(process.env.AUDITORIA_PORTA) || 4787;
const endereco = (porta) => `http://127.0.0.1:${porta}/`;
const URL_APP = endereco(PORTA);
const DADOS = path.resolve(process.env.AUDITORIA_DADOS || path.join(os.homedir(), 'Auditorias-WCAG'));
const VERSAO = require('../package.json').version;
const SEM_BROWSER = process.argv.includes('--sem-browser');

async function abrirBrowser(url = URL_APP) {
  if (SEM_BROWSER) return;
  if (process.platform === 'darwin') execFile('open', [url]);
  else if (process.platform === 'win32') execFile('cmd', ['/c', 'start', '""', url], { windowsHide: true });
  else await linux.abrirOuMostrar(url);
}
// Aviso visível mesmo quando o launcher corre a partir de um atalho (sem terminal)
async function avisar(texto) {
  console.error(texto);
  if (SEM_BROWSER) return;
  try {
    if (process.platform === 'darwin') execFile('osascript', ['-e', `display alert "Auditoria WCAG" message ${JSON.stringify(texto)}`]);
    else if (process.platform === 'win32') execFile('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show(${JSON.stringify(texto).replace(/"/g, "'")}, 'Auditoria WCAG')`], { windowsHide: true });
    else await linux.mostrar(texto);
  } catch (e) { /* sem forma de avisar além da consola */ }
}
const falhar = async (texto) => { process.exitCode = 1; await avisar(texto); };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function ateFicar(tipo, prazo) { for (const fim = Date.now() + prazo; Date.now() < fim; await esperar(200)) if ((await estado(PORTA)).tipo === tipo) return true; return false; }

// Está aberta outra versão (a ferramenta foi atualizada sem a fechar). Só se fecha se não houver nada em curso
async function fecharAntiga(antiga) {
  let livre = false;
  try { const r = await pedir(PORTA, 'GET', '/api/estado', { prazo: 15000 }); livre = r.codigo === 200 && !!r.dados && r.dados.trabalho === null; } catch (e) { /* sem resposta: não se fecha */ }
  // Sem «cancelar», o servidor recusa fechar se entretanto começou uma auditoria
  if (livre) try { livre = (await pedir(PORTA, 'POST', '/api/encerrar', { corpo: { cancelar: false }, prazo: 15000 })).codigo === 200; } catch (e) { livre = false; }
  if (livre && await ateFicar('livre', 15000)) { console.log(`Fechada a versão ${antiga}, que estava aberta. A abrir a ${VERSAO}.`); return true; }
  return false;
}

async function iniciar() {
  let e = await estado(PORTA);
  if (e.tipo === 'muda') e = await estado(PORTA, 10000); // pode só estar ocupada
  if (e.tipo === 'nossa') {
    if (e.versao === VERSAO) { console.log(`A ferramenta já está aberta em ${URL_APP}`); return abrirBrowser(); }
    if (!await fecharAntiga(e.versao)) {
      await abrirBrowser();
      return avisar(`Ainda está aberta a versão ${e.versao} da ferramenta, com uma auditoria em curso ou sem poder fechar. Para passar à ${VERSAO}, espere que a auditoria acabe, carregue em «Fechar a ferramenta» e volte a abri-la.`);
    }
  }
  const d = await trinco.dono(DADOS);
  if (e.tipo === 'muda') return falhar(d && d.porta === PORTA
    ? `A ferramenta está aberta mas não responde. Espere um minuto e volte a tentar. Se continuar assim, reinicie o computador ou termine o processo ${d.pid}.`
    : `O programa que está na porta ${PORTA} não responde, e não parece ser a ferramenta. Feche-o ou defina outra porta na variável AUDITORIA_PORTA.`);
  if (e.tipo === 'outra') return falhar(`A porta ${PORTA} está ocupada por outro programa. Feche-o ou defina outra porta na variável AUDITORIA_PORTA.`);
  // A mesma pasta já está aberta noutra porta: é essa que se mostra
  if (d && d.responde && d.porta !== PORTA) { console.log(`A ferramenta já está aberta em ${endereco(d.porta)}, com a mesma pasta de dados.`); return abrirBrowser(endereco(d.porta)); }

  fs.mkdirSync(DADOS, { recursive: true, mode: 0o700 }); // só se ainda não existir: pode ter dados de clientes
  const log = fs.openSync(path.join(DADOS, 'interface.log'), 'a');
  const filho = spawn(process.execPath, [path.join(__dirname, 'interface.js')], { detached: true, stdio: ['ignore', log, log], windowsHide: true, env: process.env });
  filho.unref();
  // Se a instância anterior ainda estiver a fechar, o servidor espera por ela: o prazo tem de ser maior do que o do trinco
  for (const fim = Date.now() + 25000; Date.now() < fim;) {
    await esperar(250);
    const acabou = filho.exitCode !== null; // antes de perguntar: outro arranque simultâneo pode ter ficado com a pasta
    if ((await estado(PORTA)).tipo === 'nossa') { console.log(`Ferramenta aberta em ${URL_APP}`); return abrirBrowser(); }
    if (acabou) break;
  }
  const preso = await trinco.dono(DADOS); if (preso && !preso.responde) return falhar(trinco.explicar(DADOS, preso));
  return falhar(`A ferramenta não arrancou. Veja o ficheiro ${path.join(DADOS, 'interface.log')}.`);
}

async function parar() {
  const forcar = process.argv.includes('--forcar');
  try {
    const r = await pedir(PORTA, 'POST', '/api/encerrar', { corpo: { cancelar: forcar } });
    if (r.codigo === 409) { console.log(`${r.dados.erro} Use «npm run parar -- --forcar» para cancelar e fechar.`); process.exitCode = 1; }
    else console.log('Ferramenta fechada.');
  } catch (e) { console.log('A ferramenta não está aberta.'); }
}

(process.argv.includes('--parar') ? parar() : iniciar()).catch((e) => falhar(`Erro: ${e.message}`));
