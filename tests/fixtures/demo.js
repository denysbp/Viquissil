/* Adaptador exclusivamente de demonstração. Sem API real, pagamentos ou contactos externos. */
(() => {
  const key = 'viquissil-private-demo-v2';
  let db, uid;
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const now = () => new Date().toISOString();
  const ready = (async () => {
    const seed = await fetch('/seed.json').then((r) => {
      if (!r.ok) throw Error('Não foi possível carregar a demonstração.');
      return r.json();
    });
    try {
      const s = JSON.parse(localStorage.getItem(key) || 'null');
      db = s?.db || seed;
      uid = s?.uid || null;
    } catch {
      db = seed;
      uid = null;
    }
  })();
  const save = () => {
    try {
      localStorage.setItem(key, JSON.stringify({ db, uid }));
    } catch {}
  };
  const zone = (zones, city) =>
    zones.includes('Todo o Portugal') ||
    zones.includes(city) ||
    (['Lisboa', 'Setúbal'].includes(city) && zones.some((z) => ['Lisboa', 'Setúbal'].includes(z)));
  const next = (t) => Math.max(0, ...db[t].map((x) => x.id || 0)) + 1;
  const add = (t, v) => {
    const row = { id: next(t), ...v };
    db[t].push(row);
    return row;
  };
  const fail = (m) => {
    throw Error(m);
  };
  const notify = (user_id, kind, message, booking_id) =>
    add('notifications', { user_id, kind, message, booking_id, read: 0, created: now() });
  function view() {
    const u = db.users.find((u) => u.id === uid);
    if (!u) fail('Escolha um perfil para entrar.');
    for (const c of db.categories) {
      if (c.id === 1) c.base_price = 3000;
      if (c.id === 2) c.base_price = 1500;
      if (c.id === 3) c.base_price = 2000;
    }
    const role = u.role,
      pro = db.professionals.find((p) => p.user_id === uid),
      admin = role === 'admin',
      staff = role === 'staff';
    const bookings = db.bookings
      .filter((b) =>
        role === 'client'
          ? b.client_id === uid
          : role === 'professional'
            ? b.professional_id === uid ||
              (b.status === 'pending' &&
                pro.active &&
                pro.available &&
                zone(JSON.parse(pro.zones), b.city) &&
                JSON.parse(pro.skills).includes(
                  db.categories.find((c) => c.id === b.category_id)?.name,
                ) &&
                !db.declines.some((d) => d.booking_id === b.id && d.professional_id === uid))
            : true,
      )
      .map((b) => {
        const row = {
          ...b,
          client_name: db.users.find((u) => u.id === b.client_id)?.name || 'Cliente',
          client_phone: db.users.find((u) => u.id === b.client_id)?.phone,
          professional_name: db.users.find((u) => u.id === b.professional_id)?.name || null,
          professional_phone: db.users.find((u) => u.id === b.professional_id)?.phone,
          professional_photo: db.users.find((u) => u.id === b.professional_id)?.photo,
          category: db.categories.find((c) => c.id === b.category_id)?.name,
        };
        if (
          role === 'professional' &&
          (b.professional_id !== uid || !['confirmed', 'completed'].includes(b.status))
        ) {
          row.address = null;
          row.client_phone = null;
          row.client_name = 'Cliente Viquissil';
          row.client_id = null;
        }
        if (staff) {
          delete row.address;
          delete row.client_phone;
        }
        return row;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time));
    const out = {
      user: u,
      demo: true,
      bookings,
      catalog: db.categories,
      options: db.options,
      notifications: db.notifications
        .filter((n) => n.user_id === uid)
        .slice(-40)
        .reverse(),
      reviews: db.reviews
        .filter((r) =>
          role === 'client'
            ? r.client_id === uid
            : role === 'professional'
              ? r.professional_id === uid
              : true,
        )
        .map((r) => ({ ...r, client_name: db.users.find((u) => u.id === r.client_id)?.name })),
    };
    out.workshops = db.workshops.filter((a) => admin || a.user_id === uid);
    out.workshop_sessions = db.workshop_sessions
      .filter(
        (s) =>
          admin || s.students.some((id) => db.workshops.find((a) => a.id === id)?.user_id === uid),
      )
      .map((s) =>
        admin
          ? s
          : {
              ...s,
              students: s.students.filter(
                (id) => db.workshops.find((a) => a.id === id)?.user_id === uid,
              ),
              count: s.students.length,
            },
      );
    if (admin)
      Object.assign(out, {
        clients: db.users.filter((u) => u.role === 'client'),
        professionals: db.professionals.map((p) => ({
          ...p,
          ...Object.fromEntries(
            ['name', 'phone', 'city'].map((k) => [k, db.users.find((u) => u.id === p.user_id)[k]]),
          ),
        })),
        finance: db.finance,
        settings: db.settings,
        audit: db.audit,
      });
    if (admin || staff) Object.assign(out, { applications: db.applications, issues: db.issues });
    if (pro) out.professional = pro;
    if (role === 'client') out.addresses = db.addresses.filter((a) => a.user_id === uid);
    return copy(out);
  }
  async function api(path, method = 'GET', d = {}) {
    await ready;
    d = d || {};
    db.workshops ||= [];
    db.workshop_sessions ||= [];
    if (path === 'login') {
      const u = db.users.find((u) => u.email === String(d.email).toLowerCase());
      if (!u) fail('Utilize um dos quatro botões de demonstração.');
      if (d.password !== 'Viquissil2026!' && d.password !== u.demo_password)
        fail('Palavra-passe de demonstração: Viquissil2026!');
      uid = u.id;
      save();
      return { ok: true };
    }
    if (path === 'register') {
      if (!d.name || !d.email || String(d.password).length < 6)
        fail('Preencha os campos e use pelo menos 6 caracteres.');
      if (db.users.some((u) => u.email === d.email)) fail('Já existe uma conta com esse email.');
      add('users', {
        name: d.name,
        email: d.email.toLowerCase(),
        demo_password: d.password,
        role: d.role === 'professional' ? 'professional' : 'client',
        phone: d.phone,
        address: d.address,
        city: d.city,
        active: 1,
        created: now(),
      });
      const nu = db.users.at(-1);
      if (nu.role === 'professional') {
        add('professionals', {
          user_id: nu.id,
          zones: JSON.stringify([d.city]),
          skills: JSON.stringify(d.skills || ['Tranças']),
          active: 0,
          available: 0,
          rating: 0,
        });
        add('applications', {
          ...d,
          password: undefined,
          name: d.name,
          price: 25000,
          training: 'Formação presencial · 1 dia',
          status: 'Em análise',
          created: now(),
        });
      }
      save();
      return { ok: true };
    }
    if (path === 'logout') {
      uid = null;
      save();
      return { ok: true };
    }
    const u = db.users.find((u) => u.id === uid);
    if (!u) fail('Inicie sessão para continuar.');
    for (const b of db.bookings)
      if (b.status === 'awaiting_payment' && b.expires && b.expires < now()) {
        b.status = 'expired';
        b.payment_status = 'failed';
      }
    if (path === 'state') return view();
    const allow = (...roles) => {
      if (!roles.includes(u.role)) fail('Este perfil não tem permissão para esta operação.');
    };
    if (path === 'workshops' && method === 'POST') {
      const W = window.VQWorkshop;
      if (
        !W.courses.includes(d.course) ||
        !d.name?.trim() ||
        !d.phone?.trim() ||
        !/^\S+@\S+\.\S+$/.test(d.email || '') ||
        !['Sem experiência', 'Com alguma experiência', 'Já trabalho na área'].includes(
          d.experience,
        ) ||
        !d.source ||
        d.fullDay !== true
      )
        fail('Complete o inquérito e confirme disponibilidade para as 10 horas.');
      const days = [...new Set(d.days || [])],
        dates = [...new Set(d.dates || [])];
      if (
        days.some((x) => !['Sábado', 'Domingo'].includes(x)) ||
        dates.some((x) => !W.weekend(x) || x < now().slice(0, 10)) ||
        (!days.length && !dates.length)
      )
        fail('Indique sábado, domingo ou datas futuras ao fim de semana.');
      if (
        db.workshops.some(
          (a) =>
            a.user_id === uid &&
            a.course === d.course &&
            !['Recusada', 'Concluída'].includes(a.status),
        )
      )
        fail('Já tem uma candidatura ativa para este workshop.');
      const a = add('workshops', {
        user_id: uid,
        course: d.course,
        name: d.name.trim(),
        phone: d.phone.trim(),
        email: d.email.trim(),
        experience: d.experience,
        source: d.source,
        days,
        dates,
        fullDay: true,
        notes: String(d.notes || '').slice(0, 2000),
        price: W.price,
        hours: W.hours,
        status: 'Recebida',
        created: now(),
        session_id: null,
        decision_note: '',
      });
      notify(
        uid,
        'Candidatura recebida',
        'Recebemos o seu inquérito para ' +
          a.course +
          '. A direção vai analisar e entrar em contacto. Sem data confirmada.',
        null,
      );
      notify(1, 'Workshop · nova candidatura', a.name + ' candidatou-se a ' + a.course + '.', null);
      save();
      return copy(a);
    }
    const wa = path.match(/^workshops\/(\d+)\/(accept|reject|assign)$/);
    if (wa) {
      allow('admin');
      const a = db.workshops.find((x) => x.id === Number(wa[1]));
      if (!a) fail('Candidatura não encontrada.');
      const action = wa[2],
        W = window.VQWorkshop;
      if (action === 'accept' || action === 'reject') {
        if (a.status !== 'Recebida') fail('Esta candidatura já foi analisada.');
        a.status = action === 'accept' ? 'Aceite · aguarda turma' : 'Recusada';
        a.decision_note = String(d.note || '').slice(0, 2000);
        notify(
          a.user_id,
          'Workshop · decisão',
          action === 'accept'
            ? 'Candidatura aceite. Iliana entrará em contacto. A data só será confirmada com quatro alunas.'
            : 'A candidatura não foi aceite nesta fase. ' + a.decision_note,
          null,
        );
      }
      if (action === 'assign') {
        if (a.status !== 'Aceite · aguarda turma' || a.session_id)
          fail('Aceite primeiro uma candidatura ainda sem turma.');
        if (!W.weekend(d.date) || d.date < now().slice(0, 10) || !W.available(a, d.date))
          fail(
            'Escolha uma data futura ao fim de semana compatível com a disponibilidade da aluna.',
          );
        let s = db.workshop_sessions.find((s) => s.date === d.date);
        if (s && (s.course !== a.course || s.students.length >= 4 || s.status === 'Concluída'))
          fail('O dia já está ocupado por outro workshop ou tem quatro alunas.');
        if (
          db.workshops.some(
            (x) =>
              x.user_id === a.user_id &&
              x.session_id &&
              db.workshop_sessions.find((s) => s.id === x.session_id)?.date === d.date,
          )
        )
          fail('Esta aluna já está inscrita nesse dia.');
        if (!s)
          s = add('workshop_sessions', {
            course: a.course,
            date: d.date,
            students: [],
            status: 'A formar turma',
            price: W.price,
            hours: W.hours,
          });
        s.students.push(a.id);
        a.session_id = s.id;
        notify(
          a.user_id,
          'Workshop · proposta de turma',
          'A direção propôs ' +
            d.date +
            ' para ' +
            a.course +
            '. Aguarda quatro alunas para confirmar.',
          null,
        );
        if (s.students.length === 4) {
          s.status = 'Confirmada';
          for (const id of s.students) {
            const x = db.workshops.find((x) => x.id === id);
            x.status = 'Confirmada';
            notify(
              x.user_id,
              'Workshop confirmado',
              'Turma completa de ' +
                s.course +
                ' em ' +
                s.date +
                '. Duração: 10 horas. Iliana entrará em contacto para combinar local e horário.',
              null,
            );
          }
        }
      }
      add('audit', { user_id: uid, action: 'workshop.' + action, record_id: a.id, created: now() });
      save();
      return { ok: true };
    }
    const ws = path.match(/^workshop-sessions\/(\d+)\/complete$/);
    if (ws) {
      allow('admin');
      const s = db.workshop_sessions.find((x) => x.id === Number(ws[1]));
      if (!s || s.status !== 'Confirmada' || s.students.length !== 4 || s.date > now().slice(0, 10))
        fail('Só pode concluir uma turma confirmada de quatro alunas após a data do workshop.');
      s.status = 'Concluída';
      for (const id of s.students) {
        const a = db.workshops.find((x) => x.id === id);
        a.status = 'Concluída';
        notify(
          a.user_id,
          'Workshop concluído',
          'Parabéns! Concluiu o workshop de ' +
            a.course +
            '. Pode candidatar-se a trabalhar com a Viquissil, se desejar.',
          null,
        );
      }
      save();
      return { ok: true };
    }

    if (path === 'bookings' && method === 'POST') {
      allow('client', 'admin');
      const c = db.categories.find((x) => x.id === Number(d.category_id));
      if (!c) fail('Escolha uma categoria.');
      if (!d.date || !d.time || new Date(d.date + 'T' + d.time) < new Date())
        fail('Escolha uma data e hora futuras.');
      if (!d.address?.trim() || !d.city?.trim()) fail('Preencha a morada e localidade.');
      const options = [...new Set(d.options || [])].map((id) =>
        db.options.find((o) => o.id === id && o.category_id === c.id),
      );
      if (options.some((x) => !x)) fail('Opções inválidas.');
      if (c.id === 1 && d.material === 'brand')
        fail('Preço do material por confirmar pela direção.');
      const q = window.VQPricing.quote(d, db.bookings, uid);
      const total = q.total;
      const b = add('bookings', {
        client_id: uid,
        professional_id: null,
        category_id: c.id,
        options: JSON.stringify(q.lines),
        duration: q.minutes,
        service_config: copy(d),
        total,
        commission: Math.round(total * 0.1),
        status: 'pending',
        payment_status: 'confirmed',
        date: d.date,
        time: d.time,
        address: d.address,
        city: d.city,
        created: now(),
        expires: null,
      });
      add('finance', {
        booking_id: b.id,
        category: 'Reserva',
        description: 'Reserva de 10% simulada',
        incoming: b.commission,
        outgoing: 0,
        method: d.payment || 'Simulação',
        responsible: uid,
        created: now(),
      });
      const pros = db.professionals.filter(
        (p) =>
          p.active &&
          p.available &&
          zone(JSON.parse(p.zones), d.city) &&
          JSON.parse(p.skills).includes(c.name),
      );
      for (const p of pros) notify(p.user_id, 'Novo pedido', c.name + ' em ' + d.city, b.id);
      if (!pros.length) notify(1, 'Intervenção', 'Pedido sem profissionais elegíveis.', b.id);
      save();
      return { id: b.id, eligible: pros.length };
    }
    const m = path.match(/^bookings\/(\d+)\/(\w+)$/);
    if (m) {
      const b = db.bookings.find((b) => b.id === Number(m[1]));
      if (!b) fail('Marcação não encontrada.');
      const action = m[2],
        owner = b.client_id === uid,
        assigned = b.professional_id === uid;
      if (action === 'accept' || action === 'decline') {
        allow('professional');
        if (b.status !== 'pending') fail('Este pedido já não está disponível.');
        if (!view().bookings.some((x) => x.id === b.id))
          fail('Pedido incompatível com o seu perfil.');
        if (action === 'decline') db.declines.push({ booking_id: b.id, professional_id: uid });
        else {
          const minute = (t) => Number(t.split(':')[0]) * 60 + Number(t.split(':')[1]);
          if (
            db.bookings.some(
              (x) =>
                x.professional_id === uid &&
                x.date === b.date &&
                ['confirmed', 'awaiting_payment'].includes(x.status) &&
                (!x.duration ||
                  !b.duration ||
                  (minute(x.time) < minute(b.time) + b.duration &&
                    minute(b.time) < minute(x.time) + x.duration)),
            )
          )
            fail('Já tem uma marcação neste horário. Escolha outra hora.');
          b.professional_id = uid;
          b.status = b.payment_status === 'confirmed' ? 'confirmed' : 'awaiting_payment';
          b.expires = new Date(Date.now() + db.settings.expiry_minutes * 60000).toISOString();
          notify(
            b.client_id,
            'Pedido aceite',
            'Pedido aceite. Pode consultar o perfil e contactar a profissional.',
            b.id,
          );
        }
      } else if (action === 'pay') {
        if (!owner) fail('Entre como a cliente deste pedido.');
        if (b.status !== 'awaiting_payment') fail('Reserva indisponível ou já paga.');
        if (d.outcome === 'failed') b.payment_status = 'failed';
        else {
          b.status = 'confirmed';
          b.payment_status = 'confirmed';
          add('finance', {
            booking_id: b.id,
            category: 'Reserva',
            description: 'Reserva simulada',
            incoming: b.commission,
            outgoing: 0,
            method: 'Simulação',
            responsible: uid,
            created: now(),
          });
          for (const id of [b.client_id, b.professional_id])
            notify(id, 'Marcação confirmada', 'A sua marcação está confirmada.', b.id);
        }
      } else if (action === 'complete') {
        if (!assigned || b.status !== 'confirmed')
          fail('Apenas a profissional atribuída pode concluir.');
        if (b.date > now().slice(0, 10)) fail('O serviço ainda não ocorreu.');
        b.status = 'completed';
        notify(b.client_id, 'Avaliação', 'Como correu o seu serviço?', b.id);
      } else if (action === 'cancel') {
        fail(
          'As marcações não podem ser canceladas. Remarque: o valor pago permanece como saldo associado à marcação.',
        );
      } else if (action === 'reschedule') {
        if (!owner || !['pending', 'awaiting_payment', 'confirmed'].includes(b.status))
          fail('Alteração indisponível.');
        if (
          !d.date ||
          !d.time ||
          !Number.isFinite(new Date(d.date + 'T' + d.time).getTime()) ||
          new Date(d.date + 'T' + d.time) < new Date()
        )
          fail('Escolha uma data futura.');
        if (b.service_config?.action === 'maintenance' && b.category_id === 3) {
          const q = window.VQPricing.quote({ ...b.service_config, date: d.date }, db.bookings, uid);
          if (q.total !== b.total)
            fail(
              'Esta data altera o preço da manutenção. Contacte a direção para ajustar o saldo.',
            );
        }
        const previous = b.professional_id;
        Object.assign(b, {
          date: d.date,
          time: d.time,
          status: 'pending',
          professional_id: null,
          expires: null,
          credit: b.payment_status === 'confirmed' ? b.commission : 0,
        });
        if (previous) notify(previous, 'Remarcação', 'A cliente remarcou o serviço #' + b.id, b.id);
        for (const p of db.professionals.filter(
          (p) =>
            p.active &&
            p.available &&
            zone(JSON.parse(p.zones), b.city) &&
            JSON.parse(p.skills).includes(db.categories.find((c) => c.id === b.category_id)?.name),
        ))
          notify(p.user_id, 'Novo pedido', 'Pedido remarcado para ' + b.date, b.id);
      } else if (action === 'review') {
        if (
          ![1, 2, 3, 4, 5].includes(Number(d.rating)) ||
          ![1, 2, 3, 4, 5].includes(Number(d.service_rating || d.rating))
        )
          fail('Avaliação inválida.');
        if (!owner || b.status !== 'completed')
          fail('Apenas pode avaliar serviços seus concluídos.');
        if (db.reviews.some((r) => r.booking_id === b.id)) fail('Já avaliou este serviço.');
        add('reviews', {
          booking_id: b.id,
          client_id: uid,
          professional_id: b.professional_id,
          rating: Number(d.rating),
          service_rating: Number(d.service_rating || d.rating),
          client_rating: null,
          comment: d.comment,
          created: now(),
        });
        const p = db.professionals.find((p) => p.user_id === b.professional_id),
          r = db.reviews.filter((r) => r.professional_id === p.user_id);
        p.rating = r.reduce((s, x) => s + x.rating, 0) / r.length;
        const last = r.slice(-3);
        if (last.length === 3 && last.every((x) => x.rating <= 2)) {
          p.red_card = true;
          notify(
            p.user_id,
            'Cartão vermelho',
            'Três notas baixas seguidas no atendimento. Workshop online obrigatório com Iliana.',
            b.id,
          );
          notify(1, 'Workshop obrigatório', 'Cartão vermelho: ' + p.user_id, b.id);
        }
        if (Number(d.service_rating) <= 2)
          notify(
            1,
            'Mau resultado',
            'Contactar a cliente e a profissional da marcação #' + b.id,
            b.id,
          );
        if (last.length === 3 && last.every((x) => (x.service_rating || x.rating) <= 2)) {
          p.active = 0;
          p.expel_review = true;
          notify(
            1,
            'Expulsão em revisão',
            'Três maus resultados seguidos. Profissional suspensa para decisão da direção.',
            b.id,
          );
        }
      } else if (action === 'issue') {
        if (!owner && !assigned && !['admin', 'staff'].includes(u.role)) fail('Sem permissão.');
        add('issues', {
          booking_id: b.id,
          user_id: uid,
          message: d.message,
          status: 'Aberto',
          created: now(),
        });
        notify(1, 'Intervenção', d.message, b.id);
      } else fail('Operação indisponível.');
      add('audit', { user_id: uid, action: 'booking.' + action, record_id: b.id, created: now() });
      save();
      return { ok: true };
    }
    if (path === 'client-review') {
      allow('professional');
      const b = db.bookings.find(
        (x) => x.id === Number(d.id) && x.professional_id === uid && x.status === 'completed',
      );
      if (!b) fail('Serviço indisponível.');
      b.client_rating = Number(d.rating);
      save();
      return { ok: true };
    }
    if (path === 'profile')
      Object.assign(
        u,
        ...['name', 'phone', 'address', 'city', 'photo', 'days', 'hours']
          .filter((k) => d[k] !== undefined)
          .map((k) => ({ [k]: d[k] })),
      );
    else if (path === 'addresses') add('addresses', { user_id: uid, ...d });
    else if (path === 'availability') {
      allow('professional');
      if (!d.zones?.length) fail('Indique uma zona.');
      Object.assign(
        db.professionals.find((p) => p.user_id === uid),
        { available: d.available ? 1 : 0, zones: JSON.stringify(d.zones) },
      );
    } else if (path === 'settings') {
      allow('admin');
      for (const k in db.settings)
        if (d[k] !== undefined) {
          const v = Number(d[k]);
          if (!(v > 0) || (['commission', 'approval_minimum'].includes(k) && v > 100))
            fail('Verifique os valores.');
        }
      for (const k in db.settings) if (d[k] !== undefined) db.settings[k] = Number(d[k]);
    } else if (path === 'catalog') {
      allow('admin');
      if (d.category_id)
        add('options', {
          category_id: Number(d.category_id),
          group_name: d.group_name,
          label: d.name,
          price: d.base_price,
        });
      else
        add('categories', { name: d.name, description: d.description, base_price: d.base_price });
    } else if (path === 'applications') {
      allow('admin', 'staff');
      add('applications', { ...d, status: 'Em análise', created: now(), integrated: null });
    } else if (/^applications\/\d+$/.test(path)) {
      allow('admin');
      Object.assign(
        db.applications.find((a) => a.id === Number(path.split('/')[1])),
        { status: d.status, integrated: d.status === 'Integrada' ? now() : null },
      );
      const a = db.applications.find((a) => a.id === Number(path.split('/')[1]));
      if (d.status === 'Integrada') {
        const pu = db.users.find((x) => x.email === a.email);
        if (pu) {
          db.professionals.find((x) => x.user_id === pu.id).active = 1;
          notify(
            pu.id,
            'Bem-vinda',
            'Parabéns por fazer parte da comunidade de profissionais de beleza Viquissil!',
            null,
          );
        }
      }
    } else if (/^professionals\/\d+$/.test(path)) {
      allow('admin');
      db.professionals.find((p) => p.user_id === Number(path.split('/')[1])).active = d.active
        ? 1
        : 0;
    } else if (path === 'notifications/read')
      db.notifications.filter((n) => n.user_id === uid).forEach((n) => (n.read = 1));
    else fail('Operação não disponível na demonstração.');
    add('audit', { user_id: uid, action: path, record_id: 'demo', created: now() });
    save();
    return { ok: true };
  }
  window.viquissilDemo = { api };
})();
