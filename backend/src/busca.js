// Execução da busca no banco, compartilhada pela busca por filtros (Etapa 2)
// e pela busca em linguagem natural (Etapa 4). As duas chegam aqui com os
// MESMOS filtros já validados por validacao.js.
import { query } from './db.js';

export async function nomesDeCategorias() {
  const { rows } = await query("SELECT nome FROM categorias WHERE tipo = 'estabelecimento' ORDER BY nome");
  return rows.map((r) => r.nome);
}

/** Chama buscar_estabelecimentos() (Etapa 1) com filtros já validados. */
export async function executarBusca(f) {
  const { rows } = await query(
    `SELECT * FROM buscar_estabelecimentos(
       p_lat => $1, p_lon => $2, p_raio_m => $3, p_categoria => $4,
       p_pet_friendly => $5, p_area_externa => $6, p_wifi => $7, p_acessivel => $8,
       p_faixa_preco_max => $9, p_perto_de => $10, p_aberto_em => $11, p_limite => $12,
       p_aberto_hoje => $13, p_termos => $14)`,
    [f.lat, f.lon, f.raio, f.categoria ?? null,
     f.pet_friendly ?? null, f.area_externa ?? null, f.wifi ?? null, f.acessivel ?? null,
     f.preco_max ?? null, f.perto_de ?? null, f.aberto ?? null, f.limite,
     f.aberto_hoje ?? null, f.termos ?? null]
  );
  // O PostgreSQL devolve BIGINT como texto; a API usa números em todos os ids.
  return rows.map((r) => ({ ...r, id: Number(r.id) }));
}
