-- =====================================================================
-- CityExplorer — 06_dados_reais.sql  (migração para bancos já existentes)
--
-- Acrescenta a coluna "fonte", que separa o que é REAL do que é FICTÍCIO:
--   'ficticio'      dados de teste criados em 03_seed.sql (com gabarito)
--   'openstreetmap' lugares reais de Uberaba importados do OpenStreetMap
--   'painel'        cadastrados pelos responsáveis no painel
-- Num banco criado do zero com o 01_schema.sql novo, estas colunas já
-- existem; este script pode rodar mesmo assim (não faz nada repetido).
-- Depois dele, rode de novo o 02_funcoes.sql e o importador:
--   cd backend && npm run importar:osm
-- =====================================================================

ALTER TABLE estabelecimentos ADD COLUMN IF NOT EXISTS fonte VARCHAR(20) NOT NULL DEFAULT 'painel';
ALTER TABLE estabelecimentos ADD COLUMN IF NOT EXISTS osm_id VARCHAR(30);
ALTER TABLE pontos_interesse ADD COLUMN IF NOT EXISTS fonte VARCHAR(20) NOT NULL DEFAULT 'painel';
ALTER TABLE pontos_interesse ADD COLUMN IF NOT EXISTS osm_id VARCHAR(30);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'estabelecimentos_fonte_check') THEN
    ALTER TABLE estabelecimentos ADD CONSTRAINT estabelecimentos_fonte_check CHECK (fonte IN ('ficticio', 'openstreetmap', 'painel'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pontos_interesse_fonte_check') THEN
    ALTER TABLE pontos_interesse ADD CONSTRAINT pontos_interesse_fonte_check CHECK (fonte IN ('ficticio', 'openstreetmap', 'painel'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'estabelecimentos_osm_id_key') THEN
    ALTER TABLE estabelecimentos ADD CONSTRAINT estabelecimentos_osm_id_key UNIQUE (osm_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pontos_interesse_osm_id_key') THEN
    ALTER TABLE pontos_interesse ADD CONSTRAINT pontos_interesse_osm_id_key UNIQUE (osm_id);
  END IF;
END $$;

-- Os registros do 03_seed.sql são fictícios.
UPDATE estabelecimentos SET fonte = 'ficticio'
 WHERE osm_id IS NULL AND nome IN ('Bar do Coreto', 'Boteco Vira-Lata', 'Bar da Esquina', 'Choperia Matinal',
   'Café Grão Mineiro', 'Cafeteria do Museu', 'Cantina da Nonna', 'Restaurante Sabor do Cerrado',
   'Pizzaria Forno a Lenha', 'Sorveteria Gelato', 'Lanchonete do Parque', 'Bar Longe Demais');
UPDATE pontos_interesse SET fonte = 'ficticio'
 WHERE osm_id IS NULL AND nome IN ('Praça Central', 'Praça das Mangueiras', 'Parque do Lago', 'Museu da Cidade');
