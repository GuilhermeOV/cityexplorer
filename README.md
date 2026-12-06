# CityExplorer

Aplicativo multiplataforma (mobile e web) para descoberta de estabelecimentos, eventos e pontos de interesse em cidades de médio porte, com busca em linguagem natural, recomendação personalizada e geração de roteiros baseados em inteligência artificial.

TCC — Sistemas de Informação — Universidade de Uberaba (Uniube) — Guilherme de Oliveira Vital (RA 5160116)

## Estrutura do repositório

| Pasta | Conteúdo | Tecnologia |
|---|---|---|
| `backend/` | API REST: regras de negócio, integração com IA e banco | Node.js |
| `mobile/` | Aplicativo para Android e iOS (versão mínima) | React Native + Expo |
| `web/` | Versão web e painel administrativo | React.js + Leaflet (OpenStreetMap) |
| `database/` | Scripts do banco de dados geoespacial | PostgreSQL + PostGIS |
| `docs/` | Diagramas e documentação técnica | — |

## Andamento (roadmap)

- [x] Etapa 0 — Preparação: repositório e estrutura de pastas
- [x] Etapa 1 — Banco de dados: modelagem, DER, criação das tabelas e consultas geoespaciais
- [x] Etapa 2 — API base (busca com filtros validados, detalhes, eventos, CRUD) com testes automáticos
- [x] Etapa 3 — Frontend web base (mapa, lista, filtros e detalhes); app mobile fica para depois da IA
- [x] Etapa 4 — Busca em linguagem natural (LLM com saída estruturada + reserva por regras)
- [x] Etapa 5 — Recomendação híbrida ponderada (conteúdo + colaborativa + qualidade + contexto)
- [x] Etapa 6 — Geração de roteiros (heurística gulosa do problema de orientação + texto pela IA)
- [x] Etapa 7 — Login (bcrypt + JWT) e painel administrativo (locais, horários e eventos)
- [x] Etapa 8 — Testes e validação (28 testes automáticos + avaliação da busca em linguagem natural)

## Como criar o banco localmente

Requisitos: PostgreSQL 14+ com a extensão PostGIS 3+ (versões de referência do projeto: PostgreSQL 18 e PostGIS 3.6).

```bash
createdb cityexplorer
psql -d cityexplorer -f database/01_schema.sql
psql -d cityexplorer -f database/02_funcoes.sql
psql -d cityexplorer -f database/03_seed.sql
psql -d cityexplorer -f database/04_consultas_teste.sql
psql -d cityexplorer -f database/05_autenticacao.sql   # senhas de teste (Etapa 7)
psql -d cityexplorer -f database/06_dados_reais.sql    # coluna "fonte" (real x fictício)
psql -d cityexplorer -f database/07_busca_ampla.sql     # tags, especialidades e fontes
psql -d cityexplorer -f database/08_web_e_aprendizado.sql  # tabelas buscas e buscas_web
cd backend && npm run importar:osm                     # lugares reais de Uberaba (OpenStreetMap)
npm run banco:teste                                    # banco separado dos testes automáticos
```

O banco junta dois tipos de dados, sempre identificados pela coluna `fonte`:

- **Reais** (`fonte = 'openstreetmap'`): 89 estabelecimentos e 96 pontos de interesse de Uberaba importados do OpenStreetMap (© colaboradores do OpenStreetMap, licença ODbL). O retrato usado fica em `database/dados/osm_uberaba_2026-11-29.json`; `npm run importar:osm -- --atualizar` baixa uma versão nova. Só é gravado o que a fonte informa: quase nenhum lugar real traz horário, pet, Wi-Fi ou área externa, e a tela mostra "Horário não informado" nesses casos.
- **Fictícios** (`fonte = 'ficticio'`): os 12 estabelecimentos e 4 pontos de `03_seed.sql`, criados com gabarito para os testes. Aparecem na tela com o selo **FICTÍCIO**.

Os testes automáticos (`npm test`) usam um banco separado, `cityexplorer_teste`, que só tem os dados fictícios (crie com `npm run banco:teste`). O `04_consultas_teste.sql` também deve ser rodado nesse banco.

## Como rodar a API e a tela web (Etapas 2 e 3)

Requisitos: Node.js 20+ e o banco criado como acima.

```bash
# se o banco foi criado antes da Etapa 2, atualize a função de busca:
psql -d cityexplorer -f database/02_funcoes.sql

# API (terminal 1)
cd backend
cp .env.example .env        # edite e coloque a senha do postgres
npm install
npm test                    # 32 testes automáticos (sem gastar créditos de IA)
npm run avaliar             # avalia a busca em linguagem natural (20 pedidos; -- --todos: 30)
npm start                   # http://localhost:3000/api/saude

# Tela web (terminal 2)
cd web
npm install
npm run dev                 # abra http://localhost:5173
```

## Busca em linguagem natural (Etapa 4)

`POST /api/busca-natural` com `{ "texto": "bar que aceite pet perto de praça aberto agora", "lat": -19.748, "lon": -47.932 }`.

O texto é convertido em filtros pelo modelo de linguagem (Claude Haiku, via API da Anthropic, com saída estruturada). Os filtros passam pela mesma validação da busca comum e só então vão ao banco: a IA nunca escreve SQL nem inventa lugares. Sem `ANTHROPIC_API_KEY` no `backend/.env`, ou se a chamada falhar, um interpretador por palavras-chave assume, e a busca continua funcionando.

## Recomendação personalizada (Etapa 5)

`GET /api/recomendacoes?lat=-19.748&lon=-47.932&raio=5000` (com o token de login; o usuário vem do token) devolve os lugares em ordem de pontuação, cada um com o motivo ("Combina com seu gosto por bar") e as quatro notas que compõem a pontuação:

| Componente | O que mede | Peso (usuário novo → experiente) |
|---|---|---|
| Conteúdo | semelhança com as preferências do cadastro e com os lugares curtidos | 0,55 → 0,40 |
| Colaborativo | o que usuários de gosto parecido curtiram | 0 → 0,25 |
| Qualidade | média bayesiana das notas e popularidade | 0,15 |
| Contexto | distância e se está aberto agora | 0,30 → 0,20 |

O peso colaborativo cresce até 10 interações do usuário: é assim que o sistema trata o cold start. `POST /api/interacoes` registra curtidas e visualizações, e `PUT /api/eu/preferencias` grava as preferências do cadastro. Na tela web, a aba **Para você** mostra as recomendações e permite curtir.

## Roteiros (Etapa 6)

`POST /api/roteiros` (com o token de login) e `{ "lat": -19.748, "lon": -47.932, "inicio": "2026-12-05T19:00:00-03:00", "duracao_min": 180, "max_paradas": 4 }`.

1. A recomendação (Etapa 5) dá uma nota a cada lugar num raio de 3 km.
2. O PostGIS calcula a distância entre todos eles; a caminhada é estimada a 4,5 km/h com fator 1,3 para as ruas.
3. Uma heurística gulosa escolhe, a cada passo, o lugar de melhor "nota ÷ custo da caminhada" que esteja aberto na chegada e na saída (função `esta_aberto` do banco) e caiba no tempo restante, com no máximo uma refeição e penalidade para categorias repetidas.
4. O modelo de linguagem só **escreve** o texto do roteiro com os dados das paradas escolhidas (RAG). A resposta é conferida: se citar paradas diferentes das planejadas, é descartada e entra um texto automático.

## Login e painel administrativo (Etapa 7)

- Senhas guardadas só como hash **bcrypt**; o login devolve um **token JWT** (8 horas) assinado com `JWT_SECRET` do `backend/.env`.
- Perfis: **usuário** (busca, recomendações e roteiros), **responsável** (painel: cadastra e edita os próprios locais, horários e eventos) e **administrador** (edita tudo). Ninguém se cadastra como administrador pela API.
- Recomendações, curtidas, preferências e roteiros usam o usuário do token, nunca um id enviado pela tela.
- Contas de teste (senha `teste123`, criada por `05_autenticacao.sql`): `ana@teste.local`, `bruno@teste.local`, `carla@teste.local` (usuários), `dono@teste.local` (responsável pelo Bar do Coreto) e `admin@teste.local`.

| Rota | Quem pode |
|---|---|
| `POST /api/auth/cadastro`, `POST /api/auth/login` | qualquer pessoa |
| `GET /api/recomendacoes`, `POST /api/interacoes`, `GET/PUT /api/eu/preferencias`, `POST /api/roteiros` | logado |
| `GET /api/estabelecimentos/meus`, `POST/PUT/DELETE /api/estabelecimentos`, `PUT /api/estabelecimentos/:id/horarios`, `GET /api/eventos/meus`, `POST/PUT/DELETE /api/eventos` | responsável (só os seus) e administrador |

## App mobile (React Native + Expo)

Versão mínima com busca em linguagem natural, lista de resultados e detalhes, usando a mesma API da versão web.

```bash
cd mobile
npm install
npx expo start          # mostra um QR code
```

1. Instale o app **Expo Go** no celular (Play Store ou App Store).
2. Deixe a API rodando no computador (`npm start` em `backend/`) e o celular **na mesma rede Wi-Fi**.
3. Leia o QR code com o Expo Go (Android) ou com a câmera (iPhone).

O app descobre sozinho o endereço do computador e chama a API na porta 3000. Se o Windows perguntar, permita o Node.js nas redes privadas do firewall. Para fixar outro endereço, crie `mobile/.env` com `EXPO_PUBLIC_API_URL=http://SEU_IP:3000/api`. Sem celular, `npm run web` abre o app no navegador.

## Entregas da disciplina (Atividade 06 — Projetos Integrados II)

Em `entregas/`: artigo científico final, documentação técnica com manual do usuário e apresentação da defesa. As figuras ficam em `docs/` (diagramas em HTML/SVG renderizados para PNG e telas em `docs/telas/`).

## Busca ampla, pesquisa na web e aprendizado (pós-entrega)

- **Termos livres e "aberto hoje":** "barzinho aberto hoje com chopp de vinho" vira categoria Bar + aberto hoje + termo "chopp de vinho", procurado nas especialidades (tags), no nome e na descrição (`07_busca_ampla.sql`).
- **Enriquecimento pela web:** `node scripts/enriquecer.js --orcamento 1.3` pesquisa cada lugar real (ferramenta web_search da API da Anthropic, 1 pesquisa por lugar) e grava horários, especialidades, atributos, Instagram e as **fontes** com a data. Resultado em 06/12/2026: 64 de 88 lugares completados; lugares reais com horário passaram de 3 para 43; custo US$ 1,14.
- **Procurar na web:** `POST /api/busca-web` (com login) encontra lugares reais de Uberaba para o pedido, com fonte; os novos são localizados pelo Nominatim e gravados com fonte `web`. Cache de 7 dias e limite diário (`WEB_BUSCAS_POR_DIA`, padrão 15) (`08_web_e_aprendizado.sql`).
- **Aprendizado:** as buscas do usuário logado entram no perfil de interesses (categorias, termos e atributos, com peso que cai com o tempo, exp(−dias/30)) usado pela recomendação; a aba Para você mostra "O que eu aprendi sobre você".
- **Avaliação:** `npm run avaliar -- --todos` (30 pedidos, sendo 10 amplos): LLM 29/30 (97%), regras 25/30 (83%) — ver `docs/resultado_avaliacao_busca_v2.txt`.

Para atualizar um banco existente: `node scripts/migrar.js 07_busca_ampla.sql 08_web_e_aprendizado.sql 02_funcoes.sql` e `npm run banco:teste`.
