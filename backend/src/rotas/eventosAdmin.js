// Cadastro de eventos pelo painel administrativo (Etapa 7).
// A consulta pública de eventos continua em outras.js (GET /api/eventos).
import { Router } from 'express';
import { query } from '../db.js';
import { soEquipe, podeEditar, responderPermissao } from '../permissoes.js';

export const rotasEventosAdmin = Router();

// Valida o corpo; se o evento for num estabelecimento, usa a localização dele.
async function validarEvento(c, usuario, parcial) {
  const erros = [];
  const tem = (k) => c[k] !== undefined;
  if (!parcial || tem('nome')) if (typeof c.nome !== 'string' || c.nome.trim().length < 2 || c.nome.length > 150) erros.push('nome é obrigatório (até 150 caracteres)');
  if (!parcial || tem('categoria_id')) {
    const ok = Number.isInteger(c.categoria_id) &&
      (await query("SELECT 1 FROM categorias WHERE id = $1 AND tipo = 'evento'", [c.categoria_id])).rowCount;
    if (!ok) erros.push('categoria_id deve ser uma categoria de evento');
  }
  if (!parcial || tem('inicio') || tem('fim')) {
    const ini = new Date(c.inicio), fim = new Date(c.fim);
    if (Number.isNaN(ini.getTime()) || Number.isNaN(fim.getTime())) erros.push('inicio e fim devem ser datas/horas ISO');
    else if (fim <= ini) erros.push('fim deve ser depois do início');
  }
  if (tem('preco') && !(typeof c.preco === 'number' && c.preco >= 0 && c.preco < 100000)) erros.push('preco inválido');
  if (c.estabelecimento_id != null) {
    const perm = Number.isInteger(c.estabelecimento_id) ? await podeEditar(usuario, 'estabelecimentos', c.estabelecimento_id) : 'nao_existe';
    if (perm !== 'ok') erros.push('estabelecimento_id deve ser um local seu');
  } else if (!parcial || tem('lat') || tem('lon')) {
    if (typeof c.lat !== 'number' || Math.abs(c.lat) > 90 || typeof c.lon !== 'number' || Math.abs(c.lon) > 180) {
      erros.push('informe estabelecimento_id ou lat/lon do evento');
    }
  }
  return erros;
}

const LOCAL_SQL = (iEstab, iLon, iLat) =>
  `COALESCE((SELECT localizacao FROM estabelecimentos WHERE id = $${iEstab}),
            ST_SetSRID(ST_MakePoint($${iLon}, $${iLat}), 4326)::geography)`;

// GET /api/eventos/meus
rotasEventosAdmin.get('/meus', soEquipe, async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT ev.id::int, ev.nome, ev.descricao, ev.categoria_id, c.nome AS categoria, ev.estabelecimento_id::int,
              es.nome AS estabelecimento, ev.inicio, ev.fim, ev.preco::float,
              ST_Y(ev.localizacao::geometry) AS lat, ST_X(ev.localizacao::geometry) AS lon
       FROM eventos ev JOIN categorias c ON c.id = ev.categoria_id
       LEFT JOIN estabelecimentos es ON es.id = ev.estabelecimento_id
       WHERE $1 OR ev.responsavel_id = $2
       ORDER BY ev.inicio DESC`, [req.usuario.papel === 'admin', req.usuario.id]);
    res.json({ eventos: rows });
  } catch (e) { next(e); }
});

// POST /api/eventos
rotasEventosAdmin.post('/', soEquipe, async (req, res, next) => {
  try {
    const c = req.body ?? {};
    const erros = await validarEvento(c, req.usuario, false);
    if (erros.length) return res.status(400).json({ erro: 'Dados inválidos', detalhes: erros });
    const { rows } = await query(
      `INSERT INTO eventos (nome, descricao, categoria_id, estabelecimento_id, responsavel_id, inicio, fim, preco, localizacao)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ${LOCAL_SQL(4, 9, 10)}) RETURNING id::int`,
      [c.nome.trim(), c.descricao ?? null, c.categoria_id, c.estabelecimento_id ?? null, req.usuario.id,
       c.inicio, c.fim, c.preco ?? 0, c.lon ?? null, c.lat ?? null]);
    res.status(201).json({ id: rows[0].id });
  } catch (e) { next(e); }
});

// PUT /api/eventos/:id — reenvia o evento completo
rotasEventosAdmin.put('/:id', soEquipe, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ erro: 'id inválido' });
    const perm = await podeEditar(req.usuario, 'eventos', id);
    if (perm !== 'ok') return responderPermissao(res, perm);
    const c = req.body ?? {};
    const erros = await validarEvento(c, req.usuario, false);
    if (erros.length) return res.status(400).json({ erro: 'Dados inválidos', detalhes: erros });
    await query(
      `UPDATE eventos SET nome = $1, descricao = $2, categoria_id = $3, estabelecimento_id = $4,
              inicio = $5, fim = $6, preco = $7, localizacao = ${LOCAL_SQL(4, 8, 9)}
       WHERE id = $10`,
      [c.nome.trim(), c.descricao ?? null, c.categoria_id, c.estabelecimento_id ?? null,
       c.inicio, c.fim, c.preco ?? 0, c.lon ?? null, c.lat ?? null, id]);
    res.json({ id });
  } catch (e) { next(e); }
});

// DELETE /api/eventos/:id
rotasEventosAdmin.delete('/:id', soEquipe, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ erro: 'id inválido' });
    const perm = await podeEditar(req.usuario, 'eventos', id);
    if (perm !== 'ok') return responderPermissao(res, perm);
    await query('DELETE FROM eventos WHERE id = $1', [id]);
    res.status(204).end();
  } catch (e) { next(e); }
});
