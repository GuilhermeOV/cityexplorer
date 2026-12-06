-- =====================================================================
-- CityExplorer — 10_reivindicacoes.sql
-- "Este lugar é meu": o responsável por um estabelecimento que já está no
-- CityExplorer (importado do OpenStreetMap ou achado na web) pede a posse
-- do cadastro. O administrador aprova ou recusa; aprovado, o lugar passa a
-- ser do responsável, que pode editar horários, atributos e eventos.
-- Pode rodar mais de uma vez.
-- =====================================================================
CREATE TABLE IF NOT EXISTS reivindicacoes (
    id                 BIGSERIAL PRIMARY KEY,
    estabelecimento_id BIGINT      NOT NULL REFERENCES estabelecimentos(id) ON DELETE CASCADE,
    usuario_id         BIGINT      NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    mensagem           TEXT,                            -- como confirmar que a pessoa é mesmo a responsável
    status             VARCHAR(12) NOT NULL DEFAULT 'pendente'
                       CHECK (status IN ('pendente', 'aprovada', 'recusada')),
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now(),
    decidido_em        TIMESTAMPTZ,
    decidido_por       BIGINT      REFERENCES usuarios(id) ON DELETE SET NULL
);
-- no máximo um pedido pendente da mesma pessoa para o mesmo lugar
CREATE UNIQUE INDEX IF NOT EXISTS idx_reivindicacao_pendente
    ON reivindicacoes (estabelecimento_id, usuario_id) WHERE status = 'pendente';
