-- =====================================================================
-- CityExplorer — 01_schema.sql
-- Criação das tabelas do banco de dados geoespacial (PostgreSQL + PostGIS)
-- =====================================================================
-- Convenção: toda localização é guardada como GEOGRAPHY(Point, 4326).
--   * 4326 = sistema de coordenadas WGS 84, o mesmo do GPS (latitude/longitude).
--   * GEOGRAPHY (e não GEOMETRY) faz o PostGIS calcular distâncias em METROS
--     sobre a superfície da Terra, sem precisar converter graus em metros.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS postgis;

-- ---------------------------------------------------------------------
-- USUÁRIOS
-- Quem usa o sistema. O campo "papel" separa o usuário final do
-- responsável por estabelecimentos/eventos (que usa o painel admin).
-- ---------------------------------------------------------------------
CREATE TABLE usuarios (
    id            BIGSERIAL PRIMARY KEY,
    nome          VARCHAR(120)  NOT NULL,
    email         VARCHAR(160)  NOT NULL UNIQUE,
    senha_hash    VARCHAR(255)  NOT NULL,            -- nunca a senha em texto puro
    papel         VARCHAR(20)   NOT NULL DEFAULT 'usuario'
                  CHECK (papel IN ('usuario', 'responsavel', 'admin')),
    criado_em     TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- CATEGORIAS
-- Lista fechada de categorias (bar, cafeteria, show...). É esta lista
-- que o modelo de linguagem usa ao transformar o pedido em filtros, e é
-- também uma das "características" usadas pela recomendação por conteúdo.
-- ---------------------------------------------------------------------
CREATE TABLE categorias (
    id     SERIAL PRIMARY KEY,
    nome   VARCHAR(60) NOT NULL,
    tipo   VARCHAR(20) NOT NULL CHECK (tipo IN ('estabelecimento', 'evento')),
    UNIQUE (nome, tipo)
);

-- ---------------------------------------------------------------------
-- PREFERÊNCIAS DO USUÁRIO
-- Preenchida no cadastro (elicitação de preferências). É o que permite
-- recomendar para um usuário novo, sem histórico: a solução do cold start.
-- ---------------------------------------------------------------------
CREATE TABLE preferencias_usuario (
    usuario_id    BIGINT   NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    categoria_id  INT      NOT NULL REFERENCES categorias(id),
    peso          SMALLINT NOT NULL DEFAULT 3 CHECK (peso BETWEEN 1 AND 5),
    PRIMARY KEY (usuario_id, categoria_id)
);

-- ---------------------------------------------------------------------
-- ESTABELECIMENTOS
-- Bares, restaurantes, cafeterias etc. Os atributos de contexto viram
-- colunas booleanas explícitas: assim cada filtro que a IA pode devolver
-- corresponde a uma coluna conhecida (lista fechada de filtros).
-- ---------------------------------------------------------------------
CREATE TABLE estabelecimentos (
    id              BIGSERIAL PRIMARY KEY,
    nome            VARCHAR(150) NOT NULL,
    descricao       TEXT,
    categoria_id    INT          NOT NULL REFERENCES categorias(id),
    responsavel_id  BIGINT       REFERENCES usuarios(id) ON DELETE SET NULL,
    endereco        VARCHAR(255),
    telefone        VARCHAR(30),
    faixa_preco     SMALLINT     CHECK (faixa_preco BETWEEN 1 AND 4), -- $ a $$$$
    localizacao     GEOGRAPHY(Point, 4326) NOT NULL,
    -- atributos de contexto
    pet_friendly    BOOLEAN NOT NULL DEFAULT FALSE,
    area_externa    BOOLEAN NOT NULL DEFAULT FALSE,
    wifi            BOOLEAN NOT NULL DEFAULT FALSE,
    acessivel       BOOLEAN NOT NULL DEFAULT FALSE,
    ativo           BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- origem do registro: 'ficticio' (dados de teste), 'openstreetmap'
    -- (importado de dados abertos reais) ou 'painel' (cadastrado pelo responsável)
    fonte           VARCHAR(20)  NOT NULL DEFAULT 'painel'
                    CHECK (fonte IN ('ficticio', 'openstreetmap', 'painel', 'web')),
    osm_id          VARCHAR(30)  UNIQUE,         -- ex.: 'node/123'; evita importar duas vezes
    -- busca ampla (pós-entrega): o que o lugar serve/oferece, em termos curtos
    -- e sem acento, como 'chopp', 'chopp de vinho', 'musica ao vivo'
    tags            TEXT[]       NOT NULL DEFAULT '{}',
    especialidades  TEXT,                         -- resumo em texto livre
    instagram       VARCHAR(200),
    site            VARCHAR(300),
    fontes_info     JSONB        NOT NULL DEFAULT '[]',  -- [{url, titulo}] de onde veio cada informação
    enriquecido_em  TIMESTAMPTZ,                  -- quando a IA pesquisou este lugar na web
    origem_horario  VARCHAR(20)                   -- 'ficticio', 'openstreetmap', 'web' ou 'painel'
);

-- ---------------------------------------------------------------------
-- HORÁRIOS DE FUNCIONAMENTO
-- Um registro por dia da semana. dia_semana segue o PostgreSQL:
-- 0 = domingo ... 6 = sábado. Quando "fecha" é menor que "abre"
-- (ex.: abre 18:00, fecha 02:00), o horário atravessa a meia-noite.
-- ---------------------------------------------------------------------
CREATE TABLE horarios_funcionamento (
    id                 BIGSERIAL PRIMARY KEY,
    estabelecimento_id BIGINT   NOT NULL REFERENCES estabelecimentos(id) ON DELETE CASCADE,
    dia_semana         SMALLINT NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
    abre               TIME     NOT NULL,
    fecha              TIME     NOT NULL,
    CHECK (abre <> fecha)
);

-- ---------------------------------------------------------------------
-- PONTOS DE INTERESSE
-- Praças, parques, monumentos. Servem de referência espacial para
-- pedidos como "bar perto de praça" e como paradas de roteiros.
-- ---------------------------------------------------------------------
CREATE TABLE pontos_interesse (
    id           BIGSERIAL PRIMARY KEY,
    nome         VARCHAR(150) NOT NULL,
    tipo         VARCHAR(30)  NOT NULL
                 CHECK (tipo IN ('praca', 'parque', 'museu', 'monumento', 'igreja', 'outro')),
    descricao    TEXT,
    localizacao  GEOGRAPHY(Point, 4326) NOT NULL,
    fonte        VARCHAR(20)  NOT NULL DEFAULT 'painel'
                 CHECK (fonte IN ('ficticio', 'openstreetmap', 'painel')),
    osm_id       VARCHAR(30)  UNIQUE
);

-- ---------------------------------------------------------------------
-- EVENTOS
-- Shows, feiras, festas. Podem acontecer dentro de um estabelecimento
-- (estabelecimento_id preenchido) ou em local avulso.
-- ---------------------------------------------------------------------
CREATE TABLE eventos (
    id                 BIGSERIAL PRIMARY KEY,
    nome               VARCHAR(150) NOT NULL,
    descricao          TEXT,
    categoria_id       INT          NOT NULL REFERENCES categorias(id),
    estabelecimento_id BIGINT       REFERENCES estabelecimentos(id) ON DELETE SET NULL,
    responsavel_id     BIGINT       REFERENCES usuarios(id) ON DELETE SET NULL,
    localizacao        GEOGRAPHY(Point, 4326) NOT NULL,
    inicio             TIMESTAMPTZ  NOT NULL,
    fim                TIMESTAMPTZ  NOT NULL,
    preco              NUMERIC(8,2) DEFAULT 0,
    criado_em          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CHECK (fim > inicio)
);

-- ---------------------------------------------------------------------
-- INTERAÇÕES
-- Tudo o que o usuário faz (visualizou, curtiu, salvou, visitou).
-- É o "combustível" da recomendação. Cada interação aponta para
-- exatamente UM alvo: um estabelecimento OU um evento.
-- ---------------------------------------------------------------------
CREATE TABLE interacoes (
    id                 BIGSERIAL PRIMARY KEY,
    usuario_id         BIGINT      NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    estabelecimento_id BIGINT      REFERENCES estabelecimentos(id) ON DELETE CASCADE,
    evento_id          BIGINT      REFERENCES eventos(id) ON DELETE CASCADE,
    tipo               VARCHAR(20) NOT NULL
                       CHECK (tipo IN ('visualizou', 'curtiu', 'salvou', 'visitou')),
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (num_nonnulls(estabelecimento_id, evento_id) = 1)
);

-- ---------------------------------------------------------------------
-- AVALIAÇÕES
-- Nota de 1 a 5 e comentário. Um usuário avalia cada alvo uma única vez.
-- ---------------------------------------------------------------------
CREATE TABLE avaliacoes (
    id                 BIGSERIAL PRIMARY KEY,
    usuario_id         BIGINT   NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    estabelecimento_id BIGINT   REFERENCES estabelecimentos(id) ON DELETE CASCADE,
    evento_id          BIGINT   REFERENCES eventos(id) ON DELETE CASCADE,
    nota               SMALLINT NOT NULL CHECK (nota BETWEEN 1 AND 5),
    comentario         TEXT,
    criado_em          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (num_nonnulls(estabelecimento_id, evento_id) = 1),
    UNIQUE (usuario_id, estabelecimento_id),
    UNIQUE (usuario_id, evento_id)
);

-- ---------------------------------------------------------------------
-- ÍNDICES
-- GIST = índice espacial. Sem ele, "o que está a 2 km de mim?" obrigaria
-- o banco a medir a distância até TODOS os registros, um por um.
-- ---------------------------------------------------------------------
CREATE INDEX idx_estabelecimentos_localizacao ON estabelecimentos USING GIST (localizacao);
CREATE INDEX idx_eventos_localizacao          ON eventos          USING GIST (localizacao);
CREATE INDEX idx_pontos_interesse_localizacao ON pontos_interesse USING GIST (localizacao);
CREATE INDEX idx_eventos_periodo              ON eventos (inicio, fim);
CREATE INDEX idx_horarios_estab_dia           ON horarios_funcionamento (estabelecimento_id, dia_semana);
CREATE INDEX idx_interacoes_usuario           ON interacoes (usuario_id, criado_em DESC);
CREATE INDEX idx_avaliacoes_estabelecimento   ON avaliacoes (estabelecimento_id);
CREATE INDEX idx_estabelecimentos_tags        ON estabelecimentos USING GIN (tags);
