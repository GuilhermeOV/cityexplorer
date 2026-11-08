import { Router } from 'express';
import { query } from '../db.js';
import { validarBusca } from '../validacao.js';

export const rotasEstabelecimentos = Router();

async function nomesDeCategorias() {
  const { rows } = await query("SELECT nome FROM categorias WHERE tipo = 'estabelecimento' ORDER BY nome");
  return rows.map((r) => r.nome);
}

// GET /api/estabelecimentos/busca?lat=..&lon=..&categoria=Bar&pet_friendly=true&perto_de=praca&aberto=agora
// Valida os filtros e chama a função buscar_estabelecimentos do banco (Etapa 1).
rotasEstabelecimentos.get('/busca', async (req, res, next) => {
  try {
    const { filtros: f, erros } = validarBusca(req.query, await nomesDeCategorias());
    if (erros.length) return res.status(400).json({ erro: 'Filtros inválidos', detalhes: erros });

    const { rows } = await query(
      `SELECT * FROM buscar_estabelecimentos(
         p_lat => $1, p_lon => $2, p_raio_m => $3, p_categoria => $4,
         p_pet_friendly => $5, p_area_externa => $6, p_wifi => $7, p_acessivel => $8,
         p_faixa_preco_max => $9, p_perto_de => $10, p_aberto_em => $11, p_limite => $12)`,
      [f.lat, f.lon, f.raio, f.categoria ?? null,
       f.pet_friendly ?? null, f.area_externa ?? null, f.wifi ?? null, f.acessivel ?? null,
       f.preco_max ?? null, f.perto_de ?? null, f.aberto ?? null, f.limite]
    );
    res.json({ filtros_aplicados: f, total: rows.length, resultados: rows });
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
              e.pet_friendly, e.area_externa, e.wifi, e.acessivel,
              esta_aberto(e.id) AS aberto_agora,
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

// ---------------- CRUD (será usado pelo painel administrativo na Etapa 7) ----------------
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
rotasEstabelecimentos.post('/', async (req, res, next) => {
  try {
    const c = req.body ?? {};
    const erros = validarCadastro(c, false);
    if (erros.length) return res.status(400).json({ erro: 'Dados inválidos', detalhes: erros });
    const { rows } = await query(
      `INSERT INTO estabelecimentos (nome, descricao, categoria_id, endereco, telefone, faixa_preco,
                                     pet_friendly, area_externa, wifi, acessivel, localizacao)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, ST_SetSRID(ST_MakePoint($11,$12),4326)::geography)
       RETURNING id`,
      [c.nome.trim(), c.descricao ?? null, c.categoria_id, c.endereco ?? null, c.telefone ?? null,
       c.faixa_preco ?? null, c.pet_friendly ?? false, c.area_externa ?? false, c.wifi ?? false,
       c.acessivel ?? false, c.lon, c.lat]);
    res.status(201).json({ id: rows[0].id });
  } catch (e) {
    if (e.code === '23503') return res.status(400).json({ erro: 'categoria_id não existe' });
    next(e);
  }
});

// PUT /api/estabelecimentos/:id — atualiza só os campos enviados
rotasEstabelecimentos.put('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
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
       WHERE id = $${valores.length} AND ativo RETURNING id`, valores);
    if (!r.rowCount) return res.status(404).json({ erro: 'Estabelecimento não encontrado' });
    res.json({ id });
  } catch (e) { next(e); }
});

// DELETE /api/estabelecimentos/:id — "exclusão lógica": marca como inativo.
// O histórico de interações e avaliações continua servindo à recomendação.
rotasEstabelecimentos.delete('/:id', async (req, res, next) => {
  try {
    const r = await query('UPDATE estabelecimentos SET ativo = FALSE, atualizado_em = now() WHERE id = $1 AND ativo', [Number(req.params.id)]);
    if (!r.rowCount) return res.status(404).json({ erro: 'Estabelecimento não encontrado' });
    res.status(204).end();
  } catch (e) { next(e); }
});
