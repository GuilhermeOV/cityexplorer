import { Router } from 'express';
import { query } from '../db.js';
import { TIPOS_PONTO } from '../validacao.js';

export const rotasGerais = Router();

function localizacao(q, res) {
  const lat = Number(q.lat), lon = Number(q.lon);
  const raio = q.raio === undefined ? 2000 : Number(q.raio);
  if ([lat, lon, raio].some(Number.isNaN) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || raio < 100 || raio > 20000) {
    res.status(400).json({ erro: 'Informe lat, lon e raio (100 a 20000 m) válidos' });
    return null;
  }
  return { lat, lon, raio };
}

// GET /api/saude — confere se a API e o banco estão respondendo
rotasGerais.get('/saude', async (_req, res, next) => {
  try {
    const { rows } = await query('SELECT postgis_lib_version() AS postgis, current_setting(\'server_version\') AS postgres');
    res.json({ status: 'ok', ...rows[0] });
  } catch (e) { next(e); }
});

// GET /api/categorias — lista fechada usada pelos filtros (e, na Etapa 4, pela IA)
rotasGerais.get('/categorias', async (_req, res, next) => {
  try {
    const { rows } = await query('SELECT id, nome, tipo FROM categorias ORDER BY tipo, nome');
    res.json({ categorias: rows, tipos_ponto_interesse: TIPOS_PONTO });
  } catch (e) { next(e); }
});

// GET /api/eventos?lat=..&lon=..&raio=2000&dias=7 — eventos próximos no período
rotasGerais.get('/eventos', async (req, res, next) => {
  try {
    const loc = localizacao(req.query, res); if (!loc) return;
    const dias = req.query.dias === undefined ? 7 : Number(req.query.dias);
    if (!Number.isInteger(dias) || dias < 1 || dias > 60) return res.status(400).json({ erro: 'dias deve ser de 1 a 60' });
    const { rows } = await query(
      `SELECT ev.id, ev.nome, ev.descricao, c.nome AS categoria, ev.inicio, ev.fim, ev.preco,
              ST_Y(ev.localizacao::geometry) AS lat, ST_X(ev.localizacao::geometry) AS lon,
              ST_Distance(ev.localizacao, o.g)::int AS distancia_m
       FROM eventos ev JOIN categorias c ON c.id = ev.categoria_id,
            (SELECT ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography AS g) o
       WHERE ev.fim >= now() AND ev.inicio <= now() + make_interval(days => $4)
         AND ST_DWithin(ev.localizacao, o.g, $3)
       ORDER BY ev.inicio`, [loc.lat, loc.lon, loc.raio, dias]);
    res.json({ total: rows.length, resultados: rows });
  } catch (e) { next(e); }
});

// GET /api/pontos-interesse?lat=..&lon=..&raio=2000 — praças, parques e museus para o mapa
rotasGerais.get('/pontos-interesse', async (req, res, next) => {
  try {
    const loc = localizacao(req.query, res); if (!loc) return;
    const { rows } = await query(
      `SELECT id, nome, tipo, fonte, ST_Y(localizacao::geometry) AS lat, ST_X(localizacao::geometry) AS lon
       FROM pontos_interesse
       WHERE ST_DWithin(localizacao, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography, $3)`,
      [loc.lat, loc.lon, loc.raio]);
    res.json({ total: rows.length, resultados: rows });
  } catch (e) { next(e); }
});

// GET /api/pontos-interesse/:id — detalhe de uma praça, parque, museu ou igreja:
// nome, tipo, origem do dado e os estabelecimentos a até 400 m (os mais perto primeiro).
rotasGerais.get('/pontos-interesse/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ erro: 'id inválido' });
    const { rows } = await query(
      `SELECT id::int, nome, tipo, descricao, fonte, ST_Y(localizacao::geometry) AS lat, ST_X(localizacao::geometry) AS lon
       FROM pontos_interesse WHERE id = $1`, [id]);
    if (!rows.length) return res.status(404).json({ erro: 'Ponto de interesse não encontrado' });
    const perto = await query(
      `SELECT e.id::int, e.nome, c.nome AS categoria, e.fonte, e.tags,
              ST_Distance(e.localizacao, p.localizacao)::int AS distancia_m, esta_aberto(e.id) AS aberto,
              EXISTS (SELECT 1 FROM horarios_funcionamento h WHERE h.estabelecimento_id = e.id) AS horario_informado
       FROM estabelecimentos e JOIN categorias c ON c.id = e.categoria_id, pontos_interesse p
       WHERE p.id = $1 AND e.ativo AND ST_DWithin(e.localizacao, p.localizacao, 400)
       ORDER BY ST_Distance(e.localizacao, p.localizacao) LIMIT 10`, [id]);
    res.json({ ...rows[0], estabelecimentos_perto: perto.rows });
  } catch (e) { next(e); }
});
