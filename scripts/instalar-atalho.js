#!/usr/bin/env node
'use strict';
// Cria o atalho «Auditoria WCAG» no ambiente de trabalho (macOS, Windows ou Linux).
// O atalho chama sempre o mesmo launcher; não é preciso voltar a instalar para auditar outros sites.
// Se o Node.js mudar de sítio (por exemplo, depois de o atualizar), volte a correr «npm run atalho».
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const NODE = process.execPath;
const RAIZ = path.resolve(__dirname, '..');
const LAUNCHER = path.join(RAIZ, 'bin', 'iniciar.js');
const NOME = 'Auditoria WCAG';

function ambienteDeTrabalho() {
  if (process.platform === 'win32') {
    try { return execFileSync('powershell', ['-NoProfile', '-Command', "[Environment]::GetFolderPath('Desktop')"], { encoding: 'utf8' }).trim(); } catch (e) { /* usa o caminho habitual */ }
  }
  if (process.platform === 'linux') {
    try { const d = execFileSync('xdg-user-dir', ['DESKTOP'], { encoding: 'utf8' }).trim(); if (d) return d; } catch (e) { /* usa o caminho habitual */ }
  }
  return path.join(os.homedir(), 'Desktop');
}

// Sem identificador próprio, o macOS não reconhece a autorização de Acessibilidade dada ao atalho, e o VoiceOver não recebe teclas
const ID = 'com.pim-accessibility.auditoria-wcag';
const ler = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { return null; } };
function macos(dir) {
  const app = path.join(dir, `${NOME}.app`);
  const script = `do shell script quoted form of ${JSON.stringify(NODE)} & " " & quoted form of ${JSON.stringify(LAUNCHER)} & " > /dev/null 2>&1"`;
  const plist = path.join(app, 'Contents/Info.plist'), buddy = '/usr/libexec/PlistBuddy';
  // Um atalho igual fica como está: criá-lo de novo podia obrigar a repetir a autorização
  if (fs.existsSync(app) && ler(buddy, ['-c', 'Print :CFBundleIdentifier', plist]) === ID && ler('osadecompile', [app]) === script) return app;
  fs.rmSync(app, { recursive: true, force: true });
  execFileSync('osacompile', ['-o', app, '-e', script]);
  execFileSync(buddy, ['-c', `Add :CFBundleIdentifier string ${ID}`, plist]);
  execFileSync('xattr', ['-cr', app]); execFileSync('codesign', ['--force', '--deep', '-s', '-', app], { stdio: 'ignore' });
  return app;
}

function windows(dir) {
  // O .vbs arranca o launcher sem abrir nenhuma janela de consola
  const vbs = path.join(RAIZ, 'bin', 'iniciar.vbs');
  fs.writeFileSync(vbs, `Set sh = CreateObject("WScript.Shell")\r\nsh.Run """${NODE}"" ""${LAUNCHER}""", 0, False\r\n`);
  const lnk = path.join(dir, `${NOME}.lnk`);
  const ps = [
    '$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:ATALHO_LNK)',
    "$s.TargetPath = Join-Path $env:SystemRoot 'System32\\wscript.exe'",
    '$s.Arguments = \'"\' + $env:ATALHO_VBS + \'"\'',
    '$s.WorkingDirectory = $env:ATALHO_RAIZ',
    "$s.Description = 'Abre a ferramenta local de auditoria WCAG 2.2 A/AA'",
    '$s.Save()'
  ].join('; ');
  execFileSync('powershell', ['-NoProfile', '-Command', ps], { env: { ...process.env, ATALHO_LNK: lnk, ATALHO_VBS: vbs, ATALHO_RAIZ: RAIZ } });
  return lnk;
}

function linux(dir) {
  const q = (s) => `"${s.replace(/(["`$\\])/g, '\\$1')}"`;
  const conteudo = `[Desktop Entry]\nType=Application\nName=${NOME}\nComment=Ferramenta local de auditoria WCAG 2.2 A/AA\nExec=${q(NODE)} ${q(LAUNCHER)}\nPath=${RAIZ}\nTerminal=false\nCategories=Development;\n`;
  const ficheiro = path.join(dir, 'auditoria-wcag.desktop');
  fs.writeFileSync(ficheiro, conteudo, { mode: 0o755 });
  const menu = path.join(os.homedir(), '.local', 'share', 'applications');
  try { fs.mkdirSync(menu, { recursive: true }); fs.writeFileSync(path.join(menu, 'auditoria-wcag.desktop'), conteudo, { mode: 0o755 }); } catch (e) { /* só no ambiente de trabalho */ }
  try { execFileSync('gio', ['set', ficheiro, 'metadata::trusted', 'true'], { stdio: 'ignore' }); } catch (e) { /* nem todos os ambientes usam gio */ }
  return ficheiro;
}

const dir = ambienteDeTrabalho();
fs.mkdirSync(dir, { recursive: true });
const criado = process.platform === 'darwin' ? macos(dir) : process.platform === 'win32' ? windows(dir) : linux(dir);
console.log(`Atalho pronto: ${criado}`);
console.log('Abra-o para iniciar a ferramenta. Para a fechar, use o botão «Fechar a ferramenta» na própria interface.');
