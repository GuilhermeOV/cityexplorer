// Testes de integração da API (Etapa 2).
// Sobem a API numa porta livre e fazem requisições HTTP reais contra o
// banco com os dados de teste (03_seed.sql).
// Rodar com:  npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { pool, query } from '../src/db.js';
import { gerarToken } from '../src/auth.js';

let servidor, base, eventoTesteId;
const PONTO = 'lat=-19.7480&lon=-47.9320';
const SABADO_21H = encodeURIComponent('2026-10-10T21:00:00-03:00');
const SABADO_15H = encodeURIComponent('2026-10-10T15:00:00-03:00');

// Os eventos do seed têm datas relativas ao dia em que o seed rodou e
// "vencem" com o tempo. Por isso os testes criam o próprio evento, sempre
// para amanhã, no Bar do Coreto, e o apagam no final.
before(async () => {
  servidor = app.listen(0);
  base = `http://localhost:${servidor.address().port}/api`;
  const { rows } = await query(
    `INSERT INTO eventos (nome, categoria_id, estabelecimento_id, localizacao, inicio, fim)
     SELECT 'Evento de Teste Automático', c.id, e.id, e.localizacao,
            now() + interval '1 day', now() + interval '1 day 3 hours'
     FROM categorias c, estabelecimentos e
     WHERE c.nome = 'Show' AND e.nome = 'Bar do Coreto'
     RETURNING id`);
  eventoTesteId = rows[0].id;
});
after(async () => {
  await query('DELETE FROM eventos WHERE id = $1', [eventoTesteId]);
  servidor.close();
  await pool.end();
});

const get = async (caminho) => { const r = await fetch(base + caminho); return { status: r.status, corpo: await r.json() }; };
// Desde a Etapa 7, cadastrar exige login de responsável: os testes usam o token do "Dono Teste".
let tokenDono;
const enviar = async (metodo, caminho, dados) => {
  tokenDono ??= gerarToken((await query("SELECT id, nome, papel FROM usuarios WHERE email = 'dono@teste.local'")).rows[0]);
  const r = await fetch(base + caminho, { method: metodo, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenDono}` }, body: JSON.stringify(dados) });
  return { status: r.status, corpo: r.status === 204 ? null : await r.json() };
};

test('1. /saude responde e informa as versões do banco', async () => {
  const { status, corpo } = await get('/saude');
  assert.equal(status, 200);
  assert.equal(corpo.status, 'ok');
  assert.ok(corpo.postgis);
});

test('2. /categorias devolve a lista fechada', async () => {
  const { corpo } = await get('/categorias');
  assert.ok(corpo.categorias.some((c) => c.nome === 'Bar'));
  assert.ok(corpo.tipos_ponto_interesse.includes('praca'));
});

test('3. busca simples: raio de 2 km, ordenada por distância e com coordenadas', async () => {
  const { status, corpo } = await get(`/estabelecimentos/busca?${PONTO}&limite=50`);
  assert.equal(status, 200);
  assert.equal(corpo.total, 11);
  assert.ok(!corpo.resultados.some((r) => r.nome === 'Bar Longe Demais'));
  const d = corpo.resultados.map((r) => r.distancia_m);
  assert.deepEqual(d, [...d].sort((a, b) => a - b));
  assert.equal(typeof corpo.resultados[0].lat, 'number');
});

test('4. busca composta "bar pet-friendly perto de praça aberto" às 21h → só o Bar do Coreto', async () => {
  const { corpo } = await get(`/estabelecimentos/busca?${PONTO}&categoria=bar&pet_friendly=true&perto_de=praca&aberto=${SABADO_21H}`);
  assert.deepEqual(corpo.resultados.map((r) => r.nome), ['Bar do Coreto']);
  assert.equal(corpo.resultados[0].ponto_proximo, 'Praça das Mangueiras');
  assert.equal(corpo.filtros_aplicados.categoria, 'Bar');  // "bar" foi normalizado para o nome oficial
});

test('5. mesmo pedido às 15h → só a Choperia Matinal', async () => {
  const { corpo } = await get(`/estabelecimentos/busca?${PONTO}&categoria=Bar&pet_friendly=true&perto_de=praca&aberto=${SABADO_15H}`);
  assert.deepEqual(corpo.resultados.map((r) => r.nome), ['Choperia Matinal']);
});

test('6. filtros inválidos são recusados com 400 (lista fechada)', async () => {
  const casos = [
    '/estabelecimentos/busca?categoria=Bar',                         // sem localização
    `/estabelecimentos/busca?${PONTO}&categoria=Boate`,              // categoria inexistente
    `/estabelecimentos/busca?${PONTO}&raio=999999`,                  // raio fora do limite
    `/estabelecimentos/busca?${PONTO}&pet_friendly=talvez`,          // booleano inválido
    `/estabelecimentos/busca?${PONTO}&perto_de=shopping`,            // tipo de ponto inexistente
    `/estabelecimentos/busca?${PONTO}&drop_table=1`,                 // filtro desconhecido
    `/estabelecimentos/busca?lat=-19.7&lon=-47.9';DROP TABLE usuarios;--`, // tentativa de injeção
  ];
  for (const c of casos) {
    const { status, corpo } = await get(c);
    assert.equal(status, 400, c);
    assert.ok(corpo.detalhes.length > 0);
  }
  const { rows } = await query('SELECT count(*)::int AS n FROM usuarios');
  assert.ok(rows[0].n >= 4, 'a tabela usuarios continua intacta');
});

test('7. detalhes de um estabelecimento: horários, nota e eventos', async () => {
  const { corpo: busca } = await get(`/estabelecimentos/busca?${PONTO}&categoria=Bar&pet_friendly=true&perto_de=praca&aberto=${SABADO_21H}`);
  const { status, corpo } = await get(`/estabelecimentos/${busca.resultados[0].id}`);
  assert.equal(status, 200);
  assert.equal(corpo.horarios.length, 7);
  assert.equal(corpo.nota_media, 5);
  assert.ok(corpo.eventos.some((e) => e.nome === 'Evento de Teste Automático'));
  assert.equal((await get('/estabelecimentos/999999')).status, 404);
});

test('8. eventos e pontos de interesse próximos', async () => {
  const ev = await get(`/eventos?${PONTO}&dias=7`);
  assert.ok(ev.corpo.resultados.some((e) => e.nome === 'Evento de Teste Automático'));
  assert.ok(ev.corpo.resultados.every((e) => new Date(e.fim) >= new Date()), 'só eventos que ainda não acabaram');
  const pi = await get(`/pontos-interesse?${PONTO}`);
  assert.equal(pi.corpo.total, 4);
});

test('9. CRUD: cadastrar, encontrar na busca, alterar e excluir', async () => {
  const { rows } = await query("SELECT id FROM categorias WHERE nome = 'Cafeteria'");
  const novo = await enviar('POST', '/estabelecimentos', {
    nome: 'Café Teste Automático', categoria_id: rows[0].id, lat: -19.7481, lon: -47.9321, wifi: true });
  assert.equal(novo.status, 201);
  const id = novo.corpo.id;
  try {
    let busca = await get(`/estabelecimentos/busca?${PONTO}&categoria=Cafeteria&raio=100`);
    assert.ok(busca.corpo.resultados.some((r) => r.id === id), 'aparece na busca por proximidade');

    assert.equal((await enviar('PUT', `/estabelecimentos/${id}`, { nome: 'Café Teste Alterado' })).status, 200);
    assert.equal((await get(`/estabelecimentos/${id}`)).corpo.nome, 'Café Teste Alterado');

    assert.equal((await enviar('POST', '/estabelecimentos', { nome: 'X' })).status, 400);

    assert.equal((await enviar('DELETE', `/estabelecimentos/${id}`)).status, 204);
    busca = await get(`/estabelecimentos/busca?${PONTO}&categoria=Cafeteria&raio=100`);
    assert.ok(!busca.corpo.resultados.some((r) => r.id === id), 'some da busca após excluir');
  } finally {
    await query('DELETE FROM estabelecimentos WHERE id = $1', [id]);   // limpa o banco de teste
  }
});
