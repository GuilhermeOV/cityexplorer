-- =====================================================================
-- CityExplorer — 08_web_e_aprendizado.sql
--
-- 1) Nova origem 'web': lugares reais de Uberaba encontrados pela IA numa
--    pesquisa na web ("Procurar na web"), sempre com a fonte guardada.
-- 2) buscas_web: guarda o resultado de cada pesquisa na web, para que a
--    mesma pergunta não seja paga duas vezes (cache) e para limitar o gasto.
-- 3) buscas: histórico do que cada usuário pesquisou. É o "aprendizado
--    pelas buscas": categorias e termos pesquisados entram no perfil de
--    interesses usado pela recomendação, pesando mais quando são recentes.
-- Pode rodar mais de uma vez.
-- =====================================================================
ALTER TABLE estabelecimentos DROP CONSTRAINT IF EXISTS estabelecimentos_fonte_check;
ALTER TABLE estabelecimentos ADD CONSTRAINT estabelecimentos_fonte_check
  CHECK (fonte IN ('ficticio', 'openstreetmap', 'painel', 'web'));

CREATE TABLE IF NOT EXISTS buscas_web (
    id           BIGSERIAL PRIMARY KEY,
    texto_norm   TEXT        NOT NULL,          -- pedido normalizado (minúsculo, sem acento)
    usuario_id   BIGINT      REFERENCES usuarios(id) ON DELETE SET NULL,
    resultado    JSONB       NOT NULL,          -- lugares encontrados e fontes
    custo_usd    NUMERIC(8,4) NOT NULL DEFAULT 0,
    criado_em    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_buscas_web_texto ON buscas_web (texto_norm, criado_em DESC);

CREATE TABLE IF NOT EXISTS buscas (
    id           BIGSERIAL PRIMARY KEY,
    usuario_id   BIGINT      NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    texto        TEXT        NOT NULL,
    filtros      JSONB       NOT NULL,          -- o que a IA entendeu (categoria, termos...)
    n_resultados INTEGER     NOT NULL DEFAULT 0,
    criado_em    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_buscas_usuario ON buscas (usuario_id, criado_em DESC);
