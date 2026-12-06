// Briefing questionnaire, shared by the /briefing page and (later) the worker
// that renders the PDF. Option labels are what gets stored and sent.

export type QuestionType =
  | 'text'
  | 'tel'
  | 'email'
  | 'number'
  | 'area'
  | 'tiles'
  | 'swatch'
  | 'bars'
  | 'yesno'
  | 'pills'
  | 'stepper'
  | 'people';

export interface Option {
  label: string;
  /** Bar caption, when the label is too long to fit under a bar */
  short?: string;
  desc?: string;
  /** SVG path data on a 24x24 grid, drawn as a stroke */
  icon?: string;
  /** Big text above the label, e.g. a price */
  kicker?: string;
  /** CSS background shown on top of the tile (texture or palette) */
  tex?: string;
  /** Swatch color */
  hex?: string;
  /** Photo key in images.ts */
  image?: string;
}

export interface Question {
  id: string;
  /** `{nome}` is replaced by the client's first name, or dropped with its comma */
  label: string;
  type: QuestionType;
  /** Every question must be answered unless marked optional */
  optional?: boolean;
  /** Exclusive "none of these" choice for multi-choice questions */
  none?: string;
  multi?: boolean;
  hint?: string;
  placeholder?: string;
  /** Room badge shown above the question */
  tag?: string;
  /** Minimum tile width in the grid */
  tileMin?: string;
  /** Tile row sizes, in option order, e.g. [3, 4, 4]; each row starts on a new line */
  rows?: number[];
  /** Label of an extra free-text field, stored as `${id}_extra` */
  extra?: string;
  /** Only show the extra field when this option is picked */
  extraOn?: string;
  options?: Option[];
}

export interface Chapter {
  title: string;
  intro: string;
  bg: string;
  fg: string;
  questions: Question[];
}

/** One resident; the first one is always the person filling the form */
export interface Person {
  relacao: string;
  nome: string;
  idade: string;
  ocupacao: string;
}

export const SELF = 'Você';
/** Quick-add buttons on the residents screen */
export const RELATIONS = ['Cônjuge', 'Filho(a)', 'Outra pessoa'];

export type AnswerValue = string | string[] | number | Person[];
export type Answers = Record<string, AnswerValue>;

const icons = {
  phone:
    'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
  sms: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M22 6l-10 7L2 6',
  chat: 'M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5z',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z M12 1v2 M12 21v2 M4.2 4.2l1.4 1.4 M18.4 18.4l1.4 1.4 M1 12h2 M21 12h2 M4.2 19.8l1.4-1.4 M18.4 5.6l1.4-1.4',
  sunset: 'M17 18a5 5 0 0 0-10 0 M12 9V2 M4.2 10.2l1.4 1.4 M1 18h2 M21 18h2 M18.4 11.6l1.4-1.4 M23 22H1 M8 6l4-4 4 4',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z',
  sofa: 'M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3 M2 11v5a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v2H6v-2a2 2 0 0 0-4 0z M4 18v2 M20 18v2',
  bed: 'M2 4v16 M2 8h18a2 2 0 0 1 2 2v10 M2 17h20 M6 8v9',
  pot: 'M3 11h18 M5 11v7a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-7 M8 7c0-1 1-2 2-2 M12 7c0-1 1-2 2-2 M1 11h2 M21 11h2',
  home: 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M9 22V12h6v10',
  dots: 'M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z M19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z M5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  cart: 'M9 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2z M20 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2z M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6',
  store: 'M3 9l1.5-6h15L21 9 M3 9v12h18V9 M3 9h18 M9 21v-6h6v6',
  star: 'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2-6.2 3.2L7 14.2 2 9.3l6.9-1z',
};

const BLUE = '#2c3696';
const ORANGE = '#f25828';
const GRAPHITE = '#393536';
const WHITE = '#ffffff';
const INK = '#1c1a1b';

const yesNo: Option[] = [{ label: 'Sim' }, { label: 'Não' }];
const labels = (...xs: string[]): Option[] => xs.map((label) => ({ label }));
const palette = (a: string, b: string, c: string) =>
  `linear-gradient(90deg, ${a} 0 33.3%, ${b} 33.3% 66.6%, ${c} 66.6%)`;
const swatches = (pairs: [string, string][]): Option[] => pairs.map(([label, hex]) => ({ label, hex }));
const tellUs = 'Conte pra gente';

export const chapters: Chapter[] = [
  {
    title: 'Sobre vocês',
    intro: 'Primeiro, quem são vocês e como gostam de ser chamados.',
    bg: BLUE,
    fg: WHITE,
    questions: [
      { id: 'nome', label: 'Para começar, qual o seu nome completo?', type: 'text', placeholder: 'Seu nome' },
      { id: 'telefone', label: 'Prazer, {nome}! Qual o melhor telefone ou WhatsApp?', type: 'tel', placeholder: '(00) 00000-0000' },
      { id: 'email', label: 'E o seu e-mail?', type: 'email', placeholder: 'voce@email.com' },
      {
        id: 'moradores',
        label: 'Quem vai viver nesse espaço, {nome}?',
        hint: 'Adicione cada pessoa com nome, idade e ocupação. Assim pensamos o projeto para todos.',
        type: 'people',
      },
      { id: 'endereco', label: 'Qual o endereço do projeto ou da obra?', type: 'text', placeholder: 'Rua, número, bairro, cidade' },
      { id: 'hobbies', label: 'Quais são seus hobbies e atividades do dia a dia?', type: 'area', placeholder: 'Ler, cozinhar, receber amigos, correr…' },
      {
        id: 'contato',
        label: 'Como prefere que a gente entre em contato?',
        hint: 'Pode escolher mais de um.',
        type: 'tiles',
        multi: true,
        options: [
          { label: 'Telefone', icon: icons.phone },
          { label: 'SMS', icon: icons.sms },
          { label: 'E-mail', icon: icons.mail },
          { label: 'WhatsApp', icon: icons.chat },
        ],
      },
      {
        id: 'horario',
        label: 'E em quais horários é melhor falar com você?',
        hint: 'Pode escolher mais de um.',
        type: 'tiles',
        multi: true,
        extra: 'Alguma observação? (opcional)',
        options: [
          { label: 'Manhã', icon: icons.sun },
          { label: 'Tarde', icon: icons.sunset },
          { label: 'Noite', icon: icons.moon },
        ],
      },
      { id: 'visitas', label: 'Costumam receber visitas? Com que frequência, e quantas pessoas?', type: 'area', placeholder: 'Ex.: a família toda aos domingos, umas 10 pessoas' },
    ],
  },
  {
    title: 'Sonhos e investimento',
    intro: 'Agora a parte boa: o que vocês imaginam para esse espaço.',
    bg: ORANGE,
    fg: INK,
    questions: [
      { id: 'desejos', label: 'Quais são seus desejos e sonhos para a sua casa?', type: 'area', placeholder: 'Escreva à vontade' },
      { id: 'intencoes', label: 'Quais suas intenções para o espaço?', type: 'area', placeholder: 'Escreva à vontade' },
      { id: 'necessidades', label: 'E quais são as suas necessidades?', type: 'area', placeholder: 'Escreva à vontade' },
      {
        id: 'orcamento',
        label: 'Quanto estaria disposto a investir na obra, mobiliário planejado, etc?',
        type: 'bars',
        extra: 'Qual valor?',
        extraOn: 'Outro',
        options: [
          { label: 'Até R$20.000,00', short: 'até 20 mil' },
          { label: 'De R$20.000,00 a R$40.000,00', short: '20 a 40 mil' },
          { label: 'De R$40.000,00 a R$70.000,00', short: '40 a 70 mil' },
          { label: 'De R$70.000,00 a R$100.000,00', short: '70 a 100 mil' },
          { label: 'De R$100.000,00 a R$150.000,00', short: '100 a 150 mil' },
          { label: 'Acima de R$150.000,00', short: '+150 mil' },
          { label: 'Outro', short: 'outro valor' },
        ],
      },
      { id: 'inclui', label: 'Nesse valor estariam inclusos os móveis e adornos?', type: 'yesno', options: yesNo },
    ],
  },
  {
    title: 'Escolhas e prazos',
    intro: 'Um pouco sobre como vocês escolhem as coisas, e quando querem começar.',
    bg: GRAPHITE,
    fg: WHITE,
    questions: [
      {
        id: 'moveis',
        label: 'Sobre móveis soltos (mesas, cadeiras, sofás), você:',
        type: 'tiles',
        tileMin: '220px',
        options: [
          { label: 'Lojas online', desc: 'Menor qualidade e design, melhor preço', icon: icons.cart },
          { label: 'Lojas físicas', desc: 'Boa qualidade e design', icon: icons.store },
          { label: 'Design exclusivo', desc: 'Peça assinada ou feita pelo escritório', icon: icons.star },
        ],
      },
      {
        id: 'cabeceira',
        label: 'Se tivesse que comprar uma mesa de cabeceira, qual seria a sua escolha?',
        type: 'tiles',
        tileMin: '220px',
        options: [
          { label: 'Melhor custo', kicker: 'R$ 600', desc: 'até R$600,00' },
          { label: 'Melhor qualidade e design', kicker: 'R$ 3.500', desc: 'até R$3.500,00' },
          { label: 'Exclusividade', kicker: 'R$ 8.000+', desc: 'a partir de R$8.000,00' },
        ],
      },
      { id: 'inicio', label: 'Daqui a quantos meses gostaria de iniciar a obra?', type: 'stepper' },
      { id: 'pronta', label: 'E em quantos meses gostaria de ter a obra pronta?', type: 'stepper' },
      {
        id: 'profissionais',
        label: 'Já tem profissionais com quem faz questão de trabalhar?',
        optional: true,
        hint: 'Projetos complementares (hidrossanitário, estrutural, PPCI, elétrico…) ou pintores, marceneiros, bombeiros, eletricistas.',
        type: 'area',
        placeholder: 'Se sim, cite quais',
      },
      { id: 'manter', label: 'Deseja manter algum móvel que já tem, incluindo eletrodomésticos?', type: 'area', optional: true, placeholder: 'Se sim, cite quais' },
    ],
  },
  {
    title: 'Cores',
    intro: 'Toque nas cores que te fazem bem. Pode escolher quantas quiser.',
    bg: BLUE,
    fg: WHITE,
    questions: [
      {
        id: 'tom',
        label: 'Que tons de cor mais te agradam?',
        type: 'tiles',
        multi: true,
        tileMin: '150px',
        options: [
          { label: 'Claros', tex: palette('#f7f3ee', '#e9e1d6', '#d8cfc3') },
          { label: 'Escuros', tex: palette('#2b2a2c', '#3d3a36', '#55331f') },
          { label: 'Contrastes', tex: palette('#1c1a1b', '#ffffff', '#f25828') },
          { label: 'Tons pastéis', tex: palette('#f4cfc8', '#cfe3d9', '#d6d8f2') },
          { label: 'Neutros', tex: palette('#e8e4df', '#b9b4ad', '#7d7872') },
        ],
      },
      { id: 'neutras', none: 'Não gosto de nenhuma', label: 'Das cores neutras, quais você gosta?', type: 'swatch', multi: true, options: swatches([['Branco', '#ffffff'], ['Preto', '#1c1a1b'], ['Cinza', '#9a9898'], ['Bege', '#d9c7a7'], ['Marrom', '#6b4a32']]) },
      { id: 'primarias', none: 'Não gosto de nenhuma', label: 'E das primárias?', type: 'swatch', multi: true, options: swatches([['Azul', '#2c5fb3'], ['Vermelho', '#c8312b'], ['Amarelo', '#f2c230']]) },
      { id: 'secundarias', none: 'Não gosto de nenhuma', label: 'Das secundárias?', type: 'swatch', multi: true, options: swatches([['Verde', '#3f8a4a'], ['Violeta', '#6c3fa0'], ['Laranja', '#f07a22']]) },
      {
        id: 'terciarias', none: 'Não gosto de nenhuma',
        label: 'E das terciárias, ou intermediárias?',
        type: 'swatch',
        multi: true,
        options: swatches([
          ['Abóbora', '#e0711c'],
          ['Púrpura', '#7a2a6e'],
          ['Amarelo ouro', '#d9a514'],
          ['Amarelo limão', '#e3e33a'],
          ['Ocre', '#c48a2c'],
          ['Azul anil', '#2e3f8f'],
          ['Azul turquesa', '#2bb3b1'],
        ]),
      },
      { id: 'naoGosta', label: 'Tem alguma cor que vocês não gostam?', type: 'text', optional: true, placeholder: 'Qual?' },
      {
        id: 'estilo',
        optional: true,
        label: 'Quais destes estilos mais combinam com você?',
        hint: 'Pode escolher vários.',
        type: 'tiles',
        multi: true,
        // Big picture tiles: three per row on desktop
        tileMin: '240px',
        none: 'Não sei',
        options: [
          { label: 'Contemporâneo', image: 'contemporaneo' },
          { label: 'Minimalista', image: 'minimalista' },
          { label: 'Escandinavo', image: 'escandinavo' },
          { label: 'Industrial', image: 'industrial' },
          { label: 'Clássico', image: 'classico' },
          { label: 'Rústico', image: 'rustico' },
          { label: 'Boho', image: 'boho' },
          { label: 'Maximalista', image: 'maximalista' },
        ],
      },
    ],
  },
  {
    title: 'Materiais e estilo',
    intro: 'Texturas, materiais e o clima que vocês querem sentir em casa.',
    bg: ORANGE,
    fg: INK,
    questions: [
      {
        id: 'materiais',
        label: 'Quais desses materiais mais te agradam?',
        hint: 'Pode escolher vários.',
        type: 'tiles',
        multi: true,
        tileMin: '170px',
        // Stones, wallpaper and metalwork, then woods and fibers, then furniture
        rows: [4, 4, 4],
        options: [
          { label: 'Pedras nobres', desc: 'mármore, granito', image: 'pedras-nobres' },
          { label: 'Pedras naturais', desc: 'são tomé, ardósia, potiguar', image: 'pedras-naturais' },
          { label: 'Papel de parede', image: 'papel-de-parede' },
          { label: 'Serralheria', desc: 'portas, painéis e grades em metal', image: 'serralheria' },
          { label: 'Madeira clara', desc: 'marfim', image: 'madeira-clara' },
          { label: 'Madeira escura', desc: 'pau d’arco', image: 'madeira-escura' },
          { label: 'Madeira vermelha', desc: 'mogno', image: 'madeira-vermelha' },
          { label: 'Fibras naturais', desc: 'junco, cana da índia, rattan', image: 'fibras-naturais' },
          { label: 'Móveis metálicos', desc: 'tubulares, ferro batido', image: 'moveis-metalicos' },
          { label: 'Móveis de madeira nobre', image: 'madeira-nobre' },
          { label: 'Móveis prontos', image: 'moveis-prontos' },
          { label: 'Móveis com design exclusivo', image: 'design-exclusivo' },
        ],
      },
      {
        id: 'setor',
        label: 'Quais setores da casa você mais gosta?',
        hint: 'Pode escolher mais de um.',
        type: 'tiles',
        multi: true,
        tileMin: '170px',
        extra: 'Qual?',
        extraOn: 'Outro',
        options: [
          { label: 'Social', desc: 'salas, jogos, piscina, gourmet', icon: icons.sofa },
          { label: 'Íntimo', desc: 'quartos, banheiros', icon: icons.bed },
          { label: 'Serviço', desc: 'cozinha, dependência', icon: icons.pot },
          { label: 'Todos', icon: icons.home },
          { label: 'Outro', icon: icons.dots },
        ],
      },
      { id: 'ambiente', label: 'Você prefere um ambiente:', hint: 'Pode escolher vários.', type: 'pills', multi: true, options: labels('Descontraído', 'Intimista', 'Silencioso', 'Com luz indireta', 'Pouco mobiliário') },
      { id: 'plantas', label: 'Você gosta de plantas?', type: 'yesno', options: labels('Sim', 'Médio', 'Não') },
      {
        id: 'tecido',
        label: 'Quais tecidos você gosta?',
        hint: 'Pode escolher vários.',
        type: 'tiles',
        multi: true,
        tileMin: '150px',
        options: [
          { label: 'Xadrez', image: 'xadrez' },
          { label: 'Liso', image: 'liso' },
          { label: 'Listras', image: 'listras' },
          { label: 'Estampados', image: 'estampados' },
          { label: 'Floral', image: 'floral' },
        ],
      },
    ],
  },
  {
    title: 'Hábitos',
    intro: 'Perguntas rápidas sobre o dia a dia. Toque e siga.',
    bg: GRAPHITE,
    fg: WHITE,
    questions: [
      { id: 'funcional', label: 'Você acha que se deve sacrificar o funcional a favor do belo?', type: 'yesno', options: yesNo },
      { id: 'arte', label: 'Você gosta de obras de arte, como quadros e esculturas?', type: 'yesno', options: yesNo },
      { id: 'objetos', label: 'E objetos de decoração, como estátuas, potes e porta-retratos?', hint: 'Pode escolher vários.', type: 'pills', multi: true, options: labels('Poucos objetos', 'Alguns', 'Muitos', 'Antigos', 'Novos') },
      { id: 'apego', optional: true, label: 'Existe algum objeto de apego emocional que gostariam de expor? Colecionam alguma coisa?', type: 'area', placeholder: tellUs },
      { id: 'almoca', label: 'Você almoça em casa?', type: 'yesno', options: yesNo },
      { id: 'curteVaranda', label: 'Gosta de curtir a varanda?', type: 'yesno', options: yesNo },
      { id: 'musica', label: 'Em que lugar da casa prefere ouvir música?', type: 'text', placeholder: 'Ex.: sala, varanda' },
      { id: 'tv', label: 'E em que lugar prefere assistir TV?', type: 'text', placeholder: 'Ex.: sala, quarto' },
      { id: 'jogar', optional: true, label: 'Gosta de jogar?', type: 'text', placeholder: 'Videogame, cartas, sinuca…' },
      { id: 'animais', optional: true, label: 'Gosta de criar animais? Quais?', type: 'text', placeholder: 'Ex.: dois gatos' },
      { id: 'armarios', label: 'Gosta de muitos armários? Tem muita coisa para guardar?', type: 'yesno', options: yesNo },
      { id: 'bar', label: 'Gostaria de um cantinho para um barzinho?', type: 'yesno', options: yesNo },
      { id: 'tomadas', label: 'Deseja mais tomadas, interruptores, pontos de internet e telefone?', type: 'yesno', options: yesNo },
      { id: 'espaco', optional: true, label: 'Precisam de um espaço especial para alguma coisa?', hint: 'Livros, discos, enfeites, cristaleiras…', type: 'area', placeholder: tellUs },
    ],
  },
  {
    title: 'Cômodo por cômodo',
    intro: 'Algum hábito em cada ambiente que a gente precisa saber? Se não tiver, é só pular.',
    bg: BLUE,
    fg: WHITE,
    questions: [
      { id: 'cozinha', optional: true, tag: 'Cozinha', label: 'Algum hábito na cozinha que seja importante sabermos?', type: 'area', placeholder: 'Ex.: cozinho todo dia, faço pão…' },
      { id: 'tecnologia', optional: true, tag: 'Cozinha', label: 'São adeptos à tecnologia? Quais equipamentos são exigência?', type: 'area', placeholder: 'Ex.: adega, cooktop de indução…' },
      { id: 'salas', optional: true, tag: 'Salas de estar e jantar', label: 'Algum hábito na sala de estar ou de jantar?', type: 'area', placeholder: tellUs },
      { id: 'gourmet', optional: true, tag: 'Varandas e gourmet', label: 'Algum hábito na varanda ou no espaço gourmet?', type: 'area', placeholder: tellUs },
      { id: 'quartos', optional: true, tag: 'Quartos', label: 'Algum hábito nos quartos que seja importante sabermos?', type: 'area', placeholder: tellUs },
      { id: 'roupeiros', optional: true, tag: 'Quartos', label: 'O que precisa nos roupeiros e armários?', hint: 'Gavetas, cabideiros, calceiros, prateleiras, nichos…', type: 'area', placeholder: tellUs },
      { id: 'portas', optional: true, tag: 'Quartos', label: 'Alguma preferência para as portas dos armários?', type: 'text', placeholder: 'Ex.: de correr, com espelho' },
      { id: 'bancada', optional: true, tag: 'Quartos', label: 'Gostaria de uma bancada para maquiagem, joias, etc?', type: 'text', placeholder: tellUs },
      { id: 'principal', optional: true, tag: 'Quarto principal', label: 'Algum hábito no quarto principal?', type: 'area', placeholder: tellUs },
      { id: 'hospedes', optional: true, tag: 'Hóspedes e escritório', label: 'Algum hábito no quarto de hóspedes ou no escritório?', type: 'area', placeholder: tellUs },
      { id: 'servico', optional: true, tag: 'Área de serviço', label: 'Algum hábito na área de serviço?', type: 'area', placeholder: tellUs },
    ],
  },
  {
    title: 'Para fechar',
    intro: 'Duas últimas: o que a gente não deve fazer de jeito nenhum.',
    bg: ORANGE,
    fg: INK,
    questions: [
      { id: 'naoDeseja', label: 'O que você NÃO gosta e NÃO quer ter na sua casa?', hint: 'Móveis, objetos, cores, decorações.', type: 'area', placeholder: 'Pode ser sincero' },
      { id: 'incomoda', label: 'O que mais te incomoda ou faz falta na sua casa atual?', type: 'area', placeholder: tellUs },
    ],
  },
];
