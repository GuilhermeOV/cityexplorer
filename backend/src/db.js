// Conexão com o PostgreSQL.
// O "Pool" mantém algumas conexões abertas e as reaproveita entre as
// requisições, em vez de abrir uma conexão nova a cada chamada (lento).
import pg from 'pg';
import 'dotenv/config';

if (!process.env.DATABASE_URL) {
  console.error('ERRO: defina DATABASE_URL no arquivo backend/.env (veja .env.example).');
  process.exit(1);
}

// Banco dos testes automáticos: "npm test" usa um banco SEPARADO só com os
// dados fictícios de gabarito (cityexplorer_teste), para que os lugares
// reais importados do OpenStreetMap não mudem as respostas esperadas.
// O executor de testes do Node define NODE_TEST_CONTEXT nos processos de teste.
export function urlDoBancoDeTeste() {
  if (process.env.DATABASE_URL_TESTE) return process.env.DATABASE_URL_TESTE;
  const u = new URL(process.env.DATABASE_URL);
  u.pathname = `${u.pathname.replace(/^\//, '')}_teste`;
  return u.toString();
}
export const emTeste = !!process.env.NODE_TEST_CONTEXT || process.env.NODE_ENV === 'test';

export const pool = new pg.Pool({ connectionString: emTeste ? urlDoBancoDeTeste() : process.env.DATABASE_URL });

// Atalho: executa uma consulta PARAMETRIZADA. Os valores vão em "params"
// e o PostgreSQL os trata sempre como dados, nunca como comando SQL.
// É isso que impede SQL injection.
export const query = (texto, params) => pool.query(texto, params);
