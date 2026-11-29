// Rotas da recomendação personalizada (Etapa 5).
// Por enquanto o usuário é indicado por usuario_id; na Etapa 7 ele passa a
// vir do login (token), e o usuario_id deixa de ser aceito do cliente.
import { Router } from 'express';
import { pool, query } from '../db.js';
import { recomendar, PESO_ACAO } from '../recomendacao.js';

export const rotasRecomendacao = Router();

const inteiro = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

async function usuarioExiste(id) {
  const { rowCount } = await query('SELECT 1 FROM usuarios WHERE id = $1', [id]);
  return rowCount > 0;
}

// GET /api/recomendacoes?usuario_id=1&lat=..&lon=..&raio=5000&limite=10
rotasRecomendacao.get('/recomendacoes', async (req, res, next) => {
  try {
    const usuarioId = inteiro(req.query.usuario_id);
    const lat = Number(req.query.lat), lon = Number(req.query.lon);
    const raio = req.query.raio === undefined ? 5000 : Number(req.query.raio);
    const limite = req.query.limite === undefined ? 10 : Number(req.query.limite);
    const erros = [];
    if (!usuarioId) erros.push('usuario_id inválido');
    if (Number.isNaN(lat) || Math.abs(lat) > 90 || Number.isNaN(lon) || Math.abs(lon) > 180) erros.push('lat e lon são obrigatórios');
    if (!(raio >= 100 && raio <= 20000)) erros.push('raio deve estar entre 100 e 20000');
    if (!(Number.isInteger(limite) && limite >= 1 && limite <= 50)) erros.push('limite deve ser de 1 a 50');
    if (erros.length) return res.status(400).json({ erro: 'Parâmetros inválidos', detalhes: erros });
    if (!(await usuarioExiste(usuarioId))) return res.status(404).json({ erro: 'Usuário não encontrado' });

    res.json(await recomendar({ usuarioId, lat, lon, raio, limite }));
  } catch (e) { next(e); }
});

// POST /api/interacoes  { usuario_id, estabelecimento_id, tipo }  — alimenta a recomendação
rotasRecomendacao.post('/interacoes', async (req, res, next) => {
  try {
    const { usuario_id, estabelecimento_id, tipo } = req.body ?? {};
    if (!inteiro(usuario_id) || !inteiro(estabelecimento_id) || !(tipo in PESO_ACAO)) {
      return res.status(400).json({ erro: `Envie usuario_id, estabelecimento_id e tipo (${Object.keys(PESO_ACAO).join(', ')})` });
    }
    const { rows } = await query(
      `INSERT INTO interacoes (usuario_id, estabelecimento_id, tipo) VALUES ($1, $2, $3) RETURNING id`,
      [usuario_id, estabelecimento_id, tipo]);
    res.status(201).json({ id: rows[0].id });
  } catch (e) {
    if (e.code === '23503') return res.status(404).json({ erro: 'Usuário ou estabelecimento não existe' });
    next(e);
  }
});

// GET /api/usuarios/:id/preferencias — categorias marcadas no cadastro
rotasRecomendacao.get('/usuarios/:id/preferencias', async (req, res, next) => {
  try {
    const id = inteiro(req.params.id);
    if (!id) return res.status(400).json({ erro: 'id inválido' });
    const { rows } = await query(
      `SELECT p.categoria_id, c.nome, p.peso FROM preferencias_usuario p
       JOIN categorias c ON c.id = p.categoria_id WHERE p.usuario_id = $1 ORDER BY c.nome`, [id]);
    res.json({ preferencias: rows });
  } catch (e) { next(e); }
});

// PUT /api/usuarios/:id/preferencias  { preferencias: [{ categoria_id, peso }] }
// Substitui as preferências (é a "elicitação" do cadastro, que resolve o cold start).
rotasRecomendacao.put('/usuarios/:id/preferencias', async (req, res, next) => {
  try {
    const id = inteiro(req.params.id);
    const lista = req.body?.preferencias;
    if (!id || !Array.isArray(lista) || lista.length > 20 ||
        !lista.every((p) => inteiro(p.categoria_id) && Number.isInteger(p.peso) && p.peso >= 1 && p.peso <= 5)) {
      return res.status(400).json({ erro: 'Envie preferencias: [{ categoria_id, peso de 1 a 5 }]' });
    }
    if (!(await usuarioExiste(id))) return res.status(404).json({ erro: 'Usuário não encontrado' });
    // Transação: apaga e regrava tudo numa mesma conexão; se algo falhar, nada muda.
    const cx = await pool.connect();
    try {
      await cx.query('BEGIN');
      await cx.query('DELETE FROM preferencias_usuario WHERE usuario_id = $1', [id]);
      for (const p of lista) {
        await cx.query('INSERT INTO preferencias_usuario (usuario_id, categoria_id, peso) VALUES ($1, $2, $3)', [id, p.categoria_id, p.peso]);
      }
      await cx.query('COMMIT');
    } catch (e) { await cx.query('ROLLBACK'); throw e; } finally { cx.release(); }
    res.json({ ok: true });
  } catch (e) {
    if (e.code === '23503') return res.status(400).json({ erro: 'categoria_id não existe' });
    next(e);
  }
});

// GET /api/usuarios — lista os usuários comuns para escolher "quem está usando"
// na tela. TEMPORÁRIA: na Etapa 7 é substituída pelo login.
rotasRecomendacao.get('/usuarios', async (_req, res, next) => {
  try {
    const { rows } = await query("SELECT id::int, nome FROM usuarios WHERE papel = 'usuario' AND email LIKE '%@teste.local' ORDER BY id LIMIT 20");
    res.json({ usuarios: rows });
  } catch (e) { next(e); }
});
