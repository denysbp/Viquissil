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
      burn: 'Queimar pontas',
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

  // Presentation only: preserve the server's prices and selected options.
  function paymentLines(lines) {
    const result = [];
    const add = value => { if (value && !result.includes(value)) result.push(value); };
    let material = '', travel = '', stretch = '';
    for (const raw of Array.isArray(lines) ? lines : []) {
      const line = String(raw).trim();
      if (/^a cliente responsabiliza-se por trazer o cabelo devidamente esticado/i.test(line)) { stretch = 'Eu estico o cabelo'; continue; }
      if (/^(campanha|promoção|preçário atualizado|aplicação anterior)/i.test(line)) continue;
      if (/^(postiço viquissil|material de cachos|total do material|material da cliente|material viquissil)/i.test(line)) {
        material = /^material da cliente/i.test(line) ? 'Meu material' : 'Material da profissional'; continue;
      }
      if (/^(com deslocação|deslocação|atendimento ao domicílio)/i.test(line)) { travel = 'Deslocação'; continue; }
      if (/^(sem deslocação|atendimento sem deslocação)/i.test(line)) { travel = 'Sem deslocação'; continue; }
      if (/^(preparação.*esticar|esticar (o )?cabelo)/i.test(line)) { stretch = 'Profissional estica o cabelo'; continue; }
      for (let part of line.split(/\s*·\s*/)) {
        part = part.trim();
        if (!part || /€|^grátis$|^\d+\s*(?:h(?:\d{1,2})?|min(?:utos)?)(?:\s+\d+\s*min)?$/i.test(part)) continue;
        const thickness = part.match(/^\d+\s*voltas?\s*\(([^)]+)\)/i);
        if (thickness) part = thickness[1][0].toUpperCase() + thickness[1].slice(1);
        if (/^trança com postiço$/i.test(part)) part = 'Tranças com postiço';
        if (/^cachos na ponta$/i.test(part)) part = 'Cachos nas pontas';
        add(part);
      }
    }
    add(material); add(travel); add(stretch);
    return result;
  }
  window.VQPricing = { DEPOSIT_PERCENT, serviceDeposit, quote, names, duration, applyRules, discountQuote, campaignActive, paymentLines };
})();
