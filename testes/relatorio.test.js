'use strict';
// Relatório: A resumo, B confirmados, C por confirmar, D conclusão e anexos; uma ficha por problema; o código e as mensagens das ferramentas só no Anexo 2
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
const seccao = (h, id) => { const i = h.indexOf(`<section aria-labelledby="${id}"`); return i < 0 ? null : h.slice(i, h.indexOf('</section>', i)); };
const semDetalhe = (h) => h.replace(/<details[^>]*>[\s\S]*?<\/details>/g, '');
const arts = (h, id) => (id ? seccao(h, id) : h).match(/<article[\s\S]*?<\/article>/g) || [];
const codigosDe = (l) => l.map((x) => /<h\d id="t-(G\d+)"/.exec(x)[1]);
// Critérios de cada grupo do Anexo 1
const grupoCrit = (h, tit) => { const s = seccao(h, 'criterios'), i = s.indexOf(`<h3>${tit} (`); return i < 0 ? '' : s.slice(i, (s.indexOf('<h3>', i + 4) + 1 || s.length + 1) - 1); };
const cifras = (h) => [...seccao(h, 'resumen').matchAll(/<li><strong>(\d+)<\/strong>/g)].map((m) => +m[1]);
const titulos = (h) => [...h.slice(h.indexOf('<main')).matchAll(/<h2 id="[^"]+">([^<]+)/g)].map((m) => m[1]);
const FORTE = { sugerencias: ['probable-fallo'] }, ALARME = { sugerencias: ['probable-falso-positivo'] };

test('relatório: A resumo, B confirmados, C por confirmar, D conclusão e três anexos, com as contagens do resumo', () => {
  const d = () => dados([pat(1, 'confirmado', ['1.4.3'], 'axe:color-contrast'), pat(2, 'validar', ['1.1.1'], 'axe:image-alt'), pat(3, 'validar', ['2.4.7'], 'playwright:foco-sin-indicador', undefined, FORTE), pat(4, 'descartado', ['1.4.4'], 'qualweb:QW-WCAG-T28'), pat(5, 'validar', ['1.4.11'], 'playwright:contraste-controles', undefined, ALARME)], {}, { '1.4.3': 'con-errores', '1.1.1': 'por-validar', '2.4.7': 'por-validar', '3.2.6': 'no-testado', '3.2.3': 'no-testado' });
  assert.deepStrictEqual(titulos(inf(d())), ['A. Resumo', 'B. Problemas confirmados', 'C. Por confirmar', 'D. Conclusão', 'Anexo 1. Os 55 critérios', 'Anexo 2. Detalhe técnico e todas as ocorrências', 'Anexo 3. Testes feitos pela ferramenta']);
  assert.deepStrictEqual(titulos(inf(d(), 'es')).map((x) => x.split('.')[0]), ['A', 'B', 'C', 'D', 'Anexo 1', 'Anexo 2', 'Anexo 3']);
  // Confirmados, por confirmar (com os indícios fortes), falsos alarmes à parte e critérios que precisam de uma pessoa
  const h = inf(d()); assert.deepStrictEqual(cifras(h), [1, 2, 1, 4]); assert.strictEqual((seccao(h, 'confirmar').match(/class="linha-decisao"/g) || []).length, 4);
  assert.deepStrictEqual(codigosDe(arts(h, 'confirmados')), ['G001']); assert.deepStrictEqual(codigosDe(arts(h, 'confirmar')), ['G003', 'G002', 'G005']); assert.doesNotMatch(h, /G004/);
  const nt = grupoCrit(h, 'Não testado'); assert.match(nt, /3\.2\.3[\s\S]*3\.2\.6/); assert.match(nt, /Não há nenhum resultado/);
  // Cada um dos 55 critérios está num só estado
  assert.strictEqual((seccao(h, 'criterios').match(/<ul class="criterios">[\s\S]*?<\/ul>/g).join('').match(/<li>/g)).length, 55);
  // A conclusão nunca dá a página por conforme nem trata o pendente como erro
  const cc = seccao(h, 'conclusion'); assert.match(cc, /não cumprem a WCAG 2\.2 AA/); assert.match(cc, /2 situações por confirmar sejam erros/); assert.match(cc, /Que algum critério esteja cumprido/); assert.doesNotMatch(seccao(inf(dados()), 'conclusion'), /as páginas cumprem|não cumprem/);
});
test('relatório: a ficha diz o que acontece, quem afeta, onde, evidência, teste e correção, sem código; o técnico está numa área expansível', () => {
  const h = inf(dados([pat(1, 'confirmado', ['1.4.3'], 'axe:color-contrast', [{ medida: { p90: 2.5, mediana: 2.3, minimo: 4.5 } }, {}, {}, {}, {}, {}]), pat(2, 'validar', ['1.1.1'], 'axe:image-alt')]));
  const [conf, val] = arts(h).map(semDetalhe), todo = arts(h)[1], dts = (x) => [...x.matchAll(/<dt>([^<]+)/g)].map((m) => m[1]);
  assert.deepStrictEqual(dts(conf), ['Estado', 'O que acontece', 'Quem afeta', 'Onde', 'Evidência', 'O que foi testado', 'Como corrigir', 'Critério WCAG', 'Severidade do critério']);
  for (const x of ['Verificar', 'Confirme se', 'Afaste se'].map((y) => new RegExp(y, 'i'))) { assert.match(dts(todo).join('|'), x); assert.doesNotMatch(dts(conf).join('|'), x); }
  // À vista, só o necessário para perceber a situação; o resto está na ficha completa
  assert.deepStrictEqual(dts(val), ['Estado', 'O que a ferramenta viu', 'Onde', 'Confirme se', 'Critério WCAG']);
  assert.match(conf, /1\.4\.3 Contraste \(mínimo\) \(AA\)/); assert.match(conf, /ligação «Ligação 0»/); assert.match(conf, /e mais 2/); assert.match(conf, /2,5:1/); assert.match(todo, /Decisão do auditor/); assert.match(seccao(h, 'detalle'), /Decisão do auditor/); assert.doesNotMatch(conf + val, /Decisão do auditor/);
  assert.match(/<h4[^>]*>[\s\S]*?<\/h4>/.exec(val)[0], /\?<\/h4>$/, 'o que está por confirmar é uma pergunta');
  // Sem tradução, a mensagem da regra mostra-se identificada como original e com a língua marcada
  assert.match(todo, /Mensagem original da regra: <span lang="en">Fix any/); assert.doesNotMatch(semDetalhe(h).replace(/<span lang="en">[^<]*<\/span>/g, ''), /Fix any|Original tool|segredo|<code|\/html\[1\]/);
  // Anexo 2: todos os elementos, com regra, localização, código escapado e a mensagem na sua língua
  const det = seccao(h, 'detalle'); for (const x of ['axe:color-contrast', '&lt;a href=', '<span lang="en">Fix any', ...[1, 2, 3, 4, 5, 6].map((n) => `/html[1]/body[1]/a[${n}]`)]) assert.ok(det.includes(x), x);
});
test('relatório: ocorrências relacionadas juntas sem perder códigos; indício forte e provável falso alarme nunca passam por confirmados', () => {
  const ps = [pat(1, 'validar', ['1.4.3'], 'axe:color-contrast', undefined, FORTE), pat(2, 'validar', ['1.4.3'], 'qualweb:QW-ACT-R37', undefined, { paginas: [1], ...ALARME }), pat(3, 'confirmado', ['1.4.3'], 'axe:color-contrast')];
  const h = inf(dados(ps)); for (const p of ps) assert.strictEqual(h.split(`id="t-${p.id}"`).length, 2, p.id); assert.deepStrictEqual(codigosDe(arts(h, 'confirmados')), ['G003']);
  assert.ok(arts(h, 'confirmar').every((a) => !/sello-confirmado"/.test(a)));
  // Duas regras com os mesmos elementos são uma só ficha, com os dois códigos
  const dois = [pat(1, 'validar', ['1.3.1'], 'axe:list'), pat(2, 'validar', ['1.3.1'], 'axe:list')], h2 = inf(dados(dois)); assert.strictEqual(arts(h2).length, 1); assert.deepStrictEqual(cifras(h2).slice(0, 2), [0, 1]); for (const p of dois) assert.ok(h2.includes(`id="t-${p.id}"`));
});
test('relatório: o mesmo elemento noutro sítio do código doutra página mantém as duas localizações', () => {
  const h = inf(dados([pat(1, 'confirmado', ['1.4.3'], 'axe:color-contrast', [{ paginas: [0, 1], otras: [{ pagina: 1, xpath: X('main[1]/a[9]') }] }], { paginas: [0, 1] })])); assert.match(seccao(h, 'detalle'), /Localização em Página 2: <code class="local">\/html\[1\]\/body\[1\]\/main\[1\]\/a\[9\]/);
});
test('relatório: no máximo uma captura por problema, sem repetir a mesma, com texto alternativo e o nome do ficheiro', () => {
  const ps = [pat(1, 'validar', ['1.1.1'], 'axe:image-alt', [{}, {}]), pat(2, 'validar', ['3.1.1'], 'axe:html-has-lang', [{ xpath: '/html[1]' }])], ev = {};
  for (const p of ps) p.ocurrencias.forEach((o, i) => { ev[clave(0, p.grupo, o.xpath)] = { archivo: `evidencias/${p.id}-${i}.jpg` }; });
  const h = inf(dados(ps), 'pt', { evidencias: ev }), imgs = [...h.matchAll(/<img src="([^"]+)" alt="([^"]+)"/g)]; assert.strictEqual(imgs.length, 1); assert.ok(imgs[0][2].length > 10); assert.match(h, /Ficheiro: evidencias\/G001-0\.jpg/); assert.doesNotMatch(h, /file:/);
});
test('relatório: sem captura, diz o motivo guardado no índice e só fala em elemento não visível quando o índice o diz', () => {
  const PAROU = ['a auditoria parou antes desta captura', 'la auditoría se detuvo antes de esta captura'], VISIVEL = ['o elemento não estava visível', 'el elemento no estaba visible'], FALHOU = ['não se conseguiu fotografar', 'no se pudo fotografiar'];
  const longo = 'a auditoria parou antes desta captura e a página já não se pode abrir como foi analisada', casos = [[['a auditoria parou antes desta captura'], PAROU], [[longo], PAROU], [['elemento não visível', longo], PAROU], [['elemento não visível'], VISIVEL], [['elemento não visível', 'elemento não encontrado'], FALHOU], [['sem resposta em 120 s'], FALHOU], [['página: net::ERR_FAILED'], FALHOU], [[undefined], FALHOU], [null, FALHOU]];
  for (const [motivos, esperado] of casos) for (const [i, l] of ['pt', 'es'].entries()) {
    const p = pat(1, 'confirmado', ['1.1.1'], 'axe:image-alt', (motivos || [1]).map(() => ({}))), ev = motivos ? Object.fromEntries(p.ocurrencias.map((o, n) => [clave(0, p.grupo, o.xpath), { archivo: null, ...(motivos[n] && { motivo: motivos[n] }) }])) : {};
    const a = arts(inf(dados([p]), l, { evidencias: ev }), 'confirmados')[0]; for (const t of [PAROU, VISIVEL, FALHOU]) assert.strictEqual(a.includes(`${l === 'pt' ? 'Sem captura: ' : 'Sin captura: '}${t[i]}.`), t === esperado, `${l} ${motivos}: ${t[i]}`);
    assert.doesNotMatch(a, /estava escondido|estaba oculto/);
  }
  // O texto que não se leu não se fotografa; mas, se a auditoria parou, é isso que se diz
  const s = pat(1, 'validar', ['2.4.4'], 'axe:link-name', undefined, { motivos: ['texto-no-leido'] }), k = clave(0, s.grupo, s.ocurrencias[0].xpath);
  assert.match(inf(dados([s]), 'pt', { evidencias: { [k]: { archivo: 'evidencias/x.jpg' } } }), /Sem captura: o texto do elemento estava escondido ou a mudar/); assert.match(inf(dados([s]), 'es', { evidencias: { [k]: { archivo: null, motivo: longo } } }), /Sin captura: la auditoría se detuvo/);
});
test('testes feitos: só o que se encontrou, com o resultado de cada um; o que não correu nunca parece limpo', () => {
  const S = (d) => seccao(inf(d), 'pruebas'), nomes = [...S(dados()).matchAll(/<h3>([^<]+)/g)].map((m) => m[1]), [TECL, AMPL, LEIT] = [/teclado/i, /amplia|zoom/i, /leitor/i].map((x) => nomes.find((n) => x.test(n)));
  const estado = (s, nome) => new RegExp(`<h3>${nome}</h3><p>[^<]*<strong class="sello sello-(\\w+)"`).exec(s)[1], tres = (s) => [TECL, AMPL, LEIT].map((n) => estado(s, n));
  const limpo = S(dados()); assert.deepStrictEqual(tres(limpo), ['limpo', 'limpo', 'limpo']); assert.match(limpo, /NVDA/);
  const f = { frase: 'image', indicio: 'sem-nome' }, d = dados([pat(1, 'validar', ['2.1.1', '2.4.7'], 'playwright:foco-retirado')], { escalas: [], lecturas: [{ pagina: 0, indicios: [f, f, f] }] }); d.ejecucion = d.ejecucion.filter((x) => !AMP.some((a) => x.regla.endsWith(a)));
  const s = S(d); assert.deepStrictEqual(tres(s), ['indicios', 'naoFeito', 'indicios']); assert.match(s, /href="#t-G001"/); assert.strictEqual(s.split('«<span lang="en">image').length, 2); assert.match(s, /3 vezes/); assert.match(s, /Página 2/);
  const c = dados(); c.teclados[1].cortado = true; c.escalas[0].vistas.push({ id: 'zoom-200', cortados: 0, desborda: 160 });
  const s2 = S(c); assert.deepStrictEqual(tres(s2), ['incompleto', 'indicios', 'limpo']); assert.match(s2, /160 px/);
  // Sem axe/Playwright numa página, o teclado dessa página não conta como feito
  const n = dados(); n.ejecucion = n.ejecucion.filter((x) => x.pagina === 0); assert.strictEqual(estado(S(n), TECL), 'incompleto');
  // Uma só regra que falhou ou ficou a meio impede o resultado limpo
  for (const [regra, nome] of [['reflow-320', AMPL], ['barras-fijas-320x256', AMPL], ['foco-sin-indicador', TECL], ['foco-tapado', TECL]]) {
    const a = dados(); a.ejecucion = a.ejecucion.filter((x) => x.pagina !== 1 || x.regla !== `playwright:${regra}`); assert.strictEqual(estado(S(a), nome), 'incompleto', regra);
    const b = dados(); b.ejecucion.find((x) => x.regla === `playwright:${regra}`).n = { truncado: true }; assert.strictEqual(estado(S(b), nome), 'incompleto', regra);
  }
  // O leitor simulado não passa por NVDA
  assert.match(s, /Simula[^<]*: «/); const m = dados([], { nvda: { paginas: [{ pagina: 0, lectura: [f], tabulacion: [], titulos: [] }, { pagina: 1, erro: 'sem janela', lectura: [], tabulacion: [], titulos: [] }] } }), s3 = S(m); assert.match(s3, /NVDA[^<]*: «/); assert.match(s3, /sem janela/);
  assert.match(S(dados([], { nvda: { erro: 'sem NVDA', paginas: [] } })), /sem NVDA/);
});
test('testes feitos: um elemento sem nome que já tem ficha aparece com o estado dessa ficha, nunca com dois', () => {
  // Com texto no código, o silêncio do simulador é um provável falso alarme e não uma ligação sem nome
  const v = seccao(inf(dados([], { lecturas: [{ pagina: 0, indicios: [{ frase: 'link', xpath: X('p[1]/a[1]'), html: '<a href="#top"><span>Volver arriba</span></a>', indicio: 'sem-nome' }] }] })), 'pruebas'); assert.match(v, /Provável falso alarme<\/strong> Simulador: «<span lang="en">link<\/span>», não leu o texto de ligação «Volver arriba»/);
  const x = X('a[1]'), d = dados([pat(1, 'confirmado', ['2.4.4'], 'axe:link-name', [{}], { paginas: [0, 1] })], { teclados: [0, 1].map((pagina) => ({ pagina, pasos: [{ papel: 'a', nombre: '', xpath: x, aviso: 'sem-nome' }] })), lecturas: [{ pagina: 0, indicios: [{ frase: 'link', xpath: x, indicio: 'sem-nome' }] }, { pagina: 1, indicios: [] }] });
  d.patrones[0].ocurrencias[0].paginas = [0]; const s = seccao(inf(d), 'pruebas'); assert.strictEqual(s.split('href="#t-G001"').length, 3); assert.match(s, /Página 2: a tecla Tab para em 1 elemento/); assert.doesNotMatch(s, /Página 1: a tecla Tab|«<span lang="en">link/);
});
test('critérios sem problemas: a revisão pendente e os incompletos distinguem-se, e nada se dá por conforme', () => {
  const d = dados([], {}, { '1.3.3': 'revision-pendiente', '1.2.4': 'sin-contenido' }); const c = d.criterios.find((x) => x.id === '3.1.1'); c.faltan = { qualweb: [1], navegador: [] }; c.estado = 'revision-pendiente';
  const h = inf(d), s = seccao(h, 'criterios'); assert.match(s, /falta a revisão manual \(2\)<\/h3>[\s\S]*1\.3\.3[\s\S]*3\.1\.1[^<]*Página 2/); assert.match(s, /confirmar \(1\)<\/h3>/); assert.strictEqual(cifras(h).at(-1), 3);
  assert.match(s, /[Nn]ão significa que estejam cumpridos/); assert.doesNotMatch(h, /\bconforme\b/i);
  const l = dados([], { avisosPagina: [{ pagina: 1, avisos: [], limites: ['hover: só se experimentaram os primeiros 40 elementos de 90'] }] }); assert.match(seccao(inf(l), 'resumen'), /Página 2[\s\S]*40/);
});
test('elemento: a zona vem do contentor, e o código vazio completa-se com o que outra ferramenta viu', () => {
  const { zona } = require('../src/informe/elemento'), h = '<a href="/node/637">Política de Cookies</a>'; assert.strictEqual(zona({ xpath: X('footer[1]/a[1]'), html: h }, 'pt'), 'rodapé'); assert.strictEqual(zona({ xpath: X('div[1]/a[1]'), html: h }, 'pt'), 'conteúdo', 'a política de cookies não é o aviso'); assert.strictEqual(zona({ xpath: X('div[1]/button[1]'), html: '<button>Aceitar todos os cookies</button>' }, 'pt'), 'aviso de cookies');
  const d = dados([pat(1, 'confirmado', ['2.4.4'], 'axe:link-name', [{ html: '<a href="/p"></a>' }])]); d.registro = [{ pagina: 0, regla: 'x', elemento: { xpath: X('a[1]'), html: '<a href="/p"><img src="/i/facebook.svg" alt=""></a>' }, decision: { estado: 'buena-practica' } }];
  assert.match(arts(inf(d))[0], /ligação sem nome \(\/p, imagem facebook\.svg\)/); assert.match(seccao(inf(d), 'detalle'), /&lt;img src=/);
});
test('relatório: dois problemas diferentes no mesmo elemento ficam em duas fichas; o mesmo problema visto por duas regras, numa', () => {
  const p = (n, regla, grupo) => pat(n, 'validar', ['4.1.2'], regla, [{}], { grupo });
  assert.strictEqual(arts(inf(dados([p(1, 'axe:aria-allowed-attr', 'act:5c01ea'), p(2, 'axe:nested-interactive', 'axe:nested-interactive')]))).length, 2);
  assert.strictEqual(arts(inf(dados([p(1, 'axe:aria-allowed-attr', 'act:5c01ea'), p(2, 'qualweb:QW-ACT-R34', 'act:5c01ea')]))).length, 1);
  assert.strictEqual(arts(inf(dados([p(1, 'qualweb:QW-ACT-R38', 'act:bc4a75'), p(2, 'qualweb:QW-WCAG-T32', 'qualweb:QW-WCAG-T32')]))).length, 1, 'a mesma lista, vista por duas regras');
});
test('observações: submenu ao passar o rato, botão só com ícone e um só texto novo, em português correto', () => {
  const { traduzir } = require('../src/informe/observacoes'), f = (mensaje) => traduzir({ regla: 'playwright:x', mensaje }, 'pt').texto;
  assert.strictEqual(f('Al pasar el ratón se muestra 1 texto nuevo («A»), pero el teclado no lo muestra. El enlace del propio menú lleva a otra página, que puede tener el mismo contenido: no se abrió.'), 'Ao passar o rato aparece 1 texto novo («A»), mas o teclado não o mostra. A ligação do próprio menu leva a outra página, que pode ter o mesmo conteúdo: não foi aberta.');
  assert.match(f('Un clic muestra 1 texto nuevo («A»), pero el control no recibe el foco. Hay otros controles cerca que no se probaron con el teclado.'), /^Um clique mostra 1 texto novo \(«A»\), mas a tecla Tab não para neste controlo\. Há outros/);
  assert.match(f('El elemento aparece al bajar la página, no tiene texto y el navegador no le da ningún nombre.'), /^O elemento aparece ao descer/);
});
test('limites: juntam-se as quantidades, nunca as dimensões nem os nomes de ficheiros', () => {
  const { limites } = require('../src/informe/limites'), f = (...l) => limites(l.map((texto, pagina) => ({ pagina, texto })), 'pt').map((x) => x.texto);
  assert.strictEqual(f('percurso com Tab a 1366×768: parou', 'percurso com Tab a 390×844: parou').length, 2); assert.match(f('percurso com Tab a 1366×768: parou')[0], /1366×768/);
  assert.deepStrictEqual(f('menus: só se abriram os primeiros 8 de 20 controlos', 'menus: só se abriram os primeiros 8 de 31 controlos'), ['Menus: só se abriram 8 de 20 a 31 controlos.']);
});
test('checklist: cada remissão para o relatório aponta para uma secção que existe', () => {
  const h = inf(dados([pat(1, 'confirmado', ['1.4.3'], 'axe:color-contrast')])), T = require('../site/testes.json'), l = Array.isArray(T) ? T : T.testes, nomes = [...new Set(l.flatMap((t) => [...`${t.relatorio} ${t.como}`.matchAll(/«((?:[A-D]|Anexo \d)\. [^»]+)»/g)].map((m) => m[1])))];
  assert.ok(nomes.length >= 4); for (const n of nomes) assert.ok(titulos(h).includes(n), n); assert.ok(l.every((t) => !/Problemas identificados|«?Testes manuais»?$|Resumo da auditoria/.test(t.relatorio)));
});
test('PDF: a página de cada âncora lê-se do próprio ficheiro; num formato desconhecido fica sem números', () => {
  const { paginasDe } = require('../src/informe/pdf'); assert.strictEqual(paginasDe(Buffer.from('%PDF-1.4 sem destinos')).size, 0);
  const p = '1 0 obj\n<</Type /Catalog\n/Pages 2 0 R>>\nendobj\n2 0 obj\n<</Type /Pages\n/Kids [3 0 R 4 0 R]>>\nendobj\n4 0 obj\n<</Type /Page>>\nendobj\n3 0 obj\n<</Type /Page>>\nendobj\n5 0 obj\n<</criterios [4 0 R /XYZ 0 0 0]\n/t-G001 [3 0 R /XYZ 0 0 0]>>\nendobj'; assert.deepStrictEqual([...paginasDe(Buffer.from(p))], [['criterios', 2], ['t-G001', 1]]);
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
test('estados: os mesmos nomes na ficha, no Anexo 2 e nos testes, nas duas línguas', () => {
  const d = dados([pat(1, 'confirmado', ['1.4.10'], 'playwright:reflow-320'), pat(2, 'validar', ['1.4.10'], 'playwright:reflow-320'), pat(3, 'validar', ['2.4.7'], 'playwright:foco-sin-indicador', undefined, FORTE)]);
  for (const i of ['pt', 'es']) {
    const h = inf(d, i), E = T[i].relatorio.estados, est = Object.fromEntries(arts(h).map((a) => [codigosDe([a])[0], /<dt>[^<]+<\/dt><dd><strong[^>]*>([^<]+)/.exec(a)[1]])); assert.deepStrictEqual(est, { G001: E.confirmado, G002: E.validar, G003: E.forte });
    const s = seccao(h, 'pruebas'), det = seccao(h, 'detalle'); for (const [id, e] of Object.entries(est)) { assert.match(s, new RegExp(`${e}</strong> <a href="#t-${id}"`)); assert.ok(det.includes(e)); }
  }
});
test('estados: um critério que nenhuma regra avaliou é «não testado», nunca «sem problemas»', () => {
  const { consolidar } = require('../src/consolidar'); const ej = (regla, criteriosPropios, resultado, n = {}) => ({ pagina: 0, herramienta: 'playwright', regla: `playwright:${regla}`, act: null, criteriosPropios, resultado, n });
  const c = (ejs) => { const d = consolidar({ paginas: [pags()[0]], porPagina: [{ indice: 0, qw: { resultados: [], correctos: [], ejecucion: [{ pagina: 0, herramienta: 'qualweb', regla: 'qualweb:x', criteriosPropios: ['3.1.1'], resultado: 'passed', n: {} }] }, nav: { resultados: [], correctos: [], xpaths: {}, medidas: {}, ayuda: [], avisos: [], ejecucion: [{ pagina: 0, herramienta: 'axe', regla: 'axe:x', criteriosPropios: ['3.1.1'], resultado: 'passed', n: {} }, ...ejs] } }], sensibles: { categorias: [] }, descartes: { descartes: [] }, base: {} }); return [d, (id) => d.criterios.find((x) => x.id === id)]; };
  // «mensagens de estado: exige um percurso manual» só avisa, não avalia
  const [d, crit] = c([ej('mensajes-estado', ['4.1.3'], 'warning'), ej('orden-visual', ['1.3.2'], 'passed'), ej('hover-foco', ['1.4.13'], 'warning', { truncado: true })]);
  assert.strictEqual(crit('4.1.3').estado, 'no-testado'); assert.strictEqual(crit('1.3.2').estado, 'revision-pendiente'); assert.strictEqual(crit('1.4.13').estado, 'revision-pendiente'); assert.strictEqual(crit('2.5.7').estado, 'no-testado');
  const h = generar({ datos: d, paginas: [pags()[0]], idioma: 'pt', proyecto: 'P', fecha: 'f' }), nao = grupoCrit(h, 'Não testado'), todos = seccao(h, 'criterios');
  for (const x of d.criterios) assert.strictEqual(todos.split(`<li>${x.id} `).length, 2, x.id);
  assert.ok(nao.includes('<li>4.1.3 ')); assert.match(grupoCrit(h, 'Sem situações detetadas: falta a revisão manual'), /<li>1\.4\.13 [^<]*parte/);
});
test('Excel: as mesmas fichas, números, nomes, estados e critérios do HTML, com colunas para a decisão', async () => {
  const os = require('os'), fs = require('fs'), path = require('path'), ExcelJS = require('exceljs'), excel = require('../src/informe/excel'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rel-'));
  const ps = [pat(1, 'confirmado', ['1.4.10'], 'playwright:reflow-320'), pat(2, 'validar', ['1.4.3'], 'axe:color-contrast', [{}, {}, {}]), pat(3, 'validar', ['2.4.7'], 'playwright:foco-sin-indicador', undefined, FORTE), pat(4, 'validar', ['1.1.1'], 'axe:image-alt', undefined, ALARME), pat(5, 'descartado', ['1.4.4'], 'qualweb:QW-WCAG-T28')];
  const d = dados(ps, {}, { '1.4.10': 'con-errores', '1.4.3': 'por-validar', '2.4.7': 'por-validar', '1.1.1': 'por-validar', '3.2.6': 'no-testado' }); d.criterios.forEach((c) => { c.reglasEjecutadas = []; }); d.registro = [];
  d.problemas = ps.map((p, i) => ({ ...p, id: `P${i}`, patron: p.id, pagina: 0, severidad: 'alta', nivel: 'AA', estadoTrabajo: '—', justificaciones: [], ocurrencias: p.ocurrencias }));
  try {
    for (const i of ['pt', 'es']) {
      const ruta = path.join(dir, `${i}.xlsx`), h = inf(d, i), r = T[i].relatorio; await excel.generar({ datos: d, paginas: pags(), idioma: i, proyecto: 'P', fecha: 'f', versiones: {}, ruta }); const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(ruta);
      const folha = (n) => { const w = wb.getWorksheet(n), k = w.getRow(1).values, l = []; w.eachRow((x, j) => { if (j > 1) l.push(Object.fromEntries(k.map((c, q) => [c, x.values[q]]).filter(Boolean))); }); return l; };
      assert.deepStrictEqual(wb.worksheets.slice(0, 5).map((w) => w.name), [T[i].excel.resumen, r.folhas.confirmados, r.folhas.confirmar, r.folhas.criterios, r.folhas.testes]);
      const resumo = {}; wb.worksheets[0].eachRow((x) => { if (!(x.values[1] in resumo)) resumo[x.values[1]] = x.values[2]; }); assert.deepStrictEqual([r.estados.confirmado, r.estados.validar, r.estados.alarme, r.grupos.criterios].map((k) => resumo[k]), cifras(h)); assert.deepStrictEqual(cifras(h), [1, 2, 1, 4]);
      const B = folha(r.folhas.confirmados), C = folha(r.folhas.confirmar), fichas = arts(h).map((a) => [/<h\d[^>]*>([\s\S]*?)<\/h\d>/.exec(a)[1].replace(/<[^>]+>/g, ''), /<dd><strong[^>]*>([^<]+)/.exec(a)[1]]);
      assert.deepStrictEqual([...B.map((x) => [`${x[r.ids]} · ${x[r.problema]}`, x[r.estado]]), ...C.map((x) => [`${x[r.ids]} · ${x[r.pergunta]}`, x[r.estado]])], fichas); assert.deepStrictEqual(B.map((x) => x[r.estado]), [r.estados.confirmado]); assert.ok(C.every((x) => x[r.estado] !== r.estados.confirmado && x[r.confirme] && x[r.afaste] && x[r.verificar]));
      assert.strictEqual(folha(r.folhas.criterios).length, 4); for (const n of [r.folhas.confirmados, r.folhas.confirmar, r.folhas.criterios]) { const w = wb.getWorksheet(n), col = w.getRow(1).values.indexOf(r.decisao); assert.ok(col > 0, n); assert.ok(w.getRow(2).getCell(col).dataValidation, n); }
      // Excel final: as decisões estão também nas folhas B, C e C4, não só na folha «Decisões»
      const V = require('../site/validacao-nucleo'), e = V.vazio('a'), pd = { patrones: ps.map((p) => ({ id: p.id, uid: '', nombre: p.nombre || { es: 'x', pt: 'x' }, criterios: p.criterios, estado: p.estado })), criterios: d.criterios.map((c) => ({ id: c.id, nivel: c.nivel, nombre: c.nombre || { es: 'x', pt: 'x' } })) }; e.auditor = 'Ana';
      V.decidir(e, pd.patrones[0], 'd', 'erro'); V.decidir(e, pd.patrones[1], 'd', 'nao'); V.decidir(e, pd.patrones[1], 'nota', 'visto no ecrã'); V.preencherExcel(wb, pd, [], e, i);
      const linhaDe = (n, id) => folha(n).find((x) => x[r.ids] === id), hoje = V.decisaoDe(e, pd.patrones[1]).data; assert.match(hoje, /^\d{4}-\d{2}-\d{2}$/);
      assert.deepStrictEqual([r.decisao, r.auditor, r.data, r.nota].map((k) => linhaDe(r.folhas.confirmar, 'G002')[k]), [V.T[i].d.nao, 'Ana', hoje, 'visto no ecrã']); assert.strictEqual(linhaDe(r.folhas.confirmados, 'G001')[r.decisao], V.T[i].d.erro);
      assert.strictEqual(linhaDe(r.folhas.confirmar, 'G003')[r.decisao], V.T[i].d['']); assert.ok(!linhaDe(r.folhas.confirmar, 'G003')[r.auditor]); assert.ok(folha(r.folhas.criterios).every((x) => x[r.decisao] === V.T[i].estados.pendiente));
      // Todas as ocorrências, uma a uma, com o mesmo código, nome, estado e número do Anexo 2; as descartadas também
      const oc = folha(T[i].excel.ocurrencias); assert.strictEqual(oc.length, d.problemas.reduce((n, p) => n + p.ocurrencias.length, 0)); assert.deepStrictEqual(oc.filter((x) => x[r.ids] === 'G002').map((x) => x[r.numero]), [1, 2, 3]); assert.strictEqual(oc.find((x) => x[r.ids] === 'G003')[T[i].col.estado], r.estados.forte); assert.strictEqual(oc.find((x) => x[r.ids] === 'G005')[T[i].col.estado], T[i].estadosProblema.descartado);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('evidência: pares de cores a corrigir e elementos comuns a todas as páginas', () => {
  const m = (t, f, r) => `Element has insufficient color contrast of ${r} (foreground color: ${t}, background color: ${f}, font size: 10.5pt)`, oc = (msg, paginas) => ({ paginas, fuentes: [{ herramienta: 'axe', regla: 'axe:color-contrast', mensaje: msg }] });
  const d = dados([pat(1, 'confirmado', ['1.4.3'], 'axe:color-contrast', [oc(m('#767cc6', '#f8f8f8', 3.61), [0, 1]), oc(m('#767cc6', '#f8f8f8', 3.61), [0]), oc(m('#aaaaaa', '#ffffff', 2.32), [1])], { paginas: [0, 1] })]);
  const a = semDetalhe(arts(inf(d))[0]); assert.match(a, /#767cc6[^<]*#f8f8f8[^<]*3,61:1[^<]*2 elementos/); assert.match(a, /#aaaaaa[^<]*#ffffff[^<]*2,32:1/); assert.match(a, /1 de 3 elementos/);
});
test('evidência: o que a ferramenta observou aparece na língua do relatório; sem tradução, mostra-se o original identificado', () => {
  const { observacoes } = require('../src/informe/observacoes'), f = (m, i = 'pt') => observacoes([{ fuentes: [{ regla: 'playwright:x', mensaje: m }] }], i).lista;
  assert.deepStrictEqual(f('Ancho del documento 325 px en un viewport de 320 px.').map((x) => x.texto), ['A página ocupa 325 px num ecrã de 320 px.']); const o = f('Texto nuevo.'); assert.deepStrictEqual([o[0].texto, o[0].lingua], ['Texto nuevo.', 'es']); assert.ok(!f('Texto nuevo.', 'es')[0].lingua);
});
test('limites novos: ditos nas duas línguas e uma só vez; a 1.2.1 também afeta pessoas cegas', () => {
  const l = ['carga: a página não terminou de carregar em 45 s; foi analisada como estava e pode faltar conteúdo', 'reflow: só se listam os primeiros 25 de 40 elementos que alargam a página', 'reflow: só se listam os primeiros 25 de 30 conteúdos com possível exceção', 'navegação: só se compararam as primeiras 200 de 260 ligações dos menus'];
  const d = () => dados([], { avisosPagina: [0, 1].map((pagina) => ({ pagina, avisos: [], limites: l })) });
  for (const [i, res] of [['pt', [/a página não terminou de carregar em 45 s\. Foi analisada como estava e pode faltar conteúdo/g, /só se listam 25 de 40 elementos que alargam/g, /só se listam 25 de 30 conteúdos que podem ter exceção/g, /as primeiras 200 de 260 ligações/g]], ['es', [/la página no terminó de cargar en 45 s\. Se analizó como estaba y puede faltar contenido/g, /solo se listan 25 de 40 elementos que ensanchan/g, /solo se listan 25 de 30 contenidos que pueden tener excepción/g, /los primeros 200 de 260 enlaces/g]]]) { const h = inf(d(), i); for (const re of res) assert.strictEqual((h.match(re) || []).length, 1, `${i} ${re}`); }
  for (const [i, re] of [['pt', /surdas[^<]*cegas/], ['es', /sordas[^<]*ciegas/]]) assert.match(inf(dados([pat(1, 'validar', ['1.2.1'], 'axe:audio-caption')]), i), re);
});
test('data com fuso: o relatório do auditor mostra-a por extenso; as antigas continuam iguais', () => {
  const auditor = require('../src/informe/auditor'), g = (fecha) => auditor.generar({ datos: dados(), paginas: pags(), idioma: 'pt', proyecto: 'P', fecha, versiones: {}, saida: '/nao/existe' });
  assert.ok(g('2027-01-02 09:30 (UTC+01:00)').includes('02/01/2027, 09:30 (UTC+01:00)')); assert.ok(g('2026-01-01 10:00').includes('01/01/2026, 10:00')); assert.ok(!g('2026-01-01 10:00').includes('10:00 (UTC'));
});
test('resposta ao pedido no GitHub: as contagens do relatório; fichas antigas usam as que têm', () => {
  const fs = require('fs'), path = require('path'), yml = fs.readFileSync(path.join(__dirname, '../.github/workflows/auditar.yml'), 'utf8'), codigo = /node -e '\n([\s\S]*?)\n\s*' "\$RUNNER_TEMP\/publicar\/ficha\.json"/.exec(yml)[1], f = path.join(fs.mkdtempSync(path.join(require('os').tmpdir(), 'ficha-')), 'ficha.json');
  const diz = (x) => { fs.writeFileSync(f, JSON.stringify(x)); return require('child_process').execFileSync(process.execPath, ['-e', codigo, f], { encoding: 'utf8', env: { ...process.env, GITHUB_REPOSITORY: 'a/b' } }); };
  try {
    const resumen = { patrones: { confirmado: 9, validar: 8 } }; assert.match(diz({ id: 'i', estado: 'concluida', resumen: { ...resumen, entradas: { confirmado: 3, validar: 4 } } }), /3 problemas confirmados pela ferramenta e 4 situações por confirmar/);
    assert.match(diz({ id: 'i', estado: 'concluida', resumen }), /9 problemas confirmados pela ferramenta e 8 situações/); assert.match(diz({ id: 'i', estado: 'erro', erro: 'E' }), /não foi concluída\. E/);
  } finally { fs.rmSync(path.dirname(f), { recursive: true, force: true }); }
});
test('auditoria incompleta: os limites e os avisos saem na língua do relatório, em HTML e no do auditor', () => {
  const { traduzir } = require('../src/informe/limites'), limites = ['carga: a página não estabilizou em 5 s (pedidos por responder); o conteúdo que chegar depois não foi analisado', 'recursos: a página pede 2 ficheiro(s) que não foram carregados (a.css, b.png); o aspeto e o contraste podem ser diferentes dos reais', 'ayuda: a página mudou de endereço sem recarregar durante a verificação', 'percurso com Tab a 1366×768: limite de 300 paragens atingido; menu tem mais de 50 paragens internas', 'percurso de teclado: o foco perdeu-se a meio da página', 'hover: só se experimentaram os primeiros 40 elementos de 90'];
  const avisos = ['axe: iframe não analisado (não carregou): https://x.pt/f', 'axe: a análise com iframes falhou (Error: x); repetida só no documento principal', 'axe: o aviso de cookies não foi analisado (Error: y)', 'contraste: 3 elementos não puderam ser medidos', 'indicador de foco, reflow, barras fixas e autenticação: não verificados, porque a página original não pôde ser recarregada', 'barras fijas: a página original não pôde ser recarregada (Error: z)', 'foco tapado: não verificado, porque a página muda ou recarrega sozinha', 'atalhos: Target closed', 'leitor virtual: etapa interrompida, sem resposta em 90 s'];
  const PT = /não|página pede|paragens|pôde|sem resposta|atalhos|leitor virtual|experimentar|perdeu/i, PTES = (x) => x.replace(/https?:\S+/g, '');
  for (const x of [...limites, ...avisos]) { assert.doesNotMatch(PTES(traduzir(x, 'es')), PT, x); assert.doesNotMatch(traduzir(x, 'pt'), /undefined|\$\d|barras fijas|ayuda/, x); }
  const d = () => dados([], { avisosPagina: [{ pagina: 0, avisos, limites }], resumen: { incompleta: { paginas: [], qualweb: [], navegador: [], avisos: avisos.length } } }), bloco = (h) => /id="incompleta"[\s\S]*?<\/ul>/.exec(h)[0].replace(/<[^>]+>/g, '');
  const auditor = require('../src/informe/auditor').generar({ datos: d(), paginas: pags(), idioma: 'es', proyecto: 'P', fecha: 'f', versiones: {}, saida: '/nao/existe' });
  for (const h of [inf(d(), 'es'), auditor]) { assert.doesNotMatch(PTES(bloco(h)), PT); assert.match(bloco(h), /la página pide 2 que no se cargaron \(a\.css, b\.png\)/); assert.match(bloco(h), /solo se probaron 40 de 90 elementos/); }
  assert.match(bloco(inf(d())), /a página pede 2 que não foram carregados/);
});
test('carga: entre dois avisos da mesma página, não ter terminado vale mais do que não ter estabilizado', () => {
  const { piorCarga } = require('../src/carregar'), fim = 'carga: a página não terminou de carregar em 45 s; x', est = 'carga: a página não estabilizou em 5 s (y); z';
  for (const [a, b, r] of [[null, undefined, null], [null, est, est], [est, fim, fim], [fim, est, fim], [est, est, est], [fim, null, fim]]) assert.strictEqual(piorCarga(a, b), r);
});
