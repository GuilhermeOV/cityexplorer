-- =====================================================================
-- CityExplorer — 11_ruas.sql
-- Ruas e bairros de Uberaba (OpenStreetMap, © colaboradores, ODbL) para o
-- autocompletar do "ponto de partida": a pessoa digita parte do nome e
-- escolhe na lista. A política do Nominatim não permite autocompletar com
-- o serviço público, então a lista fica no nosso banco (carregada uma vez
-- por scripts/importar-ruas.js). Pode rodar mais de uma vez.
-- =====================================================================
CREATE TABLE IF NOT EXISTS ruas (
    id          SERIAL PRIMARY KEY,
    nome        TEXT        NOT NULL,
    tipo        VARCHAR(10) NOT NULL DEFAULT 'rua' CHECK (tipo IN ('rua', 'bairro')),
    localizacao GEOGRAPHY(Point, 4326) NOT NULL,     -- ponto central dos trechos da rua
    UNIQUE (nome, tipo)
);
CREATE INDEX IF NOT EXISTS idx_ruas_nome_trgm ON ruas USING GIN (f_norm(nome) gin_trgm_ops);
