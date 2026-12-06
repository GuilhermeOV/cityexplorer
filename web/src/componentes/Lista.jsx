import { CartaoLugar } from './CartaoLugar.jsx';

export function Lista({ resultados, carregando, erro, selecionar, termos, selecionadoId }) {
  if (erro) return <p className="aviso erro" role="alert">Não foi possível buscar: {erro}. Confira se a API está rodando (npm start na pasta backend).</p>;
  if (!resultados) return <div className="esqueleto" aria-hidden="true"><i /><i /><i /></div>;
  if (!resultados.length) {
    return <p className="vazio">Nenhum lugar atende a todas essas condições aqui no banco. Aumente a distância, tire uma condição ou procure na web.</p>;
  }
  return (
    <>
      <p className="contagem" aria-live="polite">
        {carregando ? 'Atualizando…' : `${resultados.length} ${resultados.length === 1 ? 'lugar' : 'lugares'}${termos?.length ? ', os que mais combinam primeiro' : ', do mais perto ao mais longe'}`}
      </p>
      <div className="cartoes">
        {resultados.map((r) => <CartaoLugar key={r.id} lugar={r} termos={termos} aoAbrir={selecionar} selecionado={r.id === selecionadoId} />)}
      </div>
    </>
  );
}
