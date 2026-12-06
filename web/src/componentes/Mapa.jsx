import { useEffect } from 'react';
import { MapContainer, TileLayer, Circle, CircleMarker, Polyline, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import { corDe } from './Icones.jsx';

// Centraliza o mapa no lugar escolhido ou enquadra o raio de busca.
function Enquadrar({ origem, raio, selecionado, rota }) {
  const map = useMap();
  useEffect(() => {
    if (selecionado) map.flyTo([selecionado.lat, selecionado.lon], 17, { duration: 0.6 });
  }, [selecionado, map]);
  // Roteiro: enquadra a partida e todas as paradas.
  useEffect(() => {
    if (rota?.length) map.fitBounds([[origem.lat, origem.lon], ...rota.map((p) => [p.lat, p.lon])], { padding: [60, 60], maxZoom: 17 });
  }, [rota, origem, map]);
  useEffect(() => {
    if (rota?.length) return;
    const graus = raio / 111000;   // ~111 km por grau de latitude
    map.fitBounds([[origem.lat - graus, origem.lon - graus], [origem.lat + graus, origem.lon + graus]]);
  }, [origem, raio, map]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

// Painel (Etapa 7): clique no mapa marca a posição do local em edição.
function Clique({ aoClicar }) {
  useMapEvents({ click: (e) => aoClicar?.(e.latlng.lat, e.latlng.lng) });
  return null;
}

export function Mapa({ origem, raio, resultados, pontos, selecionadoId, selecionar, rota, aoClicar, marcador, selecionarPonto }) {
  const selecionado = resultados?.find((r) => r.id === selecionadoId);
  return (
    <MapContainer center={[origem.lat, origem.lon]} zoom={15} className="mapa" aria-label="Mapa com os resultados">
      {/* Mapa base do OpenStreetMap; o CSS (.leaflet-tile-pane) suaviza as cores para destacar os lugares */}
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Enquadrar origem={origem} raio={raio} selecionado={selecionado} rota={rota} />
      <Clique aoClicar={aoClicar} />
      <Circle center={[origem.lat, origem.lon]} radius={raio} pathOptions={{ className: 'raio' }} />
      {/* margem de erro da localização do navegador (sem GPS pode ser grande) */}
      {origem.precisao > 50 && <Circle center={[origem.lat, origem.lon]} radius={origem.precisao} pathOptions={{ className: 'precisao' }} />}

      {pontos.map((p) => (
        <CircleMarker key={`p${p.id}`} center={[p.lat, p.lon]} radius={6} pathOptions={{ className: `ponto ponto-${p.tipo}` }}
          eventHandlers={{ click: () => selecionarPonto?.(p.id) }}>
          <Tooltip>{p.nome}{p.fonte === 'ficticio' ? ' (fictício)' : ''}</Tooltip>
        </CircleMarker>
      ))}

      {/* Roteiro (Etapa 6): linha ligando a partida às paradas, na ordem */}
      {rota?.length > 0 && (
        <Polyline positions={[[origem.lat, origem.lon], ...rota.map((p) => [p.lat, p.lon])]} pathOptions={{ className: 'rota' }} />
      )}

      {resultados?.map((r) => (
        // cor = categoria; cheio = aberto; claro = fechado; borda tracejada = horário não informado
        <CircleMarker key={r.id} center={[r.lat, r.lon]} radius={r.id === selecionadoId ? 12 : r.ordem ? 10 : 8}
          pathOptions={{
            className: `lugar${r.id === selecionadoId ? ' lugar-sel' : ''}`, color: '#ffffff', weight: r.id === selecionadoId ? 4 : 2,
            fillColor: corDe(r.categoria), fillOpacity: r.horario_informado === false ? 0.55 : (r.aberto ?? r.aberto_agora) ? 1 : 0.4,
            dashArray: r.horario_informado === false ? '3 3' : null,
          }}
          eventHandlers={{ click: () => selecionar(r.id) }}>
          <Tooltip direction="top" offset={[0, -8]} permanent={!!r.ordem}>{r.ordem ? `${r.ordem}. ${r.nome}` : r.nome}{r.fonte === 'ficticio' ? ' (fictício)' : ''}</Tooltip>
        </CircleMarker>
      ))}

      {marcador && (
        <CircleMarker center={[marcador.lat, marcador.lon]} radius={10} pathOptions={{ className: 'marcador' }}>
          <Tooltip permanent direction="top" offset={[0, -10]}>Posição do local</Tooltip>
        </CircleMarker>
      )}

      <CircleMarker center={[origem.lat, origem.lon]} radius={7} pathOptions={{ className: 'origem' }}>
        <Tooltip>Você está aqui</Tooltip>
      </CircleMarker>
    </MapContainer>
  );
}
