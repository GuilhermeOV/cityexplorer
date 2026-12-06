// Autenticação (Etapa 7).
//
// Senha: guardada só como hash bcrypt (função lenta de propósito, com "sal"
// aleatório). Nem quem tem acesso ao banco consegue ler a senha.
// Login: quem acerta e-mail e senha recebe um TOKEN JWT assinado com o
// JWT_SECRET do .env. O token diz quem é o usuário e qual o seu papel, e
// vale por 8 horas. A cada requisição protegida, a API confere a assinatura:
// se alguém alterar o token (por exemplo, trocar o papel para "admin"), a
// assinatura deixa de bater e a requisição é recusada.
import 'dotenv/config';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

const SEGREDO = process.env.JWT_SECRET;
if (!SEGREDO || SEGREDO.length < 32) {
  console.error('ERRO: defina JWT_SECRET (32+ caracteres) no backend/.env (veja .env.example).');
  process.exit(1);
}

export const gerarHash = (senha) => bcrypt.hash(senha, 10);
export const conferirSenha = (senha, hash) => bcrypt.compare(senha, hash);

export function gerarToken(usuario) {
  return jwt.sign({ papel: usuario.papel, nome: usuario.nome }, SEGREDO, { subject: String(usuario.id), expiresIn: '8h' });
}

function lerToken(req) {
  const cab = req.headers.authorization ?? '';
  if (!cab.startsWith('Bearer ')) return null;
  try {
    const t = jwt.verify(cab.slice(7), SEGREDO);
    return { id: Number(t.sub), papel: t.papel, nome: t.nome };
  } catch { return undefined; }            // token inválido ou vencido
}

/** Exige login: coloca o usuário em req.usuario ou responde 401. */
export function autenticar(req, res, next) {
  const u = lerToken(req);
  if (!u) return res.status(401).json({ erro: u === undefined ? 'Sessão inválida ou expirada; entre novamente' : 'Faça login para continuar' });
  req.usuario = u;
  next();
}

/** Login opcional: se houver token válido, preenche req.usuario; senão segue sem usuário. */
export function autenticarOpcional(req, _res, next) {
  const u = lerToken(req);
  if (u) req.usuario = u;
  next();
}

/** Exige um dos papéis informados (depois de autenticar). */
export const exigirPapel = (...papeis) => (req, res, next) =>
  papeis.includes(req.usuario?.papel) ? next() : res.status(403).json({ erro: 'Seu perfil não tem permissão para esta ação' });
