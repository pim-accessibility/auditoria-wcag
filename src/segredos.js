'use strict';
// Nomes de parâmetros e de campos que costumam guardar chaves. Usado por login.js (resultados) e para limpar o registo e as mensagens de falha
const NOME_SECRETO = '(?:[\\w.\\[\\]-]*(?:token|csrf|xsrf|nonce|sesskey|session_?id|sessid|api_?key|secret|passw(?:or)?d)|(?:[\\w.-]*[_.-])?(?:session|sid|auth|ticket|signature|otp))\\]?';
const EM_ENDERECO = new RegExp(`([?&;#](?:amp;)?${NOME_SECRETO}=)([^&;?#"'\\s<>]+)`, 'gi');
// Endereços num texto: os valores com nome de chave e o «utilizador:senha@» passam a «…». O resto do endereço fica
const limparEnderecos = (texto) => String(texto).replace(EM_ENDERECO, '$1…').replace(/\b(https?:\/\/)[^\s/?#@]+@/gi, '$1…@');
module.exports = { NOME_SECRETO, EM_ENDERECO, limparEnderecos };
