// CityExplorer — app mobile (React Native + Expo).
//
// Busca em linguagem natural, mapa, lista de resultados e detalhes, usando a MESMA
// API REST da versão web: o app só mostra o que a API devolve; a IA, a
// validação e as consultas ao banco ficam no servidor.
// Visual 2: mesma identidade da versão web (azul-petróleo + amarelo-ipê,
// cor por categoria, especialidades e fontes das informações).
import { useState } from 'react';
import {
  ActivityIndicator, FlatList, Linking, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import * as Location from 'expo-location';
import { Mapa } from './Mapa';

// ----- Endereço da API -----
// 1) EXPO_PUBLIC_API_URL no mobile/.env, se existir;
// 2) no navegador (expo web), localhost;
// 3) no celular com Expo Go, o mesmo computador que serve o app, porta 3000.
function enderecoApi() {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  if (Platform.OS === 'web') return 'http://localhost:3000/api';
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:3000/api` : 'http://localhost:3000/api';
}
const API = enderecoApi();

const CENTRO = { lat: -19.748, lon: -47.932 };
const EXEMPLOS = ['barzinho aberto hoje com chopp', 'café com pão de queijo aberto hoje', 'música ao vivo perto de mim', 'açaí com área externa'];
const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const C = { tinta: '#0f2d33', tinta2: '#1d4a52', ipe: '#f5b800', ipeClaro: '#fff4cc', fundo: '#f3f5f2', suave: '#5b6c70', linha: '#e2e8e5', verde: '#1f8a5b', erro: '#b3412f', web: '#2563c9' };
const COR = { Bar: '#e0661b', Cafeteria: '#7a5230', Restaurante: '#0f7c8c', Pizzaria: '#c0322b', Sorveteria: '#c0368f', Lanchonete: '#b88207', Balada: '#6b3fd0' };
const corDe = (cat) => COR[cat] ?? '#4b5d61';

async function pedir(caminho, opcoes) {
  const r = await fetch(API + caminho, opcoes);
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(corpo.detalhes?.join('; ') || corpo.erro || `Erro ${r.status}`);
  return corpo;
}
const distancia = (m) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
const semAcento = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const dominio = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

function Selo({ fonte }) {
  if (fonte === 'ficticio') return <Text style={[s.selo, s.seloFicticio]}> FICTÍCIO </Text>;
  if (fonte === 'web') return <Text style={[s.selo, s.seloWeb]}> DA WEB </Text>;
  return null;
}
function Situacao({ aberto, informado, agora }) {
  if (informado === false) return <Text style={{ color: C.suave, fontStyle: 'italic' }}>Horário não informado</Text>;
  return <Text style={{ color: aberto ? C.verde : C.suave, fontWeight: '700' }}>{aberto ? (agora ? 'Aberto agora' : 'Aberto') : (agora ? 'Fechado agora' : 'Fechado')}</Text>;
}
function Icone({ categoria, tamanho = 44 }) {
  const cor = corDe(categoria);
  return (
    <View style={[s.icone, { width: tamanho, height: tamanho, backgroundColor: `${cor}1f` }]}>
      <Text style={{ color: cor, fontWeight: '800', fontSize: tamanho * 0.42 }}>{categoria?.[0] ?? '?'}</Text>
    </View>
  );
}

function entendido(f) {
  if (!f) return [];
  const e = [];
  if (f.categoria) e.push(f.categoria);
  if (f.aberto_hoje) e.push('aberto hoje');
  if (f.aberto) e.push('aberto no horário');
  if (f.pet_friendly) e.push('aceita pet');
  if (f.area_externa) e.push('área externa');
  if (f.wifi) e.push('Wi-Fi');
  if (f.perto_de) e.push(`perto de ${f.perto_de === 'praca' ? 'praça' : f.perto_de}`);
  for (const t of f.termos ?? []) e.push(`“${t}”`);
  return e;
}

export default function App() {
  const [texto, setTexto] = useState('');
  const [busca, setBusca] = useState(null);
  const [detalhe, setDetalhe] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  // Ponto de partida: centro de Uberaba até a pessoa pedir a localização do GPS.
  const [origem, setOrigem] = useState({ ...CENTRO, rotulo: 'Centro de Uberaba' });
  const [localizando, setLocalizando] = useState(false);

  const usarGps = async () => {
    setLocalizando(true); setErro('');
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') { setErro('Sem permissão de localização. Continuo a partir do centro de Uberaba.'); return; }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const m = Math.round(pos.coords.accuracy ?? 0);
      setOrigem({ lat: pos.coords.latitude, lon: pos.coords.longitude, precisao: pos.coords.accuracy ?? 0, rotulo: `Sua localização${m ? ` (precisão ~${m} m)` : ''}` });
      if (busca) setBusca(null);
    } catch (e) {
      setErro(`Não consegui obter a localização: ${e.message}`);
    } finally { setLocalizando(false); }
  };

  const buscar = async (t = texto) => {
    if (t.trim().length < 2) return;
    setTexto(t); setCarregando(true); setErro('');
    try {
      setBusca(await pedir('/busca-natural', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texto: t.trim(), lat: origem.lat, lon: origem.lon, raio: 3000 }),
      }));
    } catch (e) {
      setErro(`${e.message}. Confira se a API está rodando e se o celular está na mesma rede (${API}).`);
    } finally { setCarregando(false); }
  };

  const abrir = async (id) => {
    setCarregando(true); setErro('');
    try { setDetalhe(await pedir(`/estabelecimentos/${id}`)); } catch (e) { setErro(e.message); } finally { setCarregando(false); }
  };

  if (detalhe) return <Detalhes d={detalhe} voltar={() => setDetalhe(null)} />;
  const termos = (busca?.filtros_aplicados?.termos ?? []).map(semAcento);

  return (
    <SafeAreaView style={s.tela}>
      <StatusBar style="light" />
      <View style={s.topo}>
        <Text style={s.marca}>CityExplorer</Text>
        <View style={s.linhaLocal}>
          <Text style={s.sub} numberOfLines={1}>{origem.rotulo}</Text>
          <Pressable onPress={usarGps} accessibilityRole="button" disabled={localizando}>
            <Text style={s.linkClaro}>{localizando ? 'localizando…' : 'usar minha localização'}</Text>
          </Pressable>
        </View>
        <View style={s.caixa}>
          <TextInput style={s.input} value={texto} onChangeText={setTexto} placeholder="O que você quer fazer hoje?"
                     placeholderTextColor="#8a9a9d" returnKeyType="search" onSubmitEditing={() => buscar()} maxLength={300}
                     accessibilityLabel="Pedido de busca" />
          <Pressable style={({ pressed }) => [s.botao, pressed && { opacity: 0.85 }]} onPress={() => buscar()} accessibilityRole="button">
            <Text style={s.botaoTexto}>Buscar</Text>
          </Pressable>
        </View>
      </View>

      <Mapa origem={origem} resultados={busca && !carregando ? busca.resultados : []} corDe={corDe} abrir={abrir} />

      {!busca && !carregando && (
        <View style={s.exemplos}>
          <Text style={s.rotulo}>EXPERIMENTE</Text>
          {EXEMPLOS.map((ex) => (
            <Pressable key={ex} onPress={() => buscar(ex)} style={s.chip}><Text style={s.chipTexto}>{ex}</Text></Pressable>
          ))}
        </View>
      )}

      {carregando && <ActivityIndicator color={C.tinta} style={{ marginTop: 24 }} />}
      {!!erro && <Text style={s.erro}>{erro}</Text>}

      {busca && !carregando && (
        <FlatList
          data={busca.resultados}
          keyExtractor={(r) => String(r.id)}
          contentContainerStyle={{ padding: 14, paddingBottom: 30, gap: 10 }}
          ListHeaderComponent={
            <View style={s.resposta}>
              <Text style={s.respostaTexto}>{busca.resposta}</Text>
              <View style={s.linhaEtiquetas}>
                <Text style={s.nota}>{busca.interpretacao.origem === 'llm' ? 'A IA entendeu: ' : 'Entendi: '}</Text>
                {entendido(busca.filtros_aplicados).map((x) => <Text key={x} style={s.etiqueta}>{x}</Text>)}
              </View>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable style={({ pressed }) => [s.cartao, pressed && { opacity: 0.9 }]} onPress={() => abrir(item.id)}>
              <Icone categoria={item.categoria} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={s.cartaoNome}>{item.nome} <Selo fonte={item.fonte} /></Text>
                <Text style={s.cartaoMeta}>{item.categoria} · {distancia(item.distancia_m)} · <Situacao aberto={item.aberto} informado={item.horario_informado} /></Text>
                {item.tags?.length > 0 && (
                  <View style={s.tags}>
                    {item.tags.slice(0, 4).map((t) => (
                      <Text key={t} style={[s.tag, termos.some((p) => semAcento(t).includes(p)) && s.tagBate]}>{t}</Text>
                    ))}
                  </View>
                )}
              </View>
            </Pressable>
          )}
          ListEmptyComponent={<Text style={s.vazio}>Nada no banco atende a esse pedido. Na versão web, use “Procurar na web”.</Text>}
        />
      )}
    </SafeAreaView>
  );
}

function Detalhes({ d, voltar }) {
  const atributos = [[d.pet_friendly, 'Aceita pet'], [d.area_externa, 'Área externa'], [d.wifi, 'Wi-Fi'], [d.acessivel, 'Acessível']].filter(([v]) => v);
  const fontes = Array.isArray(d.fontes_info) ? d.fontes_info : [];
  const hoje = new Date().getDay();
  return (
    <SafeAreaView style={s.tela}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40 }}>
        <Pressable onPress={voltar} accessibilityRole="button"><Text style={s.voltar}>‹ Voltar</Text></Pressable>
        <View style={[s.detTopo, { borderTopColor: corDe(d.categoria) }]}>
          <Icone categoria={d.categoria} tamanho={54} />
          <View style={{ flex: 1 }}>
            <Text style={s.titulo}>{d.nome}</Text>
            <Text style={s.cartaoMeta}>{d.categoria}{d.faixa_preco ? ` · ${'$'.repeat(d.faixa_preco)}` : ''} · <Situacao aberto={d.aberto_agora} informado={d.horario_informado} agora /></Text>
          </View>
        </View>
        {d.fonte === 'ficticio' && <Text style={s.avisoFicticio}>Local fictício, criado para os testes do sistema. Não existe em Uberaba.</Text>}
        {!!(d.especialidades || d.descricao) && <Text style={s.par}>{d.especialidades || d.descricao}</Text>}
        {(atributos.length > 0 || d.tags?.length > 0) && (
          <View style={[s.tags, { marginTop: 10 }]}>
            {atributos.map(([, t]) => <Text key={t} style={[s.tag, s.tagAtributo]}>{t}</Text>)}
            {(d.tags ?? []).map((t) => <Text key={t} style={s.tag}>{t}</Text>)}
          </View>
        )}
        {!!d.endereco && <Text style={s.nota}>{d.endereco}</Text>}
        {!!d.instagram && <Text style={s.link} onPress={() => Linking.openURL(`https://instagram.com/${d.instagram.replace(/^@/, '')}`)}>@{d.instagram.replace(/^@/, '')}</Text>}

        <Text style={s.secao}>Horários</Text>
        {d.horario_informado === false
          ? <Text style={s.nota}>A fonte não informa o horário de funcionamento deste lugar.</Text>
          : DIAS.map((dia, i) => {
            const hs = d.horarios.filter((h) => h.dia_semana === i);
            return (
              <View key={dia} style={s.hora}>
                <Text style={[s.nota, i === hoje && { color: C.tinta, fontWeight: '700' }]}>{dia}{i === hoje ? ' (hoje)' : ''}</Text>
                <Text style={i === hoje ? { fontWeight: '700' } : null}>{hs.length ? hs.map((h) => `${h.abre}–${h.fecha}`).join(', ') : 'Fechado'}</Text>
              </View>
            );
          })}
        {d.origem_horario === 'web' && <Text style={s.nota}>Horário obtido numa pesquisa na web. Confirme antes de ir.</Text>}

        {fontes.length > 0 && <Text style={s.secao}>Fontes</Text>}
        {fontes.map((f) => <Text key={f.url} style={s.link} onPress={() => Linking.openURL(f.url)}>{dominio(f.url)}</Text>)}
      </ScrollView>
    </SafeAreaView>
  );
}

const sombra = Platform.select({ web: { boxShadow: '0 2px 10px rgba(15,45,51,.08)' }, default: { elevation: 2, shadowColor: '#0f2d33', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } } });
const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: C.fundo },
  topo: { backgroundColor: C.tinta, paddingHorizontal: 18, paddingTop: Platform.OS === 'android' ? 42 : 14, paddingBottom: 18 },
  marca: { fontSize: 26, fontWeight: '800', color: '#fff', letterSpacing: -0.5 },
  sub: { color: '#b9cfd2', fontSize: 14, flexShrink: 1 },
  linhaLocal: { flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 12 },
  linkClaro: { color: '#ffffff', fontSize: 14, textDecorationLine: 'underline' },
  caixa: { flexDirection: 'row', gap: 6, backgroundColor: '#fff', borderRadius: 16, padding: 5 },
  input: { flex: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: '#18282c' },
  botao: { backgroundColor: C.tinta, borderRadius: 12, paddingHorizontal: 16, justifyContent: 'center' },
  botaoTexto: { color: '#fff', fontWeight: '700', fontSize: 15 },
  exemplos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 16 },
  rotulo: { width: '100%', fontSize: 12, fontWeight: '700', color: C.suave, letterSpacing: 0.6 },
  chip: { borderWidth: 1, borderColor: C.linha, backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipTexto: { color: C.tinta, fontSize: 13.5 },
  erro: { color: C.erro, margin: 18 },
  resposta: { backgroundColor: '#fff', borderLeftWidth: 4, borderColor: C.ipe, borderRadius: 12, padding: 12, marginBottom: 4, ...sombra },
  respostaTexto: { fontSize: 15, color: C.tinta, fontWeight: '600' },
  linhaEtiquetas: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 8, alignItems: 'center' },
  etiqueta: { backgroundColor: C.ipeClaro, color: '#5a4300', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 1, fontSize: 13, fontWeight: '600', overflow: 'hidden' },
  nota: { color: C.suave, fontSize: 13, marginTop: 4 },
  cartao: { flexDirection: 'row', gap: 12, backgroundColor: '#fff', borderRadius: 14, padding: 12, ...sombra },
  icone: { borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cartaoNome: { fontSize: 16, fontWeight: '700', color: C.tinta },
  cartaoMeta: { color: C.suave, fontSize: 13.5 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 4 },
  tag: { backgroundColor: '#eef2f0', color: C.tinta2, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 1, fontSize: 12.5, overflow: 'hidden' },
  tagBate: { backgroundColor: C.ipeClaro, color: '#5a4300', fontWeight: '700' },
  tagAtributo: { backgroundColor: '#e6f4ec', color: C.verde },
  selo: { fontSize: 10, fontWeight: '800' },
  seloFicticio: { color: '#6a4b00', backgroundColor: C.ipeClaro },
  seloWeb: { color: C.web, backgroundColor: '#eef4ff' },
  vazio: { color: C.suave, textAlign: 'center', backgroundColor: '#fff', borderRadius: 12, padding: 16 },
  voltar: { color: C.tinta2, fontSize: 16, fontWeight: '600', marginBottom: 10 },
  detTopo: { flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: '#fff', borderRadius: 14, padding: 14, borderTopWidth: 5, ...sombra },
  titulo: { fontSize: 23, fontWeight: '800', color: C.tinta },
  avisoFicticio: { backgroundColor: C.ipeClaro, borderLeftWidth: 4, borderColor: C.ipe, padding: 8, marginTop: 10, fontSize: 14 },
  par: { fontSize: 15, marginTop: 12, color: '#18282c' },
  link: { color: C.web, fontSize: 14, marginTop: 6 },
  secao: { fontSize: 17, fontWeight: '700', color: C.tinta, marginTop: 20, marginBottom: 4 },
  hora: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5, borderBottomWidth: 1, borderColor: C.linha },
});
