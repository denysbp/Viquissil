import { workshopAvailability } from './workshop-capacity.mjs';
import { workshopInformation } from './workshop-information.mjs';
export const attendanceLocation = {
  address: 'Praceta Carlos Vilhena 17',
  postal_code: '2835-123',
  locality: 'Baixa da Banheira',
  phone: '935101209',
};
export function chosenTechniques(a = {}, p = {}) {
  let value = a.skills || p.skills || [];
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      value = [value];
    }
  }
  return [
    ...new Set(
      (Array.isArray(value) ? value : []).filter((v) => typeof v === 'string' && v.trim()),
    ),
  ];
}
export function inPersonView(db, u) {
  const applications = (db.applications || []).filter((a) => !a._trash),
    workshops = (db.workshops || []).filter((a) => !a._trash),
    sessions = (db.workshop_sessions || []).filter((s) => !s._trash);
  const own = applications.filter((a) => a.user_id === u.id).at(-1),
    professional = db.professionals.find((p) => p.user_id === u.id);
  const acceptedWorkshops = workshops.filter(
    (a) =>
      a.user_id === u.id &&
      ['Aceite · aguarda turma', 'Confirmada', 'Concluída'].includes(a.status),
  );
  const invited =
    own &&
    !['Recusada', 'Suspensa'].includes(own.status) &&
    (own.practical_required || own.status === 'Workshop recomendado');
  const out = {
    workshop_availability: workshopAvailability(db),
    selected_techniques: chosenTechniques(own, professional),
    own_materials_commitment:
      own?.materials_commitment || acceptedWorkshops.at(-1)?.materials_commitment || null,
    team_acceptance: own?.status === 'Integrada' ? 'Aceite na equipa' : null,
  };
  if (u.role === 'admin' || invited || acceptedWorkshops.length)
    out.attendance_location = { ...attendanceLocation };
  out.workshop_confirmations = workshops
    .filter(
      (a) =>
        (u.role === 'admin' || a.user_id === u.id) &&
        ['Confirmada', 'Concluída', 'Não compareceu'].includes(a.status),
    )
    .flatMap((a) => {
      const session =
        sessions.find(
          (s) => s.id === a.session_id && ['Confirmada', 'Concluída'].includes(s.status),
        ) ||
        (!a.session_id
          ? sessions.find(
              (s) =>
                (s.students || []).includes(a.id) && ['Confirmada', 'Concluída'].includes(s.status),
            )
          : null);
      return session ? [workshopInformation(a, session, attendanceLocation)] : [];
    });
  if (u.role !== 'admin') {
    const endTime = (date, time, duration) =>
      new Date(Date.parse(date + 'T' + time + ':00Z') + duration * 60000)
        .toISOString()
        .slice(11, 16);
    out.participant_agenda = out.workshop_confirmations.map((info) => ({
      id: 'own-workshop-' + info.application_id,
      kind: 'workshop',
      date: info.date,
      time: info.start,
      end: info.end,
      title: 'Workshop · ' + info.course,
      application_id: info.application_id,
      participants: [],
    }));
    for (const b of db.bookings || [])
      if (
        !b._trash &&
        ['confirmed', 'completed'].includes(b.status) &&
        (b.client_id === u.id || b.professional_id === u.id)
      ) {
        out.participant_agenda.push({
          id: 'own-booking-' + b.id,
          kind: 'service',
          date: b.date,
          time: b.time,
          end: endTime(b.date, b.time, b.duration || 60),
          title:
            b.custom_service ||
            db.categories?.find((c) => c.id === b.category_id)?.name ||
            'Atendimento Viquissil',
          booking_id: b.id,
          participants: [],
        });
      }
    for (const session of db.online_workshop_sessions || [])
      if (
        !session._trash &&
        ['Confirmada', 'Concluída'].includes(session.status) &&
        (session.participants || []).some((p) => p.user_id === u.id)
      )
        out.participant_agenda.push({
          id: 'own-online-' + session.id,
          kind: 'online',
          date: session.date,
          time: session.time,
          end: session.end,
          title: 'Workshop online',
          participants: [],
        });
    for (const test of db.practical_tests || [])
      if (!test._trash && test.user_id === u.id && ['booked', 'evaluated'].includes(test.status))
        out.participant_agenda.push({
          id: 'own-test-' + test.id,
          kind: 'test',
          date: test.date,
          time: test.time,
          end: endTime(test.date, test.time, test.duration || 600),
          title: 'Teste presencial',
          participants: [],
        });
    out.participant_agenda.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    return out;
  }

  out.application_profiles = db.users
    .filter((p) => !p._trash && applications.some((a) => a.user_id === p.id))
    .map((p) =>
      Object.fromEntries(
        [
          'id',
          'name',
          'phone',
          'email',
          'age',
          'language',
          'photo',
          'municipality',
          'city',
          'address',
          'employment_status',
        ].map((k) => [k, p[k]]),
      ),
    );
  const activeSessions = sessions.filter(
    (s) =>
      ['Confirmada', 'Proposta', 'Concluída'].includes(s.status) &&
      /^\d{4}-\d{2}-\d{2}$/.test(s.date || ''),
  );
  const eligible = (a) =>
    !['Recusada', 'Suspensa', 'Cancelada', 'cancelled', 'rejected'].includes(a.status);
  const sessionFor = (a) =>
    activeSessions.find((s) => String(s.id) === String(a.session_id)) ||
    (!a.session_id
      ? activeSessions.find((s) => (s.students || []).some((id) => String(id) === String(a.id)))
      : null);
  const members = (s) => workshops.filter((a) => eligible(a) && sessionFor(a) === s);
  out.workshop_schedule = workshops.filter(eligible).map((a) => {
    const s = sessionFor(a);
    return { id: a.id, session_id: s?.id || null, date: s?.date || null, time: s?.start || null };
  });
  const tests = (db.practical_tests || []).filter(
    (r) =>
      !r._trash &&
      ['booked', 'evaluated'].includes(r.status) &&
      applications.some(
        (a) => a.id === r.application_id && !['Recusada', 'Suspensa'].includes(a.status),
      ) &&
      db.users.some((p) => p.id === r.user_id && !p._trash),
  );
  out.in_person_agenda = [
    ...activeSessions.map((s) => ({
      id: 'workshop-' + s.id,
      kind: 'workshop',
      date: s.date,
      time: s.start || '08:00',
      end: s.end || '18:00',
      status: s.status,
      trainer: db.users.find((p) => p.id === (s.mentor_id || 1))?.name || 'Iliana',
      participants: members(s).map((a) => ({
        id: a.id,
        name: a.name,
        techniques: [a.course],
        phone: a.phone,
      })),
    })),
    ...tests.map((r) => {
      const a = applications.find((a) => a.id === r.application_id),
        p = db.users.find((p) => p.id === r.user_id);
      return {
        id: 'test-' + r.id,
        kind: 'test',
        date: r.date,
        time: r.time,
        duration: 600,
        end: '18:00',
        time: '08:00',
        requires_reschedule: ![0, 6].includes(new Date(r.date + 'T12:00Z').getUTCDay()),
        status: r.status === 'evaluated' ? 'Concluído' : 'Marcado',
        participants: [
          {
            id: r.user_id,
            application_id: r.application_id,
            name: p.name,
            techniques: chosenTechniques(
              a,
              db.professionals.find((p) => p.user_id === r.user_id),
            ),
            phone: p.phone,
          },
        ],
        test_id: r.id,
      };
    }),
  ].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  for (const s of db.online_workshop_sessions || [])
    if (!s._trash && ['Confirmada', 'Concluída'].includes(s.status))
      out.in_person_agenda.push({
        id: 'online-' + s.id,
        kind: 'online',
        session_id: s.id,
        date: s.date,
        time: s.time,
        end: s.end,
        status: s.status,
        meeting_url: s.meeting_url,
        participants: s.participants.map((p) => ({
          id: p.user_id,
          application_id: p.application_id,
          name: db.users.find((u) => u.id === p.user_id)?.name || 'Participante',
          techniques: [p.technique],
          phone: db.users.find((u) => u.id === p.user_id)?.phone,
        })),
      });
  for (const r of db.interviews || [])
    if (!r._trash && r.status === 'booked')
      out.in_person_agenda.push({
        id: 'call-' + r.id,
        kind: 'call',
        date: r.date,
        time: r.time,
        duration: 30,
        status: 'Marcada',
        participants: [
          {
            id: r.user_id,
            name: db.users.find((u) => u.id === r.user_id)?.name || 'Candidata',
            techniques: chosenTechniques(applications.find((a) => a.id === r.application_id)),
            application_id: r.application_id,
          },
        ],
      });
  for (const b of db.bookings || [])
    if (
      !b._trash &&
      (b.vip || b.professional_id === 1) &&
      ['confirmed', 'completed'].includes(b.status)
    )
      out.in_person_agenda.push({
        id: 'booking-' + b.id,
        kind: 'service',
        date: b.date,
        time: b.time,
        duration: b.duration || 60,
        status: b.status === 'completed' ? 'Concluído' : 'Confirmada',
        booking_id: b.id,
        participants: [
          {
            id: b.client_id,
            name: b.vip_name || db.users.find((u) => u.id === b.client_id)?.name || 'Cliente',
            techniques: [
              b.custom_service ||
                db.categories?.find((c) => c.id === b.category_id)?.name ||
                'Atendimento',
            ],
          },
        ],
      });
  out.ceo_calendar = db.settings?.ceo_calendar || { start: '08:00', end: '21:00', interval: 60 };
  out.personal_events = (db.personal_events || []).filter((e) => !e._trash);
  for (const e of out.personal_events)
    out.in_person_agenda.push({
      id: 'personal-' + e.id,
      kind: 'personal',
      date: e.date,
      time: e.start,
      end: e.end,
      title: e.title,
      notes: e.notes,
      status: 'Marcado',
      participants: [],
    });
  const cohorts = [];
  for (const r of out.in_person_agenda) {
    if (r.kind !== 'test') {
      cohorts.push(r);
      continue;
    }
    let group = cohorts.find(
      (g) => g.kind === 'test' && g.date === r.date && g.time === r.time && g.status === r.status,
    );
    if (group) group.participants.push(...r.participants);
    else
      cohorts.push({
        ...r,
        id: 'tests-' + r.date + '-' + r.time,
        participants: [...r.participants],
      });
  }
  out.in_person_agenda = cohorts.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  out.in_person_waiting = [
    ...workshops
      .filter(
        (a) =>
          eligible(a) &&
          !sessionFor(a) &&
          ['Aceite · aguarda turma', 'Confirmada'].includes(a.status),
      )
      .map((a) => ({ id: a.id, kind: 'workshop', name: a.name, techniques: [a.course] })),
    ...applications
      .filter((a) => a.practical_required && a.status === 'Teste presencial · escolher data')
      .map((a) => ({
        kind: 'test',
        name: a.name,
        techniques: chosenTechniques(
          a,
          db.professionals.find((p) => p.user_id === a.user_id),
        ),
      })),
  ];
  return out;
}
