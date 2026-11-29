// Rotas da recomendação personalizada (Etapa 5), protegidas por login (Etapa 7).
// O usuário vem SEMPRE do token: ninguém consegue pedir as recomendações,
// registrar curtidas ou trocar as preferências de outra pessoa.
import { Router } from 'express';
import { pool, query } from '../db.js';
import { autenticar } from '../auth.js';
import { recomendar, PESO_ACAO } from '../recomendacao.js';

export const rotasRecomendacao = Router();

const inteiro = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

// GET /api/recomendacoes?lat=..&lon=..&raio=5000&limite=10
rotasRecomendacao.get('/recomendacoes', autenticar, async (req, res, next) => {
  try {
    const lat = Number(req.query.lat), lon = Number(req.query.lon);
    const raio = req.query.raio === undefined ? 5000 : Number(req.query.raio);
    const limite = req.query.limite === undefined ? 10 : Number(req.query.limite);
    const erros = [];
    if (Number.isNaN(lat) || Math.abs(lat) > 90 || Number.isNaN(lon) || Math.abs(lon) > 180) erros.push('lat e lon são obrigatórios');
    if (!(raio >= 100 && raio <= 20000)) erros.push('raio deve estar entre 100 e 20000');
    if (!(Number.isInteger(limite) && limite >= 1 && limite <= 50)) erros.push('limite deve ser de 1 a 50');
    if (erros.length) return res.status(400).json({ erro: 'Parâmetros inválidos', detalhes: erros });

    res.json(await recomendar({ usuarioId: req.usuario.id, lat, lon, raio, limite }));
  } catch (e) { next(e); }
});

// POST /api/interacoes  { estabelecimento_id, tipo }  — alimenta a recomendação
rotasRecomendacao.post('/interacoes', autenticar, async (req, res, next) => {
  try {
    const { estabelecimento_id, tipo } = req.body ?? {};
    if (!inteiro(estabelecimento_id) || !Object.hasOwn(PESO_ACAO, tipo)) {
      return res.status(400).json({ erro: `Envie estabelecimento_id e tipo (${Object.keys(PESO_ACAO).join(', ')})` });
    }
    const { rows } = await query(
      'INSERT INTO interacoes (usuario_id, estabelecimento_id, tipo) VALUES ($1, $2, $3) RETURNING id',
      [req.usuario.id, estabelecimento_id, tipo]);
    res.status(201).json({ id: rows[0].id });
  } catch (e) {
    if (e.code === '23503') return res.status(404).json({ erro: 'Estabelecimento não existe' });
    next(e);
  }
});

// GET /api/eu/preferencias — categorias marcadas pelo usuário logado
rotasRecomendacao.get('/eu/preferencias', autenticar, async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT p.categoria_id, c.nome, p.peso FROM preferencias_usuario p
       JOIN categorias c ON c.id = p.categoria_id WHERE p.usuario_id = $1 ORDER BY c.nome`, [req.usuario.id]);
    res.json({ preferencias: rows });
  } catch (e) { next(e); }
});

// PUT /api/eu/preferencias  { preferencias: [{ categoria_id, peso }] }
// Substitui as preferências (a "elicitação" que resolve o cold start).
rotasRecomendacao.put('/eu/preferencias', autenticar, async (req, res, next) => {
  try {
    const lista = req.body?.preferencias;
    if (!Array.isArray(lista) || lista.length > 20 ||
        !lista.every((p) => inteiro(p.categoria_id) && Number.isInteger(p.peso) && p.peso >= 1 && p.peso <= 5)) {
      return res.status(400).json({ erro: 'Envie preferencias: [{ categoria_id, peso de 1 a 5 }]' });
    }
    // Transação: apaga e regrava tudo numa mesma conexão; se algo falhar, nada muda.
    const cx = await pool.connect();
    try {
      await cx.query('BEGIN');
      await cx.query('DELETE FROM preferencias_usuario WHERE usuario_id = $1', [req.usuario.id]);
      for (const p of lista) {
        await cx.query('INSERT INTO preferencias_usuario (usuario_id, categoria_id, peso) VALUES ($1, $2, $3)', [req.usuario.id, p.categoria_id, p.peso]);
      }
      await cx.query('COMMIT');
    } catch (e) { await cx.query('ROLLBACK'); throw e; } finally { cx.release(); }
    res.json({ ok: true });
  } catch (e) {
    if (e.code === '23503') return res.status(400).json({ erro: 'categoria_id não existe' });
    next(e);
  }
});
