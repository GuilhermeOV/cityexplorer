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

// Texto digitado sem números (o número da casa não faz parte do nome da rua).
const semNumero = (q) => q.replace(/\b(n[º°o.]?\s*)?\d+\b/gi, ' ').replace(/[,;]+/g, ' ').replace(/\s+/g, ' ').trim();

// Procura no nosso banco (ruas e bairros do OpenStreetMap, estabelecimentos e
// pontos de interesse). Primeiro os nomes que têm todas as palavras digitadas;
// depois os parecidos (pg_trgm word_similarity), o que tolera erros de digitação
// dos dois lados — no OpenStreetMap há ruas como "Rua Mário Vinícios de Almeida".
async function procurarNoBanco(texto, limite = 8, minimo = 0.5) {
  const q = semNumero(texto).slice(0, 80);
  const palavras = q.toLowerCase().split(/[\s.-]+/).filter((p) => p.length >= 2).slice(0, 6);
  if (q.length < 3 || !palavras.length) return [];
  const { rows } = await query(
    `WITH todos AS (
       SELECT nome, tipo, localizacao, NULL::int AS estabelecimento_id FROM ruas
       UNION ALL
       SELECT e.nome, 'lugar', e.localizacao, e.id::int FROM estabelecimentos e WHERE e.ativo
       UNION ALL
       SELECT p.nome, 'ponto', p.localizacao, NULL FROM pontos_interesse p
     ), pontuados AS (
       SELECT *, (SELECT bool_and(f_norm(nome) LIKE '%' || f_norm(p) || '%') FROM unnest($1::text[]) AS p) AS todas,
              word_similarity(f_norm($2), f_norm(nome)) AS parecido
       FROM todos
     )
     SELECT nome, tipo, estabelecimento_id, ST_Y(localizacao::geometry) AS lat, ST_X(localizacao::geometry) AS lon,
            todas AS exato, round(parecido::numeric, 2)::float AS parecido
     FROM pontuados
     WHERE todas OR parecido >= $4
     ORDER BY todas DESC,
              (f_norm(nome) LIKE f_norm($2) || '%') DESC,
              (f_norm(nome) ~ ('(^|\s)' || f_norm($3))) DESC,
              parecido DESC, length(nome)
     LIMIT $5`, [palavras, q, palavras[0].replace(/[^\p{L}\p{N}]/gu, ''), minimo, limite + 6]);
  // a mesma praça pode vir como rua e como ponto de interesse: fica a primeira
  const vistos = new Set();
  return rows.filter((r) => { const k = r.nome.toLowerCase(); if (vistos.has(k)) return false; vistos.add(k); return true; }).slice(0, limite);
}

// GET /api/geocodificar/sugestoes?q=leopol
// Autocompletar enquanto a pessoa digita, só com o nosso banco: a política do
// Nominatim não permite autocompletar com o serviço público.
rotasGeocodificar.get('/sugestoes', async (req, res, next) => {
  try {
    const sugestoes = (await procurarNoBanco(String(req.query.q ?? '').trim()))
      .map(({ exato, parecido, ...s }) => s);
    res.json({ sugestoes });
  } catch (e) { next(e); }
});

async function nominatim(texto) {
  const espera = 1100 - (Date.now() - ultimoPedido);
  if (espera > 0) await new Promise((ok) => setTimeout(ok, espera));
  ultimoPedido = Date.now();
  // viewbox + bounded: só resultados dentro da área de Uberaba
  const caixa = `${UBERABA.lon - 0.25},${UBERABA.lat + 0.25},${UBERABA.lon + 0.25},${UBERABA.lat - 0.25}`;
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&viewbox=${caixa}&bounded=1` +
    `&q=${encodeURIComponent(`${texto}, Uberaba, MG`)}`;
  const r = await fetch(url, { headers: { 'User-Agent': 'cityexplorer-tcc/1.0 (projeto academico)' } });
  if (!r.ok) throw Object.assign(new Error('O serviço de endereços não respondeu. Tente de novo.'), { status: 502 });
  const [p] = await r.json();
  return p ? { lat: Number(p.lat), lon: Number(p.lon), rotulo: p.display_name.split(',').slice(0, 2).join(',').trim(), classe: p.class } : null;
}
const distanciaM = (a, b) => {
  const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371000;
};

// GET /api/geocodificar?q=Rua Artur Machado, 100
// 1) Nominatim com o texto digitado; 2) se falhar, corrige o nome pela nossa
// lista de ruas (tolerante a erros) e tenta o Nominatim de novo com o número;
// 3) se ainda não achar o número, usa o meio da rua e avisa.
rotasGeocodificar.get('/', async (req, res, next) => {
  try {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 3 || q.length > 150) return res.status(400).json({ erro: 'Digite um endereço de 3 a 150 caracteres.' });
    const numero = q.match(/\b\d{1,5}\b/)?.[0];
    const ajuste = ' Se precisar, ajuste em "Escolher no mapa".';
    // O OpenStreetMap tem poucos números de casa em Uberaba: quando o Nominatim
    // devolve a via (classe highway), o ponto é a rua, não a casa — e avisamos.
    const responder = (achado, nome) => {
      const soRua = achado.classe === 'highway';
      res.json({
        lat: achado.lat, lon: achado.lon, rotulo: nome ?? achado.rotulo, aproximado: soRua || undefined,
        aviso: soRua && numero ? `O mapa não tem o número ${numero} desta rua; usei um ponto da ${nome ?? achado.rotulo.split(',')[0]}.${ajuste}` : undefined,
      });
    };

    const direto = await nominatim(q);
    if (direto) return responder(direto);

    // nome com erro de digitação (de quem digita ou no próprio mapa): corrige pela nossa lista
    const [rua] = await procurarNoBanco(q, 1, 0.6);
    if (!rua) return res.status(404).json({ erro: 'Não encontrei esse endereço em Uberaba. Tente só o nome da rua ou escolha no mapa.' });
    if (rua.tipo === 'rua') {
      const corrigido = await nominatim(numero ? `${rua.nome}, ${numero}` : rua.nome);
      if (corrigido && distanciaM(corrigido, rua) < 3000) return responder(corrigido, rua.nome);
    }
    res.json({ lat: rua.lat, lon: rua.lon, rotulo: rua.nome, aproximado: true,
      aviso: `${numero ? `Não achei o número ${numero}; c` : 'C'}oloquei o ponto no meio da ${rua.nome}.${ajuste}` });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ erro: e.message });
    next(e);
  }
});
