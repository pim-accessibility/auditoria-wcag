'use strict';
// Trinco da pasta de dados: duas instâncias, mesmo em portas diferentes, nunca mexem nas mesmas auditorias.
// Guarda o pid e a hora de arranque do processo. Só com o pid, um programa que o recebesse depois prenderia a ferramenta para sempre.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { estado } = require('./porta');

const NOME = '.trinco';
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const correr = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8', timeout: 8000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } }).trim() || null; } catch (e) { return null; } };

// Marca que não se repete: muda sempre que o pid passa para outro processo. «null» quando não se consegue saber
function arranque(pid, plataforma = process.platform) {
  if (plataforma === 'linux') {
    try {
      const campos = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^[\s\S]*\)\s/, '').split(' ');
      return campos[0] === 'Z' ? 'terminado' : `${fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim()} ${campos[19]}`;
    } catch (e) { return null; }
  }
  if (plataforma === 'win32') return correr('powershell', ['-NoProfile', '-Command', `([DateTimeOffset](Get-Process -Id ${Number(pid)}).StartTime).ToUnixTimeMilliseconds()`]);
  return correr('/bin/ps', ['-o', 'lstart=', '-p', String(pid)]);
}
const existe = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const lerTexto = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return null; } };
function interpretar(texto) { try { const t = JSON.parse(texto); return Number.isInteger(t.pid) && t.pid > 0 ? t : null; } catch (e) { return null; } }

const MARGEM = 5 * 60000; // acertos do relógio entre o arranque do computador e agora
// Quem tem a pasta: null se ninguém (ou se quem a tinha já não existe). «responde» diz se o servidor dele atende
async function dono(pasta, { marca = arranque, vivo = existe, quem = estado, ligado = () => Date.now() - os.uptime() * 1000 } = {}) {
  const f = path.join(pasta, NOME), texto = lerTexto(f); if (texto === null) return null;
  const t = interpretar(texto);
  if (!t) { let idade = Infinity; try { idade = Date.now() - fs.statSync(f).mtimeMs; } catch (e) { /* já saiu */ } return Math.abs(idade) < 3000 ? { pid: null, porta: null, responde: false } : null; } // pode estar a ser escrito agora
  if (!vivo(t.pid)) return null;
  const e = t.porta ? await quem(t.porta) : {}, responde = e.tipo === 'nossa' && e.pid === t.pid;
  if (responde) return { ...t, responde };
  const m = marca(t.pid); // só se pergunta ao sistema quando o servidor não atende: no Windows demora
  // O processo existe e não se sabe se é a ferramenta. Um trinco de antes de o computador ter sido ligado está abandonado: nenhum processo dura tanto.
  // Os outros não se tomam, que a pasta podia estar em uso: «explicar» diz como sair daqui
  if (m === null || (!t.marca && Number.isNaN(Number(m)))) return Number.isFinite(t.inicio) && t.inicio < ligado() - MARGEM ? null : { ...t, responde, incerto: true };
  const mesmo = t.marca ? m === t.marca : Math.abs(Number(m) - t.inicio) < 5000;
  return mesmo ? { ...t, responde } : null;
}

function criar(f, texto) {
  // Escrito à parte e ligado de uma vez: quem o ler nunca o vê a meio. Nem todos os discos têm ligações (exFAT)
  const provisorio = `${f}-${process.pid}`;
  try { fs.writeFileSync(provisorio, texto); fs.linkSync(provisorio, f); return true; }
  catch (e) { if (e.code === 'EEXIST') return false; try { fs.writeFileSync(f, texto, { flag: 'wx' }); return true; } catch (x) { if (x.code === 'EEXIST') return false; throw x; } }
  finally { fs.rmSync(provisorio, { force: true }); }
}
// Tira um trinco abandonado. Só um processo o faz de cada vez, e só se ainda for o mesmo: outro podia já ter posto o seu
function retirar(f, texto) {
  const vez = `${f}-limpeza`;
  try { fs.writeFileSync(vez, '', { flag: 'wx' }); } catch (e) { if (e.code !== 'EEXIST') throw e; try { if (Date.now() - fs.statSync(vez).mtimeMs > 10000) fs.rmSync(vez, { force: true }); } catch (x) { /* já saiu */ } return; }
  try { if (lerTexto(f) === texto) fs.rmSync(f, { force: true }); } finally { fs.rmSync(vez, { force: true }); }
}

function explicar(pasta, d) {
  const onde = `${d.porta ? `, em http://127.0.0.1:${d.porta}/` : ''}${d.pid ? ` (processo ${d.pid})` : ''}`;
  if (d.incerto) return `A pasta ${pasta} pode estar a ser usada pela ferramenta${onde}. Esse processo existe, mas não foi possível confirmar se é ela. Se a ferramenta não estiver aberta, apague o ficheiro ${path.join(pasta, NOME)} e volte a abri-la.`;
  return `A pasta ${pasta} já está a ser usada pela ferramenta${onde}.${d.pid && !d.responde ? ' Não responde: espere um minuto e volte a tentar. Se continuar assim, reinicie o computador ou termine esse processo.' : ''}`;
}

// Fica com a pasta ou falha com o código EM_USO. Se a instância anterior estiver a fechar, espera que acabe
async function obter(pasta, porta, { prazo = 15000, ...o } = {}) {
  const f = path.join(pasta, NOME); fs.mkdirSync(pasta, { recursive: true, mode: 0o700 }); // o modo só conta para pastas novas
  const meu = JSON.stringify({ pid: process.pid, porta, inicio: Math.round(Date.now() - process.uptime() * 1000), marca: process.platform === 'win32' ? null : arranque(process.pid) });
  for (const fim = Date.now() + prazo; ;) {
    const texto = lerTexto(f);
    if (texto === null && criar(f, meu)) break;
    const d = texto === null ? {} : await dono(pasta, o);
    if (!d) retirar(f, texto);
    if (d && (d.responde || Date.now() > fim)) throw Object.assign(new Error(explicar(pasta, d)), { code: 'EM_USO', dono: d });
    if (Date.now() > fim + 5000) throw new Error(`Não foi possível reservar a pasta ${pasta}.`);
    await esperar(d ? 200 : 20);
  }
  const largar = () => { if (lerTexto(f) === meu) try { fs.rmSync(f, { force: true }); } catch (e) { /* fica abandonado: o próximo arranque trata disso */ } };
  process.once('exit', largar);
  return largar;
}
module.exports = { obter, dono, explicar, arranque, NOME };
