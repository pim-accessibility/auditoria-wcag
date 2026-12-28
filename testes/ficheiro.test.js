'use strict';
// Ficheiro HTML carregado: validação, codificação, pedido no GitHub e recursos em falta. Sem browser.
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const F = require('../site/ficheiro-html');
const { validar, daIssue, numeroDeLotes, gravarHtml } = require('../scripts/github/pedido');
const { juntarEmFalta } = require('../bin/auditar');
const servidor = require('../src/servidor');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ficheiro-')); after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const b = (s, cod = 'utf8') => Buffer.from(s, cod), gz = (s) => zlib.gzipSync(b(s)).toString('base64url');
const PAG = '<!DOCTYPE html><html lang="pt"><head><title>Olá</title></head><body><h1>Olá</h1></body></html>';

test('validação: aceita HTML completo, XHTML, fragmentos e maiúsculas; recusa o resto com o motivo', () => {
  for (const [n, c] of [['a.html', PAG], ['A.HTM', '<H1>x</H1>'], ['x.html', '<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><body/></html>'], ['f.html', 'texto <a href="#">x</a>']]) assert.strictEqual(F.validar(b(c), n).erro, undefined, n);
  const casos = [['a.txt', PAG, /\.html ou \.htm/], ['a.html.exe', PAG, /\.html ou \.htm/], ['', PAG, /\.html/], ['a.html', '', /vazio/], ['a.html', ' \n', /vazio/], ['a.html', 'só texto, 1 < 2', /não contém código HTML/], ['a.html', '<!-- <p>x</p> -->', /não contém código HTML/], ['a.html', '{"a":"b"}', /não contém código HTML/],
    ['a.html', '%PDF-1.7 <p>', /um PDF/], ['a.html', 'PK\x03\x04<p>', /um ZIP/], ['a.html', '<p>\0\0</p>', /não é de texto/], ['a.html', 'From: <x>\nMIME-Version: 1.0\nContent-Type: multipart/related;\n\n<html>', /MHTML/]];
  for (const [n, c, re] of casos) assert.match(F.validar(b(c), n).erro || '', re, `${n}: ${c.slice(0, 20)}`);
  assert.match(F.validar(b('\x89PNG<p>', 'latin1'), 'a.html').erro, /imagem/); assert.match(F.validar(b(PAG), 'a.html', { maximo: 20 }).erro, /O máximo é 20 bytes/);
});
test('codificação: UTF-8, com BOM, UTF-16, declarada e não declarada dão o mesmo texto', () => {
  const t = '<p>ação ñ €</p>', win = Buffer.from([...t].map((c) => (c === '€' ? 0x80 : c.charCodeAt(0))));
  for (const x of [b(t), b(`\ufeff${t}`), b(`\ufeff${t}`, 'utf16le'), win]) assert.strictEqual(F.validar(x, 'a.html').texto, t);
  assert.match(F.validar(Buffer.concat([b('<meta charset="iso-8859-2">'), Buffer.from([0x3c, 0x70, 0x3e, 0xb1])]), 'a.html').texto, /ą/);
  assert.match(F.validar(Buffer.concat([b('<meta charset="utf-8">'), win]), 'a.html').texto, /ação/); assert.match(F.validar(Buffer.concat([b('<meta charset="inventada">'), win]), 'a.html').texto, /ação/);
});
test('recursos em falta: só os que estariam ao lado do ficheiro', () => {
  const r = F.validar(b('<link rel="stylesheet" href="css/a.css"><link rel="icon" href="i.ico"><link rel=stylesheet href=https://x.pt/b.css><script src=\'/app.js\'></script><img src="data:,"><img src="//x.pt/c.png"><img alt="src" src=d.png><img src="d.png"><!-- <img src="e.png"> --><script>x</script>'), 'a.html');
  assert.deepStrictEqual(r.emFalta, ['css/a.css', '/app.js', 'd.png']); assert.match(F.resumo(r), /3 recursos que não vêm/);
  assert.deepStrictEqual(F.validar(b('<base href="https://x.pt/"><img src="a.png">'), 'a.html').emFalta, []); assert.doesNotMatch(F.resumo(F.validar(b(PAG), 'a.html')), /Atenção/);
});
test('pedido: leva o ficheiro, limpa o nome e recusa o que está mau ou expande demais', () => {
  const p = validar({ html: { nome: '../../C:\\x\\pá gina#1.html', gz: gz(PAG) }, urls: ['https://a.pt'], pedido: 'abcdef12' });
  assert.deepStrictEqual(p.urls, []); assert.deepStrictEqual(p.html, { nome: 'pá gina#1.html', texto: PAG }); assert.strictEqual(p.projeto, 'pá gina#1.html'); assert.strictEqual(numeroDeLotes(p), 0);
  assert.strictEqual(path.relative(tmp, gravarHtml(p.html, path.join(tmp, 'g'))), path.join('g', 'pá gina#1.html'));
  assert.strictEqual(daIssue(`x\n\`\`\`json\n${JSON.stringify({ html: { nome: 'a.html', gz: gz(PAG) } })}\n\`\`\``).html.texto, PAG);
  assert.throws(() => validar({ html: { nome: 'a.html', gz: gz(PAG).slice(0, -20) } }), /incompleto/); assert.throws(() => validar({ html: { nome: 'a.html' } }), /incompleto/);
  assert.throws(() => validar({ html: { nome: 'a.html', gz: gz('<p>'.padEnd(6 * 1024 * 1024)) } }), /demasiado grande/); assert.throws(() => validar({ html: { nome: 'a.html', gz: gz('nada') } }), /não contém/); assert.throws(() => validar({ html: { nome: 'a.exe', gz: gz(PAG) } }), /\.html/);
});
test('recursos em falta na análise: o servidor regista-os e cada página recebe só os seus', async () => {
  fs.mkdirSync(path.join(tmp, 's')); fs.writeFileSync(path.join(tmp, 's/a b.html'), PAG); const s = await servidor.iniciar(path.join(tmp, 's'));
  try {
    const url = new URL('a%20b.html', s.url).href, ref = { headers: { referer: url } };
    for (const c of ['estilo%20x.css', 'estilo%20x.css', 'favicon.ico']) assert.strictEqual((await fetch(s.url + c, ref)).status, 404); await fetch(`${s.url}outro.css`);
    const pp = [{ indice: 0, nav: {} }, { indice: 1, nav: { limites: [] } }]; juntarEmFalta(s.emFalta, [{ url }, { url: 'https://a.pt/' }], pp);
    assert.strictEqual(pp[0].nav.limites.length, 1); assert.match(pp[0].nav.limites[0], /pede 1 ficheiro\(s\).*\(estilo x\.css\)/); assert.deepStrictEqual(pp[1].nav.limites, []);
  } finally { await s.cerrar(); }
});
