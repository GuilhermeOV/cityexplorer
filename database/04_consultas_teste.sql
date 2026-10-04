-- =====================================================================
-- CityExplorer — 04_consultas_teste.sql
-- Testes da Etapa 1. Ponto do usuário: (-19.7480, -47.9320).
-- Momento de teste: sábado, 10/10/2026, 21:00 (horário de Brasília).
-- =====================================================================
\pset footer off

\echo
\echo '=== Teste 1: tudo num raio de 2 km, do mais perto ao mais longe ==='
\echo '    Esperado: 11 estabelecimentos; "Bar Longe Demais" NÃO aparece.'
SELECT nome, categoria, distancia_m
FROM buscar_estabelecimentos(-19.7480, -47.9320, p_raio_m => 2000, p_limite => 50);

\echo
\echo '=== Teste 2: horário que atravessa a meia-noite ==='
\echo '    Esperado: Bar do Coreto aberto sábado 23:00 e domingo 01:00; fechado domingo 03:00.'
SELECT esta_aberto((SELECT id FROM estabelecimentos WHERE nome='Bar do Coreto'),
                   '2026-10-10 23:00-03') AS sabado_23h,
       esta_aberto((SELECT id FROM estabelecimentos WHERE nome='Bar do Coreto'),
                   '2026-10-11 01:00-03') AS domingo_01h,
       esta_aberto((SELECT id FROM estabelecimentos WHERE nome='Bar do Coreto'),
                   '2026-10-11 03:00-03') AS domingo_03h;

\echo
\echo '=== Teste 3: "bar pet-friendly perto de praça aberto agora" ==='
\echo '    Esperado: SÓ o Bar do Coreto.'
SELECT nome, distancia_m, aberto, ponto_proximo
FROM buscar_estabelecimentos(-19.7480, -47.9320,
        p_categoria    => 'Bar',
        p_pet_friendly => TRUE,
        p_perto_de     => 'praca',
        p_aberto_em    => '2026-10-10 21:00-03');

\echo
\echo '=== Teste 4: mesmo pedido às 15:00 ==='
\echo '    Esperado: SÓ a Choperia Matinal (os bares noturnos estão fechados).'
SELECT nome, distancia_m, aberto, ponto_proximo
FROM buscar_estabelecimentos(-19.7480, -47.9320,
        p_categoria    => 'Bar',
        p_pet_friendly => TRUE,
        p_perto_de     => 'praca',
        p_aberto_em    => '2026-10-10 15:00-03');

\echo
\echo '=== Teste 5: "cafeteria com wi-fi aberta de manhã" (segunda 09:00) ==='
\echo '    Esperado: Café Grão Mineiro e Cafeteria do Museu.'
SELECT nome, distancia_m, aberto
FROM buscar_estabelecimentos(-19.7480, -47.9320,
        p_categoria => 'Cafeteria', p_wifi => TRUE,
        p_aberto_em => '2026-10-12 09:00-03');

\echo
\echo '=== Teste 6: eventos dos próximos 7 dias num raio de 2 km ==='
\echo '    Esperado: os 3 eventos do seed.'
SELECT ev.nome, c.nome AS categoria,
       to_char(ev.inicio AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI') AS inicio,
       ST_Distance(ev.localizacao, ST_GeogFromText('POINT(-47.9320 -19.7480)'))::int AS distancia_m
FROM eventos ev JOIN categorias c ON c.id = ev.categoria_id
WHERE ev.fim >= now() AND ev.inicio <= now() + interval '7 days'
  AND ST_DWithin(ev.localizacao, ST_GeogFromText('POINT(-47.9320 -19.7480)'), 2000)
ORDER BY ev.inicio;

\echo
\echo '=== Teste 7: o índice espacial está sendo usado? ==='
\echo '    Esperado: aparecer "idx_estabelecimentos_localizacao" no plano.'
SET enable_seqscan = off;
EXPLAIN (COSTS OFF)
SELECT id FROM estabelecimentos
WHERE ST_DWithin(localizacao, ST_GeogFromText('POINT(-47.9320 -19.7480)'), 2000);
RESET enable_seqscan;

\echo
\echo '=== Teste 8: regras de integridade (devem FALHAR de propósito) ==='
\set ON_ERROR_STOP off
\echo '--- nota 7 (fora de 1 a 5):'
INSERT INTO avaliacoes (usuario_id, estabelecimento_id, nota) VALUES (3, 1, 7);
\echo '--- interação sem alvo:'
INSERT INTO interacoes (usuario_id, tipo) VALUES (1, 'curtiu');
\echo '--- e-mail repetido:'
INSERT INTO usuarios (nome, email, senha_hash) VALUES ('X', 'ana@teste.local', 'x');
