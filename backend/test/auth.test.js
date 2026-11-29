// Testes de login e do painel administrativo (Etapa 7).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { pool, query } from '../src/db.js';

let servidor, base;
const EMAIL = `novo.${Date.now()}@teste.local`;
before(() => { servidor = app.listen(0); base = `http://localhost:${servidor.address().port}/api`; });
after(async () => {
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
const entrar = async (email) => (await chamar('POST', '/auth/login', { email, senha: 'teste123' })).corpo.token;

test('25. cadastro com preferências, login e senha guardada só como hash', async () => {
  const { rows: [cafe] } = await query("SELECT id FROM categorias WHERE nome = 'Cafeteria' AND tipo = 'estabelecimento'");
  const c = await chamar('POST', '/auth/cadastro', { nome: 'Pessoa Nova', email: EMAIL, senha: 'senhaforte1', preferencias: [cafe.id] });
  assert.equal(c.status, 201);
  assert.ok(c.corpo.token);
  assert.equal(c.corpo.usuario.papel, 'usuario');

  const { rows } = await query('SELECT senha_hash FROM usuarios WHERE email = $1', [EMAIL]);
  assert.notEqual(rows[0].senha_hash, 'senhaforte1');
  assert.match(rows[0].senha_hash, /^\$2[aby]\$10\$/);                       // bcrypt

  const eu = await chamar('GET', '/auth/eu', null, c.corpo.token);
  assert.equal(eu.corpo.usuario.email, EMAIL);
  const prefs = await chamar('GET', '/eu/preferencias', null, c.corpo.token);   // cold start: já tem preferência
  assert.equal(prefs.corpo.preferencias[0].nome, 'Cafeteria');

  assert.equal((await chamar('POST', '/auth/login', { email: EMAIL, senha: 'senhaforte1' })).status, 200);
  assert.equal((await chamar('POST', '/auth/login', { email: EMAIL, senha: 'errada123' })).status, 401);
  assert.equal((await chamar('POST', '/auth/cadastro', { nome: 'Outra', email: EMAIL, senha: 'senhaforte1' })).status, 409);
  assert.equal((await chamar('POST', '/auth/cadastro', { nome: 'Hacker', email: 'h@x.com', senha: 'senhaforte1', papel: 'admin' })).status, 400);
  assert.equal((await chamar('POST', '/auth/cadastro', { nome: 'Curta', email: 'c@x.com', senha: '123' })).status, 400);
});

test('26. token adulterado, sem login e perfil errado são barrados', async () => {
  const token = await entrar('ana@teste.local');
  const [cab, carga, assinatura] = token.split('.');
  const dados = JSON.parse(Buffer.from(carga, 'base64url').toString());
  const falso = `${cab}.${Buffer.from(JSON.stringify({ ...dados, papel: 'admin' })).toString('base64url')}.${assinatura}`;
  assert.equal((await chamar('GET', '/auth/eu', null, falso)).status, 401);                     // assinatura não bate
  assert.equal((await chamar('POST', '/estabelecimentos', { nome: 'X' })).status, 401);            // sem login
  assert.equal((await chamar('POST', '/estabelecimentos', { nome: 'X' }, token)).status, 403);     // usuário comum
  assert.equal((await chamar('GET', '/estabelecimentos/meus', null, token)).status, 403);
});

test('27. responsável só altera o que é dele; administrador altera tudo', async () => {
  const dono = await entrar('dono@teste.local');
  const admin = await entrar('admin@teste.local');
  const { rows: [alheio] } = await query("SELECT id, nome FROM estabelecimentos WHERE nome = 'Bar Longe Demais'");
  assert.equal((await chamar('PUT', `/estabelecimentos/${alheio.id}`, { nome: 'Invadido' }, dono)).status, 403);
  assert.equal((await chamar('PUT', `/estabelecimentos/${alheio.id}`, { nome: alheio.nome }, admin)).status, 200);

  const meus = await chamar('GET', '/estabelecimentos/meus', null, dono);
  assert.deepEqual(meus.corpo.estabelecimentos.map((e) => e.nome), ['Bar do Coreto']);
  const todos = await chamar('GET', '/estabelecimentos/meus', null, admin);
  assert.ok(todos.corpo.estabelecimentos.length >= 12);
});

test('28. painel: cadastrar local, definir horários e criar evento nele', async () => {
  const dono = await entrar('dono@teste.local');
  const { rows: [[cat], [show]] } = await Promise.all([
    query("SELECT id FROM categorias WHERE nome = 'Sorveteria' AND tipo = 'estabelecimento'"),
    query("SELECT id FROM categorias WHERE nome = 'Show' AND tipo = 'evento'"),
  ]).then((r) => ({ rows: r.map((x) => x.rows) }));
  const novo = await chamar('POST', '/estabelecimentos', { nome: 'Sorvete do Painel', categoria_id: cat.id, lat: -19.7482, lon: -47.9322 }, dono);
  assert.equal(novo.status, 201);
  const id = novo.corpo.id;
  try {
    const h = await chamar('PUT', `/estabelecimentos/${id}/horarios`, { horarios: [{ dia_semana: 6, abre: '20:00', fecha: '01:00' }] }, dono);
    assert.equal(h.status, 200);
    const { rows: [ab] } = await query(
      "SELECT esta_aberto($1, '2026-12-05T23:00:00-03:00') AS sab, esta_aberto($1, '2026-12-06T00:30:00-03:00') AS madr, esta_aberto($1, '2026-12-05T15:00:00-03:00') AS tarde", [id]);
    assert.deepEqual(ab, { sab: true, madr: true, tarde: false });
    assert.equal((await chamar('PUT', `/estabelecimentos/${id}/horarios`, { horarios: [{ dia_semana: 9, abre: '25:00', fecha: 'x' }] }, dono)).status, 400);

    const ev = await chamar('POST', '/eventos', {
      nome: 'Show de Teste', categoria_id: show.id, estabelecimento_id: id,
      inicio: '2026-12-05T21:00:00-03:00', fim: '2026-12-05T23:00:00-03:00', preco: 10 }, dono);
    assert.equal(ev.status, 201);
    const lista = await chamar('GET', '/eventos/meus', null, dono);
    const criado = lista.corpo.eventos.find((e) => e.id === ev.corpo.id);
    assert.equal(criado.estabelecimento, 'Sorvete do Painel');
    assert.ok(Math.abs(criado.lat - -19.7482) < 1e-6);                   // herdou a localização do local
    assert.equal((await chamar('POST', '/eventos', { nome: 'Ruim', categoria_id: cat.id, inicio: 'x', fim: 'y' }, dono)).status, 400);
    assert.equal((await chamar('DELETE', `/eventos/${ev.corpo.id}`, null, dono)).status, 204);
  } finally {
    await query('DELETE FROM estabelecimentos WHERE id = $1', [id]);
  }
});
