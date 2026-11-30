// CityExplorer — app mobile (React Native + Expo).
//
// Versão mínima: busca em linguagem natural, lista de resultados e detalhes.
// Usa a MESMA API REST da versão web (Etapas 2 a 4): o app só mostra o que a
// API devolve; a IA, a validação e as consultas ao banco ficam no servidor.
import { useState } from 'react';
import {
  ActivityIndicator, FlatList, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';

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

// Mesmo ponto de partida da versão web (dados de teste no centro de Uberaba).
const CENTRO = { lat: -19.748, lon: -47.932 };
const EXEMPLOS = ['bar que aceite pet perto de praça aberto agora', 'café com wi-fi pra trabalhar', 'sorvete pertinho daqui'];
const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const C = { tinta: '#13343b', ipe: '#f2b705', papel: '#f5f7f4', suave: '#5e6e72', linha: '#d6dedb', verde: '#2f7a4f', erro: '#a23b2a' };

async function pedir(caminho, opcoes) {
  const r = await fetch(API + caminho, opcoes);
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(corpo.detalhes?.join('; ') || corpo.erro || `Erro ${r.status}`);
  return corpo;
}
// Selo dos lugares de teste e situação (a fonte real às vezes não traz o horário).
const Ficticio = ({ fonte }) => (fonte === 'ficticio' ? <Text style={s.selo}> FICTÍCIO </Text> : null);
function situacao(aberto, informado, agora) {
  if (informado === false) return <Text style={{ color: C.suave, fontStyle: 'italic' }}>Horário não informado</Text>;
  return <Text style={{ color: aberto ? C.verde : C.suave }}>{aberto ? (agora ? 'Aberto agora' : 'Aberto') : (agora ? 'Fechado agora' : 'Fechado')}</Text>;
}
const distancia = (m) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);

export default function App() {
  const [texto, setTexto] = useState('');
  const [busca, setBusca] = useState(null);       // resposta de /busca-natural
  const [detalhe, setDetalhe] = useState(null);   // resposta de /estabelecimentos/:id
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');

  const buscar = async (t = texto) => {
    if (t.trim().length < 2) return;
    setTexto(t); setCarregando(true); setErro('');
    try {
      setBusca(await pedir('/busca-natural', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texto: t.trim(), ...CENTRO }),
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

  return (
    <SafeAreaView style={s.tela}>
      <StatusBar style="dark" />
      <View style={s.topo}>
        <Text style={s.marca}>CityExplorer</Text>
        <Text style={s.sub}>Centro de Uberaba</Text>
      </View>

      <View style={s.caixa}>
        <Text style={s.rotulo}>PEÇA COM SUAS PALAVRAS</Text>
        <View style={s.linha}>
          <TextInput style={s.input} value={texto} onChangeText={setTexto} placeholder="ex.: barzinho aberto agora"
                     returnKeyType="search" onSubmitEditing={() => buscar()} maxLength={300} accessibilityLabel="Pedido de busca" />
          <Pressable style={({ pressed }) => [s.botao, pressed && { opacity: 0.8 }]} onPress={() => buscar()} accessibilityRole="button">
            <Text style={s.botaoTexto}>Buscar</Text>
          </Pressable>
        </View>
        {!busca && (
          <View style={s.exemplos}>
            {EXEMPLOS.map((ex) => (
              <Pressable key={ex} onPress={() => buscar(ex)} style={s.chip}><Text style={s.chipTexto}>{ex}</Text></Pressable>
            ))}
          </View>
        )}
      </View>

      {carregando && <ActivityIndicator color={C.tinta} style={{ marginTop: 16 }} />}
      {!!erro && <Text style={s.erro}>{erro}</Text>}

      {busca && !carregando && (
        <FlatList
          data={busca.resultados}
          keyExtractor={(r) => String(r.id)}
          ListHeaderComponent={
            <View style={s.resposta}>
              <Text style={s.respostaTexto}>{busca.resposta}</Text>
              {busca.interpretacao.nao_atendido?.length > 0 && (
                <Text style={s.nota}>Ainda não sei filtrar por: {busca.interpretacao.nao_atendido.join(', ')}.</Text>
              )}
              <Text style={s.nota}>{busca.interpretacao.origem === 'llm' ? 'Interpretado pela IA' : 'Interpretado por palavras-chave'}</Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable style={({ pressed }) => [s.item, pressed && { backgroundColor: '#fff' }]} onPress={() => abrir(item.id)}>
              <View style={{ flex: 1 }}>
                <Text style={s.itemNome}>{item.nome} <Ficticio fonte={item.fonte} /></Text>
                <Text style={s.itemMeta}>
                  {item.categoria} · {situacao(item.aberto, item.horario_informado)}
                  {item.ponto_proximo ? ` · perto da ${item.ponto_proximo}` : ''}
                </Text>
              </View>
              <Text style={s.itemDist}>{distancia(item.distancia_m)}</Text>
            </Pressable>
          )}
          contentContainerStyle={{ paddingBottom: 24 }}
        />
      )}
    </SafeAreaView>
  );
}

function Detalhes({ d, voltar }) {
  const atributos = [[d.pet_friendly, 'Aceita pet'], [d.area_externa, 'Área externa'], [d.wifi, 'Wi-Fi'], [d.acessivel, 'Acessível']].filter(([v]) => v);
  return (
    <SafeAreaView style={s.tela}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <Pressable onPress={voltar} accessibilityRole="button"><Text style={s.voltar}>‹ Voltar</Text></Pressable>
        <Text style={s.titulo}>{d.nome}</Text>
        {d.fonte === 'ficticio' && <Text style={s.avisoFicticio}>Local fictício, criado para os testes do sistema. Não existe em Uberaba.</Text>}
        {d.fonte === 'openstreetmap' && <Text style={s.nota}>Lugar real de Uberaba. Dados: © colaboradores do OpenStreetMap.</Text>}
        <Text style={s.itemMeta}>
          {d.categoria}{d.faixa_preco ? ` · ${'$'.repeat(d.faixa_preco)}` : ''} · {situacao(d.aberto_agora, d.horario_informado, true)}
        </Text>
        {!!d.descricao && <Text style={s.par}>{d.descricao}</Text>}
        {!!d.endereco && <Text style={s.nota}>{d.endereco}</Text>}
        <View style={s.exemplos}>{atributos.map(([, t]) => <View key={t} style={s.chip}><Text style={s.chipTexto}>{t}</Text></View>)}</View>
        {d.nota_media != null && <Text style={s.par}>Nota {String(d.nota_media).replace('.', ',')} de 5 ({d.total_avaliacoes} {d.total_avaliacoes === 1 ? 'avaliação' : 'avaliações'})</Text>}
        <Text style={s.secao}>Horários</Text>
        {d.horario_informado === false && <Text style={s.nota}>A fonte não informa o horário de funcionamento deste lugar.</Text>}
        {d.horario_informado !== false && DIAS.map((dia, i) => {
          const hs = d.horarios.filter((h) => h.dia_semana === i);
          return (
            <View key={dia} style={s.hora}>
              <Text style={s.nota}>{dia}</Text>
              <Text>{hs.length ? hs.map((h) => `${h.abre}–${h.fecha}`).join(', ') : 'Fechado'}</Text>
            </View>
          );
        })}
        {d.eventos.length > 0 && <Text style={s.secao}>Próximos eventos</Text>}
        {d.eventos.map((ev) => (
          <Text key={ev.id} style={s.par}>
            {ev.nome} — {new Date(ev.inicio).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
          </Text>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: C.papel, paddingTop: Platform.OS === 'android' ? 32 : 0 },
  topo: { paddingHorizontal: 20, paddingTop: 12 },
  marca: { fontSize: 28, fontWeight: '800', color: C.tinta, letterSpacing: -0.5 },
  sub: { color: C.suave, fontSize: 14 },
  caixa: { padding: 20, paddingBottom: 12, borderBottomWidth: 1, borderColor: C.linha },
  rotulo: { fontSize: 12, fontWeight: '700', color: C.suave, letterSpacing: 0.6, marginBottom: 6 },
  linha: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, borderWidth: 1.5, borderColor: C.tinta, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#fff', fontSize: 16 },
  botao: { backgroundColor: C.tinta, borderRadius: 10, paddingHorizontal: 16, justifyContent: 'center' },
  botaoTexto: { color: '#fff', fontWeight: '700', fontSize: 15 },
  exemplos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { borderWidth: 1, borderColor: C.linha, backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipTexto: { color: C.tinta, fontSize: 13 },
  erro: { color: C.erro, margin: 20 },
  resposta: { margin: 16, marginBottom: 6, backgroundColor: '#fff', borderLeftWidth: 4, borderColor: C.ipe, borderRadius: 6, padding: 12 },
  respostaTexto: { fontSize: 15, color: C.tinta },
  nota: { color: C.suave, fontSize: 13, marginTop: 4 },
  item: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: 1, borderColor: C.linha },
  itemNome: { fontSize: 16, fontWeight: '700', color: C.tinta },
  itemMeta: { color: C.suave, fontSize: 14, marginTop: 2 },
  itemDist: { fontWeight: '700', color: C.tinta, marginLeft: 12 },
  voltar: { color: C.tinta, fontSize: 16, marginBottom: 8 },
  titulo: { fontSize: 26, fontWeight: '800', color: C.tinta },
  par: { fontSize: 15, marginTop: 10, color: '#1d2b2f' },
  secao: { fontSize: 17, fontWeight: '700', color: C.tinta, marginTop: 20, marginBottom: 4 },
  selo: { fontSize: 10, fontWeight: '700', color: '#6a4b00', backgroundColor: '#fdf3cf' },
  avisoFicticio: { backgroundColor: '#fdf3cf', borderLeftWidth: 4, borderColor: C.ipe, padding: 8, marginVertical: 6, fontSize: 14 },
  hora: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, borderBottomWidth: 1, borderColor: C.linha },
});
