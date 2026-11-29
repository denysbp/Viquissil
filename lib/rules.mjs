const window = {};
/* Catálogo e cálculo partilhado pela interface e adaptador de demonstração. Valores em cêntimos. */
(function () {
  const DEPOSIT_PERCENT = 10;
  const serviceDeposit = cents => Math.round(cents * DEPOSIT_PERCENT / 100);
  const names = {
    kind: {
      handsGel: 'Manicure com alongamento em gel',
      hands: 'Manicure sem alongamento',
      feetGel: 'Pedicure com alongamento em gel',
      feet: 'Pedicure sem alongamento',
    },
    action: {
      new: 'Nova aplicação',
      maintenance: 'Manutenção',
      remove: 'Remoção total',
      replace: 'Remoção + nova aplicação',
    },
    volume: ['Vazios', 'Não muito cheio', 'Cheio'],
    length: ['Ombro', 'Costas', 'Cintura', 'Rabo'],
    thickness: ['3 voltas (grossas)', '4 voltas (médias)', '5 voltas (finas)', '6 voltas (extra finas)'],
    extra: {
      curls: 'Cachos soltos',
      tipCurls: 'Cachos na ponta',
      burn: 'Queimar a ponta',
      beads: 'Missangas',
      ends: 'Trançar até à ponta',
    },
  };
  const duration = (n) =>
    n < 60
      ? n + ' min'
      : Math.floor(n / 60) + 'h' + (n % 60 ? String(n % 60).padStart(2, '0') : '');
  function quote(d, bookings = [], client) {
    const id = Number(d.category_id),
      a = d.action || 'new',
      lines = [];
    let total = 0,
      minutes = 0;
    const add = (label, p, t) => {
      lines.push(label + ' · ' + (p / 100).toFixed(2) + ' €' + (t ? ' · ' + duration(t) : ''));
      total += p;
      minutes += t || 0;
    };
    const integer = (v, max) => {
      const n = Number(v || 0);
      if (!Number.isInteger(n) || n < 0 || n > max) throw Error('Quantidade de unhas inválida.');
      return n;
    };
    if (id === 1) {
      const t = integer(d.thickness, 3),
        l = integer(d.length, 3),
        technique = d.hairTechnique || 'braids';
      if (!['braids', 'twist', 'cornrowsTwist', 'cornrowsBraids'].includes(technique))
        throw Error('Escolha uma técnica válida.');
      const mixed = ['cornrowsTwist', 'cornrowsBraids'].includes(technique),
        label = {
          braids: 'Trança com postiço',
          twist: 'Twist com postiço',
          cornrowsTwist: 'Corridas / viradas + twist',
          cornrowsBraids: 'Corridas / viradas + trança',
        }[technique];
      const tier = mixed && d.journey_version !== 26 ? 0 : t;
      const thicknessLabel = d.journey_version === 26 ? ['Grossas','Médias','Finas','Extra finas'][t] : names.thickness[t];
      add(
        label + ' · ' + (mixed && d.journey_version !== 26 ? '' : thicknessLabel + ' · ') + names.length[l],
        (mixed ? 5000 : 3000) + tier * 1000 + l * 500,
        (mixed ? 300 : 180) + tier * 60 + l * 30,
      );
      for (const x of [...new Set(d.extras || [])]) {
        if (!names.extra[x]) throw Error('Extra inválido.');
        add(names.extra[x] + ' · GRÁTIS', 0, 30);
      }
    } else if (id === 2) {
      if (!names.kind[d.kind]) throw Error('Escolha manicure ou pedicure.');
      if (!names.action[a]) throw Error('Escolha o tipo de marcação.');
      const gel = d.kind.endsWith('Gel'),
        feet = d.kind.startsWith('feet');
      if (a === 'remove') add(names.action[a], 1500, 60);
      else {
        if (a === 'replace') add('Remoção para nova aplicação · GRÁTIS', 0, 60);
        const l = integer(d.nailLength, 2);
        add(
          names.action[a] +
            ' · ' +
            names.kind[d.kind] +
            (!feet && gel ? ' · ' + ['Curto', 'Médio', 'Comprido'][l] : ''),
          gel ? (feet ? 2000 : 2500 + l * 500) : 1500,
          gel ? (feet ? 90 : 90 + l * 30) : 60,
        );
        const simple = integer(d.art, 10),
          three = integer(d.art3d, 10);
        if (simple + three > 10) throw Error('Escolha até 10 unhas no total para nail art.');
        if (simple) add('Nail art · ' + simple + ' unhas · GRÁTIS', 0, simple * 5);
        if (three) add('Nail art elaborada / 3D · ' + three + ' unhas · GRÁTIS', 0, three * 5);
        if (d.shape) {
          if (!gel) throw Error('Mudança de formato apenas no alongamento em gel.');
          add('Mudança de formato · GRÁTIS', 0, 20);
        }
        if (gel && d.color) lines.push('Cor: ' + d.color);
        if (!gel) {
          if (!['Verniz gel', 'Base gel'].includes(d.finish))
            throw Error('Escolha verniz gel ou base gel.');
          lines.push(d.finish);
          if (d.finish === 'Verniz gel') {
            if (!d.color) throw Error('Escolha uma cor.');
            lines.push('Cor: ' + d.color);
          }
        }
      }
      lines.unshift(names.kind[d.kind]);
    } else if (id === 3) {
      if (!names.action[a]) throw Error('Escolha o tipo de marcação.');
      if (a === 'remove') add('Remoção de cílios', 1000, 0);
      else {
        const v = integer(d.volume, 2);
        let p = 2000 + 500 * v;
        if (a === 'maintenance') {
          const source = bookings.find(
            (b) =>
              b.id === Number(d.source) &&
              b.client_id === client &&
              b.category_id === 3 &&
              b.status === 'completed',
          );
          if (!source)
            throw Error('A manutenção é exclusiva de clientes com serviço Viquissil concluído.');
          if (!d.date) throw Error('Escolha a data para calcular a manutenção.');
          const days = (new Date(d.date + 'T12:00') - new Date(source.date + 'T12:00')) / 86400000;
          if (days < 0) throw Error('Data anterior à aplicação.');
          if (days <= 7) p = 1000 + v * 500;
          else if (days <= 14) p = 1500 + v * 500;
          else if (days <= 21)
            throw Error('Manutenção entre 15 e 21 dias: preço a confirmar pela direção.');
          else throw Error('Mais de 3 semanas: reserve uma nova aplicação.');
          lines.push('Aplicação anterior: #' + source.id + ' · ' + source.date);
        }
        if (a === 'replace') add('Remoção para nova aplicação · GRÁTIS', 0, 0);
        add(names.action[a] + ' · ' + names.volume[v], p, 120);
      }
    } else throw Error('Categoria indisponível.');
    if (id === 1 && d.stretch === true) add('Preparação · esticar cabelo · GRÁTIS', 0, 30);
    if (id !== 1 && d.material !== 'brand')
      throw Error('Unhas e cílios são sempre com o nosso material.');
    const service = total;
    let material = 0,
      packages = 0;
    if (id === 1) {
      if (!['own', 'brand', undefined].includes(d.material)) throw Error('Escolha o material.');
      packages = [
        [2, 2, 2, 2],
        [2, 2, 3, 3],
        [2, 3, 3, 3],
        [2, 3, 3, 3],
      ][Number(d.thickness || 0)][Number(d.length || 0)];
      if (d.material === 'brand') {
        if (
          d.journey_version === 26 && !['Castanho escuro','Caramelo','Vermelho escuro'].includes(d.materialColor) ||
          d.journey_version === 25 &&
          !['Preto', 'Castanho escuro', 'Caramelo', 'Loiro'].includes(d.materialColor)
        )
          throw Error('Escolha a cor do postiço.');
        const posticoCost = packages * 300;
        const curlsCost = (d.extras || []).includes('curls') ? 600 : 0;
        material = posticoCost + curlsCost;
        lines.push('Postiço Viquissil · ' + packages + ' pacotes × 3,00 € = ' + (posticoCost / 100).toFixed(2) + ' €');
        if (curlsCost) lines.push('Material de cachos soltos · 1 pacote × 6,00 €');
        lines.push('Total do material Viquissil · ' + (material / 100).toFixed(2) + ' €');
        if (d.materialColor) lines.push('Cor do postiço: ' + d.materialColor);
      } else
        lines.push(
          'Material da cliente: postiço' +
            ((d.extras || []).includes('curls') ? ' e cachos soltos' : ''),
        );
    }
    return applyRules(
      {
        total: service + material,
        service_total: service,
        material_total: material,
        service_deposit: serviceDeposit(service),
        upfront_total: material + serviceDeposit(service),
        remaining_due: service - serviceDeposit(service),
        free_minutes: (d.extras || []).includes('tipCurls') ? 30 : 0,
        packages,
        curl_packages: (d.extras || []).includes('curls') ? 1 : 0,
        minutes: minutes || null,
        lines,
      },
      d,
      window.VQPricingRules || [],
    );
  }
  function applyRules(q, d, rules = []) {
    const matches = rules
      .filter(
        (r) =>
          r.category_id === Number(d.category_id) &&
          Object.entries(r.match || {}).every(
            ([k, v]) => String(d[k] ?? (k === 'hairTechnique' ? 'braids' : '')) === String(v),
          ),
      )
      .sort(
        (a, b) =>
          Object.keys(b.match || {}).length - Object.keys(a.match || {}).length || b.id - a.id,
      );
    const r = matches[0];
    if (!r || (q.total === null && (r.price == null || r.minutes == null))) return q;
    const extra = 0; // Na campanha, extras e preparação não têm custo.
    const service =
      r.price !== null && r.price !== undefined
        ? r.price + extra
        : (q.service_total ?? q.total - (q.material_total || 0));
    const minutes =
      r.minutes !== null && r.minutes !== undefined
        ? r.minutes +
          (Number(d.category_id) === 1
            ? new Set(d.extras || []).size * 30 + (d.stretch === true ? 30 : 0)
            : 0)
        : q.minutes;
    const material = q.material_total || 0,
      deposit = serviceDeposit(service);
    return {
      ...q,
      total: service + material,
      service_total: service,
      material_total: material,
      service_deposit: deposit,
      upfront_total: material + deposit,
      remaining_due: service - deposit,
      minutes,
      lines: [
        ...q.lines,
        'Preçário atualizado pela direção · serviço: ' + (service / 100).toFixed(2) + ' €',
      ],
    };
  }
  // Campanha de -40% no serviço base, com materiais e adicionais intactos.
  // Sinal de novas reservas: 10% do serviço final; reservas antigas preservam a regra registada.
  const campaignActive = (day) => {
    const date = day || new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' }).format(new Date());
    return date >= '2026-11-22' && date <= '2026-12-31';
  };
  function discountQuote(q, d = {}, day) {
    if (!q || q.total === null || q.total === undefined || q.vip || d.vip) return q;
    if (q.campaign_calculated) return q;
    const id = Number(d.category_id);
    const material = Number(q.material_total || 0);
    const original = Number(q.service_total ?? q.total - material);
    const base = original; // As opções extra já estão valorizadas a zero no orçamento.
    const reduction = campaignActive(day) && !d.quote_id ? Math.round(base * 0.4) : 0;
    const service = original - reduction;
    const deposit = serviceDeposit(service);
    return {
      ...q,
      original_service_total: original,
      original_total: original + material,
      campaign_discount: reduction,
      campaign_percent: reduction > 0 ? 40 : 0,
      campaign_calculated: true,
      deposit_percent: DEPOSIT_PERCENT,
      total: service + material,
      service_total: service,
      material_total: material,
      service_deposit: deposit,
      upfront_total: deposit + material,
      remaining_due: service - deposit,
      lines: reduction ? [...(q.lines || []), 'Campanha até 31/12: -40% no preço base do serviço'] : q.lines,
    };
  }
  window.VQPricing = { DEPOSIT_PERCENT, serviceDeposit, quote, names, duration, applyRules, discountQuote, campaignActive };
})();

(() => {
  const courses = [
      'Tranças e Twist soltas com postiço',
      'Locs',
      'Tranças de homem',
      'Corridas / viradas com postiço',
      'Unhas',
      'Cílios',
      'Tissagem',
      'Penteado elaborado',
    ],
    price = 20000,
    hours = 10,
    capacity = 5,
    minimum = 2;
  const cutoff = '2026-11-10',
    bookingStart = '2026-11-01',
    bookingEnd = '2026-11-30',
    blockedDates = ['2026-12-24', '2026-12-25'];
  // New workshop registrations are paid. Existing free bookings retain their saved price.
  const promotion = () => false;
  const fee = (date = new Date()) => (promotion(date) ? 0 : price);
  const day = (d) => new Date(d + 'T12:00:00Z').getUTCDay();
  const weekend = (d) =>
    /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    !isNaN(Date.parse(d + 'T12:00:00Z')) &&
    [0, 6].includes(day(d));
  const bookable = (d) =>
    weekend(d) && d >= bookingStart && d <= bookingEnd && !blockedDates.includes(d);
  const available = (a, date) =>
    a.dates.includes(date) || a.days.includes(day(date) === 6 ? 'Sábado' : 'Domingo');
  function metrics(apps, sessions, today = new Date().toISOString().slice(0, 10)) {
    const done = sessions.filter((s) => s.status === 'Concluída'),
      learned = done.reduce((n, s) => n + s.students.length, 0);
    if (!done.length) return { learned: 0, month: 0, day: 0, weekend: 0, period: null };
    const first = done.map((s) => s.date).sort()[0],
      start = new Date(first + 'T12:00:00Z'),
      end = new Date(today + 'T12:00:00Z');
    const months =
      (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
      end.getUTCMonth() -
      start.getUTCMonth() +
      1;
    const days = Math.floor((end - start) / 86400000) + 1,
      weekends = new Set();
    for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
      if ([0, 6].includes(d.getUTCDay())) {
        const sat = new Date(d);
        if (d.getUTCDay() === 0) sat.setUTCDate(sat.getUTCDate() - 1);
        weekends.add(sat.toISOString().slice(0, 10));
      }
    }
    return {
      learned,
      month: learned / months,
      day: learned / days,
      weekend: learned / (weekends.size || 1),
      period: first,
    };
  }
  window.VQWorkshop = {
    start: '08:00',
    end: '18:00',
    courses,
    price,
    hours,
    capacity,
    minimum,
    cutoff,
    bookingStart,
    bookingEnd,
    blockedDates,
    promotion,
    fee,
    weekend,
    bookable,
    available,
    metrics,
  };
})();

export const VQPricing = window.VQPricing;
export const VQWorkshop = window.VQWorkshop;
