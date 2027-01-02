# auditoria-wcag

Ferramenta para acelerar auditorias WCAG 2.2 A/AA, no GitHub, no computador ou na linha de comandos. Usa o **QualWeb** como motor principal, o **axe-core** com todas as suas regras WCAG A/AA (também dentro dos iframes) e verificações **Playwright** para reflow, foco, autenticação e contraste medido em píxeis. Gera o relatório em **HTML** (formato principal), **PDF** e **Excel**, em espanhol por omissão ou em português.

**A ferramenta nunca declara um critério como conforme.** Cada critério fica num de seis estados (com problemas confirmados, com situações por confirmar, sem situações detetadas mas com a revisão manual em falta, testes automáticos sem erros, sem nada que a ferramenta soubesse testar, não testado). A validação final é sempre do auditor.

## Usar no GitHub

1. Abra a página do projeto (`https://<conta>.github.io/<repositório>/`), escreva os endereços e carregue em **Iniciar auditoria**.
2. O GitHub abre com o pedido preenchido. Carregue em **Create**.
3. Volte à página. Quando a auditoria termina, o relatório aparece ali, com botões para transferir PDF, Excel e ZIP.

Também pode iniciar em **Actions › Auditar um site › Run workflow**. Só quem tem acesso ao repositório consegue iniciar auditorias.

### Analisar um ficheiro HTML

Em **O que analisar**, escolha **Ficheiro HTML** e o ficheiro (`.html` ou `.htm`). A página confirma que é mesmo HTML e avisa se ele usar CSS, scripts ou imagens que não vêm no ficheiro: sem eles, o aspeto e o contraste podem ser diferentes dos reais. O relatório é igual ao dos endereços.

O ficheiro segue comprimido dentro do pedido no GitHub, por isso **fica público**. Se for grande demais para a ligação, a página mostra como copiar o pedido e colá-lo no GitHub. O limite é de cerca de 48 KB já comprimido, e de 5 MB antes disso; acima, use a versão instalada no computador (até 50 MB). Para um site com vários ficheiros, use um ZIP ou uma pasta nessa versão.

**Tudo o que passa por aqui é público:** endereços, ficheiros HTML, relatórios e capturas. Para sites confidenciais, protótipos locais ou páginas com sessão, use a versão instalada no computador.

### Remover auditorias

A tabela **Auditorias** mostra também as que estão a decorrer: estado, tarefas terminadas, páginas, início e última atualização. A duração, os endereços e os números dos problemas estão no resultado de cada auditoria. Atualiza-se sozinha com a API pública do GitHub, que permite 60 consultas por hora; se o limite for atingido, a página diz a que horas volta a tentar.

Para apagar, use **Remover** ou **Remover todas** e confirme no GitHub com **Create**. A auditoria sai logo da tabela, neste navegador; se não confirmar no GitHub, volta a aparecer passados 30 minutos. São apagados o relatório, as capturas e a execução, e o pedido fica vazio. O GitHub guarda o histórico de edições do pedido: para o apagar de vez, abra-o e use **Delete issue**. Podem existir cópias temporárias nos ficheiros de outras execuções (1 dia) ou feitas por terceiros enquanto o relatório esteve público.

### Configurar o repositório (uma única vez)

1. **Settings › Pages › Source:** escolha **GitHub Actions**.
2. **Actions › Publicar a página › Run workflow.**

### Como funciona

| Peça | Função |
| --- | --- |
| `site/` | Página com o formulário, os botões e o relatório |
| `.github/workflows/auditar.yml` | Lê o pedido, analisa as páginas por lotes enquanto o NVDA e o VoiceOver as leem, junta tudo num relatório e publica-o |
| `.github/workflows/pagina.yml` | Publica a página e os relatórios no GitHub Pages |
| `.github/workflows/apagar.yml` | Remove auditorias |
| `.github/workflows/testes.yml` | Corre todos os testes a cada alteração, repartidos por grupos, em Linux e macOS, e prova a instalação num Linux limpo (Ubuntu e Debian) |
| Ramo `relatorios` | Relatórios guardados |

**Lotes:** a partir de 4 páginas, a análise reparte-se por 2 a 4 máquinas. Até 3 páginas não se repartem, porque preparar mais máquinas demoraria mais do que poupa. Com NVDA ou VoiceOver, há sempre pelo menos um lote numa máquina à parte, que analisa enquanto eles leem. Sem leitores reais nem PDF, a máquina do relatório faz tudo. As comparações entre páginas, como a ajuda (3.2.6) e a navegação (3.2.3), fazem-se no fim, com todas as páginas. Se um lote falhar, as páginas dele aparecem como não analisadas e a auditoria como incompleta.

A página não pede nem guarda palavras-passe ou tokens: o pedido é criado com a sua sessão do GitHub.

## O que é testado

| Teste | Como | Onde aparece |
| --- | --- | --- |
| Regras automáticas | QualWeb e axe-core | B, C e Anexo 2 |
| Teclado | Percurso com Tab: ordem, nomes, foco visível, foco tapado, armadilhas e elementos só para rato | Anexo 3; percurso completo no Excel |
| Font scaling | Zoom a 200 %, só texto a 200 % (1.4.4) e espaçamento do texto (1.4.12) | Anexo 3, com o nome do ficheiro de cada captura |
| NVDA | Leitura contínua, títulos e Tab com o NVDA real, em Windows | Anexo 3; transcrição no Excel |
| VoiceOver | Leitura contínua, títulos e Tab com o VoiceOver real, em Mac | Anexo 3; transcrição no Excel |
| Avisos de cookies | Analisa o aviso com o axe e fecha-o antes de analisar a página, de preferência com o botão que rejeita | O que a ferramenta não chegou a testar |
| Leitor virtual | Simulador, em todas as auditorias | Anexo 3; transcrição no Excel |
| 55 critérios A e AA | Estado de cada um e o que verificar manualmente | C4 (o que falta rever) e Anexo 1 (todos) |
| Interação | Abre menus, percorre-os com Tab e escreve uma letra nos campos de pesquisa, sem enviar nada | B, C e Anexo 2 |
| PDF ligados | veraPDF e regras próprias do [validador-pdf](https://github.com/pim-accessibility/validador-pdf), só no GitHub | Relatório próprio, à parte |

**Nenhuma ferramenta valida sozinha os 55 critérios.** Um problema só fica **confirmado pela ferramenta** quando foi medido na página ou detetado por uma regra que não deixa dúvidas: contraste medido debaixo das letras, nome acessível ausente, deslocamento horizontal a 320 px com texto, imagem ou controlo cortado, conteúdo que só abre com o rato, que nenhum controlo próximo abre com o teclado e cujas ligações não estão, nem pelo endereço nem pelo nome, noutro sítio a que o teclado chegue, e foco fora do ecrã ou sem nenhuma mudança visível. O resto fica «por confirmar», por exemplo páginas uns píxeis mais largas do que o ecrã sem nada cortado, ligações com texto que uma regra não leu, campos que mudam o foco ao escrever, armadilhas de teclado, tamanho dos alvos e tabelas que se deslocam na horizontal.

**Interação sem envios.** A ferramenta clica em controlos que abrem conteúdo e escreve uma letra em até três campos de texto. Nas cargas em que interage, depois de a página abrir bloqueia todos os pedidos ao servidor, mesmo os de leitura, e não a deixa navegar nem abrir janelas. O que um menu só fosse buscar ao servidor não se vê, e o relatório diz-o. Não toca em controlos com nomes como «Apagar», «Sair», «Comprar» ou «Aceitar», nem em formulários com palavra-passe. Erros de formulário e mensagens de estado continuam a precisar de teste manual.

### PDF ligados nas páginas

No GitHub, os PDF ligados nas páginas são transferidos e validados numa tarefa à parte, ao mesmo tempo que as páginas. Têm relatório próprio (`pdfs-es.html` ou `pdfs-pt.html`). Um PDF reconhece-se pelo conteúdo, mesmo que o endereço não acabe em `.pdf`. Limites: 200 ligações, 150 PDF, 30 MB por ficheiro, 400 MB no total, 8 minutos para transferir e 13 para validar. O que ficar de fora aparece no relatório. Se esta tarefa falhar, o relatório das páginas sai na mesma. Desativa-se no formulário.

## Testes manuais e relatório final

**[Abrir a checklist dos testes manuais](https://pim-accessibility.github.io/auditoria-wcag/validar.html)**

Há duas formas de a usar:

- **Com uma auditoria:** abra-a na lista e carregue em **Fazer os testes manuais**. O relatório final junta tudo.
- **Sozinha:** na página inicial, carregue em **Abrir a checklist**. Se depois auditar o mesmo site, pode levar as anotações para lá.

A página tem três partes (sem auditoria, não aparece a segunda):

1. **Testes manuais:** 68 testes que cobrem os 55 critérios. Marque Passa, Falha ou Não se aplica e aponte os erros, com captura se quiser.
2. **Resultados automáticos:** decida se cada resultado da auditoria é mesmo um erro.
3. **Relatório final:** junta tudo em HTML, PDF ou Excel.

As decisões ficam ligadas a um identificador estável de cada problema, e não à sua posição na lista: mantêm-se quando volta a gerar o relatório e os números mudam. Se os elementos afetados mudarem ou o problema deixar de existir, a decisão deixa de contar: o critério volta a pendente e a decisão antiga aparece em **Decisões e notas a reconfirmar**. Uma nota sem decisão também aparece aí e segue para o relatório final. Num problema já confirmado pela ferramenta, escolha «É erro» para gravar a sua confirmação; sem escolha, conta como erro, mas o relatório diz que falta a decisão do auditor.

Se a mesma checklist estiver aberta em dois separadores, o segundo a gravar não apaga o primeiro: aparece um aviso para guardar uma cópia ou recarregar.

As anotações ficam só no navegador onde foram feitas e nunca são publicadas. Para as passar para outro computador, use **Guardar cópia** e **Abrir cópia**. Um critério só aparece «Sem erros detetados» quando todos os seus testes e decisões estão feitos.

Os testes estão em `site/testes.json`. A lista foi comparada com a [checklist da Deque University para WCAG 2.2](https://dequeuniversity.com/checklists/web/) em dezembro de 2026. A página é a mesma no GitHub e no computador. As auditorias feitas antes da versão 0.6.0 têm de ser repetidas.

## NVDA

Corre num Windows do GitHub através do [Guidepup](https://github.com/guidepup/guidepup) (`scripts/nvda`). Se falhar, o resto da auditoria continua e o relatório diz porquê. Os anúncios aparecem em inglês. Limites por página: 400 anúncios, 60 títulos e 80 paragens de Tab. Na versão do computador não corre; pode juntar uma leitura feita em Windows com `--nvda ficheiro.json`.

## VoiceOver

Corre num Mac do GitHub com o WebKit, o motor do Safari (`scripts/voiceover`), com os mesmos limites do NVDA. Se falhar, o resto da auditoria continua e o relatório diz porquê. Se ler menos títulos do que os visíveis na página, ou não parar em nada com Tab, a leitura conta como incompleta.

Na versão instalada é uma opção, desligada por omissão (`--com-voiceover`). Usa o Chrome para testes, que não se confunde com o Chrome da pessoa. Precisa de `npm run preparar-voiceover` e das autorizações indicadas em `INSTRUCOES.md`. O macOS dá-as ao atalho, que tem identificador próprio: aberta a partir do Terminal, a ferramenta não pode enviar teclas ao VoiceOver. A sessão de um login passa para a leitura em memória e nunca é gravada.

## Leitor de ecrã virtual

Percorre cada página com o [Guidepup Virtual Screen Reader](https://github.com/guidepup/virtual-screen-reader) e recolhe os indícios (elementos sem nome e ligações com texto genérico), que aparecem no Anexo 3 do relatório, e a transcrição, que fica no Excel. Os títulos e as regiões ficam em `resultados.json`. É um simulador: os indícios não alteram o estado dos critérios nem substituem o teste com NVDA ou VoiceOver. Desativa-se no formulário ou com `--sem-leitor`.

## Instalação no computador (uma única vez)

1. Instale o **Node.js 20 ou superior** (versão LTS em nodejs.org).
2. Descompacte a pasta `auditoria-wcag` num sítio fixo, por exemplo `Documentos/auditoria-wcag`. Não a mova depois de criar o atalho.
3. Abra um terminal nessa pasta e corra:

```bash
npm run instalar
```

Instala as dependências com as versões fixadas e o Chromium do Playwright, abre-o para confirmar que funciona e cria o atalho **Auditoria WCAG** no ambiente de trabalho. Se nenhum browser abrir, a instalação termina com erro e diz o que fazer. Se atualizar ou mudar o Node.js de sítio, volte a correr `npm run atalho`.

**macOS antigo (por exemplo, macOS 13):** o Playwright já não instala o Chromium nestas versões. Instale antes o [Google Chrome](https://www.google.com/chrome/): o `npm run instalar` avisa que o vai usar e continua até criar o atalho. Sem nenhum browser, para e diz o que falta. A ferramenta escolhe o browser por esta ordem: `--chrome`, a variável `CHROME_PATH`, o browser que a instalação confirmou que abre, o Chromium do Playwright e, por fim, o Chrome, o Edge ou o Chromium do sistema. Com o browser do sistema, os resultados podem variar ligeiramente quando ele se atualiza. Se a variável `CHROME_PATH` estiver definida, a instalação confirma esse browser e para se ele não abrir: corrija a variável ou apague-a.

O ficheiro `.npmrc` evita que o `@qualweb/core` descarregue um segundo Chromium (a ferramenta usa o driver Playwright do QualWeb). As versões estão fixadas em `package.json` (sem `^`) e no `package-lock.json`, para que duas execuções com o mesmo código deem os mesmos resultados.

Guia rápido de uso: [INSTRUCOES.md](INSTRUCOES.md).

### Instalar em Linux

Precisa de um Linux com ambiente gráfico (GNOME, KDE ou outro) e do **Node.js 20 ou superior**. A versão que vem com a distribuição pode ser mais antiga: confirme com `node --version`. O passo a passo para quem não programa está em [INSTRUCOES.md](INSTRUCOES.md#instalar-em-linux).

- **Bibliotecas do sistema:** num sistema acabado de instalar podem faltar as do Chromium. O `npm run instalar` para e indica `npx playwright install-deps chromium`, que pede a palavra-passe de administrador. Depois, volte a correr `npm run instalar`. A ferramenta nunca corre comandos de administrador sozinha. Esse comando serve para Ubuntu, Debian e semelhantes: noutro Linux, instale o Google Chrome.
- **Chromium em snap:** só é usado se nada mais servir e se abrir mesmo durante a instalação.
- **Atalho:** fica sempre no menu de aplicações e, se existir, também no ambiente de trabalho. No GNOME, o do ambiente de trabalho pode pedir **Permitir executar** (botão direito do rato).
- **Limites:** o NVDA só existe em Windows e o VoiceOver só em Mac. Use-os na página do GitHub. O leitor de ecrã virtual funciona em Linux.

### Atualizar

1. Feche a ferramenta.
2. Substitua a pasta `auditoria-wcag` pela da versão nova, no mesmo sítio e com o mesmo nome. Com git, `git pull`.
3. Nessa pasta, corra `npm run instalar`.

As auditorias não se perdem: estão em `~/Auditorias-WCAG`, fora da pasta da ferramenta. Em Mac, se substituiu a pasta e usa o VoiceOver, corra também `npm run preparar-voiceover`.

Se se esquecer de fechar a versão anterior, o atalho fecha-a e abre a nova. Se houver uma auditoria em curso, não a interrompe: abre a que está aberta e avisa que é preciso reiniciar depois.

### Verificar

`npm run verificar` diz, sem mudar nada, se o computador está pronto: Node.js, browser, pasta de dados, espaço livre, porta, ambiente gráfico (Linux) e VoiceOver (Mac). Cada linha começa por **OK**, **AVISO** ou **FALTA**, com o que fazer. O código de saída é 1 se faltar algo essencial.

## Utilização com a interface (recomendado)

1. **Abrir:** faça duplo clique no atalho **Auditoria WCAG** do ambiente de trabalho. A ferramenta arranca em segundo plano e abre `http://127.0.0.1:4787/` no browser. Se já estiver aberta, o atalho só abre o browser. Duas instâncias nunca usam a mesma pasta de dados, mesmo em portas diferentes. Para ter duas ao mesmo tempo, cada uma precisa da sua porta e da sua pasta (`AUDITORIA_PORTA` e `AUDITORIA_DADOS`).
2. **Nova auditoria:** escolha **Endereços** (um por linha) ou **Ficheiro HTML** (um HTML, um ZIP ou uma pasta). Um ficheiro HTML é validado antes da análise. Para protótipos com várias vistas, âncoras ou sessão iniciada, carregue também a **lista de vistas** (JSON, ver abaixo). Escolha a língua do relatório (espanhol por omissão) e carregue em **Iniciar auditoria**.
3. **Progresso:** a página mostra a fase, as páginas concluídas e as que estão em análise; o registo completo está em «Registo da execução». Pode fechar o separador e voltar: a auditoria continua.
4. **Resultado:** resumo dos problemas distintos e do estado dos 55 critérios, com o relatório do auditor na própria página e botões para transferir PDF, Excel e ZIP. É o mesmo código da página do GitHub (`site/comum.js`). Em **Mais opções**, **Voltar a gerar** ou **Gerar** noutra língua refaz os relatórios a partir dos resultados guardados, sem repetir a análise (com a configuração atual de regras sensíveis e descartes).
5. **Auditorias:** tabela com a auditoria em curso e as guardadas; o nome abre-as sem as executar de novo.
6. **Fechar:** botão **Fechar a ferramenta** no topo da página. Se houver uma auditoria em curso, pede confirmação antes de a cancelar. Também pode usar `npm run parar`.

Cada auditoria fica numa pasta própria em `~/Auditorias-WCAG` (`C:\Users\<utilizador>\Auditorias-WCAG` no Windows):

| Na pasta da auditoria | Conteúdo |
| --- | --- |
| `auditoria.json` | Data, projeto, entradas, estado e língua |
| `auditoria.log` | Registo completo da execução |
| `entrada/` | Cópia dos ficheiros auditados (ZIP extraído, pasta ou HTML) |
| `paginas.json` | Lista de vistas usada, se houver |
| `resultados.json`, `brutos.json` | Resultados consolidados e brutos |
| `evidencias/` | Capturas de ecrã e `indice.json` (ver abaixo) |
| `informe-es-auditor.html`, `informe-es.html/.pdf/.xlsx`, `informe-es-anexos.pdf`, `informe-pt.*` | Relatórios em cada língua |
| `informe-es.anterior.*`, `informe-pt.anterior.*` | Relatório da geração anterior. Só existe se a última tentativa de gerar esse formato falhou: está desatualizado |

**Auditoria incompleta:** se uma página não puder ser analisada, ou se o QualWeb ou os testes no navegador falharem numa página, a auditoria continua com o resto e aparece como **incompleta**, com as páginas afetadas. Nesses casos podem faltar problemas: repita a auditoria.

O relatório distingue duas situações:

- **Aviso:** uma verificação falhou, por exemplo num iframe que não respondeu. A auditoria fica incompleta e nenhum critério aparece como «sem erros nos testes automáticos» nem «sem conteúdo aplicável»: passa a revisão manual pendente.
- **Limite:** a ferramenta parou de propósito, por exemplo depois de um número máximo de elementos. A auditoria não fica incompleta. Só passa a revisão manual pendente o critério cuja verificação ficou a meio. O relatório indica as páginas com limites, e o Excel diz o motivo.

**Segurança:** o servidor só escuta em `127.0.0.1` (não é acessível a partir da rede), recusa pedidos com outro nome de anfitrião e só aceita alterações vindas da própria página. Não usa serviços externos. Durante a análise, os ficheiros carregados são servidos por um segundo servidor temporário, também só em `127.0.0.1`, que nunca lê fora da pasta analisada, nem através de ligações simbólicas. A porta e a pasta de dados mudam-se com as variáveis `AUDITORIA_PORTA` e `AUDITORIA_DADOS`.

**Problemas ao abrir:** se o atalho não abrir nada, corra `npm run verificar` na pasta da ferramenta e veja `~/Auditorias-WCAG/interface.log`. Se a porta 4787 estiver ocupada por outro programa, ou se a ferramenta estiver aberta mas não responder, aparece um aviso.

## Utilização na linha de comandos

```bash
# Uma URL
node bin/auditar.js --url https://exemplo.pt/

# Um ficheiro HTML (a pasta é servida localmente para carregar CSS, JS e imagens)
node bin/auditar.js --html prototipo/index.html

# Um protótipo com várias vistas e sessão iniciada
node bin/auditar.js --pasta prototipo/ --paginas exemplos/vistas.json --saida relatorio-exemplo

# Páginas que só se veem depois de fazer login (abre uma janela do Chrome)
node bin/auditar.js --login https://exemplo.pt/entrar --url https://exemplo.pt/conta

# Relatório em português
node bin/auditar.js --url https://exemplo.pt/ --idioma pt

# Analisar uma página de cada vez (menos memória e menos pedidos ao site)
node bin/auditar.js --url https://exemplo.pt/ --url https://exemplo.pt/contactos --paralelo 1

# Voltar a gerar os relatórios noutra língua, sem repetir a análise
node bin/auditar.js --regenerar relatorio-exemplo/resultados.json --idioma pt --saida relatorio-exemplo-pt
```

Se um formato falhar, os outros são gerados na mesma e a falha aparece no terminal. O código de saída é 1 se falhar o HTML ou todos os formatos pedidos. Se já havia um relatório desse formato, fica guardado como `informe-xx.anterior.ext`.

`--html-texto` avalia o código tal como está, sem CSS nem JS externos. Serve para fragmentos, mas o contraste e o foco deixam de ser fiáveis.

### Auditorias interrompidas

Cada página analisada fica logo em `parcial.json`, sem a sessão do login. Se a auditoria parar, `node bin/auditar.js --recuperar <pasta>` gera os relatórios com o que há, e as páginas em falta contam como não analisadas. Na interface é o botão **Gerar relatório com o que foi analisado**. O ficheiro apaga-se quando os relatórios ficam prontos. A análise das páginas em falta não é retomada.

`--regenerar` atualiza todas as línguas e formatos que já existem na pasta, e o relatório indica a versão que analisou e a que o gerou de novo. A data é a do computador, com o fuso; nas auditorias anteriores à 0.15.0 está em UTC.

### Páginas em paralelo

Várias páginas são analisadas ao mesmo tempo. O número de lugares depende do processador e da memória. Muda-se com `--paralelo N` (1 a 8) ou com a variável `AUDITAR_PARALELO`. É um máximo para toda a auditoria: cada etapa que carrega ou testa uma página ocupa um lugar, por isso o site nunca recebe mais do que N cargas de página em simultâneo. Uma página já verificada, ou à espera do QualWeb, pode ficar aberta sem ocupar lugar: a memória usada pode ser superior à de N páginas. A ordem das páginas e os identificadores não dependem deste número. Se o site for lento ou limitar pedidos, use `--paralelo 1`.

### Repartir por várias máquinas

```bash
# Em cada máquina, com a mesma lista de endereços: só análise
node bin/auditar.js --url https://a.pt/ --url https://a.pt/b --lote 1/2 --saida lotes/lote-1
node bin/auditar.js --url https://a.pt/ --url https://a.pt/b --lote 2/2 --saida lotes/lote-2

# No fim, com as pastas dos lotes juntas: consolida, tira as capturas e gera os relatórios
node bin/auditar.js --juntar lotes --saida relatorio-exemplo
```

`--lote` só aceita endereços (`--url`): os ficheiros locais e a sessão não saem da máquina. Cada lote grava `lote.json` depois de cada página, por isso um lote interrompido conserva o que já fez. A língua, os formatos, o `--nvda` e o `--voiceover` indicam-se na junção.

### Páginas com login

Só na versão instalada. Abre-se uma janela do Chrome, a pessoa faz o login (com o código de verificação, se houver) e confirma: Enter no terminal, ou **Já entrei, continuar** na interface. A ferramenta não lê a palavra-passe. Copia a sessão que o site criou (cookies, `localStorage`, `sessionStorage` e IndexedDB), confirma que abre a primeira página privada e usa-a em todos os motores.

- **A sessão não se grava:** fica na memória e desaparece no fim. Nos resultados, o que se reconhece como chave (cookies, JWT, parâmetros como `token` ou `sesskey`, campos escondidos) é trocado por uma marca, por exemplo «…kdmahb»; chaves diferentes têm marcas diferentes. Uma chave com outro formato pode escapar. O resto do conteúdo fica: os relatórios, as capturas e `brutos.json` mostram o que está nas páginas, incluindo dados pessoais. Use uma conta de teste e reveja os ficheiros antes de os partilhar.
- **Sessão perdida:** se o site voltar a mostrar o login, a página fica como não analisada. Reconhece-se por um endereço de login ou por um formulário à vista com um só campo de palavra-passe. Uma página privada que peça sempre a palavra-passe também fica por analisar: teste-a à mão. Quando há dúvida (o login está numa moldura, ou ao lado de outros campos de palavra-passe), a página é analisada e o relatório pede para confirmar na captura. No mesmo endereço, podem escapar um login que peça primeiro só o e-mail e um ecrã só com botões «Entrar com…»: confirme nas capturas que se vê a área privada.
- **Página de login na lista:** se for exatamente o endereço indicado em `--login`, é avaliada como a vê quem ainda não entrou.
- **Pode não funcionar** em sites que recusam browsers automatizados ou prendem a sessão a um dispositivo.
- Não se combina com `--lote`. Voltar a gerar os relatórios não pede o login.

### Lista de páginas e sessão

```json
{
  "projeto": "Exemplo",
  "sessao": { "pagina": "index.html", "script": "localStorage.setItem('sessao', 'teste')" },
  "paginas": [
    { "caminho": "index.html", "nome": "Página inicial" },
    { "caminho": "area-privada/index.html#inicio", "nome": "Área privada", "sessao": true }
  ]
}
```

O `script` da sessão corre uma vez numa página do mesmo domínio. O `localStorage` resultante é injetado antes de carregar as páginas com `"sessao": true`, tanto no QualWeb (através do plugin `beforePageLoad`) como no Playwright.

## Resultados

Na pasta de saída:

| Ficheiro | Conteúdo |
| --- | --- |
| `informe-es-auditor.html` (ou `informe-pt-auditor.html`) | **Relatório do auditor**, o ponto de partida: um só ficheiro, com a captura de cada problema dentro (as vistas ampliadas ficam na pasta `evidencias/`), para rever e entregar. Tem quatro passos: **Resumo**, **Problemas** (a decisão fica ao lado da evidência), **Critérios WCAG** (os 55, por tarefa) e **Fechar revisão**, com o relatório para o cliente (HTML ou impressão em PDF). O código, as regras e as mensagens estão em «Todos os elementos» de cada problema. Permite tirar elementos que não são erro, escolher que critérios falham, acrescentar problemas com captura e dizer o que não foi possível verificar. Diz sempre o que falta para entregar. As decisões ficam no navegador: «Guardar cópia» cria um ficheiro para continuar noutro computador. No site, partilha as decisões com a página dos testes manuais |
| `informe-es.html` (ou `informe-pt.html`) | Relatório automático, sem decisões: **A** resumo, **B** problemas confirmados, **C** por confirmar (C1 indício forte, C2 outras situações, C3 prováveis falsos alarmes, C4 critérios que precisam de uma pessoa), **D** conclusão e três anexos: os 55 critérios, todas as ocorrências com o detalhe técnico, e os testes feitos. Cada ficha diz o que acontece, quem afeta, onde, a evidência, o que foi testado e como corrigir. No que está por confirmar, vê-se primeiro o essencial; «Ver a ficha completa» abre a evidência, os passos e o espaço para a decisão. Nos confirmados, esse espaço está no Anexo 2 |
| `informe-es.pdf` | O relatório principal, curto, para entregar: resumo, problemas confirmados, o essencial de cada situação por confirmar e conclusão (PDF com etiquetas). O índice e as remissões dizem o número da página, também quando estão no outro ficheiro |
| `informe-es-anexos.pdf` | O resto: as fichas completas do que está por confirmar, com evidência, passos e espaço para decidir, os 55 critérios, todas as ocorrências e os testes feitos |
| `informe-es.xlsx` | Primeiro o resumo, os problemas confirmados, as situações por confirmar, os critérios a rever e os testes, com os mesmos números, nomes e estados do relatório e colunas para a decisão, o auditor, a data e a nota; depois o detalhe técnico: Estado dos 55 critérios, Problemas por página, Ocorrências, Descartados, Boas práticas, Registo completo, Regras executadas e Versões. As colunas de severidade, estado de trabalho e validação do auditor têm listas para preencher |
| `resultados.json` | Todos os dados, para integrações e para `--regenerar` |
| `evidencias/` | Capturas de ecrã dos problemas e `indice.json` |

### Evidências (capturas de ecrã)

Depois de consolidar, a ferramenta fotografa os elementos com problemas (o relatório mostra no máximo uma captura por problema; as restantes ficam na pasta e no Excel): até 10 ocorrências por padrão e a primeira ocorrência de cada problema por página. Cada captura é tirada na mesma vista do teste (1366 px; 320×256 para barras fixas; 390×844 para foco tapado; com o foco aplicado nas regras de foco) e tem uma moldura tracejada à volta do elemento, desenhada fora dele para não alterar as cores. O relatório HTML e o PDF mostram a captura junto ao problema; o Excel tem a coluna «Captura» com a ligação. Elementos que não estão visíveis ficam registados em `indice.json` com o motivo. Esta passagem não altera nenhum resultado nem decisão. Desative-a com `--sem-evidencias` ou na interface.

Cada resultado bruto fica no **Registo completo** com a ferramenta, a versão, a regra, o ID ACT, o veredicto original, a mensagem original, o critério atribuído (e como foi atribuído), a decisão tomada, o motivo e o problema em que foi agrupado. Os descartados e os resultados fundidos continuam lá.

## Como se decide o estado de cada resultado

1. **Critério:** o da regra; se a regra não tem critério, o da regra axe com o mesmo ID ACT; se continua sem critério, vai para «Boas práticas». Regras só AAA e só 4.1.1 (obsoleto) ficam fora do âmbito A/AA. As regras atómicas do QualWeb são substituídas pela regra composta.
2. **Lembrete** (`config/decision.json`): a ferramenta só pede uma verificação manual, sem apontar nenhum defeito. Não é um problema; fica no registo e o critério continua em revisão manual.
3. **Prova já recolhida** (`src/decisao.js`):
   - Contraste medido em píxeis: **Confirmado pela ferramenta** se a mediana, debaixo das letras, ficar abaixo do mínimo; **Descartado** se todo o fundo debaixo das letras o atingir e a regra não conseguia decidir; entre os dois, **Por confirmar**. Texto com sombra, tapado, desativado ou de logótipo fica **Por confirmar**.
   - Nome acessível ausente segundo o axe, sem desacordo do QualWeb: **Confirmado pela ferramenta**. Se o elemento tem texto que a regra não leu, a ferramenta desce a página até ele aparecer e pergunta ao navegador que nome dá ao leitor de ecrã. Nome vazio: **Confirmado pela ferramenta**. Com nome: provável falso alarme. Se nunca chegou a ver-se: **Por confirmar**.
   - O NVDA leu parte do endereço em vez de um nome: conta como indício e aparece na ficha desse elemento. Se a ficha era um provável falso alarme, passa a **Por confirmar**.
   - Página mais larga do que 320 px: **Confirmado pela ferramenta** só se um texto, uma imagem ou um controlo ficar de fora; sem perda provada, **Por confirmar**.
   - Regra indireta num elemento que outra regra já trata no mesmo critério: **Descartado**.
4. **Regra sensível** (`config/reglas-sensibles.json`): sem prova direta, fica **Por confirmar**.
5. **Descarte configurado** (`config/descartes.json`): fica **Descartado**, com a justificação.
6. **Aviso ou resultado incompleto** da ferramenta, técnica WCAG suficiente não aplicada ou boa prática do QualWeb: **Por confirmar**. Se a medição apontar para um erro, aparece como «indício forte»; se apontar para não haver problema, como «provável falso alarme», que se conta à parte.
7. **Desacordo:** uma ferramenta falha e a outra dá o mesmo elemento como correto na mesma regra ACT: **Por confirmar**.
8. **Contraste:** se a medição em píxeis contradiz a falha ou é inconclusiva: **Por confirmar**.
9. **Restantes falhas:** **Confirmado pela ferramenta**.

Os resultados iguais (mesma página, mesmo elemento, mesmo critério, mesma regra ACT ou regra, mesmo estado) fundem-se num problema com várias fontes.

## Configuração

- `config/criterios.json`: os 55 critérios com nome, impacto e recomendação em es e pt, cobertura e severidade proposta. Os nomes devem ser revistos com as traduções autorizadas antes de um relatório formal.
- `config/reglas-sensibles.json`: categorias de regras que exigem validação manual, salvo prova direta (contraste sobre imagem, foco, finalidade das ligações, nomes acessíveis, componentes interativos e exceções do critério que a ferramenta não verifica).
- `config/decision.json`: lembretes que não contam como problema e regras cuja falha se pode provar.
- `config/descartes.json`: descartes automáticos com justificação.

## Testes

`npm test` corre todos os testes, um ficheiro de cada vez. `npm run test:rapido` corre em paralelo os que não usam browser. Um ficheiro de testes novo tem de entrar em `test:rapido` ou nos grupos de `testes.yml`: há um teste que o verifica.

A instalação em Linux prova-se num contentor limpo, com `scripts/linux/provar-instalacao.sh`. O GitHub corre-o em Ubuntu 24.04 e Debian 12, e pode corrê-lo num computador com Docker (o comando está no início do ficheiro). Instala sem as bibliotecas do Chromium para confirmar que falha com a mensagem certa, instala-as, repete, abre a ferramenta pelo atalho e faz uma auditoria completa.

## Limitações

- O nome das ligações e botões que só aparecem ao descer a página mede-se na própria página, até 40 ecrãs e 60 elementos; dentro de molduras (iframe) e de componentes com shadow DOM só contam as regras automáticas.
- Avalia a página depois de carregar, os menus que consegue abrir com um clique (até oito) e os submenus que abrem ao passar o rato (até oito). Não procura menus dentro de componentes com shadow DOM, nem lê folhas de estilo de outro domínio: quando isso conta, o relatório di-lo. Erros de formulário e passos de compra precisam de teste manual.
- Uma mudança na regra de decisão muda o identificador do problema: ao regenerar uma auditoria antiga, as decisões manuais já tomadas ficam «a reconfirmar».
- O QualWeb está mapeado para a WCAG 2.1. Os critérios novos da 2.2 vêm das verificações Playwright e do axe, ou ficam para validação manual.
- O VoiceOver lê com o WebKit no GitHub e com o Chrome para testes na versão instalada. O Safari da pessoa não é usado, por isso confirme nele os casos importantes.
- Alguns sites bloqueiam servidores na cloud. Essas páginas aparecem como «não analisadas», com o motivo, e nunca como resultados.
- Os avisos de cookies fecham-se quando se reconhece o botão. A página avalia-se já com a escolha feita, por isso outras janelas de primeira visita podem não aparecer. O teclado e o foco no próprio aviso não se testam. Com `--manter-cookies`, a página avalia-se como aparece a um visitante novo.
- `npm audit` assinala o `extract-zip`, sem correção disponível. Vem do Puppeteer, incluído no QualWeb, e só serve para descarregar um Chromium que esta ferramenta não descarrega.
- O atalho foi testado em macOS 13 (aplicação criada com `osacompile`). Em Linux, os testes automáticos abrem-no em contentores Ubuntu e Debian, sem GNOME nem KDE: o duplo clique e o «Permitir executar» devem ser confirmados na primeira utilização. Em Windows (atalho `.lnk` com `wscript`) não há testes automáticos: deve ser confirmado na primeira utilização.
- Num ZIP ou pasta com várias subpastas, é analisada a pasta com HTML mais próxima da raiz e o que está dentro dela. Pastas ao lado dessa ficam de fora: use a lista de vistas ou carregue-as à parte.
- Num iframe que não carregue ou não responda, o axe-core não analisa o conteúdo: fica um aviso no relatório.
