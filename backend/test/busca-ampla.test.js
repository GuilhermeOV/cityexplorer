// Testes da busca ampla e do aprendizado pelas buscas (pós-entrega).
// Usam o banco de testes (só dados fictícios) e o interpretador por regras.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.IA_MODO = 'regras';
const { app } = await import('../src/app.js');
const { pool, query } = await import('../src/db.js');
const { gerarToken } = await import('../src/auth.js');
const { interpretarPorRegras } = await import('../src/ia/regras.js');

let servidor, base, usuarioId;
const CENTRO = 'lat=-19.748&lon=-47.932';
before(async () => {
  servidor = app.listen(0); base = `http://localhost:${servidor.address().port}/api`;
  const { rows } = await query(
    "INSERT INTO usuarios (nome, email, senha_hash) VALUES ('Aprendiz', $1, 'x') RETURNING id::int", [`aprendiz.${Date.now()}@teste.local`]);
  usuarioId = rows[0].id;
  await query("UPDATE estabelecimentos SET tags = ARRAY['chopp', 'chopp de vinho'] WHERE nome = 'Boteco Vira-Lata'");
});
after(async () => {
  await query("UPDATE estabelecimentos SET tags = '{}' WHERE nome = 'Boteco Vira-Lata'");
  await query('DELETE FROM usuarios WHERE id = $1', [usuarioId]);
  servidor.close(); await pool.end();
});
const get = async (c, token) => {
  const r = await fetch(base + c, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: r.status, corpo: await r.json() };
};

test('29. regras: "barzinhos abertos hoje que tenham chopp de vinho"', () => {
  const f = interpretarPorRegras('quero encontrar barzinhos perto de mim abertos hoje que tenham chopp de vinho',
    ['Bar', 'Cafeteria', 'Lanchonete', 'Pizzaria', 'Restaurante', 'Sorveteria']);
  assert.deepEqual(f, { categoria: 'Bar', termos: ['chopp de vinho'], aberto_hoje: true });
});

test('30. busca por termo livre encontra pelas especialidades (tags) e pelo nome', async () => {
  const chopp = await get(`/estabelecimentos/busca?${CENTRO}&raio=5000&termos=chopp de vinho`);
  assert.equal(chopp.status, 200);
  assert.deepEqual(chopp.corpo.resultados.map((r) => r.nome), ['Boteco Vira-Lata']);
  assert.equal(chopp.corpo.resultados[0].termos_atendidos, 1);
  const pizza = await get(`/estabelecimentos/busca?${CENTRO}&raio=5000&termos=pizza`);
  assert.ok(pizza.corpo.resultados.some((r) => r.nome === 'Pizzaria Forno a Lenha'));
  assert.equal((await get(`/estabelecimentos/busca?${CENTRO}&termos=${'x'.repeat(61)}`)).status, 400);
});

test('31. "aberto hoje" inclui quem ainda vai abrir e exclui quem já fechou', async () => {
  const sabado16h = encodeURIComponent('2026-12-05T16:00:00-03:00');
  const { corpo } = await get(`/estabelecimentos/busca?${CENTRO}&raio=5000&aberto_hoje=${sabado16h}&limite=50`);
  const nomes = corpo.resultados.map((r) => r.nome);
  assert.ok(nomes.includes('Bar do Coreto'));                     // abre às 18h: ainda abre hoje
  assert.ok(!nomes.includes('Restaurante Sabor do Cerrado'));     // 11h-15h: já fechou
});

test('32. aprendizado: o que a pessoa pesquisa entra no perfil e muda o motivo', async () => {
  const token = gerarToken({ id: usuarioId, nome: 'Aprendiz', papel: 'usuario' });
  const antes = await get(`/recomendacoes?${CENTRO}&raio=5000&limite=50`, token);
  assert.equal(antes.corpo.buscas_consideradas, 0);
  for (let i = 0; i < 2; i++) {
    const r = await fetch(`${base}/busca-natural`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ texto: 'um bar com chopp de vinho', lat: -19.748, lon: -47.932, raio: 5000 }) });
    assert.equal(r.status, 200);
  }
  const depois = await get(`/recomendacoes?${CENTRO}&raio=5000&limite=50`, token);
  assert.equal(depois.corpo.buscas_consideradas, 2);
  assert.ok(depois.corpo.interesses.some((x) => x.chave === 'tag:chopp de vinho'));
  const boteco = depois.corpo.resultados.find((x) => x.nome === 'Boteco Vira-Lata');
  assert.match(boteco.motivo, /chopp de vinho, que você andou procurando/);
  assert.equal(depois.corpo.resultados[0].categoria, 'Bar');      // o perfil agora puxa bares para o topo
});

test('33. balada: regras reconhecem e, sem horário informado, a busca mostra quem combina com aviso', async () => {
  assert.deepEqual(interpretarPorRegras('balada', ['Bar', 'Balada', 'Restaurante']), { categoria: 'Balada' });
  const { rows: [cat] } = await query("SELECT id FROM categorias WHERE nome = 'Balada' AND tipo = 'estabelecimento'");
  const { rows: [lugar] } = await query(
    `INSERT INTO estabelecimentos (nome, categoria_id, localizacao, tags, fonte)
     VALUES ('Balada de Teste', $1, ST_SetSRID(ST_MakePoint(-47.9321, -19.7481), 4326)::geography, ARRAY['musica eletronica'], 'web')
     RETURNING id::int`, [cat.id]);
  try {
    const r = await fetch(`${base}/busca-natural`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texto: 'uma balada aberta hoje', lat: -19.748, lon: -47.932, raio: 2000 }) });
    const corpo = await r.json();
    assert.equal(corpo.interpretacao.filtros.aberto_hoje, true);
    assert.equal(corpo.relaxado, 'horario');                          // tirou o horário por falta de dados
    assert.deepEqual(corpo.resultados.map((x) => x.nome), ['Balada de Teste']);
    assert.match(corpo.resposta, /não informa o horário/);
  } finally {
    await query('DELETE FROM estabelecimentos WHERE id = $1', [lugar.id]);
  }
});

test('36. aprendizado: termo igual à categoria ("balada" + categoria Balada) vira um interesse só', async () => {
  const { rows: [u] } = await query(
    "INSERT INTO usuarios (nome, email, senha_hash) VALUES ('Baladeiro', $1, 'x') RETURNING id::int", [`baladeiro.${Date.now()}@teste.local`]);
  try {
    await query(`INSERT INTO buscas (usuario_id, texto, filtros, n_resultados)
                 VALUES ($1, 'balada', '{"categoria": "Balada", "termos": ["balada", "funk"]}', 1),
                        ($1, 'balada', '{"categoria": "Bar", "termos": ["balada"]}', 1)`, [u.id]);   // busca antiga, de antes da categoria
    const token = gerarToken({ id: u.id, nome: 'Baladeiro', papel: 'usuario' });
    const chaves = (await get(`/recomendacoes?${CENTRO}&raio=5000`, token)).corpo.interesses.map((x) => x.chave);
    const { rows: [cat] } = await query("SELECT id FROM categorias WHERE nome = 'Balada' AND tipo = 'estabelecimento'");
    assert.ok(chaves.includes(`cat:${cat.id}`));
    assert.ok(chaves.includes('tag:funk'));
    assert.ok(!chaves.includes('tag:balada'));
    const pesos = Object.fromEntries((await get(`/recomendacoes?${CENTRO}&raio=5000`, token)).corpo.interesses.map((x) => [x.chave, x.peso]));
    assert.ok(pesos[`cat:${cat.id}`] > pesos['tag:funk']);           // a busca antiga somou na categoria Balada
  } finally { await query('DELETE FROM usuarios WHERE id = $1', [u.id]); }
});
