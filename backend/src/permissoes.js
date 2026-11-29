// Regras de permissão do painel administrativo (Etapa 7).
// - administrador: altera qualquer cadastro;
// - responsável: só os estabelecimentos e eventos que ele mesmo cadastrou;
// - usuário comum: não acessa o painel.
import { query } from './db.js';
import { autenticar, exigirPapel } from './auth.js';

export const soEquipe = [autenticar, exigirPapel('responsavel', 'admin')];

// SQL fixo por tabela (o nome da tabela nunca vem do usuário).
const DONO = {
  estabelecimentos: 'SELECT responsavel_id FROM estabelecimentos WHERE id = $1 AND ativo',
  eventos: 'SELECT responsavel_id FROM eventos WHERE id = $1',
};

/** @returns {Promise<'ok'|'nao_existe'|'proibido'>} */
export async function podeEditar(usuario, tabela, id) {
  const { rows } = await query(DONO[tabela], [id]);
  if (!rows.length) return 'nao_existe';
  if (usuario.papel === 'admin' || Number(rows[0].responsavel_id) === usuario.id) return 'ok';
  return 'proibido';
}

export const responderPermissao = (res, r) => (r === 'nao_existe'
  ? res.status(404).json({ erro: 'Não encontrado' })
  : res.status(403).json({ erro: 'Você só pode alterar os seus próprios cadastros' }));
