import { Router } from 'express';
import { pool, query } from '../db.js';
import { validarBusca } from '../validacao.js';
import { executarBusca, nomesDeCategorias } from '../busca.js';
import { autenticar, exigirPapel } from '../auth.js';
import { soEquipe, podeEditar, responderPermissao } from '../permissoes.js';

export const rotasEstabelecimentos = Router();

// GET /api/estabelecimentos/busca?lat=..&lon=..&categoria=Bar&pet_friendly=true&perto_de=praca&aberto=agora
// Valida os filtros e chama a função buscar_estabelecimentos do banco (Etapa 1).
rotasEstabelecimentos.get('/busca', async (req, res, next) => {
  try {
    const { filtros: f, erros } = validarBusca(req.query, await nomesDeCategorias());
    if (erros.length) return res.status(400).json({ erro: 'Filtros inválidos', detalhes: erros });

    const rows = await executarBusca(f);
    res.json({ filtros_aplicados: f, total: rows.length, resultados: rows });
  } catch (e) { next(e); }
});

// GET /api/estabelecimentos/meus — painel administrativo (Etapa 7):
// o responsável vê os seus locais; o administrador vê todos.
rotasEstabelecimentos.get('/meus', autenticar, exigirPapel('responsavel', 'admin'), async (req, res, next) => {
  try {
    const admin = req.usuario.papel === 'admin';
    const { rows } = await query(
      `SELECT e.id::int, e.nome, e.descricao, e.categoria_id, c.nome AS categoria, e.endereco, e.telefone, e.faixa_preco,
              ST_Y(e.localizacao::geometry) AS lat, ST_X(e.localizacao::geometry) AS lon,
              e.pet_friendly, e.area_externa, e.wifi, e.acessivel, esta_aberto(e.id) AS aberto_agora, e.fonte,
              COALESCE((SELECT json_agg(json_build_object('dia_semana', h.dia_semana, 'abre', to_char(h.abre, 'HH24:MI'),
                         'fecha', to_char(h.fecha, 'HH24:MI')) ORDER BY h.dia_semana, h.abre)
                        FROM horarios_funcionamento h WHERE h.estabelecimento_id = e.id), '[]') AS horarios,
              u.nome AS responsavel
       FROM estabelecimentos e JOIN categorias c ON c.id = e.categoria_id
       LEFT JOIN usuarios u ON u.id = e.responsavel_id
       WHERE e.ativo AND ($1 OR e.responsavel_id = $2)
       ORDER BY e.nome`, [admin, req.usuario.id]);
    res.json({ estabelecimentos: rows });
  } catch (e) { next(e); }
});

// GET /api/estabelecimentos/:id — detalhes, horários, nota média e próximos eventos no local
rotasEstabelecimentos.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ erro: 'id inválido' });

    const { rows } = await query(
      `SELECT e.id, e.nome, e.descricao, c.nome AS categoria, e.endereco, e.telefone, e.faixa_preco,
              ST_Y(e.localizacao::geometry) AS lat, ST_X(e.localizacao::geometry) AS lon,
              e.pet_friendly, e.area_externa, e.wifi, e.acessivel, e.fonte,
              e.tags, e.especialidades, e.instagram, e.site, e.fontes_info, e.enriquecido_em, e.origem_horario,
              e.responsavel_id IS NOT NULL AS tem_responsavel,
              esta_aberto(e.id) AS aberto_agora, EXISTS (SELECT 1 FROM horarios_funcionamento h WHERE h.estabelecimento_id = e.id) AS horario_informado,
              (SELECT round(avg(nota), 1)::float FROM avaliacoes a WHERE a.estabelecimento_id = e.id) AS nota_media,
              (SELECT count(*)::int FROM avaliacoes a WHERE a.estabelecimento_id = e.id) AS total_avaliacoes
       FROM estabelecimentos e JOIN categorias c ON c.id = e.categoria_id
       WHERE e.id = $1 AND e.ativo`, [id]);
    if (!rows.length) return res.status(404).json({ erro: 'Estabelecimento não encontrado' });

    const horarios = await query(
      `SELECT dia_semana, to_char(abre, 'HH24:MI') AS abre, to_char(fecha, 'HH24:MI') AS fecha
       FROM horarios_funcionamento WHERE estabelecimento_id = $1 ORDER BY dia_semana, abre`, [id]);
    const eventos = await query(
      `SELECT id, nome, inicio, fim, preco FROM eventos
       WHERE estabelecimento_id = $1 AND fim >= now() ORDER BY inicio`, [id]);

    res.json({ ...rows[0], horarios: horarios.rows, eventos: eventos.rows });
  } catch (e) { next(e); }
});

// ---------------- CRUD do painel administrativo (Etapa 7) ----------------
// Só responsáveis e administradores. O responsável só mexe nos próprios locais.

const CAMPOS = ['nome', 'descricao', 'categoria_id', 'endereco', 'telefone', 'faixa_preco',
                'pet_friendly', 'area_externa', 'wifi', 'acessivel'];

function validarCadastro(corpo, parcial) {
  const erros = [];
  if (!parcial || corpo.nome !== undefined) {
    if (typeof corpo.nome !== 'string' || corpo.nome.trim().length < 2) erros.push('nome é obrigatório');
  }
  if (!parcial || corpo.categoria_id !== undefined) {
    if (!Number.isInteger(corpo.categoria_id)) erros.push('categoria_id deve ser um número inteiro');
  }
  const temLat = corpo.lat !== undefined, temLon = corpo.lon !== undefined;
  if (!parcial || temLat || temLon) {
    if (typeof corpo.lat !== 'number' || corpo.lat < -90 || corpo.lat > 90) erros.push('lat inválida');
    if (typeof corpo.lon !== 'number' || corpo.lon < -180 || corpo.lon > 180) erros.push('lon inválida');
  }
  if (corpo.faixa_preco !== undefined && ![1, 2, 3, 4].includes(corpo.faixa_preco)) erros.push('faixa_preco deve ser de 1 a 4');
  for (const b of ['pet_friendly', 'area_externa', 'wifi', 'acessivel']) {
    if (corpo[b] !== undefined && typeof corpo[b] !== 'boolean') erros.push(`${b} deve ser true ou false`);
  }
  return erros;
}

// POST /api/estabelecimentos — cadastra
rotasEstabelecimentos.post('/', soEquipe, async (req, res, next) => {
  try {
    const c = req.body ?? {};
    const erros = validarCadastro(c, false);
    if (erros.length) return res.status(400).json({ erro: 'Dados inválidos', detalhes: erros });
    const { rows } = await query(
      `INSERT INTO estabelecimentos (nome, descricao, categoria_id, endereco, telefone, faixa_preco,
                                     pet_friendly, area_externa, wifi, acessivel, localizacao, responsavel_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, ST_SetSRID(ST_MakePoint($11,$12),4326)::geography, $13)
       RETURNING id::int`,
      [c.nome.trim(), c.descricao ?? null, c.categoria_id, c.endereco ?? null, c.telefone ?? null,
       c.faixa_preco ?? null, c.pet_friendly ?? false, c.area_externa ?? false, c.wifi ?? false,
       c.acessivel ?? false, c.lon, c.lat, req.usuario.id]);
    res.status(201).json({ id: rows[0].id });
  } catch (e) {
    if (e.code === '23503') return res.status(400).json({ erro: 'categoria_id não existe' });
    next(e);
  }
});

// PUT /api/estabelecimentos/:id — atualiza só os campos enviados
rotasEstabelecimentos.put('/:id', soEquipe, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ erro: 'id inválido' });
    const perm = await podeEditar(req.usuario, 'estabelecimentos', id);
    if (perm !== 'ok') return responderPermissao(res, perm);
    const c = req.body ?? {};
    const erros = validarCadastro(c, true);
    if (erros.length) return res.status(400).json({ erro: 'Dados inválidos', detalhes: erros });

    const sets = [], valores = [];
    for (const campo of CAMPOS) {            // nomes de coluna vêm da lista fixa, nunca do usuário
      if (c[campo] !== undefined) { valores.push(c[campo]); sets.push(`${campo} = $${valores.length}`); }
    }
    if (c.lat !== undefined) {
      valores.push(c.lon, c.lat);
      sets.push(`localizacao = ST_SetSRID(ST_MakePoint($${valores.length - 1}, $${valores.length}), 4326)::geography`);
    }
    if (!sets.length) return res.status(400).json({ erro: 'Nenhum campo para atualizar' });
    valores.push(id);
    const r = await query(
      `UPDATE estabelecimentos SET ${sets.join(', ')}, atualizado_em = now()
       WHERE id = $${valores.length} AND ativo RETURNING id::int`, valores);
    if (!r.rowCount) return res.status(404).json({ erro: 'Estabelecimento não encontrado' });
    res.json({ id });
  } catch (e) { next(e); }
});

// DELETE /api/estabelecimentos/:id — "exclusão lógica": marca como inativo.
// O histórico de interações e avaliações continua servindo à recomendação.
rotasEstabelecimentos.delete('/:id', soEquipe, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ erro: 'id inválido' });
    const perm = await podeEditar(req.usuario, 'estabelecimentos', id);
    if (perm !== 'ok') return responderPermissao(res, perm);
    const r = await query('UPDATE estabelecimentos SET ativo = FALSE, atualizado_em = now() WHERE id = $1 AND ativo', [id]);
    if (!r.rowCount) return res.status(404).json({ erro: 'Estabelecimento não encontrado' });
    res.status(204).end();
  } catch (e) { next(e); }
});

// PUT /api/estabelecimentos/:id/horarios  { horarios: [{ dia_semana: 0..6, abre: "18:00", fecha: "02:00" }] }
// Substitui a grade de horários. "fecha" menor que "abre" = atravessa a meia-noite.
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
rotasEstabelecimentos.put('/:id/horarios', soEquipe, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const lista = req.body?.horarios;
    if (!Number.isInteger(id) || id < 1 || !Array.isArray(lista) || lista.length > 21 ||
        !lista.every((h) => Number.isInteger(h.dia_semana) && h.dia_semana >= 0 && h.dia_semana <= 6 &&
                            HORA.test(h.abre) && HORA.test(h.fecha) && h.abre !== h.fecha)) {
      return res.status(400).json({ erro: 'Envie horarios: [{ dia_semana de 0 a 6, abre e fecha no formato HH:MM, diferentes }]' });
    }
    const perm = await podeEditar(req.usuario, 'estabelecimentos', id);
    if (perm !== 'ok') return responderPermissao(res, perm);
    const cx = await pool.connect();
    try {
      await cx.query('BEGIN');
      await cx.query('DELETE FROM horarios_funcionamento WHERE estabelecimento_id = $1', [id]);
      for (const h of lista) {
        await cx.query('INSERT INTO horarios_funcionamento (estabelecimento_id, dia_semana, abre, fecha) VALUES ($1,$2,$3,$4)',
          [id, h.dia_semana, h.abre, h.fecha]);
      }
      await cx.query('COMMIT');
    } catch (e) { await cx.query('ROLLBACK'); throw e; } finally { cx.release(); }
    res.json({ id });
  } catch (e) { next(e); }
});
