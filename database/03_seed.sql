-- =====================================================================
-- CityExplorer — 03_seed.sql
-- DADOS FICTÍCIOS para teste. Nomes inventados; coordenadas aproximadas
-- na região central de Uberaba (MG). Não representam locais reais.
-- Referência usada nos testes: ponto do usuário em (-19.7480, -47.9320).
-- ---------------------------------------------------------------------
-- Os quatro bares foram montados para testar a busca composta
-- "bar pet-friendly perto de praça aberto agora":
--   Bar do Coreto     -> pet, perto de praça, aberto à noite   (É A RESPOSTA)
--   Boteco Vira-Lata  -> pet, aberto, mas LONGE de praça
--   Bar da Esquina    -> perto de praça, aberto, mas NÃO é pet
--   Choperia Matinal  -> pet, perto de praça, mas FECHA às 18:00
-- =====================================================================

-- Categorias ------------------------------------------------------------
INSERT INTO categorias (nome, tipo) VALUES
  ('Bar','estabelecimento'), ('Restaurante','estabelecimento'), ('Cafeteria','estabelecimento'),
  ('Pizzaria','estabelecimento'), ('Sorveteria','estabelecimento'), ('Lanchonete','estabelecimento'),
  ('Show','evento'), ('Feira','evento'), ('Festa','evento'), ('Exposição','evento');

-- Usuários (senha_hash fictícia; na API será gerada com bcrypt) ---------
INSERT INTO usuarios (nome, email, senha_hash, papel) VALUES
  ('Ana Teste',      'ana@teste.local',      'hash-ficticio', 'usuario'),
  ('Bruno Teste',    'bruno@teste.local',    'hash-ficticio', 'usuario'),
  ('Carla Teste',    'carla@teste.local',    'hash-ficticio', 'usuario'),
  ('Dono Teste',     'dono@teste.local',     'hash-ficticio', 'responsavel');

-- Pontos de interesse ---------------------------------------------------
INSERT INTO pontos_interesse (nome, tipo, descricao, localizacao) VALUES
  ('Praça Central',         'praca',  'Praça arborizada no centro',  ST_GeogFromText('POINT(-47.9318 -19.7476)')),
  ('Praça das Mangueiras',  'praca',  'Praça com coreto',            ST_GeogFromText('POINT(-47.9265 -19.7452)')),
  ('Parque do Lago',        'parque', 'Parque com pista de caminhada', ST_GeogFromText('POINT(-47.9410 -19.7560)')),
  ('Museu da Cidade',       'museu',  'Acervo histórico municipal',   ST_GeogFromText('POINT(-47.9335 -19.7490)'));

-- Estabelecimentos ------------------------------------------------------
-- (categoria pelo nome para o script ficar legível)
INSERT INTO estabelecimentos
  (nome, descricao, categoria_id, responsavel_id, endereco, faixa_preco, localizacao,
   pet_friendly, area_externa, wifi, acessivel)
VALUES
  ('Bar do Coreto', 'Bar com mesas na calçada de frente para a praça',
     (SELECT id FROM categorias WHERE nome='Bar'), 4, 'Rua Fictícia, 10', 2,
     ST_GeogFromText('POINT(-47.9269 -19.7455)'), TRUE,  TRUE,  FALSE, TRUE),
  ('Boteco Vira-Lata', 'Boteco que recebe pets, longe das praças',
     (SELECT id FROM categorias WHERE nome='Bar'), NULL, 'Av. Imaginária, 900', 1,
     ST_GeogFromText('POINT(-47.9420 -19.7400)'), TRUE,  FALSE, FALSE, FALSE),
  ('Bar da Esquina', 'Bar tradicional ao lado da Praça Central',
     (SELECT id FROM categorias WHERE nome='Bar'), NULL, 'Rua Exemplo, 22', 2,
     ST_GeogFromText('POINT(-47.9322 -19.7478)'), FALSE, TRUE,  TRUE,  TRUE),
  ('Choperia Matinal', 'Choperia diurna, pet-friendly, perto da praça',
     (SELECT id FROM categorias WHERE nome='Bar'), NULL, 'Rua Exemplo, 40', 2,
     ST_GeogFromText('POINT(-47.9313 -19.7473)'), TRUE,  TRUE,  FALSE, FALSE),
  ('Café Grão Mineiro', 'Cafeteria tranquila, boa para trabalhar',
     (SELECT id FROM categorias WHERE nome='Cafeteria'), NULL, 'Rua Teste, 5', 2,
     ST_GeogFromText('POINT(-47.9330 -19.7486)'), FALSE, FALSE, TRUE,  TRUE),
  ('Cafeteria do Museu', 'Café dentro do circuito cultural',
     (SELECT id FROM categorias WHERE nome='Cafeteria'), NULL, 'Rua Teste, 80', 3,
     ST_GeogFromText('POINT(-47.9338 -19.7493)'), FALSE, TRUE,  TRUE,  TRUE),
  ('Cantina da Nonna', 'Massas caseiras',
     (SELECT id FROM categorias WHERE nome='Restaurante'), NULL, 'Rua Modelo, 300', 3,
     ST_GeogFromText('POINT(-47.9290 -19.7505)'), FALSE, FALSE, TRUE,  TRUE),
  ('Restaurante Sabor do Cerrado', 'Comida mineira no almoço',
     (SELECT id FROM categorias WHERE nome='Restaurante'), NULL, 'Av. Modelo, 1200', 2,
     ST_GeogFromText('POINT(-47.9380 -19.7530)'), TRUE,  TRUE,  FALSE, TRUE),
  ('Pizzaria Forno a Lenha', 'Pizzas à noite',
     (SELECT id FROM categorias WHERE nome='Pizzaria'), NULL, 'Rua Demo, 77', 2,
     ST_GeogFromText('POINT(-47.9250 -19.7440)'), FALSE, TRUE,  TRUE,  FALSE),
  ('Sorveteria Gelato', 'Sorvetes artesanais',
     (SELECT id FROM categorias WHERE nome='Sorveteria'), NULL, 'Rua Demo, 15', 1,
     ST_GeogFromText('POINT(-47.9316 -19.7470)'), TRUE,  TRUE,  FALSE, TRUE),
  ('Lanchonete do Parque', 'Lanches rápidos ao lado do parque',
     (SELECT id FROM categorias WHERE nome='Lanchonete'), NULL, 'Rua do Parque, 3', 1,
     ST_GeogFromText('POINT(-47.9405 -19.7555)'), TRUE,  TRUE,  FALSE, TRUE),
  ('Bar Longe Demais', 'Fora do raio de 2 km (teste de raio)',
     (SELECT id FROM categorias WHERE nome='Bar'), NULL, 'Rodovia Fictícia, km 5', 1,
     ST_GeogFromText('POINT(-47.9700 -19.7800)'), TRUE,  TRUE,  FALSE, FALSE);

-- Horários (0=domingo ... 6=sábado) ------------------------------------
-- Bares noturnos: todos os dias 18:00–02:00 (atravessa a meia-noite)
INSERT INTO horarios_funcionamento (estabelecimento_id, dia_semana, abre, fecha)
SELECT e.id, d, '18:00', '02:00'
FROM estabelecimentos e, generate_series(0,6) d
WHERE e.nome IN ('Bar do Coreto','Boteco Vira-Lata','Bar da Esquina','Bar Longe Demais');
-- Choperia diurna: todos os dias 10:00–18:00
INSERT INTO horarios_funcionamento (estabelecimento_id, dia_semana, abre, fecha)
SELECT e.id, d, '10:00', '18:00'
FROM estabelecimentos e, generate_series(0,6) d WHERE e.nome = 'Choperia Matinal';
-- Cafeterias: segunda a sábado 07:00–19:00
INSERT INTO horarios_funcionamento (estabelecimento_id, dia_semana, abre, fecha)
SELECT e.id, d, '07:00', '19:00'
FROM estabelecimentos e, generate_series(1,6) d
WHERE e.nome IN ('Café Grão Mineiro','Cafeteria do Museu');
-- Restaurantes de almoço: todos os dias 11:00–15:00
INSERT INTO horarios_funcionamento (estabelecimento_id, dia_semana, abre, fecha)
SELECT e.id, d, '11:00', '15:00'
FROM estabelecimentos e, generate_series(0,6) d
WHERE e.nome IN ('Restaurante Sabor do Cerrado','Lanchonete do Parque');
-- Jantar: terça a domingo 18:30–23:30
INSERT INTO horarios_funcionamento (estabelecimento_id, dia_semana, abre, fecha)
SELECT e.id, d, '18:30', '23:30'
FROM estabelecimentos e, unnest(ARRAY[0,2,3,4,5,6]) d
WHERE e.nome IN ('Cantina da Nonna','Pizzaria Forno a Lenha');
-- Sorveteria: todos os dias 12:00–22:00
INSERT INTO horarios_funcionamento (estabelecimento_id, dia_semana, abre, fecha)
SELECT e.id, d, '12:00', '22:00'
FROM estabelecimentos e, generate_series(0,6) d WHERE e.nome = 'Sorveteria Gelato';

-- Eventos (datas relativas a hoje, para o seed nunca "vencer") ----------
INSERT INTO eventos (nome, descricao, categoria_id, estabelecimento_id, responsavel_id,
                     localizacao, inicio, fim, preco)
VALUES
  ('Samba no Coreto', 'Roda de samba ao vivo',
     (SELECT id FROM categorias WHERE nome='Show'),
     (SELECT id FROM estabelecimentos WHERE nome='Bar do Coreto'), 4,
     ST_GeogFromText('POINT(-47.9269 -19.7455)'),
     ((date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') + interval '2 days 20 hours') AT TIME ZONE 'America/Sao_Paulo'),
     ((date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') + interval '2 days 23 hours') AT TIME ZONE 'America/Sao_Paulo'), 15.00),
  ('Feira de Artesanato', 'Feira na praça aos domingos',
     (SELECT id FROM categorias WHERE nome='Feira'), NULL, NULL,
     ST_GeogFromText('POINT(-47.9318 -19.7476)'),
     ((date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') + interval '3 days 9 hours') AT TIME ZONE 'America/Sao_Paulo'),
     ((date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') + interval '3 days 14 hours') AT TIME ZONE 'America/Sao_Paulo'), 0),
  ('Exposição Memória da Cidade', 'Fotografias históricas',
     (SELECT id FROM categorias WHERE nome='Exposição'), NULL, NULL,
     ST_GeogFromText('POINT(-47.9335 -19.7490)'),
     ((date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') + interval '1 day 10 hours') AT TIME ZONE 'America/Sao_Paulo'),
     ((date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') + interval '20 days 17 hours') AT TIME ZONE 'America/Sao_Paulo'), 0);

-- Preferências informadas no cadastro (cold start) ---------------------
INSERT INTO preferencias_usuario (usuario_id, categoria_id, peso)
SELECT 1, id, 5 FROM categorias WHERE nome IN ('Bar','Show')
UNION ALL SELECT 2, id, 5 FROM categorias WHERE nome IN ('Cafeteria','Exposição')
UNION ALL SELECT 3, id, 4 FROM categorias WHERE nome IN ('Restaurante','Pizzaria');

-- Interações e avaliações ------------------------------------------------
INSERT INTO interacoes (usuario_id, estabelecimento_id, tipo)
SELECT 1, id, 'curtiu'  FROM estabelecimentos WHERE nome IN ('Bar do Coreto','Bar da Esquina')
UNION ALL SELECT 1, id, 'visitou' FROM estabelecimentos WHERE nome = 'Bar do Coreto'
UNION ALL SELECT 2, id, 'salvou'  FROM estabelecimentos WHERE nome = 'Café Grão Mineiro'
UNION ALL SELECT 3, id, 'visualizou' FROM estabelecimentos WHERE nome = 'Cantina da Nonna';

INSERT INTO interacoes (usuario_id, evento_id, tipo)
SELECT 1, id, 'salvou' FROM eventos WHERE nome = 'Samba no Coreto';

INSERT INTO avaliacoes (usuario_id, estabelecimento_id, nota, comentario)
SELECT 1, id, 5, 'Ótimo ambiente, aceitam meu cachorro' FROM estabelecimentos WHERE nome='Bar do Coreto'
UNION ALL SELECT 2, id, 4, 'Wi-Fi bom e silencioso' FROM estabelecimentos WHERE nome='Café Grão Mineiro';

-- Tudo o que este arquivo cria é FICTÍCIO: fica marcado para a tela avisar.
UPDATE estabelecimentos SET fonte = 'ficticio';
UPDATE pontos_interesse SET fonte = 'ficticio';
