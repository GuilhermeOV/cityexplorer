import { useEffect } from 'react';
import { MapContainer, TileLayer, Circle, CircleMarker, Tooltip, useMap } from 'react-leaflet';

// Centraliza o mapa no lugar escolhido ou enquadra o raio de busca.
function Enquadrar({ origem, raio, selecionado }) {
  const map = useMap();
  useEffect(() => {
    if (selecionado) map.flyTo([selecionado.lat, selecionado.lon], 17, { duration: 0.6 });
  }, [selecionado, map]);
  useEffect(() => {
    const graus = raio / 111000;   // ~111 km por grau de latitude
    map.fitBounds([[origem.lat - graus, origem.lon - graus], [origem.lat + graus, origem.lon + graus]]);
  }, [origem, raio, map]);
  return null;
}

export function Mapa({ origem, raio, resultados, pontos, selecionadoId, selecionar }) {
  const selecionado = resultados?.find((r) => r.id === selecionadoId);
  return (
    <MapContainer center={[origem.lat, origem.lon]} zoom={15} className="mapa" aria-label="Mapa com os resultados">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Enquadrar origem={origem} raio={raio} selecionado={selecionado} />
      <Circle center={[origem.lat, origem.lon]} radius={raio} pathOptions={{ className: 'raio' }} />

      {pontos.map((p) => (
        <CircleMarker key={`p${p.id}`} center={[p.lat, p.lon]} radius={6} pathOptions={{ className: `ponto ponto-${p.tipo}` }}>
          <Tooltip>{p.nome}</Tooltip>
        </CircleMarker>
      ))}

      {resultados?.map((r) => (
        <CircleMarker key={r.id} center={[r.lat, r.lon]} radius={r.id === selecionadoId ? 12 : 9}
          pathOptions={{ className: `lugar ${r.aberto ? 'lugar-aberto' : 'lugar-fechado'} ${r.id === selecionadoId ? 'lugar-sel' : ''}` }}
          eventHandlers={{ click: () => selecionar(r.id) }}>
          <Tooltip direction="top" offset={[0, -8]}>{r.nome}</Tooltip>
        </CircleMarker>
      ))}

      <CircleMarker center={[origem.lat, origem.lon]} radius={7} pathOptions={{ className: 'origem' }}>
        <Tooltip>Você está aqui</Tooltip>
      </CircleMarker>
    </MapContainer>
  );
}
