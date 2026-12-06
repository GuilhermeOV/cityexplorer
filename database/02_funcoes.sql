-- =====================================================================
-- CityExplorer — 02_funcoes.sql
-- Funções do banco usadas pela API
-- =====================================================================

-- Extensões para a busca por termos livres: unaccent ignora acentos
-- ("musica" encontra "música"); pg_trgm acelera buscas por trechos de texto.
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- unaccent() não é IMMUTABLE; este invólucro permite usá-la em índices.
CREATE OR REPLACE FUNCTION f_norm(t TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT lower(public.unaccent('public.unaccent'::regdictionary, coalesce(t, '')));
$$;

-- ---------------------------------------------------------------------
-- esta_aberto(estabelecimento, momento)
-- Responde se o estabelecimento está aberto num dado momento, no fuso
-- de Uberaba (America/Sao_Paulo). Trata horários que atravessam a
-- meia-noite: um bar que abre sábado 18:00 e fecha 02:00 está aberto
-- no domingo à 01:00 por causa do registro de SÁBADO.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION esta_aberto(p_estabelecimento_id BIGINT,
                                       p_momento TIMESTAMPTZ DEFAULT now())
RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
    WITH agora AS (
        SELECT EXTRACT(DOW FROM (p_momento AT TIME ZONE 'America/Sao_Paulo'))::int AS dia,
               (p_momento AT TIME ZONE 'America/Sao_Paulo')::time                AS hora
    )
    SELECT EXISTS (
        SELECT 1
        FROM horarios_funcionamento h, agora a
        WHERE h.estabelecimento_id = p_estabelecimento_id
          AND (
                -- horário normal, no mesmo dia (ex.: 08:00–18:00)
                (h.abre < h.fecha AND h.dia_semana = a.dia
                    AND a.hora >= h.abre AND a.hora < h.fecha)
             OR -- atravessa a meia-noite: parte de hoje (ex.: das 18:00 em diante)
                (h.abre > h.fecha AND h.dia_semana = a.dia AND a.hora >= h.abre)
             OR -- atravessa a meia-noite: parte que sobrou de ontem (ex.: até 02:00)
                (h.abre > h.fecha AND h.dia_semana = (a.dia + 6) % 7 AND a.hora < h.fecha)
          )
    );
$$;

-- ---------------------------------------------------------------------
-- abre_hoje(estabelecimento, momento)
-- "Aberto hoje": está aberto agora OU ainda vai abrir hoje (no fuso de
-- Uberaba). Ex.: às 15h, um bar que abre às 18h "abre hoje".
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION abre_hoje(p_estabelecimento_id BIGINT,
                                     p_momento TIMESTAMPTZ DEFAULT now())
RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
    WITH agora AS (
        SELECT EXTRACT(DOW FROM (p_momento AT TIME ZONE 'America/Sao_Paulo'))::int AS dia,
               (p_momento AT TIME ZONE 'America/Sao_Paulo')::time                AS hora
    )
    SELECT esta_aberto(p_estabelecimento_id, p_momento) OR EXISTS (
        SELECT 1 FROM horarios_funcionamento h, agora a
        WHERE h.estabelecimento_id = p_estabelecimento_id
          AND h.dia_semana = a.dia
          AND h.abre > a.hora                       -- ainda vai abrir hoje
    );
$$;

-- ---------------------------------------------------------------------
-- termos_atendidos(estabelecimento, termos)
-- Quantos dos termos livres pedidos ("chopp de vinho", "musica ao vivo")
-- aparecem nas tags, no nome, na descrição ou nas especialidades do lugar.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION termos_atendidos(p_estabelecimento_id BIGINT, p_termos TEXT[])
RETURNS INTEGER
LANGUAGE sql STABLE AS $$
    SELECT count(*)::int
    FROM unnest(p_termos) AS t(termo), estabelecimentos e
    WHERE e.id = p_estabelecimento_id
      AND (EXISTS (SELECT 1 FROM unnest(e.tags) AS g(tag) WHERE f_norm(g.tag) LIKE '%' || f_norm(t.termo) || '%')
           OR f_norm(e.nome || ' ' || coalesce(e.descricao, '') || ' ' || coalesce(e.especialidades, ''))
              LIKE '%' || f_norm(t.termo) || '%');
$$;

-- ---------------------------------------------------------------------
-- buscar_estabelecimentos(...)
-- (Etapa 2: passou a devolver também lat, lon, endereço e faixa de preço,
--  para o mapa. Como o formato de retorno mudou, a função antiga precisa
--  ser apagada antes: CREATE OR REPLACE não altera o tipo de retorno.)
-- A "lista fechada de filtros". Na etapa 4, o modelo de linguagem lê o
-- pedido do usuário e só PREENCHE estes parâmetros; quem consulta o
-- banco é esta função. Parâmetro NULL = filtro não usado.
--
-- Exemplo: "bar pet-friendly perto de praça aberto agora" vira
--   p_categoria = 'Bar', p_pet_friendly = TRUE,
--   p_perto_de = 'praca', p_aberto_em = now()
-- ---------------------------------------------------------------------
DROP FUNCTION IF EXISTS buscar_estabelecimentos(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, SMALLINT, TEXT, INTEGER, TIMESTAMPTZ, INTEGER);
DROP FUNCTION IF EXISTS buscar_estabelecimentos(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, SMALLINT, TEXT, INTEGER, TIMESTAMPTZ, INTEGER, TIMESTAMPTZ, TEXT[]);

CREATE OR REPLACE FUNCTION buscar_estabelecimentos(
    p_lat              DOUBLE PRECISION,
    p_lon              DOUBLE PRECISION,
    p_raio_m           INTEGER     DEFAULT 2000,
    p_categoria        TEXT        DEFAULT NULL,
    p_pet_friendly     BOOLEAN     DEFAULT NULL,
    p_area_externa     BOOLEAN     DEFAULT NULL,
    p_wifi             BOOLEAN     DEFAULT NULL,
    p_acessivel        BOOLEAN     DEFAULT NULL,
    p_faixa_preco_max  SMALLINT    DEFAULT NULL,
    p_perto_de         TEXT        DEFAULT NULL,   -- tipo de ponto de interesse
    p_dist_ponto_m     INTEGER     DEFAULT 300,
    p_aberto_em        TIMESTAMPTZ DEFAULT NULL,
    p_limite           INTEGER     DEFAULT 20,
    p_aberto_hoje      TIMESTAMPTZ DEFAULT NULL,   -- "aberto hoje" a partir deste momento
    p_termos           TEXT[]      DEFAULT NULL    -- termos livres: 'chopp de vinho'...
)
RETURNS TABLE (
    id            BIGINT,
    nome          VARCHAR,
    categoria     VARCHAR,
    lat           DOUBLE PRECISION,
    lon           DOUBLE PRECISION,
    endereco      VARCHAR,
    faixa_preco   SMALLINT,
    distancia_m   INTEGER,
    aberto        BOOLEAN,
    ponto_proximo VARCHAR,
    fonte             VARCHAR,     -- 'ficticio', 'openstreetmap' ou 'painel'
    horario_informado BOOLEAN,     -- FALSE = a fonte não informa o horário
    tags              TEXT[],
    termos_atendidos  INTEGER      -- quantos dos termos pedidos o lugar atende
)
LANGUAGE sql STABLE AS $$
    WITH origem AS (
        SELECT ST_SetSRID(ST_MakePoint(p_lon, p_lat), 4326)::geography AS g
    )
    SELECT e.id,
           e.nome,
           c.nome,
           ST_Y(e.localizacao::geometry),
           ST_X(e.localizacao::geometry),
           e.endereco,
           e.faixa_preco,
           ST_Distance(e.localizacao, o.g)::int,
           esta_aberto(e.id, COALESCE(p_aberto_em, now())),
           (SELECT pi.nome FROM pontos_interesse pi
             WHERE p_perto_de IS NOT NULL AND pi.tipo = p_perto_de
               AND ST_DWithin(pi.localizacao, e.localizacao, p_dist_ponto_m)
             ORDER BY ST_Distance(pi.localizacao, e.localizacao) LIMIT 1),
           e.fonte,
           EXISTS (SELECT 1 FROM horarios_funcionamento h WHERE h.estabelecimento_id = e.id),
           e.tags,
           CASE WHEN p_termos IS NULL THEN NULL ELSE termos_atendidos(e.id, p_termos) END
    FROM estabelecimentos e
    JOIN categorias c ON c.id = e.categoria_id
    CROSS JOIN origem o
    WHERE e.ativo
      AND ST_DWithin(e.localizacao, o.g, p_raio_m)          -- usa o índice GIST
      AND (p_categoria       IS NULL OR c.nome ILIKE p_categoria)
      AND (p_pet_friendly    IS NULL OR e.pet_friendly = p_pet_friendly)
      AND (p_area_externa    IS NULL OR e.area_externa = p_area_externa)
      AND (p_wifi            IS NULL OR e.wifi         = p_wifi)
      AND (p_acessivel       IS NULL OR e.acessivel    = p_acessivel)
      AND (p_faixa_preco_max IS NULL OR e.faixa_preco <= p_faixa_preco_max)
      AND (p_aberto_em       IS NULL OR esta_aberto(e.id, p_aberto_em))
      AND (p_aberto_hoje     IS NULL OR abre_hoje(e.id, p_aberto_hoje))
      AND (p_termos          IS NULL OR termos_atendidos(e.id, p_termos) > 0)
      AND (p_perto_de IS NULL OR EXISTS (
              SELECT 1 FROM pontos_interesse pi
              WHERE pi.tipo = p_perto_de
                AND ST_DWithin(pi.localizacao, e.localizacao, p_dist_ponto_m)))
    ORDER BY CASE WHEN p_termos IS NULL THEN 0 ELSE -termos_atendidos(e.id, p_termos) END,
             ST_Distance(e.localizacao, o.g)
    LIMIT p_limite;
$$;
