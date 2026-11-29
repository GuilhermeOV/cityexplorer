// Cadastro e login (Etapa 7).
import { Router } from 'express';
import { pool, query } from '../db.js';
import { autenticar, conferirSenha, gerarHash, gerarToken } from '../auth.js';

export const rotasAuth = Router();

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const publico = (u) => ({ id: Number(u.id), nome: u.nome, email: u.email, papel: u.papel });

// POST /api/auth/cadastro  { nome, email, senha, papel?: 'usuario'|'responsavel', preferencias?: [categoria_id] }
// As preferências marcadas aqui são a "elicitação" que resolve o cold start (Etapa 5).
rotasAuth.post('/cadastro', async (req, res, next) => {
  try {
    const { nome, email, senha, papel = 'usuario', preferencias = [] } = req.body ?? {};
    const erros = [];
    if (typeof nome !== 'string' || nome.trim().length < 2 || nome.length > 120) erros.push('nome deve ter de 2 a 120 caracteres');
    if (typeof email !== 'string' || !EMAIL.test(email) || email.length > 160) erros.push('e-mail inválido');
    if (typeof senha !== 'string' || senha.length < 8 || senha.length > 72) erros.push('a senha deve ter de 8 a 72 caracteres');
    if (!['usuario', 'responsavel'].includes(papel)) erros.push('papel deve ser usuario ou responsavel');   // admin não se cadastra sozinho
    if (!Array.isArray(preferencias) || preferencias.length > 10 || !preferencias.every((c) => Number.isInteger(c) && c > 0)) erros.push('preferencias deve ser uma lista de ids de categoria');
    if (erros.length) return res.status(400).json({ erro: 'Dados inválidos', detalhes: erros });

    const cx = await pool.connect();
    try {
      await cx.query('BEGIN');
      const { rows } = await cx.query(
        'INSERT INTO usuarios (nome, email, senha_hash, papel) VALUES ($1, lower($2), $3, $4) RETURNING id, nome, email, papel',
        [nome.trim(), email.trim(), await gerarHash(senha), papel]);
      for (const c of preferencias) {
        await cx.query('INSERT INTO preferencias_usuario (usuario_id, categoria_id, peso) VALUES ($1, $2, 4)', [rows[0].id, c]);
      }
      await cx.query('COMMIT');
      res.status(201).json({ token: gerarToken(rows[0]), usuario: publico(rows[0]) });
    } catch (e) {
      await cx.query('ROLLBACK');
      if (e.code === '23505') return res.status(409).json({ erro: 'Já existe uma conta com este e-mail' });
      if (e.code === '23503') return res.status(400).json({ erro: 'Categoria de preferência não existe' });
      throw e;
    } finally { cx.release(); }
  } catch (e) { next(e); }
});

// POST /api/auth/login  { email, senha }
rotasAuth.post('/login', async (req, res, next) => {
  try {
    const { email, senha } = req.body ?? {};
    if (typeof email !== 'string' || typeof senha !== 'string') return res.status(400).json({ erro: 'Informe e-mail e senha' });
    const { rows } = await query('SELECT id, nome, email, papel, senha_hash FROM usuarios WHERE email = lower($1)', [email.trim()]);
    // Mesma mensagem para e-mail inexistente e senha errada: não revela quais e-mails têm conta.
    if (!rows.length || !(await conferirSenha(senha, rows[0].senha_hash))) {
      return res.status(401).json({ erro: 'E-mail ou senha incorretos' });
    }
    res.json({ token: gerarToken(rows[0]), usuario: publico(rows[0]) });
  } catch (e) { next(e); }
});

// GET /api/auth/eu — confere o token e devolve o usuário logado
rotasAuth.get('/eu', autenticar, async (req, res, next) => {
  try {
    const { rows } = await query('SELECT id, nome, email, papel FROM usuarios WHERE id = $1', [req.usuario.id]);
    if (!rows.length) return res.status(401).json({ erro: 'Usuário não existe mais' });
    res.json({ usuario: publico(rows[0]) });
  } catch (e) { next(e); }
});
