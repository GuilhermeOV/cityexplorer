// Conexão com o PostgreSQL.
// O "Pool" mantém algumas conexões abertas e as reaproveita entre as
// requisições, em vez de abrir uma conexão nova a cada chamada (lento).
import pg from 'pg';
import 'dotenv/config';

if (!process.env.DATABASE_URL) {
  console.error('ERRO: defina DATABASE_URL no arquivo backend/.env (veja .env.example).');
  process.exit(1);
}

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

// Atalho: executa uma consulta PARAMETRIZADA. Os valores vão em "params"
// e o PostgreSQL os trata sempre como dados, nunca como comando SQL.
// É isso que impede SQL injection.
export const query = (texto, params) => pool.query(texto, params);
