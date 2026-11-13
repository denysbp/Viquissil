const window = {};
(function () {
  const version = '2026-10-30.3',
    combined = 'Tranças e Twist soltas com postiço';
  const lists = {
    braids: [
      '4 pentes',
      '4 ceras',
      'Elásticos',
      'Suporte de postiço',
      'Avental preto',
      'Pulseira para cera',
      'Escova secadora ou secador e escova',
      'Protetor térmico',
      'Espuma',
      'Spray',
      'Tesoura',
      'Isqueiro',
      'Escova',
      '2 escovas de baby hair',
    ],
    nails: [
      '1 cabine',
      'Broca',
      '3 limas',
      '2 colas de unhas',
      'Álcool',
      'Rolo de papel higiénico',
      'Alicate',
      '2 aparadores de cutículas',
      'Tips',
      'Primer da marca Andreia (obrigatório)',
      'Base coat da marca Andreia (obrigatório)',
      'Top coat da marca Andreia (obrigatório)',
      'Gel branco e rosa leitoso de alta viscosidade da marca Andreia (obrigatório)',
      'Verniz gel das cores primárias',
      'Verniz branco e preto',
      '2 pincéis para aplicar gel',
      'Avental preto',
      'Máscaras',
      'Luvas',
      'Óleo de cutículas',
      'Creme',
    ],
    men: [
      '4 pentes',
      '4 ceras',
      'Elásticos pequenos pretos',
      'Avental preto',
      'Pulseira para cera',
      'Escova secadora ou secador e escova',
      'Protetor térmico',
      'Espuma',
      'Spray',
      'Tesoura',
      'Isqueiro',
    ],
    locs: [
      '4 pentes',
      '4 ceras próprias para locs',
      'Elásticos pequenos pretos',
      'Avental preto',
      'Pulseira para cera',
      'Espuma',
      'Spray',
      'Tesoura',
      'Óleo',
      'Grampos de ferro',
    ],
    weave: [
      'Linhas',
      'Agulhas',
      'Lâminas',
      'Tesouras',
      'Chapinha',
      'Secador ou escova secadora elétrica',
      'Protetor térmico',
      'Brilho',
      'Pentes',
      'Escovas',
      'Escovas de baby hair',
      'Cera em bastão',
      'Gel',
      'Ativador de cachos',
    ],
    styling: [
      'Chapinha',
      'Secador ou escova secadora elétrica',
      'Babyliss',
      '2 escovas de baby hair',
      '2 escovas',
      '4 potes de gel',
      '2 fixadores',
      'Agulhas',
      'Linhas',
      'Elásticos pretos pequenos',
      'Elásticos / punhos grandes',
      '4 pentes finos',
      'Grampos',
      'Brilho',
      'Espuma',
      'Protetor térmico',
      'Cola de cabelo',
      'Tesoura',
      'Isqueiro',
      'Avental preto',
      'Esponja',
    ],
  };
  lists.lashes = [
    'Pinças e escovas descartáveis',
    'Cílios do volume e comprimento combinados',
    'Adesivo dentro da validade e armazenado conforme o fabricante',
    'Proteções e material de isolamento',
    'Produtos de limpeza e remoção próprios para cílios',
    'Iluminação e apoio de trabalho adequados',
  ];
  const aliases = [
    'Tranças',
    'Tranças com postiço',
    'Tranças soltas com postiço',
    'Twist',
    'Twist com postiço',
    combined,
  ];
  const canonicalSkill = (s) =>
    aliases.includes(s)
      ? combined
      : ['Penteados', 'Penteado simples'].includes(s)
        ? 'Penteado elaborado'
        : s === 'Corridas / viradas'
          ? 'Corridas / viradas com postiço'
          : s;
  const canonicalCourse = (s) => canonicalSkill(s);
  const groupFor = (s) => {
    s = canonicalSkill(s);
    return s === combined || s === 'Corridas / viradas com postiço'
      ? 'braids'
      : s === 'Unhas'
        ? 'nails'
        : s === 'Cílios'
          ? 'lashes'
          : s === 'Locs'
            ? 'locs'
            : ['Tranças de homem', 'Tranças de homem com cabelo natural'].includes(s)
              ? 'men'
              : s === 'Tissagem' || s === 'Aplicação de tissagem'
                ? 'weave'
                : s === 'Penteados' || s === 'Penteado simples' || s === 'Penteado elaborado'
                  ? 'styling'
                  : null;
  };
  const groupsFor = (values) => [...new Set(values.map(groupFor).filter(Boolean))];
  const titles = {
    lashes: 'Cílios · candidatura de profissional com experiência',
    braids: 'Tranças e twist com postiço / corridas e viradas com postiço',
    nails: 'Unhas',
    men: 'Tranças de homem com cabelo natural',
    locs: 'Locs',
    weave: 'Tissagem',
    styling: 'Penteado elaborado',
  };
  function validate(values, commitment) {
    const groups = groupsFor(values);
    if (!groups.length) throw Error('Escolha uma técnica com lista de materiais disponível.');
    if (
      !commitment ||
      commitment.version !== version ||
      commitment.committed !== true ||
      groups.some(
        (key) =>
          !Array.isArray(commitment.groups?.[key]) ||
          commitment.groups[key].length !== lists[key].length ||
          new Set(commitment.groups[key]).size !== lists[key].length ||
          lists[key].some((_, i) => !commitment.groups[key].includes(i)),
      )
    )
      throw Error(
        'Confirme todos os materiais e o compromisso de os trazer. Sem estes materiais, o workshop não pode prosseguir.',
      );
    return {
      version,
      committed: true,
      groups: Object.fromEntries(groups.map((key) => [key, lists[key].map((_, i) => i)])),
    };
  }
  window.VQMaterials = {
    version,
    combined,
    lists,
    titles,
    canonicalSkill,
    canonicalCourse,
    groupsFor,
    groupFor,
    validate,
  };
})();
export const M = window.VQMaterials;
