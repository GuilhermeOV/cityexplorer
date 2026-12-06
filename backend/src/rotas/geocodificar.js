// GET /api/geocodificar?q=Rua Artur Machado, 100
// Transforma um endereço digitado em coordenadas, para usar como ponto de
// partida quando a localização do navegador é imprecisa (computadores sem GPS
// estimam a posição pelo IP e pelas redes Wi-Fi). Usa o Nominatim, serviço do
// OpenStreetMap, sempre restrito a Uberaba-MG e respeitando a política de uso
// (identificação do aplicativo e no máximo 1 pedido por segundo).
import { Router } from 'express';
import { query } from '../db.js';

export const rotasGeocodificar = Router();

const UBERABA = { lat: -19.7472, lon: -47.9318 };
let ultimoPedido = 0;

// GET /api/geocodificar/sugestoes?q=leopol
// Autocompletar enquanto a pessoa digita: procura no nosso banco (ruas e
// bairros do OpenStreetMap, estabelecimentos e pontos de interesse), sem
// chamar o Nominatim — a política dele não permite autocompletar.
// Cada palavra digitada precisa aparecer no nome (sem acento/maiúscula);
// nomes que começam com o texto vêm primeiro.
rotasGeocodificar.get('/sugestoes', async (req, res, next) => {
  try {
    const q = String(req.query.q ?? '').trim().slice(0, 80);
    const palavras = q.toLowerCase().split(/[\s,.-]+/).filter((p) => p.length >= 2 && !/^\d+$/.test(p)).slice(0, 5);
    if (q.length < 3 || !palavras.length) return res.json({ sugestoes: [] });
    const { rows } = await query(
      `WITH todos AS (
         SELECT nome, tipo, localizacao, NULL::int AS estabelecimento_id FROM ruas
         UNION ALL
         SELECT e.nome, 'lugar', e.localizacao, e.id::int FROM estabelecimentos e WHERE e.ativo
         UNION ALL
         SELECT p.nome, 'ponto', p.localizacao, NULL FROM pontos_interesse p
       )
       SELECT nome, tipo, estabelecimento_id, ST_Y(localizacao::geometry) AS lat, ST_X(localizacao::geometry) AS lon
       FROM todos
       WHERE (SELECT bool_and(f_norm(nome) LIKE '%' || f_norm(p) || '%') FROM unnest($1::text[]) AS p)
       ORDER BY (f_norm(nome) LIKE f_norm($2) || '%') DESC,
                (f_norm(nome) ~ ('(^|\\s)' || f_norm($3))) DESC,
                similarity(f_norm(nome), f_norm($2)) DESC, length(nome)
       LIMIT 14`, [palavras, q, palavras[0].replace(/[^\p{L}\p{N}]/gu, '')]);
    // a mesma praça pode vir como rua e como ponto de interesse: fica a primeira
    const vistos = new Set();
    const sugestoes = rows.filter((r) => { const k = r.nome.toLowerCase(); if (vistos.has(k)) return false; vistos.add(k); return true; });
    res.json({ sugestoes: sugestoes.slice(0, 8) });
  } catch (e) { next(e); }
});

rotasGeocodificar.get('/', async (req, res, next) => {
  try {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 3 || q.length > 150) return res.status(400).json({ erro: 'Digite um endereço de 3 a 150 caracteres.' });

    const espera = 1100 - (Date.now() - ultimoPedido);
    if (espera > 0) await new Promise((ok) => setTimeout(ok, espera));
    ultimoPedido = Date.now();

    // viewbox + bounded: só resultados dentro da área de Uberaba
    const caixa = `${UBERABA.lon - 0.25},${UBERABA.lat + 0.25},${UBERABA.lon + 0.25},${UBERABA.lat - 0.25}`;
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&viewbox=${caixa}&bounded=1` +
      `&q=${encodeURIComponent(`${q}, Uberaba, MG`)}`;
    const r = await fetch(url, { headers: { 'User-Agent': 'cityexplorer-tcc/1.0 (projeto academico)' } });
    if (!r.ok) return res.status(502).json({ erro: 'O serviço de endereços não respondeu. Tente de novo.' });
    const [p] = await r.json();
    if (!p) return res.status(404).json({ erro: 'Não encontrei esse endereço em Uberaba.' });
    res.json({ lat: Number(p.lat), lon: Number(p.lon), rotulo: p.display_name.split(',').slice(0, 2).join(',').trim() });
  } catch (e) { next(e); }
});
