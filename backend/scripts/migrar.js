// Aplica scripts SQL ao banco principal, na ordem dada.
//   node scripts/migrar.js 07_busca_ampla.sql 02_funcoes.sql
// (Útil no Windows, onde o psql nem sempre está no PATH.)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../src/db.js';

const SQL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'database');
const arquivos = process.argv.slice(2);
if (!arquivos.length) { console.error('Informe os arquivos de database/ a aplicar.'); process.exit(1); }
for (const a of arquivos) {
  await pool.query(fs.readFileSync(path.join(SQL, path.basename(a)), 'utf8'));
  console.log('ok', a);
}
await pool.end();
