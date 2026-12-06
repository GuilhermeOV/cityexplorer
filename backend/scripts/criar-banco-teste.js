// Cria (ou recria) o banco dos testes automáticos: cityexplorer_teste.
// Ele recebe só os scripts com dados FICTÍCIOS de gabarito (01, 02, 03 e 05),
// nunca os lugares reais do OpenStreetMap. Rodar com:  npm run banco:teste
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { urlDoBancoDeTeste } from '../src/db.js';

const SQL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'database');
const destino = new URL(urlDoBancoDeTeste());
const nome = destino.pathname.slice(1);
if (!/^[a-z0-9_]+$/.test(nome)) throw new Error(`nome de banco inesperado: ${nome}`);

const admin = new URL(destino); admin.pathname = '/postgres';
const c1 = new pg.Client({ connectionString: admin.toString() });
await c1.connect();
await c1.query(`DROP DATABASE IF EXISTS ${nome}`);
await c1.query(`CREATE DATABASE ${nome}`);
await c1.end();

const c2 = new pg.Client({ connectionString: destino.toString() });
await c2.connect();
for (const arq of ['01_schema.sql', '02_funcoes.sql', '03_seed.sql', '05_autenticacao.sql', '08_web_e_aprendizado.sql', '09_balada.sql', '10_reivindicacoes.sql', '11_ruas.sql']) {
  await c2.query(fs.readFileSync(path.join(SQL, arq), 'utf8'));
  console.log('ok', arq);
}
const { rows } = await c2.query('SELECT fonte, count(*)::int AS n FROM estabelecimentos GROUP BY fonte');
console.log(`banco ${nome} pronto:`, rows);
await c2.end();
