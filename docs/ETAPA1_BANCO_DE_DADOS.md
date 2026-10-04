# Etapa 1 — Banco de dados

## O que foi feito
- Modelagem de 9 tabelas no PostgreSQL com PostGIS (`database/01_schema.sql`).
- Diagrama Entidade-Relacionamento gerado a partir do banco real (`docs/der.png`, `docs/der.dot`).
- Função `esta_aberto`: responde se um estabelecimento está aberto em um momento, inclusive em horários que atravessam a meia-noite.
- Função `buscar_estabelecimentos`: a "lista fechada de filtros" que o modelo de linguagem vai preencher na Etapa 4.
- Dados fictícios de teste em Uberaba (`database/03_seed.sql`).
- 8 testes com resultado esperado documentado (`database/04_consultas_teste.sql`).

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

## Ambientes em que os testes foram executados
| Ambiente | Versões | Saída |
|---|---|---|
| Ambiente de desenvolvimento assistido (Linux) | PostgreSQL 16.15 + PostGIS 3.4.2 | `docs/resultado_testes_etapa1.txt` |
| Máquina do autor (Windows) | PostgreSQL 18.6 + PostGIS 3.6.2 | `docs/resultado_testes_etapa1_windows.txt` |

Os resultados foram idênticos nos dois ambientes. Versões de referência do projeto: **PostgreSQL 18 + PostGIS 3.6**.
Na saída do Windows, os acentos aparecem trocados ("Caf├®") porque o console usa a página de código 850; os dados gravados no banco estão corretos (UTF-8).
