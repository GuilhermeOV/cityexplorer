// "Este lugar é meu": responsável pede a posse de um lugar já cadastrado,
// o administrador aprova e o lugar passa a ser editável por ele.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { pool, query } from '../src/db.js';

let servidor, base, lugarId;
const EMAIL = `dono.${Date.now()}@teste.local`;
before(async () => {
  servidor = app.listen(0); base = `http://localhost:${servidor.address().port}/api`;
  const { rows: [cat] } = await query("SELECT id FROM categorias WHERE nome = 'Bar' AND tipo = 'estabelecimento'");
  const { rows } = await query(
    `INSERT INTO estabelecimentos (nome, categoria_id, localizacao, fonte)
     VALUES ('Bar Sem Dono de Teste', $1, ST_SetSRID(ST_MakePoint(-47.9321, -19.7481), 4326)::geography, 'openstreetmap')
     RETURNING id::int`, [cat.id]);
  lugarId = rows[0].id;
});
after(async () => {
  await query('DELETE FROM estabelecimentos WHERE id = $1', [lugarId]);
  await query('DELETE FROM usuarios WHERE email = $1', [EMAIL]);
  servidor.close();
  await pool.end();
});

const chamar = async (metodo, caminho, dados, token) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(base + caminho, { method: metodo, headers, body: dados ? JSON.stringify(dados) : undefined });
  return { status: r.status, corpo: r.status === 204 ? null : await r.json() };
};

test('34. "este lugar é meu": pedido, aprovação do admin e edição de horários pelo novo responsável', async () => {
  const dono = (await chamar('POST', '/auth/cadastro', { nome: 'Dono do Bar', email: EMAIL, senha: 'senhaforte1', papel: 'responsavel' })).corpo.token;
  const admin = (await chamar('POST', '/auth/login', { email: 'admin@teste.local', senha: 'teste123' })).corpo.token;

  // antes: o lugar não tem responsável e o dono não consegue editar
  assert.equal((await chamar('GET', `/estabelecimentos/${lugarId}`)).corpo.tem_responsavel, false);
  assert.equal((await chamar('PUT', `/estabelecimentos/${lugarId}/horarios`, { horarios: [] }, dono)).status, 403);

  // pedido sem login / sem mensagem / ok / repetido
  assert.equal((await chamar('POST', `/estabelecimentos/${lugarId}/reivindicar`, { mensagem: 'sou o dono' })).status, 401);
  assert.equal((await chamar('POST', `/estabelecimentos/${lugarId}/reivindicar`, { mensagem: '' }, dono)).status, 400);
  const p = await chamar('POST', `/estabelecimentos/${lugarId}/reivindicar`, { mensagem: 'Sou o dono, Instagram @bardeteste' }, dono);
  assert.equal(p.status, 201);
  assert.equal((await chamar('POST', `/estabelecimentos/${lugarId}/reivindicar`, { mensagem: 'de novo' }, dono)).status, 409);

  // o responsável vê o próprio pedido (sem e-mail); só o admin decide
  const meus = (await chamar('GET', '/reivindicacoes', null, dono)).corpo.reivindicacoes;
  assert.equal(meus.find((x) => x.id === p.corpo.id).status, 'pendente');
  assert.equal(meus[0].email, undefined);
  assert.equal((await chamar('PUT', `/reivindicacoes/${p.corpo.id}`, { status: 'aprovada' }, dono)).status, 403);
  assert.ok((await chamar('GET', '/reivindicacoes', null, admin)).corpo.reivindicacoes.some((x) => x.id === p.corpo.id && x.email === EMAIL));

  // admin aprova: o lugar passa a ser do dono, que agora edita os horários
  assert.equal((await chamar('PUT', `/reivindicacoes/${p.corpo.id}`, { status: 'aprovada' }, admin)).status, 200);
  assert.equal((await chamar('PUT', `/reivindicacoes/${p.corpo.id}`, { status: 'recusada' }, admin)).status, 404);   // já decidido
  assert.equal((await chamar('GET', `/estabelecimentos/${lugarId}`)).corpo.tem_responsavel, true);
  const h = await chamar('PUT', `/estabelecimentos/${lugarId}/horarios`, { horarios: [{ dia_semana: 5, abre: '18:00', fecha: '02:00' }] }, dono);
  assert.equal(h.status, 200);
  assert.ok((await chamar('GET', '/estabelecimentos/meus', null, dono)).corpo.estabelecimentos.some((l) => l.id === lugarId));
  assert.equal((await chamar('POST', `/estabelecimentos/${lugarId}/reivindicar`, { mensagem: 'outro pedido' }, dono)).status, 409);
});

test('35. autocompletar do ponto de partida: acha por pedaço do nome, sem acento, ignora número e tolera erro de grafia', async () => {
  await query(`INSERT INTO ruas (nome, tipo, localizacao) VALUES ('Avenida Leopoldino de Oliveira', 'rua', ST_SetSRID(ST_MakePoint(-47.93, -19.75), 4326)::geography),
                      ('Rua Mário Vinícios de Almeida', 'rua', ST_SetSRID(ST_MakePoint(-47.888, -19.742), 4326)::geography)
               ON CONFLICT DO NOTHING`);
  try {
    const r = await chamar('GET', `/geocodificar/sugestoes?q=${encodeURIComponent('av leopóldino, 1200')}`);
    assert.equal(r.status, 200);
    assert.equal(r.corpo.sugestoes[0].nome, 'Avenida Leopoldino de Oliveira');
    assert.equal(r.corpo.sugestoes[0].tipo, 'rua');
    assert.ok(Math.abs(r.corpo.sugestoes[0].lat + 19.75) < 0.001);
    const lugar = (await chamar('GET', '/geocodificar/sugestoes?q=bar%20sem%20dono')).corpo.sugestoes;
    assert.ok(lugar.some((s) => s.tipo === 'lugar' && s.estabelecimento_id === lugarId));
    assert.deepEqual((await chamar('GET', '/geocodificar/sugestoes?q=ab')).corpo.sugestoes, []);   // curto demais
    // tolera erro de grafia: no OpenStreetMap a rua está como "Vinícios"
    const errada = (await chamar('GET', `/geocodificar/sugestoes?q=${encodeURIComponent('Mario Vinicius de Almeida, 713')}`)).corpo.sugestoes;
    assert.equal(errada[0].nome, 'Rua Mário Vinícios de Almeida');
  } finally { await query("DELETE FROM ruas WHERE nome IN ('Avenida Leopoldino de Oliveira', 'Rua Mário Vinícios de Almeida')"); }
});
