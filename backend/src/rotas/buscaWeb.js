// POST /api/busca-web  { texto, lat, lon }  — "Procurar na web" (exige login,
// porque cada pesquisa nova tem custo). GET /api/busca-web/limite mostra
// quantas pesquisas novas ainda cabem hoje.
import { Router } from 'express';
import { query } from '../db.js';
import { autenticar } from '../auth.js';
import { procurarNaWeb, gastoHoje } from '../ia/buscaWeb.js';

export const rotasBuscaWeb = Router();

rotasBuscaWeb.get('/limite', autenticar, async (_req, res, next) => {
  try { res.json(await gastoHoje()); } catch (e) { next(e); }
});

rotasBuscaWeb.post('/', autenticar, async (req, res, next) => {
  try {
    const { texto, lat, lon } = req.body ?? {};
    if (typeof texto !== 'string' || texto.trim().length < 3 || texto.length > 200) {
      return res.status(400).json({ erro: 'Envie o pedido em "texto" (de 3 a 200 caracteres).' });
    }
    const la = Number(lat), lo = Number(lon);
    if (Number.isNaN(la) || Math.abs(la) > 90 || Number.isNaN(lo) || Math.abs(lo) > 180) {
      return res.status(400).json({ erro: 'lat e lon são obrigatórios' });
    }
    const r = await procurarNaWeb(texto.trim(), req.usuario.id);
    const ids = r.lugares.map((l) => l.id);
    const { rows } = await query(
      `SELECT e.id::int, e.nome, c.nome AS categoria, e.fonte, e.tags, e.endereco,
              ST_Y(e.localizacao::geometry) AS lat, ST_X(e.localizacao::geometry) AS lon,
              ST_Distance(e.localizacao, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography)::int AS distancia_m,
              esta_aberto(e.id) AS aberto,
              EXISTS (SELECT 1 FROM horarios_funcionamento h WHERE h.estabelecimento_id = e.id) AS horario_informado
       FROM estabelecimentos e JOIN categorias c ON c.id = e.categoria_id
       WHERE e.id = ANY($3) AND e.ativo`, [la, lo, ids]);
    const porId = Object.fromEntries(rows.map((x) => [x.id, x]));
    const resultados = r.lugares.filter((l) => porId[l.id])
      .map((l) => ({ ...porId[l.id], motivo: l.motivo, fonte_web: l.fonte, novo: l.novo }))
      .sort((a, b) => a.distancia_m - b.distancia_m);
    res.json({ origem: r.origem, custo_usd: r.custo_usd, total: resultados.length, resultados, limite: await gastoHoje() });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ erro: e.message });
    next(e);
  }
});
