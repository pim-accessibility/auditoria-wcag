#!/usr/bin/env node
'use strict';
// Cria o atalho «Auditoria WCAG» no ambiente de trabalho (macOS, Windows ou Linux).
// O atalho chama sempre o mesmo launcher; não é preciso voltar a instalar para auditar outros sites.
// Se o Node.js mudar de sítio (por exemplo, depois de o atualizar), volte a correr «npm run atalho».
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const NODE = process.execPath;
const RAIZ = path.resolve(__dirname, '..');
const LAUNCHER = path.join(RAIZ, 'bin', 'iniciar.js');
const NOME = 'Auditoria WCAG';

function ambienteDeTrabalho() {
  if (process.platform === 'win32') {
    try { return execFileSync('powershell', ['-NoProfile', '-Command', "[Environment]::GetFolderPath('Desktop')"], { encoding: 'utf8' }).trim(); } catch (e) { /* usa o caminho habitual */ }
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

// ---------- Linux
// Um valor do ficheiro .desktop: a barra invertida escreve-se a dobrar e as mudanças de linha não cabem
function valor(s) { if (/[\0-\x1f]/.test(s)) throw new Error(`O caminho tem um carácter que o atalho não aceita: ${JSON.stringify(s)}`); return s.replace(/\\/g, '\\\\'); }
// Um argumento de Exec (Desktop Entry Specification): entre aspas, com " ` $ \ protegidos, e «%» a dobrar por ser a marca dos campos
const argumento = (s) => valor(`"${s.replace(/(["`$\\])/g, '\\$1').replace(/%/g, '%%')}"`);
// O caminho inverso, como o faz o ambiente gráfico: serve para confirmar o que se escreveu
const lerValor = (v) => v.replace(/\\([sntr\\])/g, (q, c) => ({ s: ' ', n: '\n', t: '\t', r: '\r', '\\': '\\' })[c]);
const lerExec = (v) => [...lerValor(v).matchAll(/"((?:\\.|[^"\\])*)"|(\S+)/g)].map((m) => (m[1] !== undefined ? m[1].replace(/\\(["`$\\])/g, '$1') : m[2]).replace(/%%/g, '%'));
function conteudoLinux({ node = NODE, raiz = RAIZ } = {}) {
  const comando = ['/bin/sh', path.join(raiz, 'scripts/linux/iniciar.sh'), node, path.join(raiz, 'bin/iniciar.js')], icone = path.join(raiz, 'scripts/linux/icone.svg');
  const texto = ['[Desktop Entry]', 'Type=Application', `Name=${NOME}`, 'Comment=Ferramenta local de auditoria WCAG 2.2 A/AA', `Exec=${comando.map(argumento).join(' ')}`, `Path=${valor(raiz)}`, `Icon=${valor(icone)}`, 'Terminal=false', 'StartupNotify=false', 'Categories=Development;', ''].join('\n');
  const campo = (c) => new RegExp(`^${c}=(.*)$`, 'm').exec(texto)[1];
  if (JSON.stringify(lerExec(campo('Exec'))) !== JSON.stringify(comando) || lerValor(campo('Path')) !== raiz || lerValor(campo('Icon')) !== icone) throw new Error('O comando do atalho não ficou bem escrito. Mude a pasta da ferramenta para um caminho sem caracteres especiais.');
  return { texto, comando, icone };
}
// O xdg-user-dir responde com a pasta pessoal quando não há ambiente de trabalho. Uma pasta que não existe não se cria: ninguém a veria
function ambienteLinux(casa = os.homedir(), responder = () => ler('xdg-user-dir', ['DESKTOP'])) {
  const d = responder() || path.join(casa, 'Desktop');
  return path.resolve(d) !== path.resolve(casa) && fs.existsSync(d) ? d : null;
}
function linux() {
  const { texto, comando, icone } = conteudoLinux(), ficheiro = 'auditoria-wcag.desktop';
  for (const f of [...comando, icone]) if (!fs.existsSync(f)) throw new Error(`Falta o ficheiro ${f}.`);
  const dados = process.env.XDG_DATA_HOME, menu = path.join(dados && path.isAbsolute(dados) ? dados : path.join(os.homedir(), '.local', 'share'), 'applications');
  fs.mkdirSync(menu, { recursive: true });
  const noMenu = path.join(menu, ficheiro); fs.writeFileSync(noMenu, texto, { mode: 0o755 });
  const v = spawnSync('desktop-file-validate', [noMenu], { encoding: 'utf8' }); // só existe em alguns sistemas
  if (!v.error && v.status !== 0) throw new Error(`O atalho não é válido: ${(v.stdout + v.stderr).trim()}`);
  console.log(`Atalho pronto no menu de aplicações: ${noMenu}\nProcure «${NOME}» no menu de aplicações para abrir a ferramenta.`);
  const dir = ambienteLinux();
  if (!dir) console.log('Não há pasta do ambiente de trabalho: o atalho fica só no menu.');
  else try {
    const f = path.join(dir, ficheiro); fs.writeFileSync(f, texto, { mode: 0o755 }); fs.chmodSync(f, 0o755);
    ler('gio', ['set', f, 'metadata::trusted', 'true']); // nem todos os ambientes usam gio
    console.log(`Atalho pronto no ambiente de trabalho: ${f}\nNo GNOME (Ubuntu, por exemplo), se ele não abrir, carregue nele com o botão direito do rato e escolha «Permitir executar» («Allow Launching»). Só é preciso uma vez.`);
  } catch (e) { console.log(`Não foi possível criar o atalho no ambiente de trabalho (${e.message}). Use o do menu.`); }
  console.log('Se atualizar o Node.js ou mudar a pasta da ferramenta de sítio, volte a correr «npm run atalho».');
}

function principal() {
  if (process.platform === 'linux') linux();
  else {
    const dir = ambienteDeTrabalho();
    fs.mkdirSync(dir, { recursive: true });
    console.log(`Atalho pronto: ${process.platform === 'darwin' ? macos(dir) : windows(dir)}`);
  }
  console.log('Abra-o para iniciar a ferramenta. Para a fechar, use o botão «Fechar a ferramenta» na própria interface.');
}
if (require.main === module) { try { principal(); } catch (e) { console.error(`Não foi possível criar o atalho: ${e.message}`); process.exitCode = 1; } }
module.exports = { conteudoLinux, lerExec, ambienteLinux };
