#!/usr/bin/env node
'use strict';
// «npm run verificar»: diz se este computador está pronto para a ferramenta, sem mudar nada.
// Uma linha por verificação. FALTA é o que impede de trabalhar (código de saída 1); AVISO é o que só limita.
const fs = require('fs');
const os = require('os');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const VERSAO = require('../package.json').version;
const GB = 1024 ** 3;

const node = (versao = process.versions.node) => (parseInt(versao, 10) >= 20 ? ['OK', `Node.js ${versao}`] : ['FALTA', `Node.js ${versao}: é preciso o 20 ou superior`, 'Instale a versão LTS (https://nodejs.org/) e corra «npm run instalar».']);

async function browser({ chrome, plataforma = process.platform } = {}) {
  let C, caminho; try { C = chrome || require('../src/chrome'); caminho = C.chromeDisponivel(); } catch (e) { return ['FALTA', 'Nenhum browser para analisar as páginas', 'Corra «npm run instalar».']; }
  const nome = caminho || 'Chromium do Playwright', erro = await C.provar(caminho);
  if (!erro) return ['OK', `O browser abre: ${nome}`];
  return ['FALTA', `O browser não abre: ${nome}`, plataforma === 'linux' && C.faltamBibliotecas(erro) ? 'Faltam bibliotecas do sistema. Em Ubuntu, Debian e semelhantes: npx playwright install-deps chromium (pede a palavra-passe de administrador). Noutro Linux, instale o Google Chrome. Depois corra «npm run instalar».' : 'Corra «npm run instalar». Se não resolver, instale o Google Chrome (https://www.google.com/chrome/) e repita.'];
}
// A pasta mais próxima que já existe: a de dados só se cria quando a ferramenta abre
function existente(d) { for (let p = d; ; p = path.dirname(p)) if (fs.existsSync(p) || p === path.dirname(p)) return p; }
function escrita(dados) {
  const p = existente(dados);
  try { if (!fs.statSync(p).isDirectory()) throw new Error('não é uma pasta'); fs.accessSync(p, fs.constants.W_OK | fs.constants.X_OK); return ['OK', `Pode guardar auditorias em ${dados}`]; }
  catch (e) { return ['FALTA', `Não pode guardar auditorias em ${dados}`, `Confirme as permissões de ${p}, ou indique outra pasta na variável AUDITORIA_DADOS.`]; }
}
function espaco(dados, medir = (p) => { const s = fs.statfsSync(p); return s.bavail * s.bsize; }) {
  let livre; try { livre = medir(existente(dados)); } catch (e) { return ['AVISO', 'Não foi possível saber o espaço livre', 'Confirme que tem pelo menos 2 GB livres.']; }
  const t = `Espaço livre: ${(livre / GB).toFixed(1).replace('.', ',')} GB`;
  return livre < GB / 4 ? ['FALTA', t, 'Liberte espaço: uma auditoria pode não caber.'] : livre < 2 * GB ? ['AVISO', t, 'Liberte espaço: convém ter pelo menos 2 GB.'] : ['OK', t];
}
async function porta(n, versao = VERSAO) {
  const { estado } = require('../src/interface/porta'), e = await estado(n, 5000);
  if (e.tipo === 'livre') return ['OK', `A porta ${n} está livre`];
  if (e.tipo === 'nossa') return e.versao === versao ? ['OK', `A ferramenta está aberta na porta ${n}`] : ['AVISO', `Na porta ${n} está aberta a versão ${e.versao}, e esta é a ${versao}`, 'Feche a ferramenta e volte a abri-la.'];
  return ['FALTA', e.tipo === 'muda' ? `O programa na porta ${n} não responde` : `A porta ${n} está ocupada por outro programa`, e.tipo === 'muda' ? 'Se for a ferramenta, espere um minuto e repita. Se não, feche esse programa ou defina outra porta em AUDITORIA_PORTA.' : 'Feche-o ou defina outra porta na variável AUDITORIA_PORTA.'];
}
const ecra = (env = process.env) => (env.DISPLAY || env.WAYLAND_DISPLAY ? ['OK', 'Há ambiente gráfico'] : ['AVISO', 'Não há ambiente gráfico', 'As páginas com login precisam de uma janela: use a ferramenta numa sessão gráfica.']);
function voiceover(estado = require('../src/motores/voiceover').estado()) {
  if (estado.disponivel) return ['OK', 'VoiceOver pronto', estado.aviso];
  // A autorização é dada ao atalho, não ao Terminal: daqui não se sabe se ele a tem
  if (estado.falta === 'teclas') return ['AVISO', 'VoiceOver preparado, mas este Terminal não o pode controlar', 'É normal: a autorização é do atalho «Auditoria WCAG». Abra a ferramenta pelo atalho e confirme lá.'];
  return ['AVISO', 'VoiceOver por preparar (opcional)', estado.motivo];
}

async function verificar({ plataforma = process.platform, env = process.env, escrever = console.log, provas } = {}) {
  const dados = path.resolve(env.AUDITORIA_DADOS || path.join(os.homedir(), 'Auditorias-WCAG'));
  const lista = provas || [() => node(), () => browser(), () => escrita(dados), () => espaco(dados), () => porta(Number(env.AUDITORIA_PORTA) || 4787), ...(plataforma === 'linux' ? [() => ecra(env)] : []), ...(plataforma === 'darwin' ? [() => voiceover()] : [])];
  escrever(`Auditoria WCAG ${VERSAO} · ${RAIZ}`);
  let falta = 0;
  for (const prova of lista) {
    let r; try { r = await prova(); } catch (e) { r = ['FALTA', `Uma verificação falhou: ${e.message}`, 'Corra «npm run instalar».']; }
    if (r[0] === 'FALTA') falta++;
    escrever(`${r[0].padEnd(5)}  ${r[1]}${r[2] ? `. ${r[2]}` : ''}`);
  }
  escrever(falta ? '\nA ferramenta ainda não está pronta: resolva o que tem FALTA.' : '\nA ferramenta está pronta.');
  return falta ? 1 : 0;
}

if (require.main === module) verificar().then((c) => process.exit(c));
module.exports = { verificar, node, browser, escrita, espaco, porta, ecra, voiceover };
