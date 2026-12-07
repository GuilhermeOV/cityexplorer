// Mapa do app (celular): react-native-maps, que no iPhone usa o Apple Maps e
// no Android o Google Maps embutido no Expo Go — sem chave e sem custo.
// Mostra o ponto de partida (com a margem de erro do GPS) e os resultados da
// busca com a cor da categoria; tocar no balão de um lugar abre os detalhes.
// (No navegador, o Metro usa Mapa.web.js no lugar deste arquivo.)
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Circle, Marker } from 'react-native-maps';

const delta = 0.035; // ~4 km de altura na latitude de Uberaba

export function Mapa({ origem, resultados = [], corDe, abrir, estilo }) {
  const mapa = useRef(null);

  // Enquadra o ponto de partida e os resultados só quando eles mudam de fato
  // (não a cada letra digitada na busca, que também redesenha a tela).
  const chave = `${origem.lat},${origem.lon}|${resultados.map((r) => r.id).join(',')}`;
  useEffect(() => {
    const pontos = [{ latitude: origem.lat, longitude: origem.lon },
      ...resultados.map((r) => ({ latitude: r.lat, longitude: r.lon }))];
    if (pontos.length > 1) {
      mapa.current?.fitToCoordinates(pontos, { edgePadding: { top: 50, right: 40, bottom: 40, left: 40 }, animated: true });
    } else {
      mapa.current?.animateToRegion({ latitude: origem.lat, longitude: origem.lon, latitudeDelta: delta, longitudeDelta: delta }, 400);
    }
  }, [chave]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={[s.caixa, estilo]}>
      <MapView
        ref={mapa}
        style={StyleSheet.absoluteFill}
        initialRegion={{ latitude: origem.lat, longitude: origem.lon, latitudeDelta: delta, longitudeDelta: delta }}
        showsPointsOfInterest={false}
        toolbarEnabled={false}
      >
        {origem.precisao > 30 && (
          <Circle center={{ latitude: origem.lat, longitude: origem.lon }} radius={origem.precisao}
                  strokeColor="rgba(37,99,201,0.5)" fillColor="rgba(37,99,201,0.12)" />
        )}
        <Marker coordinate={{ latitude: origem.lat, longitude: origem.lon }} title={origem.rotulo}
                anchor={{ x: 0.5, y: 0.5 }} zIndex={10}>
          <View style={s.voce}><View style={s.voceMiolo} /></View>
        </Marker>
        {resultados.map((r) => (
          <Marker key={r.id} coordinate={{ latitude: r.lat, longitude: r.lon }} pinColor={corDe(r.categoria)}
                  title={`${r.nome}${r.fonte === 'ficticio' ? ' (fictício)' : ''}`}
                  description={`${r.categoria} · toque para ver detalhes`}
                  onCalloutPress={() => abrir(r.id)} />
        ))}
      </MapView>
    </View>
  );
}

const s = StyleSheet.create({
  caixa: { height: 260, overflow: 'hidden', backgroundColor: '#dfe7e4' },
  voce: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 3 },
  voceMiolo: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#2563c9' },
});
