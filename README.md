# CityExplorer

Aplicativo multiplataforma (mobile e web) para descoberta de estabelecimentos, eventos e pontos de interesse em cidades de médio porte, com busca em linguagem natural, recomendação personalizada e geração de roteiros baseados em inteligência artificial.

TCC — Sistemas de Informação — Universidade de Uberaba (Uniube) — Guilherme de Oliveira Vital (RA 5160116)

## Estrutura do repositório

| Pasta | Conteúdo | Tecnologia |
|---|---|---|
| `backend/` | API REST: regras de negócio, integração com IA e banco | Node.js |
| `mobile/` | Aplicativo para Android e iOS | React Native |
| `web/` | Versão web e painel administrativo | React.js |
| `database/` | Scripts do banco de dados geoespacial | PostgreSQL + PostGIS |
| `docs/` | Diagramas e documentação técnica | — |

## Andamento (roadmap)

- [x] Etapa 0 — Preparação: repositório e estrutura de pastas
- [x] Etapa 1 — Banco de dados: modelagem, DER, criação das tabelas e consultas geoespaciais
- [ ] Etapa 2 — API base (CRUD de estabelecimentos e eventos)
- [ ] Etapa 3 — Frontend base (mapa, lista e filtros)
- [ ] Etapa 4 — Busca em linguagem natural (LLM + RAG)
- [ ] Etapa 5 — Recomendação híbrida
- [ ] Etapa 6 — Geração de roteiros
- [ ] Etapa 7 — Painel administrativo
- [ ] Etapa 8 — Testes e validação

## Como criar o banco localmente

Requisitos: PostgreSQL 14+ com a extensão PostGIS 3+ (versões de referência do projeto: PostgreSQL 18 e PostGIS 3.6).

```bash
createdb cityexplorer
psql -d cityexplorer -f database/01_schema.sql
psql -d cityexplorer -f database/02_funcoes.sql
psql -d cityexplorer -f database/03_seed.sql
psql -d cityexplorer -f database/04_consultas_teste.sql
```

Os dados de `03_seed.sql` são **fictícios**, criados apenas para teste. As coordenadas ficam na região central de Uberaba (MG) e são aproximadas.
