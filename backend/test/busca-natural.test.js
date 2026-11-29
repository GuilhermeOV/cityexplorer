// Testes da busca em linguagem natural (Etapa 4).
// Rodam com IA_MODO=regras: não usam internet nem gastam créditos da API.
// A qualidade do LLM é medida à parte, pelo script "npm run avaliar".
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.IA_MODO = 'regras';
const { app } = await import('../src/app.js');
const { pool } = await import('../src/db.js');
const { interpretarPorRegras } = await import('../src/ia/regras.js');

const CATS = ['Bar', 'Cafeteria', 'Lanchonete', 'Pizzaria', 'Restaurante', 'Sorveteria'];
const DOMINGO_15H = new Date('2026-11-29T15:00:00-03:00');
let servidor, base;

before(() => { servidor = app.listen(0); base = `http://localhost:${servidor.address().port}/api`; });
after(async () => { servidor.close(); await pool.end(); });

const buscar = async (dados) => {
  const r = await fetch(`${base}/busca-natural`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados),
  });
  return { status: r.status, corpo: await r.json() };
};

test('10. regras: pedido composto vira os quatro filtros certos', () => {
  const f = interpretarPorRegras('bar pet friendly perto de praça aberto agora', CATS, DOMINGO_15H);
  assert.deepEqual(f, { categoria: 'Bar', pet_friendly: true, perto_de: 'praca', aberto: 'agora' });
});

test('11. regras: data relativa e sinônimos ("amanhã de manhã", "trabalhar")', () => {
  const f = interpretarPorRegras('um café com internet pra trabalhar amanhã de manhã', CATS, DOMINGO_15H);
  assert.deepEqual(f, { categoria: 'Cafeteria', wifi: true, aberto: '2026-11-30T09:00:00-03:00' });
});

test('12. regras: distância, preço e palavras que parecem categoria ("barato" não é bar)', () => {
  assert.deepEqual(interpretarPorRegras('pizzaria barata até 1,5 km', CATS, DOMINGO_15H),
    { categoria: 'Pizzaria', raio: 1500, preco_max: 2 });
  assert.equal(interpretarPorRegras('algo barato', CATS, DOMINGO_15H).categoria, undefined);
});

test('13. rota: texto livre retorna só o Bar do Coreto (sábado 21h)', async () => {
  const { status, corpo } = await buscar({
    texto: 'quero um bar que aceite meu cachorro, perto de uma praça, no sábado às 21h',
    lat: -19.748, lon: -47.932,
  });
  assert.equal(status, 200);
  assert.equal(corpo.interpretacao.origem, 'regras');
  assert.deepEqual(corpo.resultados.map((r) => r.nome), ['Bar do Coreto']);
  assert.match(corpo.resposta, /Bar do Coreto/);
});

test('14. rota: pedidos inválidos são recusados com HTTP 400', async () => {
  assert.equal((await buscar({ texto: '', lat: -19.748, lon: -47.932 })).status, 400);
  assert.equal((await buscar({ texto: 'x'.repeat(301), lat: -19.748, lon: -47.932 })).status, 400);
  const semLocal = await buscar({ texto: 'bar aberto agora' });
  assert.equal(semLocal.status, 400);
  assert.ok(semLocal.corpo.detalhes.some((d) => d.includes('lat')));
});
