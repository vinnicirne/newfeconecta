type ChapterGuide = {
  reference: string;
  title: string;
  description: string;
  summary: string;
  relatedStudy?: { slug: string; title: string };
  sections: ReadonlyArray<{ verse: number; heading: string; explanation: string }>;
};

type ChapterGuides = Readonly<Partial<Record<number, ChapterGuide>>>;

const isaiahChapterGuides: ChapterGuides = {
  31: {
    reference: "Isaías 31",
    title: "Isaías 31: texto completo e explicação",
    description: "Leia Isaías 31 completo e entenda por que Judá foi advertido sobre a aliança com o Egito e como o profeta descreve a proteção de Jerusalém.",
    summary: "Isaías 31 adverte Judá contra buscar segurança no poder militar do Egito diante da ameaça assíria. O capítulo descreve como Deus protegerá Jerusalém e chama o povo a voltar-se para ele.",
    sections: [
      {
        verse: 1,
        heading: "Isaías 31:1–3: por que confiar nos cavalos do Egito?",
        explanation: "Os cavalos e carros representavam a vantagem militar que Judá esperava obter do Egito. Para Isaías, o problema era depositar a esperança nessa força e deixar de buscar a Deus. O versículo 3 lembra que os egípcios e seus cavalos também estão sujeitos à derrota.",
      },
      {
        verse: 4,
        heading: "Isaías 31:4–5: o leão e as aves",
        explanation: "As duas imagens descrevem a proteção de Deus. O leão que resiste ao barulho dos pastores expressa firmeza diante da ameaça. As aves que pairam sobre o ninho ilustram o cuidado com Jerusalém.",
      },
      {
        verse: 6,
        heading: "Isaías 31:6–9: o retorno a Deus e a queda da Assíria",
        explanation: "O chamado para voltar a Deus se torna concreto quando o povo abandona os ídolos que fabricou. A queda da Assíria encerra o capítulo. O profeta atribui o livramento à ação de Deus, em contraste com a esperança de conseguir uma vitória por meio do Egito.",
      },
    ],
  },
  45: {
    reference: "Isaías 45",
    title: "Isaías 45: texto completo e explicação",
    description: "Leia Isaías 45 completo e veja a explicação de Isaías 45:2. Entenda quem foi Ciro e o que significa Deus ir adiante dele e aplainar os caminhos.",
    summary: "Isaías 45 apresenta Ciro, rei da Pérsia, como instrumento de Deus em favor de Israel. Leia o capítulo e entenda o que significa Deus ir adiante de Ciro e nivelar os caminhos em Isaías 45:2.",
    sections: [
      {
        verse: 2,
        heading: "Isaías 45:2: o que significa nivelar os caminhos?",
        explanation: "Deus fala a Ciro, identificado no versículo anterior. Caminhos aplainados, portas de bronze quebradas e ferrolhos despedaçados são imagens dos obstáculos que Deus removeria diante do rei. Os versículos 3 e 4 ligam essa missão ao chamado de Ciro pelo nome e ao cuidado de Deus por Israel.",
      },
      {
        verse: 7,
        heading: "Isaías 45:7: o que o texto quer dizer com adversidade?",
        explanation: "A Bíblia Livre contrapõe paz e adversidade, assim como luz e trevas. Nesse contexto, a adversidade descreve calamidades e reveses históricos. A passagem afirma que tanto os tempos de paz quanto os de crise estão sob a autoridade do Senhor.",
      },
      {
        verse: 22,
        heading: "Isaías 45:22–23: a quem se dirige o chamado à salvação?",
        explanation: "O convite se estende até os limites da terra. O capítulo começa com a missão de um rei específico em favor de Israel e termina com todos os povos convidados a voltar-se para o Senhor. A imagem de todo joelho se dobrar expressa esse reconhecimento universal.",
      },
    ],
  },
};

export const bibleChapterGuides: Readonly<Partial<Record<string, ChapterGuides>>> = {
  isaias: isaiahChapterGuides,
  salmos: {
    23: {
      reference: "Salmo 23",
      title: "Salmo 23: texto completo e significado",
      description: "Leia o Salmo 23 completo e entenda o que significam ‘O Senhor é meu pastor’, o vale da sombra da morte e a mesa preparada diante dos inimigos.",
      summary: "O Salmo 23 descreve a confiança de quem encontra em Deus direção, descanso e companhia no perigo. Nos primeiros versículos, Deus guia como um pastor. No fim, acolhe o salmista à mesa como um anfitrião.",
      relatedStudy: { slug: "salmo-23", title: "Salmo 23 e o cuidado de Deus" },
      sections: [
        {
          verse: 1,
          heading: "Salmo 23:1–3: o que significa ‘O Senhor é meu pastor’?",
          explanation: "O pastor procura alimento, água e caminhos seguros para o rebanho. No salmo, as pastagens e as águas tranquilas tornam concreto o cuidado de Deus. Os caminhos de justiça ligam esse cuidado à direção que ele oferece ao salmista.",
        },
        {
          verse: 4,
          heading: "Salmo 23:4: o vale da sombra da morte",
          explanation: "O vale representa uma travessia de perigo profundo. Nesse ponto, o salmista passa a falar diretamente com Deus. A confiança vem de saber que Deus caminha com ele. A vara e o cajado são instrumentos do pastor e expressam proteção e direção.",
        },
        {
          verse: 5,
          heading: "Salmo 23:5–6: a mesa preparada e o cálice transbordante",
          explanation: "A imagem muda do campo para a mesa. O óleo na cabeça e o cálice cheio expressam a generosidade de quem acolhe. A mesa é preparada na presença dos inimigos, e o salmo termina com a esperança de que a bondade de Deus acompanhe o salmista por toda a vida.",
        },
      ],
    },
  },
};
