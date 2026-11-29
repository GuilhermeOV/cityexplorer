// POST /api/roteiros — gera um roteiro personalizado (Etapa 6).
// Corpo: { usuario_id, lat, lon, inicio?: ISO (padrão: agora), duracao_min: 60..480, max_paradas?: 2..5 }
import { Router } from 'express';
import { query } from '../db.js';
import { planejarRoteiro } from '../roteiro.js';
import { escreverRoteiro } from '../ia/roteiroTexto.js';

export const rotasRoteiro = Router();

rotasRoteiro.post('/', async (req, res, next) => {
  try {
    const b = req.body ?? {};
    const erros = [];
    const usuarioId = Number(b.usuario_id);
    const lat = Number(b.lat), lon = Number(b.lon);
    const duracaoMin = Number(b.duracao_min);
    const maxParadas = b.max_paradas === undefined ? 4 : Number(b.max_paradas);
    const inicio = b.inicio ? new Date(b.inicio) : new Date();
    if (!Number.isInteger(usuarioId) || usuarioId < 1) erros.push('usuario_id inválido');
    if (Number.isNaN(lat) || Math.abs(lat) > 90 || Number.isNaN(lon) || Math.abs(lon) > 180) erros.push('lat e lon são obrigatórios');
    if (!Number.isInteger(duracaoMin) || duracaoMin < 60 || duracaoMin > 480) erros.push('duracao_min deve ser de 60 a 480 minutos');
    if (!Number.isInteger(maxParadas) || maxParadas < 2 || maxParadas > 5) erros.push('max_paradas deve ser de 2 a 5');
    if (Number.isNaN(inicio.getTime())) erros.push('inicio deve ser uma data/hora ISO');
    if (erros.length) return res.status(400).json({ erro: 'Parâmetros inválidos', detalhes: erros });

    const { rowCount } = await query('SELECT 1 FROM usuarios WHERE id = $1', [usuarioId]);
    if (!rowCount) return res.status(404).json({ erro: 'Usuário não encontrado' });

    const plano = await planejarRoteiro({ usuarioId, lat, lon, inicio, duracaoMin, maxParadas });
    const texto = await escreverRoteiro(plano);
    res.json({ ...plano, texto });
  } catch (e) { next(e); }
});
