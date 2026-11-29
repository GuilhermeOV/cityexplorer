// Testes do gerador de roteiros (Etapa 6).
// Rodam com IA_MODO=regras: o texto sai do modelo-padrão, sem gastar créditos.
// O que importa aqui é o PLANO: horários, funcionamento e tempo disponível.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.IA_MODO = 'regras';
const { app } = await import('../src/app.js');
const { pool, query } = await import('../src/db.js');
const { minutosAPe } = await import('../src/roteiro.js');
const { gerarToken } = await import('../src/auth.js');

let servidor, base;
before(() => { servidor = app.listen(0); base = `http://localhost:${servidor.address().port}/api`; });
after(async () => { servidor.close(); await pool.end(); });

// O usuário vem do token (Etapa 7); usuario_id nos dados só escolhe de quem é o token.
const gerar = async ({ usuario_id, ...dados }) => {
  const headers = { 'Content-Type': 'application/json' };
  if (usuario_id) headers.Authorization = `Bearer ${gerarToken({ id: usuario_id, nome: 't', papel: 'usuario' })}`;
  const r = await fetch(`${base}/roteiros`, { method: 'POST', headers, body: JSON.stringify(dados) });
  return { status: r.status, corpo: await r.json() };
};
const CENTRO = { lat: -19.748, lon: -47.932 };
const SABADO_19H = '2026-12-05T19:00:00-03:00';

test('20. caminhada: 750 m em linha reta ≈ 13 min a pé (ruas + 4,5 km/h)', () => {
  assert.equal(minutosAPe(750), 13);
  assert.equal(minutosAPe(0), 1);
});

test('21. roteiro respeita o tempo disponível e a sequência de horários', async () => {
  const { status, corpo } = await gerar({ usuario_id: 1, ...CENTRO, inicio: SABADO_19H, duracao_min: 180 });
  assert.equal(status, 200);
  assert.ok(corpo.paradas.length >= 2);
  const fim = new Date(corpo.fim);
  let anterior = new Date(SABADO_19H);
  for (const p of corpo.paradas) {
    assert.ok(new Date(p.chegada) >= anterior);            // nada começa antes da parada anterior terminar
    assert.ok(new Date(p.saida) <= fim);                   // tudo cabe no tempo disponível
    anterior = new Date(p.saida);
  }
  assert.equal(new Set(corpo.paradas.map((p) => p.id)).size, corpo.paradas.length);   // sem repetir lugar
  assert.equal(corpo.texto.paradas.length, corpo.paradas.length);
});

test('22. toda parada está aberta na chegada e na saída (conferido pelo banco)', async () => {
  for (const [usuario_id, inicio] of [[1, SABADO_19H], [2, '2026-12-01T14:00:00-03:00'], [3, '2026-12-06T11:00:00-03:00']]) {
    const { corpo } = await gerar({ usuario_id, ...CENTRO, inicio, duracao_min: 240 });
    for (const p of corpo.paradas) {
      const { rows } = await query(
        `SELECT esta_aberto($1, $2) AS a, esta_aberto($1, $3::timestamptz - interval '1 minute') AS b`, [p.id, p.chegada, p.saida]);
      assert.ok(rows[0].a && rows[0].b, `${p.nome} fechado entre ${p.chegada} e ${p.saida}`);
    }
  }
});

test('23. variedade: no máximo uma refeição (restaurante, pizzaria ou lanchonete)', async () => {
  const { corpo } = await gerar({ usuario_id: 3, ...CENTRO, inicio: '2026-12-06T11:00:00-03:00', duracao_min: 300, max_paradas: 5 });
  const refeicoes = corpo.paradas.filter((p) => ['Restaurante', 'Pizzaria', 'Lanchonete'].includes(p.categoria));
  assert.ok(refeicoes.length <= 1, `refeições: ${refeicoes.map((p) => p.nome).join(', ')}`);
});

test('24. madrugada de segunda: nada aberto → roteiro vazio com explicação; e validações', async () => {
  const vazio = await gerar({ usuario_id: 1, ...CENTRO, inicio: '2026-12-07T04:00:00-03:00', duracao_min: 60 });
  assert.equal(vazio.status, 200);
  assert.equal(vazio.corpo.paradas.length, 0);
  assert.match(vazio.corpo.texto.introducao, /Não encontrei/);
  assert.equal((await gerar({ usuario_id: 1, ...CENTRO, duracao_min: 10 })).status, 400);
  assert.equal((await gerar({ ...CENTRO, duracao_min: 120 })).status, 401);   // sem login
});
