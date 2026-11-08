# Etapas 2 e 3 — API e tela web

## Etapa 2: API REST (backend/)
Node.js 20+ com Express 4.22.3 (sem vulnerabilidades conhecidas no npm audit), driver pg 8.13. Todas as consultas são parametrizadas.

| Método | Rota | O que faz |
|---|---|---|
| GET | /api/saude | Confere API e banco (versões do PostgreSQL e PostGIS) |
| GET | /api/categorias | Lista fechada de categorias e tipos de ponto de interesse |
| GET | /api/estabelecimentos/busca | Busca por proximidade com filtros validados (lista fechada) |
| GET | /api/estabelecimentos/:id | Detalhes, horários, nota média e próximos eventos |
| POST | /api/estabelecimentos | Cadastra (será usado pelo painel admin) |
| PUT | /api/estabelecimentos/:id | Altera só os campos enviados |
| DELETE | /api/estabelecimentos/:id | Exclusão lógica (ativo = false) |
| GET | /api/eventos | Eventos próximos em N dias |
| GET | /api/pontos-interesse | Praças, parques e museus no raio |

Filtros aceitos na busca: lat, lon (obrigatórios), raio (100–20000 m), categoria (da lista), pet_friendly, area_externa, wifi, acessivel (true/false), preco_max (1–4), perto_de (tipo de ponto), aberto ("agora" ou data/hora ISO), limite (1–50). Qualquer outro filtro ou valor fora do limite → HTTP 400.

Alteração no banco: `buscar_estabelecimentos` passou a devolver lat, lon, endereço e faixa de preço (necessário para o mapa).

### Testes automáticos (npm test) — 9/9 aprovados
1. /saude responde · 2. lista fechada de categorias · 3. raio de 2 km ordenado, com coordenadas · 4. "bar pet-friendly perto de praça aberto" às 21h → só Bar do Coreto · 5. mesmo pedido às 15h → só Choperia Matinal · 6. 7 entradas inválidas recusadas com 400, inclusive tentativa de SQL injection · 7. detalhes com horários, nota e eventos; 404 para id inexistente · 8. eventos que ainda não terminaram (o teste cria e apaga o próprio evento, para não depender da data do seed) e pontos de interesse · 9. ciclo completo de CRUD.

## Etapa 3: tela web (web/)
React 18 + Vite 5, mapa com Leaflet 1.9 / react-leaflet 4.2 e camadas do OpenStreetMap. Fontes self-hosted (@fontsource).

- Busca como frase montável: "Quero [um bar] a até [2 km] daqui, que… [aceita pet] [fica perto de praça] [está aberto]". Cada lacuna é um filtro da API; na Etapa 4 a IA preencherá as mesmas lacunas.
- Horário da busca: "agora" ou uma data/hora escolhida (permite simular, por ex., sábado 21h).
- Mapa com raio de busca, lugares (amarelo = aberto, branco = fechado), praças/parques, posição do usuário e legenda.
- Lista ordenada por distância e painel de detalhes (horários da semana, nota, atributos, eventos).
- Responsiva: no celular, mapa em cima e lista embaixo.
- Teste em navegador (Chromium/Playwright): busca às 21h → só Bar do Coreto; às 15h → só Choperia Matinal; com Wi-Fi ligado → mensagem de nenhum resultado; sem erros no console.

### Decisão: Leaflet + OpenStreetMap em vez de Google Maps SDK (na web)
Código aberto, sem chave de API nem cadastro de cobrança. O mapa só exibe dados vindos da API, então trocar de provedor no futuro não afeta o resto do sistema.

### Limitações atuais
Dados fictícios; recursos de IA (Etapas 4–6) ainda não implementados; app React Native ainda não iniciado (a versão web é responsiva); rotas de cadastro sem autenticação (virá com o painel admin, Etapa 7).
