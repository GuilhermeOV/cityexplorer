-- =====================================================================
-- CityExplorer — 09_balada.sql
-- Nova categoria "Balada" (boates, casas noturnas, danceterias).
-- Motivo: testando o app, o pedido "balada" virava "bar" porque essa
-- categoria não existia, e baladas reais de Uberaba não apareciam.
-- Pode rodar mais de uma vez.
-- =====================================================================
INSERT INTO categorias (nome, tipo) VALUES ('Balada', 'estabelecimento')
ON CONFLICT (nome, tipo) DO NOTHING;
