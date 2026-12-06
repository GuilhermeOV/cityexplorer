// Importa lugares REAIS de Uberaba do OpenStreetMap para o banco.
//
// O OpenStreetMap é um mapa colaborativo com dados abertos (licença ODbL:
// pode usar, citando "© colaboradores do OpenStreetMap"). Por padrão este
// script lê o retrato salvo em database/dados/ (assim o resultado é sempre
// o mesmo e não depende da internet). Com --atualizar, baixa os dados de
// novo pela API Overpass e salva um retrato novo com a data de hoje.
//
//   npm run importar:osm                 (usa o retrato salvo)
//   npm run importar:osm -- --atualizar  (baixa de novo)
//
// Só é importado o que a fonte informa. Se o OpenStreetMap não diz que o
// lugar aceita pet, o campo fica "não" (não podemos afirmar); se não informa
// o horário, o lugar aparece como "horário não informado". Rodar de novo
// atualiza os mesmos lugares (pelo osm_id), sem duplicar.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, query } from '../src/db.js';

const PASTA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'database', 'dados');
const CONSULTA = `[out:json][timeout:90];
area["name"="Uberaba"]["boundary"="administrative"]["admin_level"="8"]->.a;
(nwr["amenity"~"^(bar|pub|restaurant|cafe|fast_food|ice_cream|biergarten|nightclub)$"](area.a);
 nwr["leisure"="park"](area.a); nwr["place"="square"](area.a); nwr["leisure"="garden"]["name"](area.a);
 nwr["tourism"~"^(museum|attraction|artwork)$"](area.a); nwr["amenity"="place_of_worship"]["name"](area.a););
out center tags;`;

async function carregar() {
  if (process.argv.includes('--atualizar')) {
    const r = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST', headers: { 'User-Agent': 'cityexplorer-tcc/1.0' }, body: new URLSearchParams({ data: CONSULTA }),
    });
    if (!r.ok) throw new Error(`Overpass respondeu ${r.status}`);
    const texto = await r.text();
    const arq = path.join(PASTA, `osm_uberaba_${new Date().toISOString().slice(0, 10)}.json`);
    fs.writeFileSync(arq, texto);
    console.log('retrato novo salvo em', arq);
    return JSON.parse(texto);
  }
  const arq = fs.readdirSync(PASTA).filter((f) => f.startsWith('osm_uberaba_')).sort().at(-1);
  console.log('usando o retrato', arq);
  return JSON.parse(fs.readFileSync(path.join(PASTA, arq), 'utf8'));
}

// ---------- categorias ----------
const tem = (t, ...palavras) => palavras.some((p) => (t.cuisine ?? '').toLowerCase().includes(p));
function categoriaDe(t) {
  switch (t.amenity) {
    case 'nightclub': return 'Balada';
    case 'bar': case 'pub': case 'biergarten': return 'Bar';
    case 'cafe': return tem(t, 'ice_cream', 'açaí', 'acai') ? 'Sorveteria' : 'Cafeteria';
    case 'ice_cream': return 'Sorveteria';
    case 'fast_food': return tem(t, 'pizza') ? 'Pizzaria' : tem(t, 'açaí', 'acai', 'ice_cream') ? 'Sorveteria' : 'Lanchonete';
    case 'restaurant': return tem(t, 'pizza') ? 'Pizzaria' : 'Restaurante';
    default: return null;
  }
}
function tipoPonto(t) {
  const nome = (t.name ?? '').toLowerCase();
  if (t.place === 'square' || nome.startsWith('praça') || nome.startsWith('praca')) return 'praca';
  if (t.leisure === 'park' || t.leisure === 'garden') return 'parque';
  if (t.tourism === 'museum' || nome.startsWith('museu') || nome.startsWith('memorial')) return 'museu';
  if (t.amenity === 'place_of_worship') return 'igreja';
  if (t.tourism === 'artwork') return 'monumento';
  return 'outro';
}

// ---------- horário (formatos simples do OpenStreetMap) ----------
// Aceita "09:00-21:00", "Mo-Fr 18:00-23:00", "Mo-Fr 08:00-18:00; Sa 08:00-12:00", "24/7".
// O que não entender é ignorado (o lugar fica "horário não informado").
const DIA = { Su: 0, Mo: 1, Tu: 2, We: 3, Th: 4, Fr: 5, Sa: 6 };
function horarios(texto) {
  if (!texto) return [];
  if (texto.trim() === '24/7') return [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia: d, abre: '00:00', fecha: '23:59' }));
  const out = [];
  for (const parte of texto.split(';').map((s) => s.trim()).filter(Boolean)) {
    const m = parte.match(/^(?:((?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?(?:,(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)*)\s+)?(\d{2}:\d{2})-(\d{2}:\d{2})$/);
    if (!m) { if (/\boff\b/.test(parte)) continue; return []; }       // formato desconhecido: não arrisca
    const dias = new Set();
    for (const faixa of (m[1] ?? 'Mo-Su').split(',')) {
      const [a, b] = faixa.split('-');
      for (let d = DIA[a]; ; d = (d + 1) % 7) { dias.add(d); if (d === DIA[b ?? a]) break; }
    }
    const fecha = m[3] === '24:00' ? '23:59' : m[3];
    if (m[2] === fecha) continue;
    for (const d of dias) out.push({ dia: d, abre: m[2], fecha });
  }
  return out;
}

const COZINHA = { burger: 'hambúrguer', regional: 'regional', pizza: 'pizza', japanese: 'japonesa', sushi: 'sushi', italian: 'italiana',
  middle_eastern: 'árabe', sandwich: 'sanduíches', mexican: 'mexicana', bubble_tea: 'bubble tea', poke: 'poke', steak_house: 'carnes',
  barbecue: 'churrasco', brazilian: 'brasileira', 'açaí': 'açaí', acai: 'açaí' };
function descricao(t) {
  const c = (t.cuisine ?? '').split(/[;,]/).map((x) => x.trim()).filter((x) => COZINHA[x]).map((x) => COZINHA[x]);
  return `Lugar real de Uberaba (dados do OpenStreetMap)${c.length ? `. Culinária: ${[...new Set(c)].join(', ')}` : ''}.`;
}
const endereco = (t) => (t['addr:street'] ? `${t['addr:street']}${t['addr:housenumber'] ? `, ${t['addr:housenumber']}` : ''}` : null);
const sim = (v) => ['yes', 'designated', 'limited', 'wlan', 'free', 'leashed'].includes(v);

// ---------- importação ----------
const dados = await carregar();
const cats = Object.fromEntries((await query("SELECT nome, id FROM categorias WHERE tipo = 'estabelecimento'")).rows.map((r) => [r.nome, r.id]));
let nEst = 0, nPontos = 0, nHor = 0, ignorados = 0;
const cx = await pool.connect();
try {
  await cx.query('BEGIN');
  for (const e of dados.elements) {
    const t = e.tags ?? {};
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (!t.name || lat == null) { ignorados++; continue; }            // sem nome não dá para mostrar
    const osmId = `${e.type}/${e.id}`;
    const cat = categoriaDe(t);
    if (cat) {
      const { rows } = await cx.query(
        `INSERT INTO estabelecimentos (nome, descricao, categoria_id, endereco, telefone, localizacao,
                                       pet_friendly, area_externa, wifi, acessivel, fonte, osm_id)
         VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography, $8, $9, $10, $11, 'openstreetmap', $12)
         -- Reimportar não desfaz o enriquecimento pela web: atributos só viram "sim",
         -- telefone e endereço só são preenchidos se estiverem vazios.
         ON CONFLICT (osm_id) DO UPDATE SET nome = EXCLUDED.nome, categoria_id = EXCLUDED.categoria_id,
           descricao = CASE WHEN estabelecimentos.enriquecido_em IS NULL THEN EXCLUDED.descricao ELSE estabelecimentos.descricao END,
           endereco = COALESCE(estabelecimentos.endereco, EXCLUDED.endereco),
           telefone = COALESCE(estabelecimentos.telefone, EXCLUDED.telefone), localizacao = EXCLUDED.localizacao,
           pet_friendly = estabelecimentos.pet_friendly OR EXCLUDED.pet_friendly,
           area_externa = estabelecimentos.area_externa OR EXCLUDED.area_externa,
           wifi = estabelecimentos.wifi OR EXCLUDED.wifi, acessivel = estabelecimentos.acessivel OR EXCLUDED.acessivel,
           atualizado_em = now()
         RETURNING id, origem_horario`,
        [t.name.trim(), descricao(t), cats[cat], endereco(t), t.phone ?? t['contact:phone'] ?? null, lon, lat,
         sim(t.dog), t.outdoor_seating === 'yes', sim(t.internet_access), t.wheelchair === 'yes', osmId]);
      const id = rows[0].id;
      // horário da web ou do painel tem prioridade: só substitui o que veio do próprio OpenStreetMap
      const hs = horarios(t.opening_hours);
      if (hs.length && [null, 'openstreetmap'].includes(rows[0].origem_horario)) {
        await cx.query('DELETE FROM horarios_funcionamento WHERE estabelecimento_id = $1', [id]);
        for (const h of hs) {
          await cx.query('INSERT INTO horarios_funcionamento (estabelecimento_id, dia_semana, abre, fecha) VALUES ($1, $2, $3, $4)', [id, h.dia, h.abre, h.fecha]);
          nHor++;
        }
        await cx.query("UPDATE estabelecimentos SET origem_horario = 'openstreetmap' WHERE id = $1", [id]);
      }
      nEst++;
    } else {
      await cx.query(
        `INSERT INTO pontos_interesse (nome, tipo, descricao, localizacao, fonte, osm_id)
         VALUES ($1, $2, 'Lugar real de Uberaba (dados do OpenStreetMap).', ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography, 'openstreetmap', $5)
         ON CONFLICT (osm_id) DO UPDATE SET nome = EXCLUDED.nome, tipo = EXCLUDED.tipo, localizacao = EXCLUDED.localizacao`,
        [t.name.trim(), tipoPonto(t), lon, lat, osmId]);
      nPontos++;
    }
  }
  await cx.query('COMMIT');
} catch (e) { await cx.query('ROLLBACK'); throw e; } finally { cx.release(); }

console.log(`Estabelecimentos reais: ${nEst} (linhas de horário: ${nHor}). Pontos de interesse reais: ${nPontos}. Sem nome (ignorados): ${ignorados}.`);
const { rows } = await query(`SELECT fonte, count(*)::int AS n FROM estabelecimentos WHERE ativo GROUP BY fonte ORDER BY fonte`);
console.log('No banco agora:', rows.map((r) => `${r.fonte}: ${r.n}`).join(' · '));
await pool.end();
