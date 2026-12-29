'use strict';
// Relatório HTML: seis secções, um problema por entrada; o código e as mensagens das ferramentas só aparecem no detalhe técnico recolhido
const test = require('node:test'); const assert = require('node:assert');
const { generar } = require('../src/informe/html'); const { descrever } = require('../src/informe/elemento'); const { titulo, TITULOS, CORRECAO } = require('../src/informe/titulos');
const { CRITERIOS, POR_ID } = require('../src/mapeo'); const T = require('../src/informe/textos'); const { clave } = require('../src/evidencias');

const TEC = ['trampa-teclado', 'foco-sin-indicador', 'foco-tapado', 'solo-raton', 'orden-foco', 'foco-invisible', 'foco-retirado', 'cambio-al-foco', 'saltar-contenido', 'atajo-global'], AMP = ['reflow-320', 'barras-fijas-320x256', 'zoom-200', 'texto-200', 'espaciado-texto'], REGRAS = [...TEC, ...AMP];
const X = (s) => `/html[1]/body[1]/${s}`;
const pat = (n, estado, criterios, regla, ocs = [{}], extra = {}) => ({ id: `G00${n}`, estado, criterios, reglas: [{ regla, nombre: 'Original tool rule name', herramienta: regla.split(':')[0] }], paginas: [0], problemas: ['P1'], motivos: ['regla-automatica'], sugerencias: [], grupo: `g${n}`,
  ocurrencias: ocs.map((o, i) => ({ xpath: X(`a[${i + 1}]`), html: `<a href="/x${i}" class="segredo">Ligação ${i}</a>`, paginas: [0], fuentes: [{ herramienta: 'axe', regla, mensaje: 'Fix any of the following' }], ...o })), ...extra });
const dados = (patrones = [], extra = {}, estados = {}) => ({ patrones, problemas: [], registro: [{ decision: { estado: 'buena-practica', motivo: 'solo-aaa' }, regla: 'qualweb:AAA' }], avisosPagina: [], teclados: [0, 1].map((pagina) => ({ pagina, pasos: [{ papel: 'a', nombre: 'x' }] })), escalas: [0, 1].map((pagina) => ({ pagina, vistas: [{ id: 'base', cortados: 0, desborda: 0 }] })), lecturas: [0, 1].map((pagina) => ({ pagina, indicios: [], titulos: [], zonas: [], frases: [] })), nvda: null,
  ejecucion: [0, 1].flatMap((pagina) => REGRAS.map((x) => ({ pagina, regla: `playwright:${x}`, n: {} }))),
  criterios: CRITERIOS.map((c) => ({ ...c, estado: estados[c.id] || 'sin-errores-auto' })), resumen: { incompleta: null }, ...extra });
const pags = () => [1, 2].map((n) => ({ nombre: `Página ${n}`, url: `https://exemplo.pt/${n}` }));
const inf = (d, idioma = 'pt', extra = {}) => { const h = generar({ datos: d, paginas: pags(), idioma, proyecto: 'P', fecha: '2026-01-01', versiones: {}, config: 'c', ...extra }); assert.doesNotMatch(h, /undefined|NaN|\[object/); return h; };
const seccao = (h, id) => { const i = h.indexOf(`<section aria-labelledby="${id}">`); return i < 0 ? null : h.slice(i, h.indexOf('</section>', i)); };
const semDetalhe = (h) => h.replace(/<details>[\s\S]*?<\/details>/g, '');
// Critérios de cada grupo da secção «Critérios WCAG»
const grupoCrit = (h, tit) => { const s = seccao(h, 'criterios'), i = s.indexOf(`<h3>${tit} (`); return i < 0 ? '' : s.slice(i, (s.indexOf('<h3>', i + 4) + 1 || s.length + 1) - 1); };
const limposDe = (h, i = 'pt') => Object.values(T[i].relatorio.semProblemas).map((x) => grupoCrit(h, x)).join('');
const titulos = (h) => [...h.slice(h.indexOf('<main')).matchAll(/<h2 id="[^"]+">([^<]+)/g)].map((m) => m[1]);

test('relatório: as seis secções pedidas, por ordem, e as três contagens do resumo', () => {
  const d = () => dados([pat(1, 'confirmado', ['1.4.3'], 'axe:color-contrast'), pat(2, 'validar', ['1.1.1'], 'axe:image-alt'), pat(3, 'validar', ['2.4.7'], 'playwright:foco-sin-indicador'), pat(4, 'descartado', ['1.4.4'], 'qualweb:QW-WCAG-T28')], {}, { '1.4.3': 'con-errores', '1.1.1': 'por-validar', '2.4.7': 'por-validar', '3.2.6': 'no-testado', '3.2.3': 'no-testado' });
  assert.deepStrictEqual(titulos(inf(d())), ['1. Identificação', '2. Resumo executivo', '3. Problemas', '4. Critérios WCAG', '5. Validação humana', '6. Conclusão']);
  assert.deepStrictEqual(titulos(inf(d(), 'es')), ['1. Identificación', '2. Resumen ejecutivo', '3. Problemas', '4. Criterios WCAG', '5. Validación humana', '6. Conclusión']);
  const h = inf(d()); assert.deepStrictEqual([...seccao(h, 'resumen').matchAll(/<strong>(\d+)<\/strong> ([^<]+)/g)].map((m) => `${m[1]} ${m[2]}`), ['1 falha com prova automática', '2 problemas por validar', '2 critérios não testados']);
  assert.doesNotMatch(h, /G004/); const nt = grupoCrit(h, 'Critérios não testados'); assert.match(nt, /3\.2\.3[\s\S]*3\.2\.6/); assert.match(nt, /não foram testados/);
  for (const id of ['1.4.3', '1.1.1', '3.2.6']) assert.ok(!limposDe(h).includes(`${id} `), id);
  // A conclusão diz o que falha, o que falta e nunca dá a página por conforme; sem falhas, também não
  assert.match(seccao(h, 'conclusion'), /não cumprem a WCAG 2\.2 AA: há 1 falha provada, em 1 critério \(1\.4\.3\)[\s\S]*2 problemas por validar[\s\S]*revisão humana/); assert.match(seccao(inf(dados()), 'conclusion'), /não demonstra que as páginas cumpram/);
});
test('relatório: cada problema diz critério, onde, o quê e o que fazer, sem código nem mensagens', () => {
  const h = inf(dados([pat(1, 'confirmado', ['1.4.3'], 'axe:color-contrast', [{ medida: { p90: 2.5 } }, {}, {}, {}, {}]), pat(2, 'validar', ['1.1.1'], 'axe:image-alt')]));
  const inteiros = h.match(/<article[\s\S]*?<\/article>/g), [conf, val] = inteiros.map(semDetalhe); const dts = (x) => [...x.matchAll(/<dt>([^<]+)/g)].map((m) => m[1]);
  assert.deepStrictEqual(dts(conf), ['Estado', 'Severidade', 'Critério WCAG', 'Onde acontece', 'O que está errado', 'Evidência', 'O que fazer']); assert.deepStrictEqual(dts(val), ['Estado', 'Severidade', 'Critério WCAG', 'Onde acontece', 'O que verificar', 'O que fazer']);
  assert.match(conf, /1\.4\.3 Contraste \(mínimo\) \(AA\)/); assert.match(conf, /ligação «Ligação 0»/); assert.match(conf, /e mais 2 elementos/); assert.match(conf, /2,5:1/); assert.match(val, /Se o erro se confirmar/);
  assert.doesNotMatch(semDetalhe(h), /Fix any|Original tool|segredo|<code|\/html\[1\]|color-contrast|AAA|Boas práticas/);
  // O detalhe técnico existe, recolhido, com regra, localização, código escapado e a mensagem na sua língua
  const det = /<details>[\s\S]*?<\/details>/.exec(inteiros[0])[0]; assert.match(det, /<summary>Detalhe técnico<span class="oculto">: /); for (const x of ['axe:color-contrast', '/html[1]/body[1]/a[1]', '&lt;a href=', '<span lang="en">Fix any']) assert.ok(det.includes(x), x);
});
test('relatório: o mesmo problema não se repete, e as âncoras de todos os identificadores continuam a existir', () => {
  const ps = [pat(1, 'validar', ['1.4.3'], 'axe:color-contrast', undefined, { sugerencias: ['probable-fallo'] }), pat(2, 'validar', ['1.4.3'], 'qualweb:QW-ACT-R37', undefined, { paginas: [1], sugerencias: ['probable-falso-positivo'] }), pat(3, 'confirmado', ['1.4.3'], 'axe:color-contrast')];
  const h = inf(dados(ps)); assert.strictEqual(h.match(/<article/g).length, 2); for (const p of ps) assert.strictEqual(h.split(`id="t-${p.id}"`).length, 2, p.id);
  assert.match(h, /Todas as páginas analisadas \(2\)/); assert.match(h, /rever um a um/); assert.doesNotMatch(h, /Provável/);
  // Uma sugestão não se estende a casos que não a têm
  ps[0].sugerencias = []; ps[0].ocurrencias[0].medida = { inconclusa: true }; const h2 = inf(dados(ps)); assert.doesNotMatch(h2, /Provável/); assert.match(h2, /rever um a um/); assert.match(h2, /não se conseguiu medir/);
});
test('relatório: no máximo uma captura por problema, sem repetir a mesma nem mostrar a página inteira', () => {
  const ps = [pat(1, 'validar', ['1.1.1'], 'axe:image-alt', [{}, {}]), pat(2, 'validar', ['2.5.8'], 'axe:target-size'), pat(3, 'validar', ['3.1.1'], 'axe:html-has-lang', [{ xpath: '/html[1]' }])], ev = {};
  for (const p of ps) p.ocurrencias.forEach((o, i) => { ev[clave(0, p.grupo, o.xpath)] = { archivo: `evidencias/${p.id}-${i}.jpg` }; });
  const imgs = [...inf(dados(ps), 'pt', { evidencias: ev }).matchAll(/<img src="([^"]+)" alt="([^"]+)"/g)]; assert.strictEqual(imgs.length, 1); assert.match(imgs[0][2], /Imagem sem texto alternativo/);
});
test('testes manuais: só o que se encontrou, com o resultado de cada um; o que não correu nunca parece limpo', () => {
  const estado = (h, nome) => new RegExp(`<h4>${nome}</h4><p>[^<]*<strong class="sello sello-(\\w+)"`).exec(h)[1];
  const limpo = semDetalhe(seccao(inf(dados()), 'validacion')); for (const n of ['Teclado', 'Ampliação', 'Leitor de ecrã']) assert.strictEqual(estado(limpo, n), 'limpo'); assert.doesNotMatch(limpo, /<li>/); assert.match(limpo, /O NVDA não foi executado/);
  const f = { frase: 'image', indicio: 'sem-nome' }, d = dados([pat(1, 'validar', ['2.1.1', '2.4.7'], 'playwright:foco-retirado')], { escalas: [], lecturas: [{ pagina: 0, indicios: [f, f, f] }] }); d.ejecucion = d.ejecucion.filter((x) => !AMP.some((a) => x.regla.endsWith(a)));
  const s = seccao(inf(d), 'validacion'); assert.deepStrictEqual(['Teclado', 'Ampliação', 'Leitor de ecrã'].map((n) => estado(s, n)), ['indicios', 'naoFeito', 'indicios']);
  assert.match(s, /href="#t-G001"/); assert.strictEqual(s.split('«<span lang="en">image').length, 2); assert.match(s, /3 vezes; Página 1/); assert.match(s, /Não foi feito em: Página 2/);
  const c = dados(); c.teclados[1].cortado = true; c.escalas[0].vistas.push({ id: 'zoom-200', cortados: 0, desborda: 160 });
  const s2 = seccao(inf(c), 'validacion'); assert.deepStrictEqual(['Teclado', 'Ampliação', 'Leitor de ecrã'].map((n) => estado(s2, n)), ['incompleto', 'indicios', 'limpo']); assert.match(s2, /Uma parte não foi verificada em: Página 2/); assert.match(s2, /160 px/);
  // Sem axe/Playwright numa página, o teclado dessa página não conta como feito
  const n = dados(); n.ejecucion = n.ejecucion.filter((x) => x.pagina === 0); assert.strictEqual(estado(seccao(inf(n), 'validacion'), 'Teclado'), 'incompleto');
  // Uma só regra que falhou ou ficou a meio impede o resultado limpo
  for (const [regra, nome] of [['reflow-320', 'Ampliação'], ['barras-fijas-320x256', 'Ampliação'], ['foco-sin-indicador', 'Teclado'], ['foco-tapado', 'Teclado']]) {
    const a = dados(); a.ejecucion = a.ejecucion.filter((x) => x.pagina !== 1 || x.regla !== `playwright:${regra}`); assert.strictEqual(estado(seccao(inf(a), 'validacion'), nome), 'incompleto', regra);
    const b = dados(); b.ejecucion.find((x) => x.regla === `playwright:${regra}`).n = { truncado: true }; assert.strictEqual(estado(seccao(inf(b), 'validacion'), nome), 'incompleto', regra);
  }
  // O leitor simulado não passa por NVDA
  assert.match(s, /Simulador: «/); assert.match(s, /O NVDA não foi executado/);
  const m = dados([], { nvda: { paginas: [{ pagina: 0, lectura: [f], tabulacion: [], titulos: [] }, { pagina: 1, erro: 'sem janela', lectura: [], tabulacion: [], titulos: [] }] } }), s3 = seccao(inf(m), 'validacion'); assert.match(s3, /NVDA: «/); assert.match(s3, /sem janela/); assert.match(s3, /Sem leitura com o NVDA em: Página 2/);
  const v = dados([], { nvda: { erro: 'sem NVDA', paginas: [] } }); assert.match(seccao(inf(v), 'validacion'), /sem NVDA/);
});
test('critérios sem problemas: a revisão pendente e os incompletos distinguem-se, e nada se dá por conforme', () => {
  const d = dados([], {}, { '1.3.3': 'revision-pendiente', '1.2.4': 'sin-contenido' }); const c = d.criterios.find((x) => x.id === '3.1.1'); c.faltan = { qualweb: [1], navegador: [] }; c.estado = 'revision-pendiente';
  const s = seccao(inf(d), 'criterios'); assert.match(s, /falta a revisão manual \(1\)<\/h3><ul class="criterios"><li>1\.3\.3/); assert.match(s, /confirmar\) \(1\)/); assert.match(s, /Avaliados só em parte \(1\)<\/h3><p class="falta">[^<]*Página 2[^<]*<\/p><ul class="criterios"><li>3\.1\.1/);
  assert.match(s, /[Nn]ão significa que estejam cumpridos/); assert.doesNotMatch(inf(d), /\bconforme\b/i);
  const l = dados([], { avisosPagina: [{ pagina: 1, avisos: [], limites: ['só 40 de 90'] }] }); assert.match(seccao(inf(l), 'identificacion'), /Análise limitada em: Página 2/);
});
test('comparações entre páginas dizem o que muda e em que páginas', () => {
  const o = (html, mensaje) => ({ xpath: null, html, paginas: [null], fuentes: [{ regla: 'playwright:ayuda-coherente', mensaje }] });
  const h = inf(dados([pat(1, 'validar', ['3.2.6'], 'playwright:ayuda-coherente', [o('pie: Contacto', 'Páginas: Página 1'), o('pie: Ajuda', 'Páginas: Página 2')], { paginas: [null] })])); assert.match(h, /rodapé: Contacto · Página 1/); assert.match(h, /rodapé: Ajuda · Página 2/);
});
test('títulos: todas as regras axe A/AA têm título nas duas línguas; sem título, usa-se o efeito do critério', () => {
  for (const r of require('axe-core').getRules(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])) assert.ok(TITULOS[r.ruleId], r.ruleId);
  for (const x of [...Object.values(TITULOS), ...Object.values(CORRECAO)]) assert.ok(x.es && x.pt);
  assert.strictEqual(titulo({ reglas: [{ regla: 'axe:nova' }], criterios: ['1.4.3'] }, 'pt'), POR_ID['1.4.3'].impacto.pt.replace(/\.$/, ''));
  const chaves = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? chaves(v, `${p}${k}.`) : [`${p}${k}`])).sort(); assert.deepStrictEqual(chaves(T.es.relatorio), chaves(T.pt.relatorio));
});
test('elementos: descritos por palavras, mesmo com HTML cortado, entidades ou aspas por fechar', () => {
  const d = (h) => descrever(h, 'pt');
  assert.strictEqual(d('<a href="/x" title="a > b"><b>Ver&nbsp;mais</b></a>'), 'ligação «Ver mais»'); assert.strictEqual(d('<img src="/i/seta.gif?v=1" width="1">'), 'imagem sem nome (seta.gif)'); assert.strictEqual(d('<a href="/p"><img alt="Início" src="x"></a>'), 'ligação «Início»');
  assert.strictEqual(d('<html lang="pt"><head>'), 'a página inteira'); assert.strictEqual(d('<div class="g h"></div>'), 'elemento div (class g)'); assert.strictEqual(d('<input type="submit" value="Enviar">'), 'botão «Enviar»'); assert.strictEqual(d('<div role="button" aria-label="Fechar">'), 'botão «Fechar»'); assert.strictEqual(d('pie: Contact'), 'pie: Contact');
  assert.strictEqual(d(null), null); for (const h of ['<a href="/x', '<a', '<img alt=', '<p>&#99999999;', '<svg><style>x{}</style']) assert.ok(d(h), h); assert.ok(d(`<p>${'a'.repeat(500)}</p>`).length < 80);
  const t0 = Date.now(); d(`<div ${'a'.repeat(50000)}`); d(`<div ${'x="'.repeat(20000)}`); d(`<div>${'<'.repeat(20000)}`); assert.ok(Date.now() - t0 < 1000, 'HTML estranho não bloqueia');
});
test('estados: cada problema diz se é erro confirmado ou por validar, também nos testes manuais, e nunca se misturam', () => {
  const d = dados([pat(1, 'confirmado', ['1.4.10'], 'playwright:reflow-320'), pat(2, 'validar', ['1.4.10'], 'playwright:reflow-320'), pat(3, 'validar', ['2.4.7'], 'playwright:foco-sin-indicador')]);
  for (const [i, conf, val] of [['pt', 'Falha com prova automática', 'Por validar'], ['es', 'Fallo con prueba automática', 'Por validar']]) {
    const h = inf(d, i), arts = h.match(/<article[\s\S]*?<\/article>/g); assert.deepStrictEqual(arts.map((a) => /<dt>Estado<\/dt><dd><strong[^>]*>([^<]+)/.exec(a)[1]), [conf, val, val]);
    const s = seccao(h, 'validacion'); assert.match(s, new RegExp(`${conf}</strong> <a href="#t-G001"`)); assert.match(s, new RegExp(`${val}</strong> <a href="#t-G002"`));
    assert.deepStrictEqual([...s.matchAll(/class="sello sello-(\w+)">[^<]*<\/strong><\/p>/g)].map((m) => m[1]), ['indicios', 'confirmados', 'limpo']);
  }
});
test('estados: um critério que nenhuma regra avaliou é «não testado», nunca «sem problemas»', () => {
  const { consolidar } = require('../src/consolidar'); const ej = (regla, criteriosPropios, resultado, n = {}) => ({ pagina: 0, herramienta: 'playwright', regla: `playwright:${regla}`, act: null, criteriosPropios, resultado, n });
  const c = (ejs) => { const d = consolidar({ paginas: [pags()[0]], porPagina: [{ indice: 0, qw: { resultados: [], correctos: [], ejecucion: [{ pagina: 0, herramienta: 'qualweb', regla: 'qualweb:x', criteriosPropios: ['3.1.1'], resultado: 'passed', n: {} }] }, nav: { resultados: [], correctos: [], xpaths: {}, medidas: {}, ayuda: [], avisos: [], ejecucion: [{ pagina: 0, herramienta: 'axe', regla: 'axe:x', criteriosPropios: ['3.1.1'], resultado: 'passed', n: {} }, ...ejs] } }], sensibles: { categorias: [] }, descartes: { descartes: [] }, base: {} }); return [d, (id) => d.criterios.find((x) => x.id === id)]; };
  // «mensagens de estado: exige um percurso manual» só avisa, não avalia
  const [d, crit] = c([ej('mensajes-estado', ['4.1.3'], 'warning'), ej('orden-visual', ['1.3.2'], 'passed'), ej('hover-foco', ['1.4.13'], 'warning', { truncado: true })]);
  assert.strictEqual(crit('4.1.3').estado, 'no-testado'); assert.strictEqual(crit('1.3.2').estado, 'revision-pendiente'); assert.strictEqual(crit('1.4.13').estado, 'revision-pendiente'); assert.strictEqual(crit('2.5.7').estado, 'no-testado');
  const h = generar({ datos: d, paginas: [pags()[0]], idioma: 'pt', proyecto: 'P', fecha: 'f' }), limpos = limposDe(h), nao = grupoCrit(h, 'Critérios não testados');
  for (const x of d.criterios) assert.strictEqual(limpos.includes(`<li>${x.id} `) + nao.includes(`<li>${x.id} `), 1, x.id);
  assert.ok(nao.includes('<li>4.1.3 ')); assert.match(limpos, /Avaliados só em parte \(1\)<\/h3><p class="falta">Só se verificou uma parte dos elementos\.<\/p><ul class="criterios"><li>1\.4\.13/);
});
test('Excel: começa pelas mesmas cinco secções, com os mesmos números, estados e textos do HTML', async () => {
  const os = require('os'), fs = require('fs'), path = require('path'), ExcelJS = require('exceljs'), excel = require('../src/informe/excel'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rel-'));
  const d = dados([pat(1, 'confirmado', ['1.4.10'], 'playwright:reflow-320'), pat(2, 'validar', ['1.4.3'], 'axe:color-contrast'), pat(3, 'validar', ['1.4.3'], 'qualweb:QW-ACT-R37')], {}, { '1.4.10': 'con-errores', '1.4.3': 'por-validar', '3.2.6': 'no-testado' }); d.criterios.forEach((c) => { c.reglasEjecutadas = []; }); d.registro = [];
  try {
    for (const i of ['pt', 'es']) {
      const ruta = path.join(dir, `${i}.xlsx`), h = inf(d, i); await excel.generar({ datos: d, paginas: pags(), idioma: i, proyecto: 'P', fecha: 'f', versiones: {}, ruta }); const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(ruta);
      const folha = (n) => { const l = []; wb.worksheets[n].eachRow((r, k) => { if (k > 1) l.push(r.values.slice(1)); }); return l; }, r = T[i].relatorio;
      assert.deepStrictEqual(wb.worksheets.slice(0, 5).map((w) => w.name), [T[i].excel.resumen, r.titulos.problemas, r.titulos.testes, T[i].excel.limpos, T[i].excel.naoTestados]);
      const val = (k) => folha(0).find((l) => l[0] === k)[1], cifras = [...seccao(h, 'resumen').matchAll(/<strong>(\d+)/g)].map((m) => +m[1]); assert.deepStrictEqual(cifras, [1, 1, 1]); assert.deepStrictEqual([T[i].secciones.confirmados, r.porValidar, r.titulos.naoTestados].map(val), cifras);
      assert.deepStrictEqual(folha(1).map((l) => [l[0], l[2]]), [['G001', r.estados.confirmado], ['G002, G003', r.estados.validar]]); assert.ok(folha(2).some((l) => l[1] === r.provas.confirmados && l[2] === r.estados.confirmado)); assert.strictEqual(folha(4).length, 1);
      assert.strictEqual(folha(3).length, (limposDe(h, i).match(/<li>/g) || []).length);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('evidência: pares de cores a corrigir, elementos comuns a todas as páginas e falha provável antes das duvidosas', () => {
  const m = (t, f, r) => `Element has insufficient color contrast of ${r} (foreground color: ${t}, background color: ${f}, font size: 10.5pt)`, oc = (msg, paginas) => ({ paginas, fuentes: [{ herramienta: 'axe', regla: 'axe:color-contrast', mensaje: msg }] });
  const d = dados([pat(1, 'confirmado', ['1.4.3'], 'axe:color-contrast', [oc(m('#767cc6', '#f8f8f8', 3.61), [0, 1]), oc(m('#767cc6', '#f8f8f8', 3.61), [0]), oc(m('#aaaaaa', '#ffffff', 2.32), [1])], { paginas: [0, 1] }),
    pat(2, 'validar', ['1.1.1'], 'axe:image-alt'), pat(3, 'validar', ['1.3.1'], 'playwright:titulo-visual', undefined, { sugerencias: ['probable-fallo'] })]);
  const [a, b, c] = inf(d).match(/<article[\s\S]*?<\/article>/g).map(semDetalhe);
  assert.match(a, /texto #767cc6 sobre #f8f8f8 \(3,61:1, 2 elementos\); texto #aaaaaa sobre #ffffff \(2,32:1, 1 elemento\)/); assert.match(a, /1 de 3 elementos repete-se em todas as páginas/);
  assert.match(b, /G003/); assert.match(b, /Falha provável, por validar/); assert.match(c, /G002/); assert.doesNotMatch(c, /provável/);
});
test('evidência: o que a ferramenta observou aparece na língua do relatório; sem tradução, fica só no detalhe', () => {
  const { observacoes } = require('../src/informe/observacoes'), f = (m, i = 'pt') => observacoes([{ fuentes: [{ regla: 'playwright:x', mensaje: m }] }], i);
  assert.deepStrictEqual(f('Ancho del documento 325 px en un viewport de 320 px.'), ['O documento ocupa 325 px numa janela de 320 px.']); assert.deepStrictEqual(f('Texto nuevo.'), []); assert.deepStrictEqual(f('Texto nuevo.', 'es'), ['Texto nuevo.']);
  assert.deepStrictEqual(observacoes([{ fuentes: [{ regla: 'axe:x', mensaje: 'Fix any' }] }], 'es'), []);
});
