-- =====================================================================
-- CityExplorer — 07_busca_ampla.sql  (migração para bancos já existentes)
--
-- Prepara o banco para pedidos amplos, como "barzinho aberto hoje que
-- tenha chopp de vinho":
--   * tags / especialidades: o que o lugar serve ou oferece;
--   * fontes_info / enriquecido_em: de onde veio cada informação e quando;
--   * origem_horario: se o horário veio do OpenStreetMap, da web ou do painel.
-- Num banco criado do zero com o 01_schema.sql novo, as colunas já existem.
-- Depois deste script, rode de novo o 02_funcoes.sql.
-- =====================================================================
ALTER TABLE estabelecimentos ADD COLUMN IF NOT EXISTS tags           TEXT[]      NOT NULL DEFAULT '{}';
ALTER TABLE estabelecimentos ADD COLUMN IF NOT EXISTS especialidades TEXT;
ALTER TABLE estabelecimentos ADD COLUMN IF NOT EXISTS instagram      VARCHAR(200);
ALTER TABLE estabelecimentos ADD COLUMN IF NOT EXISTS site           VARCHAR(300);
ALTER TABLE estabelecimentos ADD COLUMN IF NOT EXISTS fontes_info    JSONB       NOT NULL DEFAULT '[]';
ALTER TABLE estabelecimentos ADD COLUMN IF NOT EXISTS enriquecido_em TIMESTAMPTZ;
ALTER TABLE estabelecimentos ADD COLUMN IF NOT EXISTS origem_horario VARCHAR(20);
CREATE INDEX IF NOT EXISTS idx_estabelecimentos_tags ON estabelecimentos USING GIN (tags);

-- origem dos horários que já existem
UPDATE estabelecimentos e SET origem_horario = e.fonte
 WHERE origem_horario IS NULL
   AND EXISTS (SELECT 1 FROM horarios_funcionamento h WHERE h.estabelecimento_id = e.id);
