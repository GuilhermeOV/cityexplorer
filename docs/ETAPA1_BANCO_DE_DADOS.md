# Etapa 1 — Banco de dados

## O que foi feito
- Modelagem de 9 tabelas no PostgreSQL 16 com PostGIS 3.4 (`database/01_schema.sql`).
- Diagrama Entidade-Relacionamento gerado a partir do banco real (`docs/der.png`, `docs/der.dot`).
- Função `esta_aberto`: responde se um estabelecimento está aberto em um momento, inclusive em horários que atravessam a meia-noite.
- Função `buscar_estabelecimentos`: a "lista fechada de filtros" que o modelo de linguagem vai preencher na Etapa 4.
- Dados fictícios de teste em Uberaba (`database/03_seed.sql`).
- 8 testes com resultado esperado documentado (`database/04_consultas_teste.sql`); saída em `docs/resultado_testes_etapa1.txt`.

## Resultado dos testes
| # | Teste | Resultado |
|---|---|---|
| 1 | Raio de 2 km ordenado por distância | OK — 11 locais; o local a ~4 km ficou de fora |
| 2 | Horário que atravessa a meia-noite | OK — aberto sáb. 23h e dom. 01h; fechado dom. 03h |
| 3 | "bar pet-friendly perto de praça aberto agora" (sáb. 21h) | OK — só o Bar do Coreto |
| 4 | Mesmo pedido às 15h | OK — só a Choperia Matinal |
| 5 | "cafeteria com wi-fi aberta de manhã" | OK — as duas cafeterias |
| 6 | Eventos dos próximos 7 dias em 2 km | OK — 3 eventos |
| 7 | Uso do índice espacial GIST | OK — Index Scan no índice espacial |
| 8 | Regras de integridade (nota fora de 1–5, interação sem alvo, e-mail repetido) | OK — as três inserções foram recusadas |
