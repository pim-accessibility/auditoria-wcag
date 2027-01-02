#!/usr/bin/env node
'use strict';
// Segundo passo de «npm run instalar» (depois do npm ci): browser e atalho.
// Só dá a instalação por boa depois de abrir mesmo um browser. O que abriu fica guardado e é o que as auditorias usam.
// O Playwright deixou de suportar o Chromium em sistemas antigos (por exemplo macOS 13): nesse caso serve o Chrome já instalado.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { candidatos, provar, faltamBibliotecas, gravarEscolha } = require('../src/chrome');

const NODE_MINIMO = 20, DEPENDENCIAS = 'npx playwright install-deps chromium';
// O instalador do Playwright sem passar pelo npx: não depende da consola nem do PATH
const correr = (...a) => spawnSync(process.execPath, a, { stdio: 'inherit', cwd: path.resolve(__dirname, '..') }).status === 0;
const instalarChromium = () => correr(path.join(path.dirname(require.resolve('playwright/package.json')), 'cli.js'), 'install', 'chromium');
const criarAtalho = () => correr(path.join(__dirname, 'instalar-atalho.js'));
const resumir = (erro) => (erro || '').split('\n').map((l) => l.replace(/[╔═╗║╚╝]/g, '').trim()).filter(Boolean).slice(0, 2).join(' ').slice(0, 300);

// O que fazer quando nenhum browser abre. A ferramenta nunca corre comandos de administrador: só os indica
function ajuda({ instalado, erro, outros, plataforma }) {
  const t = [];
  if (!instalado) t.push('Não foi possível instalar o Chromium do Playwright (sistema não suportado ou falha de rede).');
  else if (plataforma === 'linux' && faltamBibliotecas(erro)) t.push('O browser da ferramenta ficou instalado, mas não abre: faltam bibliotecas do sistema.');
  else t.push(`O browser da ferramenta ficou instalado, mas não abre. Motivo: ${resumir(erro)}`);
  if (outros.length) t.push(...outros.map((o) => `Também não abriu: ${o.caminho}. Motivo: ${resumir(o.erro)}`)); else t.push('Não há Chrome, Chromium nem Edge neste computador que se possa usar.');
  t.push('', 'O que fazer:');
  if (plataforma === 'linux' && instalado) t.push('1. Em Ubuntu, Debian e semelhantes, escreva neste terminal:', `     ${DEPENDENCIAS}`, '   O sistema pede a palavra-passe de administrador para instalar as bibliotecas.', '2. Volte a correr «npm run instalar».', '', 'Em alternativa, ou noutro Linux: instale o Google Chrome (https://www.google.com/chrome/) e volte a correr «npm run instalar».');
  else t.push('Instale o Google Chrome (https://www.google.com/chrome/) e volte a correr «npm run instalar».', 'Se já tem um Chrome noutra pasta, indique-o na variável CHROME_PATH. Se foi uma falha de rede, tente outra vez.');
  return `\n${t.join('\n')}`;
}

async function instalar({ chromium = instalarChromium, provar: prova = provar, sistema = () => candidatos().filter((p) => fs.existsSync(p)), gravar = gravarEscolha, atalho = criarAtalho, env = process.env, plataforma = process.platform, versaoNode = process.versions.node, avisar = console.log } = {}) {
  if (parseInt(versaoNode, 10) < NODE_MINIMO) { avisar(`\nEste computador tem o Node.js ${versaoNode} e a ferramenta precisa do ${NODE_MINIMO} ou superior. Instale a versão LTS (https://nodejs.org/) e volte a correr «npm run instalar».`); return 1; }
  const instalado = chromium(); let erro = null, escolhido;
  // Enquanto CHROME_PATH estiver definida, é esse que as auditorias usam: é esse que tem de abrir, e não outro
  const doAmbiente = env.CHROME_PATH || null;
  if (doAmbiente) {
    avisar('\nA confirmar que o browser indicado em CHROME_PATH abre…');
    const e = fs.existsSync(doAmbiente) ? await prova(doAmbiente) : 'o ficheiro não existe.';
    if (e) { avisar(`\nO browser indicado na variável CHROME_PATH não abre: ${doAmbiente}\nMotivo: ${plataforma === 'linux' && faltamBibliotecas(e) ? `faltam bibliotecas do sistema. Em Ubuntu, Debian e semelhantes: ${DEPENDENCIAS}` : resumir(e)}\n\nEnquanto a variável estiver definida, as auditorias usam esse browser e falham. Corrija-a ou apague-a, e volte a correr «npm run instalar».`); return 1; }
    escolhido = doAmbiente; avisar(`\nVai ser usado o browser que indicou em CHROME_PATH: ${escolhido}\nFica guardado: não precisa de definir a variável ao abrir a ferramenta.`);
  } else if (instalado) { avisar('\nA confirmar que o browser abre…'); erro = await prova(undefined); }
  if (!doAmbiente && (!instalado || erro)) {
    const outros = [];
    for (const caminho of sistema()) { const e = await prova(caminho); if (!e) { escolhido = caminho; break; } outros.push({ caminho, erro: e }); }
    if (!escolhido) { avisar(ajuda({ instalado, erro, outros, plataforma })); return 1; }
    avisar(`\n${instalado ? 'O Chromium do Playwright não abre neste computador' : 'O Chromium do Playwright não ficou instalado (sistema não suportado ou falha de rede)'}.\nVai ser usado o browser deste computador: ${escolhido}`);
  }
  // Sem a escolha guardada, as auditorias podiam usar o browser que não abre
  try { gravar(escolhido); } catch (e) { avisar(`\nNão foi possível guardar a escolha do browser: ${e.message}\nConfirme que pode escrever na pasta da ferramenta e volte a correr «npm run instalar».`); return 1; }
  if (!atalho()) { avisar('\nNão foi possível criar o atalho. A ferramenta funciona na mesma: abra-a com «npm run iniciar», ou repita com «npm run atalho».'); return 1; }
  return 0;
}

if (require.main === module) instalar().then((c) => { process.exitCode = c; }, (e) => { console.error(`\nA instalação falhou: ${e.message}`); process.exitCode = 1; });
module.exports = { instalar, DEPENDENCIAS, NODE_MINIMO, resumir };
