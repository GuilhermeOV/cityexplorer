// GET /api/geocodificar?q=Rua Artur Machado, 100
// Transforma um endereço digitado em coordenadas, para usar como ponto de
// partida quando a localização do navegador é imprecisa (computadores sem GPS
// estimam a posição pelo IP e pelas redes Wi-Fi). Usa o Nominatim, serviço do
// OpenStreetMap, sempre restrito a Uberaba-MG e respeitando a política de uso
// (identificação do aplicativo e no máximo 1 pedido por segundo).
import { Router } from 'express';

export const rotasGeocodificar = Router();

const UBERABA = { lat: -19.7472, lon: -47.9318 };
let ultimoPedido = 0;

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
