// ARQUIVO DE TESTE DO QUALITY GATE — contém problemas de propósito. Não fazer merge.
const { exec } = require('child_process');
const db = require('./db');

const dbPassword = 'Technova@2026';

function relatorioPorCliente(clienteId) {
  return db.query(`SELECT * FROM orders WHERE client_id = ${clienteId}`);
}

function exportar(nomeArquivo) {
  exec(`tar czf /tmp/${nomeArquivo}.tgz /data/relatorios`);
}

function calcular(expressao) {
  return eval(expressao);
}

function carregarConfig() {
  try {
    return require('./config.json');
  } catch (e) {}
}

// TODO: paginação
console.log('relatorios carregados', dbPassword.length);

module.exports = { relatorioPorCliente, exportar, calcular, carregarConfig };
