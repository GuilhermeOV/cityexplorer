import { useState } from 'react';
import { cadastrar, entrar } from '../api.js';

// Janela de login e cadastro (Etapa 7).
// No cadastro, a pessoa marca do que gosta: são as preferências que
// alimentam a recomendação desde o primeiro uso (cold start).
export function Entrar({ categorias, aoEntrar, fechar }) {
  const [aba, setAba] = useState('entrar');
  const [form, setForm] = useState({ nome: '', email: '', senha: '', papel: 'usuario', preferencias: [] });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const mudar = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const alternarPref = (id) => setForm((f) => ({
    ...f, preferencias: f.preferencias.includes(id) ? f.preferencias.filter((x) => x !== id) : [...f.preferencias, id],
  }));

  const enviar = async (e) => {
    e.preventDefault();
    setEnviando(true); setErro('');
    try {
      const r = aba === 'entrar' ? await entrar(form.email, form.senha) : await cadastrar(form);
      aoEntrar(r);
    } catch (err) { setErro(err.message); } finally { setEnviando(false); }
  };

  return (
    <div className="fundo-modal" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && fechar()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="titulo-entrar">
        <button type="button" className="fechar" onClick={fechar} aria-label="Fechar">×</button>
        <h2 id="titulo-entrar">{aba === 'entrar' ? 'Entrar no CityExplorer' : 'Criar conta'}</h2>
        <div className="abas abas-modal">
          <button type="button" aria-pressed={aba === 'entrar'} onClick={() => setAba('entrar')}>Entrar</button>
          <button type="button" aria-pressed={aba === 'criar'} onClick={() => setAba('criar')}>Criar conta</button>
        </div>
        <form onSubmit={enviar} className="form-entrar">
          {aba === 'criar' && (
            <label>Nome<input value={form.nome} onChange={mudar('nome')} required minLength={2} autoComplete="name" /></label>
          )}
          <label>E-mail<input type="email" value={form.email} onChange={mudar('email')} required autoComplete="email" /></label>
          <label>Senha<input type="password" value={form.senha} onChange={mudar('senha')} required
                             minLength={aba === 'criar' ? 8 : 1} autoComplete={aba === 'criar' ? 'new-password' : 'current-password'} />
            {aba === 'criar' && <small>Mínimo de 8 caracteres.</small>}
          </label>

          {aba === 'criar' && (
            <>
              <fieldset>
                <legend>Você quer…</legend>
                <label className="opcao"><input type="radio" name="papel" checked={form.papel === 'usuario'} onChange={() => setForm((f) => ({ ...f, papel: 'usuario' }))} /> explorar a cidade</label>
                <label className="opcao"><input type="radio" name="papel" checked={form.papel === 'responsavel'} onChange={() => setForm((f) => ({ ...f, papel: 'responsavel' }))} /> divulgar meu estabelecimento ou evento</label>
              </fieldset>
              {form.papel === 'usuario' && (
                <fieldset>
                  <legend>Do que você gosta? <small>(ajuda nas primeiras recomendações)</small></legend>
                  <div className="condicoes">
                    {categorias.map((c) => (
                      <button key={c.id} type="button" className="condicao" aria-pressed={form.preferencias.includes(c.id)} onClick={() => alternarPref(c.id)}>
                        {c.nome}
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}
            </>
          )}

          {erro && <p className="aviso erro" role="alert">{erro}</p>}
          <button type="submit" className="botao" disabled={enviando}>
            {enviando ? 'Aguarde…' : aba === 'entrar' ? 'Entrar' : 'Criar conta'}
          </button>
          {aba === 'entrar' && <p className="natural-nota">Contas de teste: ana@teste.local, dono@teste.local ou admin@teste.local (senha teste123).</p>}
        </form>
      </div>
    </div>
  );
}
