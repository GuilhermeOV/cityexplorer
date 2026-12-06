// Monta a aplicação Express (separada do server.js para os testes poderem usá-la).
import express from 'express';
import cors from 'cors';
import { rotasEstabelecimentos } from './rotas/estabelecimentos.js';
import { rotasGerais } from './rotas/outras.js';
import { rotasBuscaNatural } from './rotas/buscaNatural.js';
import { rotasRecomendacao } from './rotas/recomendacoes.js';
import { rotasRoteiro } from './rotas/roteiros.js';
import { rotasAuth } from './rotas/auth.js';
import { rotasEventosAdmin } from './rotas/eventosAdmin.js';
import { rotasBuscaWeb } from './rotas/buscaWeb.js';
import { rotasGeocodificar } from './rotas/geocodificar.js';
import { rotasReivindicacoes } from './rotas/reivindicacoes.js';

export const app = express();
app.use(cors());              // permite que o front-end (outra porta) chame a API
app.use(express.json());      // lê corpos de requisição em JSON

app.use('/api/auth', rotasAuth);
app.use('/api/estabelecimentos', rotasEstabelecimentos);
app.use('/api/eventos', rotasEventosAdmin);
app.use('/api/busca-natural', rotasBuscaNatural);
app.use('/api/busca-web', rotasBuscaWeb);
app.use('/api/geocodificar', rotasGeocodificar);
app.use('/api', rotasReivindicacoes);
app.use('/api/roteiros', rotasRoteiro);
app.use('/api', rotasRecomendacao);
app.use('/api', rotasGerais);

app.use((_req, res) => res.status(404).json({ erro: 'Rota não encontrada' }));

// Erro inesperado: registra no terminal e devolve mensagem genérica
// (detalhes internos do banco nunca vão para o usuário).
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ erro: 'Erro interno no servidor' });
});
