# Auditoria WCAG · guia rápido

## Instalar (uma única vez)

1. Instale o **Node.js** (versão LTS) a partir de nodejs.org.
2. Descompacte a pasta `auditoria-wcag` num sítio fixo, por exemplo em Documentos.
3. Abra um terminal dentro dessa pasta e escreva `npm run instalar`.

No fim aparece o atalho **Auditoria WCAG** no ambiente de trabalho. Não volta a precisar do terminal.

## Abrir

Faça duplo clique no atalho. A ferramenta abre no browser, em `http://127.0.0.1:4787/`. Se já estava aberta, o atalho só traz a página de volta.

## Fazer uma auditoria

1. Em **O que analisar**, escreva um ou mais URLs (um por linha) ou carregue:
   - um **ficheiro ZIP** com o site ou protótipo;
   - um **ficheiro HTML**;
   - ou uma **pasta**.
2. Para protótipos com várias vistas, âncoras ou sessão iniciada, carregue também a **lista de vistas** (JSON, como `exemplos/vistas.json`).
3. Escolha a língua do relatório: **Espanhol** (por omissão) ou **Português**.
4. Carregue em **Iniciar auditoria** e acompanhe o progresso. Pode fechar o separador: a auditoria continua.

## Ver os resultados

- **Abrir o relatório HTML**, **Descarregar PDF** e **Descarregar Excel** aparecem quando a auditoria termina.
- **Gerar o relatório em português/espanhol** cria a outra língua sem repetir a análise.
- **Auditorias anteriores** lista tudo o que já fez. **Ver resultado** abre qualquer auditoria sem a repetir.

Cada auditoria fica numa pasta própria em `Auditorias-WCAG`, na sua pasta pessoal. Lá estão os ficheiros analisados, os resultados, as capturas de ecrã e os relatórios.

## Fechar

Botão **Fechar a ferramenta**, no topo da página.

## Se algo falhar

- **O atalho não abre nada:** veja o ficheiro `Auditorias-WCAG/interface.log`.
- **Aviso de porta ocupada:** outro programa está a usar a porta 4787. Feche-o e volte a tentar.
- **Uma auditoria termina com erro:** a mensagem aparece no resultado. O registo completo está em `auditoria.log`, na pasta dessa auditoria.

A ferramenta nunca declara um critério como conforme. A validação final é sempre do auditor.
