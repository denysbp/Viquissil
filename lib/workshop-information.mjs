import { M } from './materials.mjs';
export function workshopInformation(application, session, location) {
  const materials = M.lists[M.groupFor(application.course)] || [];
  const date = new Date(session.date + 'T12:00:00Z').toLocaleDateString('pt-PT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const start = session.start || '08:00',
    end = session.end || '18:00';
  const brand =
    M.groupFor(application.course) === 'nails'
      ? 'Obrigatório: primer, base coat, top coat e gel da marca Andreia.'
      : '';
  const message = [
    'O teu workshop está confirmado!',
    application.course,
    'Data: ' + date,
    'Horário: ' + start + '–' + end,
    'Realização com um mínimo de 2 alunas.',
    'Morada: ' + location.address + ', ' + location.postal_code + ' ' + location.locality,
    'Contacto: ' + location.phone,
    'MATERIAIS OBRIGATÓRIOS — traz o kit completo.',
    brand,
    ...materials.map((x) => '• ' + x),
    'Sem todos os materiais, o workshop não se realiza.',
  ]
    .filter(Boolean)
    .join('\n');
  return {
    application_id: application.id,
    session_id: session.id,
    course: application.course,
    date: session.date,
    start,
    end,
    location: { ...location },
    materials: [...materials],
    brand_requirement: brand,
    message,
  };
}
