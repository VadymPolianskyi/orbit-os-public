// Search facets — one grounded Gemini call each, per search area. A single
// "find everything" call only returns the most prominent results, so each facet
// asks for one slice of what the user cares about, with its own example Google
// queries and (in SC) its own venue checklist.
//
// `prior` is the starting belief that events from this facet will interest the
// user (0–1). ranking/learning.js's planFacets() combines it with real
// feedback to decide which facets get a call in each research run; `always`
// facets run every time; `once` facets run for the first search area only
// (their radius already covers the others).
const SEARCH_FACETS = [
  {
    id: 'music',
    label: 'Música ao vivo',
    prior: 0.7,
    focus: 'música ao vivo para ouvir de verdade: jazz, blues, música instrumental, choro, MPB, rock, samba de raiz, música clássica, orquestras, música de câmara, recitais, big bands, shows acústicos',
    queries: ['agenda jazz {city} {month}', 'shows {city} {month} {year}', 'concerto orquestra {city} {year}', 'música instrumental ao vivo {city}'],
    scVenues: 'Jazzinn, Villa Romana Shopping (série "Sexta Jazz"), TUM Jazz, Imagem da Ilha ("Terças Sonoras"), Camerata Florianópolis, Orquestra Sinfônica de Santa Catarina (OSSCA), Centro Integrado de Cultura (CIC), Teatro Ademir Rosa, Fundação Cultural BADESC.',
  },
  {
    id: 'big_shows',
    label: 'Grandes shows',
    prior: 0.6,
    focus: 'grandes shows e turnês de artistas famosos (nacionais e internacionais), shows em arenas e casas grandes, festivais de música com atrações conhecidas',
    queries: ['show {city} {month} {year} ingressos', 'turnê {year} {city}', 'grandes shows Santa Catarina {month} {year}', 'festival de música {city} {year}'],
    scVenues: 'Centrosul, Arena Petry (São José), Stage Music Park, P12 Parador Internacional, Jurerê Internacional, Teatro Ademir Rosa (CIC).',
  },
  {
    id: 'stage',
    label: 'Comédia e teatro',
    prior: 0.65,
    focus: 'stand-up comedy e shows de humor, teatro, dança, ópera, circo, musicais e espetáculos',
    queries: ['stand-up comedy {city} {month}', 'teatro {city} {month} {year}', 'espetáculo {city} {month} {year}', 'show de humor {city} {year}'],
    scVenues: 'Teatro Álvaro de Carvalho (TAC), Teatro Ademir Rosa (CIC), Teatro Pedro Ivo, Teatro da UFSC, Teatro SESC Prainha, Floripa Comedy Club.',
  },
  {
    id: 'sea_sunset',
    label: 'Mar e pôr do sol',
    prior: 0.75,
    focus: 'o mar e o pôr do sol: eventos náuticos, regatas e vela, canoa havaiana e remadas/SUP ao amanhecer ou ao pôr do sol, passeios de barco/escuna ao entardecer, sunset sessions com música, luaus, música ou cinema ao ar livre na orla, festas de pescadores e de frutos do mar, observação de golfinhos/baleias',
    queries: ['pôr do sol {city} evento {month}', 'sunset {city} {month} {year}', 'regata {city} {year}', 'canoa havaiana {city} amanhecer', 'luau {city} {month}'],
    scVenues: 'remadas ao amanhecer na Ponte Hercílio Luz (ex.: Kanoa, Kanaloa Va\'a), Lagoa da Conceição, pôr do sol em Santo Antônio de Lisboa e Sambaqui, Jurerê Internacional, Praia Mole, Barra da Lagoa, Iate Clube Veleiros da Ilha, Ribeirão da Ilha, escunas de Canasvieiras.',
  },
  {
    id: 'festivals_public',
    label: 'Festivais e eventos públicos',
    prior: 0.7,
    focus: 'festivais e eventos públicos: festivais culturais e gastronômicos, festas populares e tradições açorianas, programação gratuita da prefeitura e das fundações de cultura, eventos em praças, parques e orlas, programação de Natal, Réveillon e temporada de verão, feiras',
    queries: ['festival {city} {month} {year}', 'prefeitura {city} agenda eventos {month}', 'evento gratuito {city} {month} {year}', 'o que fazer em {city} fim de semana'],
    scVenues: 'Fundação Cultural de Florianópolis Franklin Cascaes (FCFFC), Fundação Catarinense de Cultura (FCC), Largo da Alfândega e Mercado Público, Praça XV, Beira-Mar Norte, Santo Antônio de Lisboa, Lagoa da Conceição, SESC SC.',
    seasonal: true,
  },
  {
    id: 'culture',
    label: 'Cultura e cinema',
    prior: 0.55,
    focus: 'cultura: exposições de arte, museus, visitas culturais e patrimônio histórico, mostras e festivais de cinema, cinema ao ar livre, cineclubes, lançamentos de livros',
    queries: ['exposição {city} {month} {year}', 'museu {city} programação', 'mostra de cinema {city} {year}', 'cinema ao ar livre {city}'],
    scVenues: 'Museu de Arte de Santa Catarina (MASC), Sesc Museu de Florianópolis, Museu Histórico de Santa Catarina, Museu Victor Meirelles, Centro Cultural da Marinha, Paradigma CineArte, Cineclube UFSC.',
  },
  {
    id: 'regional',
    label: 'Vale a viagem',
    prior: 0.6,
    once: true,
    regional: true,
    focus: 'os eventos MAIS especiais da região, em cidades até ~150 km de distância, que valham a viagem: grandes festivais, festas tradicionais grandes, shows de artistas famosos, festivais de jazz/música, grandes eventos náuticos e de praia',
    queries: ['festival Santa Catarina {month} {year}', 'eventos litoral catarinense {month} {year}', 'grandes eventos SC {month} {year}', 'festa tradicional Santa Catarina {month}'],
    scVenues: 'Garopaba, Imbituba (Praia do Rosa), Bombinhas, Porto Belo, Governador Celso Ramos, Itapema, Balneário Camboriú, Itajaí, Blumenau, Brusque, Pomerode.',
  },
  {
    id: 'activities',
    label: 'Passeios e experiências',
    prior: 0.45,
    focus: 'atividades e experiências: passeios, trilhas guiadas, tours, festivais gastronômicos, degustações e experiências ao ar livre',
    queries: ['festival gastronômico {city} {month}', 'passeio guiado {city}', 'trilha guiada {city} {month}', 'experiência ao ar livre {city}'],
    scVenues: 'Santo Antônio de Lisboa, Lagoa da Conceição, Ribeirão da Ilha, Costa da Lagoa, Ilha do Campeche.',
  },
  {
    id: 'sports',
    label: 'Esportes',
    prior: 0.3,
    focus: 'esportes e competições: corridas de rua, triatlo, campeonatos e etapas de surf, vela, vôlei de praia, jogos de times locais',
    queries: ['corrida de rua {city} {year}', 'campeonato {city} {month} {year}', 'etapa de surf {city} {year}'],
    scVenues: 'etapas de surf na Joaquina e Praia Mole, corridas na Beira-Mar Norte, jogos do Avaí e do Figueirense.',
  },
  {
    id: 'professional',
    label: 'Tecnologia e negócios',
    prior: 0.3,
    focus: 'meetups de tecnologia, eventos de startups e inovação, conferências e palestras abertas ao público',
    queries: ['meetup tecnologia {city} {month}', 'evento startups {city} {year}', 'conferência {city} {year}'],
    scVenues: 'ACATE, Sapiens Parque, CentroSul, SEBRAE SC.',
  },
  {
    id: 'explore',
    label: 'Surpresas',
    prior: 0.5,
    always: true,
    focus: 'SURPRESAS: eventos especiais, únicos ou incomuns que não se encaixam nas categorias de sempre — experiências diferentes, pop-ups, eventos temporários, concertos à luz de velas, jantares e programas românticos, sessões especiais',
    queries: ['evento diferente {city} {month}', 'concerto à luz de velas {city}', 'programa romântico {city} {month}', 'novidade {city} {month} {year}'],
    scVenues: 'shoppings (agendas de eventos), hotéis e beach clubs, centros culturais.',
  },
];

const FACETS_BY_ID = Object.fromEntries(SEARCH_FACETS.map((f) => [f.id, f]));
const FACET_IDS = SEARCH_FACETS.map((f) => f.id);

module.exports = { SEARCH_FACETS, FACETS_BY_ID, FACET_IDS };
