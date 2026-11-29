// Testes da recomendação híbrida (Etapa 5).
// Cada teste cria os próprios usuários e os apaga no final, para não
// mexer nos dados de teste (03_seed.sql) nem depender da data.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { pool, query } from '../src/db.js';
import { pesos } from '../src/recomendacao.js';

let servidor, base;
const criados = [];
const LOCAL = 'lat=-19.748&lon=-47.932&raio=5000';

before(() => { servidor = app.listen(0); base = `http://localhost:${servidor.address().port}/api`; });
after(async () => {
  if (criados.length) await query('DELETE FROM usuarios WHERE id = ANY($1)', [criados]);
  servidor.close();
  await pool.end();
});

const get = async (c) => { const r = await fetch(base + c); return { status: r.status, corpo: await r.json() }; };
const enviar = async (metodo, c, dados) => {
  const r = await fetch(base + c, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) });
  return { status: r.status, corpo: await r.json() };
};
async function novoUsuario(nome) {
  const { rows } = await query(
    `INSERT INTO usuarios (nome, email, senha_hash) VALUES ($1, $2, 'teste') RETURNING id::int`,
    [nome, `${nome.toLowerCase().replace(/\s/g, '')}.${Date.now()}@teste.local`]);
  criados.push(rows[0].id);
  return rows[0].id;
}
const idDe = async (nome) => (await query('SELECT id::int FROM estabelecimentos WHERE nome = $1', [nome])).rows[0].id;
const idCategoria = async (nome) => (await query("SELECT id FROM categorias WHERE nome = $1 AND tipo = 'estabelecimento'", [nome])).rows[0].id;

test('15. pesos do híbrido: colaborativo começa em 0 e cresce com o histórico', () => {
  assert.equal(pesos(0).K, 0);
  assert.ok(pesos(5).K > 0 && pesos(5).K < pesos(10).K);
  assert.deepEqual(pesos(10), pesos(50));                    // teto a partir de 10 interações
  for (const n of [0, 5, 10]) {
    const w = pesos(n);
    assert.ok(Math.abs(w.C + w.K + w.Q + w.D - 1) < 1e-9);   // os pesos sempre somam 1
  }
});

test('16. usuários diferentes recebem recomendações diferentes (seed)', async () => {
  const ana = await get(`/recomendacoes?usuario_id=1&${LOCAL}&limite=3`);     // gosta de bar
  const bruno = await get(`/recomendacoes?usuario_id=2&${LOCAL}&limite=3`);   // gosta de cafeteria
  assert.equal(ana.status, 200);
  assert.equal(ana.corpo.resultados[0].categoria, 'Bar');
  assert.equal(bruno.corpo.resultados[0].categoria, 'Cafeteria');
  assert.match(ana.corpo.resultados[0].motivo, /gosto por bar/);
});

test('17. cold start: usuário novo só com preferências do cadastro', async () => {
  const id = await novoUsuario('Novo Sorvete');
  const r = await enviar('PUT', `/usuarios/${id}/preferencias`, { preferencias: [{ categoria_id: await idCategoria('Sorveteria'), peso: 5 }] });
  assert.equal(r.status, 200);
  const { corpo } = await get(`/recomendacoes?usuario_id=${id}&${LOCAL}`);
  assert.equal(corpo.historico, 0);
  assert.equal(corpo.pesos.K, 0);                            // sem histórico, sem colaborativo
  assert.equal(corpo.resultados[0].nome, 'Sorveteria Gelato');
});

test('18. colaborativo: quem curtiu o mesmo bar que a Ana recebe o outro bar dela', async () => {
  const id = await novoUsuario('Parecido Ana');
  const r = await enviar('POST', '/interacoes', { usuario_id: id, estabelecimento_id: await idDe('Bar do Coreto'), tipo: 'curtiu' });
  assert.equal(r.status, 201);
  const { corpo } = await get(`/recomendacoes?usuario_id=${id}&${LOCAL}&limite=50`);
  const esquina = corpo.resultados.find((x) => x.nome === 'Bar da Esquina');
  assert.ok(esquina.componentes.colaborativo > 0);           // a Ana também curtiu
  const cantina = corpo.resultados.find((x) => x.nome === 'Cantina da Nonna');
  assert.equal(cantina.componentes.colaborativo, 0);         // ninguém parecido curtiu
  assert.ok(corpo.resultados.findIndex((x) => x.nome === 'Bar da Esquina') <
            corpo.resultados.findIndex((x) => x.nome === 'Cantina da Nonna'));
});

test('19. validações: usuário inexistente, parâmetros e interação inválida', async () => {
  assert.equal((await get(`/recomendacoes?usuario_id=999999&${LOCAL}`)).status, 404);
  assert.equal((await get('/recomendacoes?usuario_id=1')).status, 400);
  assert.equal((await enviar('POST', '/interacoes', { usuario_id: 1, estabelecimento_id: 1, tipo: 'hackeou' })).status, 400);
  assert.equal((await enviar('PUT', '/usuarios/1/preferencias', { preferencias: [{ categoria_id: 1, peso: 9 }] })).status, 400);
});
