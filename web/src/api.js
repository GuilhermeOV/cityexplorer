// Comunicação com a API (Etapa 2). Em desenvolvimento, o Vite repassa /api
// para http://localhost:3000.
const BASE = import.meta.env.VITE_API_URL ?? '/api';

async function pedir(caminho) {
  const r = await fetch(BASE + caminho);
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = corpo.detalhes?.join('; ') || corpo.erro || `Erro ${r.status}`;
    throw new Error(msg);
  }
  return corpo;
}

// Converte o estado da tela nos parâmetros que a API entende.
export function montarParametros(origem, f) {
  const p = new URLSearchParams({ lat: origem.lat, lon: origem.lon, raio: f.raio, limite: 50 });
  if (f.categoria) p.set('categoria', f.categoria);
  for (const b of ['pet_friendly', 'area_externa', 'wifi', 'acessivel']) if (f[b]) p.set(b, 'true');
  if (f.perto_praca) p.set('perto_de', 'praca');
  if (f.aberto) p.set('aberto', f.momento ? new Date(f.momento).toISOString() : 'agora');
  return p;
}

export const buscarLugares = (origem, filtros) => pedir(`/estabelecimentos/busca?${montarParametros(origem, filtros)}`);
export const buscarDetalhes = (id) => pedir(`/estabelecimentos/${id}`);
export const buscarCategorias = () => pedir('/categorias');
export const buscarPontos = (o, raio) => pedir(`/pontos-interesse?lat=${o.lat}&lon=${o.lon}&raio=${raio}`);
