// "Este lugar é meu" — pedido de posse de um estabelecimento já cadastrado.
//   POST /api/estabelecimentos/:id/reivindicar  { mensagem }   (responsável)
//   GET  /api/reivindicacoes                                    (admin: todas; responsável: as suas)
//   PUT  /api/reivindicacoes/:id  { status: 'aprovada'|'recusada' }   (só admin)
// A aprovação é manual para que ninguém tome o cadastro de outra pessoa.
import { Router } from 'express';
import { pool, query } from '../db.js';
import { autenticar, exigirPapel } from '../auth.js';
import { soEquipe } from '../permissoes.js';

export const rotasReivindicacoes = Router();

rotasReivindicacoes.post('/estabelecimentos/:id/reivindicar', soEquipe, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const mensagem = typeof req.body?.mensagem === 'string' ? req.body.mensagem.trim().slice(0, 500) : '';
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ erro: 'id inválido' });
    if (mensagem.length < 5) return res.status(400).json({ erro: 'Conte como o administrador pode confirmar que o lugar é seu (telefone, Instagram, CNPJ...).' });
    const { rows } = await query('SELECT responsavel_id FROM estabelecimentos WHERE id = $1 AND ativo', [id]);
    if (!rows.length) return res.status(404).json({ erro: 'Estabelecimento não encontrado' });
    if (rows[0].responsavel_id) {
      return res.status(409).json({ erro: Number(rows[0].responsavel_id) === req.usuario.id ? 'Este lugar já é seu.' : 'Este lugar já tem um responsável cadastrado.' });
    }
    const r = await query(
      'INSERT INTO reivindicacoes (estabelecimento_id, usuario_id, mensagem) VALUES ($1, $2, $3) RETURNING id::int',
      [id, req.usuario.id, mensagem]);
    res.status(201).json({ id: r.rows[0].id, status: 'pendente' });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ erro: 'Você já tem um pedido pendente para este lugar.' });
    next(e);
  }
});

rotasReivindicacoes.get('/reivindicacoes', soEquipe, async (req, res, next) => {
  try {
    const admin = req.usuario.papel === 'admin';
    const { rows } = await query(
      `SELECT r.id::int, r.status, r.mensagem, r.criado_em, r.decidido_em,
              e.id::int AS estabelecimento_id, e.nome AS estabelecimento, e.fonte,
              u.nome AS usuario, u.email
       FROM reivindicacoes r JOIN estabelecimentos e ON e.id = r.estabelecimento_id JOIN usuarios u ON u.id = r.usuario_id
       WHERE $1 OR r.usuario_id = $2
       ORDER BY (r.status = 'pendente') DESC, r.criado_em DESC LIMIT 50`, [admin, req.usuario.id]);
    // e-mail de quem pediu só aparece para o administrador (que precisa contatar)
    res.json({ reivindicacoes: admin ? rows : rows.map(({ email, ...x }) => x) });
  } catch (e) { next(e); }
});

rotasReivindicacoes.put('/reivindicacoes/:id', autenticar, exigirPapel('admin'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const status = req.body?.status;
    if (!Number.isInteger(id) || id < 1 || !['aprovada', 'recusada'].includes(status)) {
      return res.status(400).json({ erro: 'Envie status: aprovada ou recusada' });
    }
    const cx = await pool.connect();
    try {
      await cx.query('BEGIN');
      const { rows } = await cx.query(
        `UPDATE reivindicacoes SET status = $2, decidido_em = now(), decidido_por = $3
         WHERE id = $1 AND status = 'pendente' RETURNING estabelecimento_id, usuario_id`, [id, status, req.usuario.id]);
      if (!rows.length) { await cx.query('ROLLBACK'); return res.status(404).json({ erro: 'Pedido pendente não encontrado' }); }
      if (status === 'aprovada') {
        await cx.query('UPDATE estabelecimentos SET responsavel_id = $2, atualizado_em = now() WHERE id = $1', [rows[0].estabelecimento_id, rows[0].usuario_id]);
        // outros pedidos pendentes para o mesmo lugar ficam recusados
        await cx.query(
          `UPDATE reivindicacoes SET status = 'recusada', decidido_em = now(), decidido_por = $2
           WHERE estabelecimento_id = $1 AND status = 'pendente'`, [rows[0].estabelecimento_id, req.usuario.id]);
      }
      await cx.query('COMMIT');
      res.json({ id, status });
    } catch (e) { await cx.query('ROLLBACK'); throw e; } finally { cx.release(); }
  } catch (e) { next(e); }
});
