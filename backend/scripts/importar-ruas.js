// Carrega ruas e bairros de Uberaba (OpenStreetMap) na tabela ruas,
// usada pelo autocompletar do ponto de partida.
//   node scripts/importar-ruas.js              usa o último retrato salvo em database/dados
//   node scripts/importar-ruas.js --atualizar  baixa de novo pela Overpass API e salva um retrato
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../src/db.js';

const PASTA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'database', 'dados');
const CONSULTA = `[out:json][timeout:120];
area["name"="Uberaba"]["boundary"="administrative"]["admin_level"="8"]->.a;
(way["highway"]["name"]["highway"!~"^(footway|path|cycleway|steps|track|proposed|construction)$"](area.a);
 node["place"~"^(suburb|neighbourhood|quarter)$"]["name"](area.a););
out center tags;`;

async function carregar() {
  if (process.argv.includes('--atualizar')) {
    const servidores = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter',
      'https://overpass.kumi.systems/api/interpreter'];
    for (const [i, url] of [...servidores, ...servidores].entries()) {
      const r = await fetch(url, {
        method: 'POST', headers: { 'User-Agent': 'cityexplorer-tcc/1.0' }, body: new URLSearchParams({ data: CONSULTA }),
      });
      if (r.ok) {
        // guarda só o necessário (nome e ponto central) para o retrato ficar pequeno
        const bruto = await r.json();
        const texto = JSON.stringify({ fonte: 'OpenStreetMap (c) colaboradores, ODbL', gerado: new Date().toISOString().slice(0, 10),
          elements: bruto.elements.filter((e) => e.tags?.name).map((e) => ({ type: e.type, lat: e.lat ?? e.center?.lat, lon: e.lon ?? e.center?.lon, tags: { name: e.tags.name } })) });
        const arq = path.join(PASTA, `ruas_uberaba_${new Date().toISOString().slice(0, 10)}.json`);
        fs.writeFileSync(arq, texto);
        console.log('retrato novo salvo em', arq);
        return JSON.parse(texto);
      }
      console.log(`${url} respondeu ${r.status}; tentando outro servidor...`);
      if (i >= servidores.length - 1) await new Promise((ok) => setTimeout(ok, 15000));
    }
    throw new Error('Overpass indisponível');
  }
  const arq = fs.readdirSync(PASTA).filter((f) => f.startsWith('ruas_uberaba_')).sort().at(-1);
  if (!arq) throw new Error('Nenhum retrato de ruas em database/dados. Rode com --atualizar.');
  console.log('usando o retrato', arq);
  return JSON.parse(fs.readFileSync(path.join(PASTA, arq), 'utf8'));
}

const dados = await carregar();
// uma rua vem em vários trechos (ways): junta pelo nome e usa o ponto médio dos trechos
const grupos = new Map();
for (const el of dados.elements) {
  const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
  const nome = el.tags?.name?.trim();
  if (lat == null || !nome) continue;
  const tipo = el.type === 'node' ? 'bairro' : 'rua';
  const k = `${tipo}|${nome}`;
  const g = grupos.get(k) ?? { nome, tipo, lat: 0, lon: 0, n: 0 };
  g.lat += lat; g.lon += lon; g.n++;
  grupos.set(k, g);
}
const lista = [...grupos.values()].map((g) => ({ nome: g.nome, tipo: g.tipo, lat: g.lat / g.n, lon: g.lon / g.n }));

const cx = await pool.connect();
try {
  await cx.query('BEGIN');
  await cx.query('DELETE FROM ruas');
  await cx.query(
    `INSERT INTO ruas (nome, tipo, localizacao)
     SELECT x.nome, x.tipo, ST_SetSRID(ST_MakePoint(x.lon, x.lat), 4326)::geography
     FROM jsonb_to_recordset($1::jsonb) AS x(nome text, tipo text, lat float8, lon float8)`, [JSON.stringify(lista)]);
  await cx.query('COMMIT');
} catch (e) { await cx.query('ROLLBACK'); throw e; } finally { cx.release(); }
console.log(`ruas: ${lista.filter((x) => x.tipo === 'rua').length}, bairros: ${lista.filter((x) => x.tipo === 'bairro').length}`);
await pool.end();
