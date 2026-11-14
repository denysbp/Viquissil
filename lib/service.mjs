import { municipalities } from './municipalities.mjs';
import { validateEmployment, validatePeriods, weeklySchedule } from './work-profile.mjs';
import { M } from './materials.mjs';
import { hasRole } from './access.mjs';
import { serviceGuides, guideVersion } from './care.mjs';
import { profileReady, languages } from './operations.mjs';
import {
  specialties,
  phone9,
  normalizePhone,
  phoneE164,
  validAge,
  fullName,
} from './validation.mjs';
import { createEngine } from './engine.mjs';
import { HttpError, readState, transact } from './store.mjs';
const safeText = (v, max = 300) => typeof v === 'string' && v.length <= max;
// Email-based privileges (direction account, invitations, VIP) require a verified email.
// ChatGPT Sites identities are verified by the host; local accounts verify by email link.
const emailTrusted = (identity) => identity?.verified !== false;
const ownerMatches = (identity, ownerEmail) =>
  emailTrusted(identity) && ownerEmail && identity.email.toLowerCase() === ownerEmail.toLowerCase();
function findUser(db, identity, ownerEmail, bind = false) {
  let user = db.users.find((u) => u.identity_id === identity.id);
  // Migration from ChatGPT Sites identities: a verified local account with the same email
  // takes over the existing profile (bookings, history), keeping all data.
  if (!user && emailTrusted(identity) && String(identity.id).startsWith('local:')) {
    user = db.users.find(
      (u) =>
        u.identity_id &&
        !String(u.identity_id).startsWith('local:') &&
        !u._trash &&
        u.email?.toLowerCase() === identity.email.toLowerCase(),
    );
    if (user && bind) {
      user.legacy_identity_id = user.identity_id;
      user.identity_id = identity.id;
    }
  }
  if (!user && emailTrusted(identity)) {
    user = db.users.find(
      (u) =>
        (u.invited === true ||
          (db.workshops || []).some(
            (a) =>
              !a._trash &&
              a.user_id === u.id &&
              ['Confirmada', 'Concluída', 'Aceite · aguarda turma'].includes(a.status),
          )) &&
        !u.identity_id &&
        !u._trash &&
        u.email?.toLowerCase() === identity.email.toLowerCase(),
    );
    if (user && !user.identity_id) user.invited = true;
    if (user && bind) {
      user.identity_id = identity.id;
      user.name = identity.name || user.name;
      user.invited = false;
    }
  }
  if (!user && ownerMatches(identity, ownerEmail)) {
    user = db.users.find((u) => u.id === 1);
    // Outside ChatGPT Sites, whoever proves the owner email with the setup token (registration
    // with the token, or /admin login) takes the direction profile; the previous id is kept.
    const legacyOwner = user?.identity_id && String(identity.id).startsWith('local:');
    if (user?.identity_id && user.identity_id !== identity.id && !legacyOwner)
      throw new HttpError(403, 'A direção já está associada a outra identidade.');
    if (legacyOwner && bind) user.legacy_identity_id = user.identity_id;
    if (!user) {
      user = {
        id: 1,
        name: 'Iliana Quissanga',
        email: identity.email,
        role: 'admin',
        phone: '',
        address: '',
        city: 'Setúbal',
        active: 1,
        created: new Date().toISOString(),
      };
      db.users.push(user);
    }
    if (bind) user.identity_id = identity.id;
  }
  return user;
}
const common = new Set(['state', 'profile', 'notifications/read', 'workshops']);
function validateCall(path, method, d, user) {
  if (
    [
      'state',
      'client-state',
      'management-state',
      'professional-state',
      'mentor-state',
      'marketing-state',
      'trash',
    ].includes(path)
  ) {
    if (method !== 'GET') throw new HttpError(405, 'Método inválido.');
    return;
  }
  if (!['POST', 'PATCH'].includes(method)) throw new HttpError(405, 'Método inválido.');
  if (
    user.role === 'staff' &&
    !user.coordinator_enabled &&
    !user.mentor_enabled &&
    !user.professional_enabled &&
    !['marketing', 'daily-marketing', 'profile', 'notifications/read'].includes(path)
  )
    throw new HttpError(403, 'Sem permissão.');
  if (path === 'profile') {
    if (user.role === 'professional' && d.name !== undefined && !fullName(d.name))
      throw new HttpError(400, 'Indique o nome completo.');
    if (d.phone !== undefined && !phone9(d.phone))
      throw new HttpError(400, 'Indique um telemóvel válido com o indicativo do país.');
    if (
      Object.keys(d).some(
        (k) =>
          ![
            'employment_status',
            'name',
            'phone',
            'address',
            'city',
            'municipality',
            'locality',
            'location_version',
            'photo',
            'days',
            'hours',
            'age',
            'language',
            'face_confirmed',
          ].includes(k),
      )
    )
      throw new HttpError(400, 'Campos de perfil inválidos.');
    if (
      d.age !== undefined &&
      (!Number.isInteger(Number(d.age)) || Number(d.age) < 1 || Number(d.age) > 120)
    )
      throw new HttpError(400, 'Idade inválida.');
    if (d.language !== undefined && !languages.includes(d.language))
      throw new HttpError(400, 'Escolha o idioma principal.');
    if (
      Object.entries(d).some(
        ([k, v]) =>
          !['age', 'face_confirmed', 'location_version'].includes(k) && !safeText(v, 1000),
      )
    )
      throw new HttpError(400, 'Verifique os dados do perfil.');
  }
  if (path === 'client-review' && ![1, 2, 3, 4, 5].includes(Number(d.rating)))
    throw new HttpError(400, 'Avaliação inválida.');
  if (
    /^bookings$/.test(path) &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time || '') ||
      !Number.isFinite(new Date(d.date + 'T' + d.time).getTime()))
  )
    throw new HttpError(400, 'Data ou hora inválida.');
  if (
    path === 'addresses' &&
    (!safeText(d.label, 100) || !safeText(d.address, 500) || !safeText(d.city, 100))
  )
    throw new HttpError(400, 'Morada inválida.');
}
export async function service(db, identity, ownerEmail, path, method, d = {}) {
  if (path === 'identity' && method === 'GET' && (!identity?.id || !identity.email))
    return { authenticated: false, registered: false, signIn: '/entrar?return_to=/' };
  if (!identity?.id || !identity.email)
    throw new HttpError(401, 'Entre com a sua conta para continuar.');
  if (!ownerEmail) throw new HttpError(503, 'A direção ainda não está configurada.');
  if (path === 'identity') {
    if (method !== 'GET') throw new HttpError(405, 'Método inválido.');
    let { state } = await readState(db);
    const invited = findUser(state, identity, ownerEmail);
    if (invited?.invited && !invited.identity_id) {
      await transact(db, (s) => {
        findUser(s, identity, ownerEmail, true);
        return null;
      });
      ({ state } = await readState(db));
    }
    return {
      authenticated: true,
      email: identity.email,
      name: identity.name || identity.email,
      registered: !!findUser(state, identity, ownerEmail),
      email_verified: emailTrusted(identity),
      signIn: '/entrar?return_to=/',
      signOut: '/sair?return_to=/',
    };
  }
  if (path === 'login') {
    const { state } = await readState(db);
    if (!findUser(state, identity, ownerEmail))
      throw new HttpError(409, 'Complete o seu registo para entrar.');
    return { ok: true };
  }
  if (
    d.portfolioPhotos !== undefined &&
    (!Array.isArray(d.portfolioPhotos) || d.portfolioPhotos.length > 30)
  )
    throw new HttpError(400, 'Pode enviar até 30 ficheiros.');
  const verifiedUploads = {};
  if (
    d.referenceFiles !== undefined &&
    (!Array.isArray(d.referenceFiles) ||
      d.referenceFiles.length > 30 ||
      d.referenceFiles.some((f) => !f || typeof f.url !== 'string'))
  )
    throw new HttpError(400, 'Envie até 30 referências.');
  if (
    d.resultPhotos !== undefined &&
    (!Array.isArray(d.resultPhotos) || !d.resultPhotos.length || d.resultPhotos.length > 10)
  )
    throw new HttpError(400, 'Envie entre 1 e 10 fotografias.');
  const refs = [
    ...(d.resultPhotos || []),
    ...(d.referenceFiles || []).map((f) => f.url),
    ...(d.photo ? [d.photo] : []),
    ...(Array.isArray(d.portfolioPhotos) ? d.portfolioPhotos : []),
    ...(Array.isArray(d.materialPhotos) ? d.materialPhotos : []),
  ];
  for (const ref of refs) {
    if (typeof ref !== 'string' || !/^\/api\/uploads\/[a-f0-9-]+$/.test(ref))
      throw new HttpError(400, 'Fotografia inválida.');
    const upload = await db
      .prepare('SELECT owner_identity,content_type FROM uploads WHERE id = ?')
      .bind(ref.slice(13))
      .first();
    verifiedUploads[ref] = upload;
    if (d.resultPhotos?.includes(ref) && !upload?.content_type?.startsWith('image/'))
      throw new HttpError(400, 'O resultado do atendimento deve ser enviado em fotografia.');
    if (ref === d.photo && upload?.content_type && !upload.content_type.startsWith('image/'))
      throw new HttpError(400, 'A fotografia do rosto tem de ser uma imagem.');
    if (upload?.owner_identity !== identity.id)
      throw new HttpError(403, 'Use apenas fotografias enviadas pela sua conta.');
  }
  if (d.referenceFiles)
    d = {
      ...d,
      referenceFiles: d.referenceFiles.map((f) => ({
        url: f.url,
        type: verifiedUploads[f.url]?.content_type,
        name: String(f.name || 'Referência').slice(0, 180),
      })),
    };
  if (Array.isArray(d.portfolioPhotos))
    d = {
      ...d,
      portfolioFiles: d.portfolioPhotos.map((url) => ({
        url,
        type: verifiedUploads[url]?.content_type || 'image/jpeg',
        name: String(d.portfolioFiles?.find((f) => f.url === url)?.name || 'Trabalho').slice(
          0,
          180,
        ),
      })),
    };
  if (d.phone !== undefined) {
    const phone = normalizePhone(d.phone);
    if (!phone) throw new HttpError(400, 'Indique um telemóvel válido com o indicativo do país.');
    d = { ...d, phone };
  }
  if (
    d.source !== undefined &&
    !['TikTok', 'Instagram', 'YouTube', 'Amigos ou família', 'Facebook'].includes(d.source)
  )
    throw new HttpError(400, 'Escolha como soube da Viquissil.');
  if (
    [1, 2].includes(d.location_version) &&
    [
      'register',
      'profile',
      'professional-application',
      'workshops',
      'bookings',
      'vip/bookings',
      'service-quotes',
    ].includes(path) &&
    (d.location_version === 2
      ? !municipalities.includes(d.municipality)
      : !(
          typeof d.municipality === 'string' &&
          d.municipality.trim().length > 1 &&
          d.municipality.length <= 100
        ))
  )
    throw new HttpError(400, 'Escolha o seu município.');
  if (
    ['register', 'profile', 'professional-application'].includes(path) &&
    d.employment_status !== undefined
  )
    validateEmployment(d.employment_status);
  if (path === 'register' && d.work_profile_version === 1) {
    validateEmployment(d.employment_status);
    if (d.role === 'professional') validatePeriods(d.weekly_availability);
  }
  if (path === 'register') {
    if (d.role !== 'professional')
      throw new HttpError(
        400,
        'Clientes e formandas reservam sem criar conta. O registo é apenas para candidaturas à equipa.',
      );
    if (
      d.role === 'professional' &&
      Array.isArray(d.skills) &&
      d.skills.includes('Cílios') &&
      d.experienced !== true
    )
      throw new HttpError(
        400,
        'Para se candidatar a cílios é necessário ter experiência. O workshop de cílios está indisponível.',
      );
    if (d.skills) d = { ...d, skills: d.skills.map(M.canonicalSkill) };
    const commitment =
      d.role === 'professional' ? M.validate(d.skills || [], d.materials_commitment) : null;
    if (!profileReady(d) || d.face_confirmed !== true)
      throw new HttpError(400, 'Indique a idade, idioma e uma fotografia do rosto.');
    if (method !== 'POST') throw new HttpError(405, 'Método inválido.');
    if (
      !safeText(d.name, 200) ||
      !d.name.trim() ||
      !safeText(d.phone || '', 50) ||
      !safeText(d.address || '', 500) ||
      !safeText(d.city || '', 100) ||
      !['client', 'professional', undefined].includes(d.role)
    )
      throw new HttpError(400, 'Verifique os dados do registo.');
    if (!phone9(d.phone))
      throw new HttpError(400, 'Indique um telemóvel válido com o indicativo do país.');
    if (d.role === 'professional' && (!fullName(d.name) || !validAge(d.age) || Number(d.age) < 16))
      throw new HttpError(400, 'Indique o nome completo e uma idade de 16 anos ou mais.');
    if (
      d.role === 'professional' &&
      Array.isArray(d.skills) &&
      d.skills.some((x) => !specialties.includes(x))
    )
      throw new HttpError(400, 'Escolha especialidades válidas.');
    if (
      d.role === 'professional' &&
      (d.eligibility !== true ||
        !['Lisboa', 'Margem Sul'].includes(d.city) ||
        !String(d.about || '').trim() ||
        !String(d.motivation || '').trim())
    )
      throw new HttpError(
        400,
        'Para concorrer à equipa, confirme que é mulher, tem 16 anos ou mais e preencha a apresentação e motivação.',
      );
    if (d.role === 'professional' && (!Array.isArray(d.skills) || !d.skills.length))
      throw new HttpError(400, 'Escolha uma especialidade.');
    if (
      d.role === 'professional' &&
      d.experienced === true &&
      !String(d.portfolio || '').trim() &&
      !(Array.isArray(d.portfolioPhotos) && d.portfolioPhotos.length) &&
      !(d.skills?.length === 1 && d.skills[0] === 'Cílios')
    )
      throw new HttpError(400, 'Envie o seu portefólio para análise.');
    if (d.portfolio && !/^https:\/\//.test(d.portfolio))
      throw new HttpError(400, 'Use uma ligação https para o portefólio.');
    return transact(db, (state) => {
      if (findUser(state, identity, ownerEmail))
        throw new HttpError(409, 'Já existe um perfil para esta conta. Entre no seu espaço.');
      if (!state.users.some((u) => u.id === 1))
        state.users.push({
          id: 1,
          identity_id: null,
          name: 'Direção Viquissil',
          email: ownerEmail,
          role: 'admin',
          phone: '',
          city: 'Setúbal',
          address: '',
          active: 1,
          created: new Date().toISOString(),
        });
      const user = {
        id: Math.max(1, ...state.users.map((u) => u.id)) + 1,
        identity_id: identity.id,
        email: identity.email,
        name: d.name.trim(),
        phone: d.phone || '',
        age: Number(d.age),
        employment_status: d.employment_status || '',
        language: d.language,
        photo: d.photo,
        face_confirmed: true,
        city: d.city || '',
        municipality: String(d.municipality || '').trim(),
        locality: String(d.locality || '').trim(),
        address: d.address || '',
        source: d.source || '',
        role: d.role || 'client',
        eligibility_confirmed_at: d.role === 'professional' ? new Date().toISOString() : null,
        active: 1,
        created: new Date().toISOString(),
      };
      state.users.push(user);
      if (user.role === 'professional') {
        const skills = (Array.isArray(d.skills) ? d.skills : []).filter((x) =>
          specialties.includes(x),
        );
        state.professionals.push({
          id: user.id,
          user_id: user.id,
          zones: JSON.stringify([user.city]),
          skills: JSON.stringify(skills),
          active: 0,
          available: 0,
          rating: 0,
          ...(d.weekly_availability ? { schedule: weeklySchedule(d.weekly_availability) } : {}),
          materials: Object.fromEntries(
            Object.entries(serviceGuides)
              .filter(([id, g]) =>
                skills.includes(
                  Number(id) === 1
                    ? M.combined
                    : {
                        2: 'Unhas',
                        3: 'Cílios',
                        4: 'Locs',
                        5: 'Tranças de homem',
                        7: 'Corridas / viradas com postiço',
                        8: 'Penteado elaborado',
                        9: 'Tissagem',
                      }[id],
                ),
              )
              .map(([id]) => [
                id,
                { version: guideVersion, confirmed: true, confirmed_at: new Date().toISOString() },
              ]),
          ),
        });
        state.applications.push({
          practical_requested:
            skills.length === 1 &&
            skills[0] === 'Cílios' &&
            !d.portfolio &&
            !d.portfolioPhotos?.length,
          id: Math.max(0, ...state.applications.map((a) => a.id)) + 1,
          user_id: user.id,
          name: user.name,
          age: user.age,
          employment_status: user.employment_status,
          weekly_availability: d.weekly_availability
            ? validatePeriods(d.weekly_availability)
            : undefined,
          email: user.email,
          phone: user.phone,
          city: user.city,
          municipality: user.municipality,
          locality: user.locality,
          address: user.address,
          skills,
          about: String(d.about || '').slice(0, 2000),
          motivation: String(d.motivation || '').slice(0, 2000),
          portfolio: String(d.portfolio || '').slice(0, 1000),
          materials_commitment: commitment,
          portfolioFiles: d.portfolioFiles || [],
          portfolioPhotos: Array.isArray(d.portfolioPhotos)
            ? d.portfolioPhotos.filter((x) => /^\/api\/uploads\/[a-f0-9-]+$/.test(x)).slice(0, 30)
            : [],
          experience: d.experienced
            ? 'Com experiência'
            : String(d.experience || 'Sem experiência').slice(0, 100),
          days: String(d.days || '').slice(0, 300),
          hours: String(d.hours || '').slice(0, 300),
          investment: String(d.investment || '').slice(0, 200),
          source: String(d.source || '').slice(0, 200),
          materialPhotos: Array.isArray(d.materialPhotos)
            ? d.materialPhotos.filter((x) => /^\/api\/uploads\/[a-f0-9-]+$/.test(x)).slice(0, 30)
            : [],
          training: d.experienced ? 'Seleção por portefólio' : 'Candidatura à equipa',
          status: 'Em análise',
          created: user.created,
        });
      }
      return { ok: true };
    });
  }
  if (
    method === 'GET' &&
    [
      'state',
      'client-state',
      'management-state',
      'professional-state',
      'mentor-state',
      'marketing-state',
      'trash',
    ].includes(path)
  ) {
    let { state } = await readState(db);
    let user = findUser(state, identity, ownerEmail);
    if (user && user.identity_id !== identity.id) {
      await transact(db, (s) => {
        findUser(s, identity, ownerEmail, true);
        return null;
      });
      ({ state } = await readState(db));
      user = findUser(state, identity, ownerEmail);
    }
    if (!user) throw new HttpError(409, 'Complete o registo para entrar.');
    if (user.active === 0) throw new HttpError(403, 'Conta indisponível. Contacte a direção.');
    if (
      emailTrusted(identity) &&
      user.email?.toLowerCase() === identity.email.toLowerCase() &&
      state.vip_access?.some((a) => a.active && a.email === user.email.toLowerCase()) &&
      state.bookings.some(
        (b) => b.vip && !b.client_id && b.vip_email?.toLowerCase() === user.email.toLowerCase(),
      )
    ) {
      await transact(db, (s) => {
        for (const b of s.bookings)
          if (b.vip && !b.client_id && b.vip_email?.toLowerCase() === user.email.toLowerCase())
            b.client_id = user.id;
        return null;
      });
      ({ state } = await readState(db));
    }
    return createEngine(state, user.id).api(path, method, d);
  }
  return transact(db, async (state) => {
    const user = findUser(state, identity, ownerEmail, true);
    if (!user) throw new HttpError(409, 'Complete o registo para entrar.');
    if (user.active === 0) throw new HttpError(403, 'Conta indisponível. Contacte a direção.');
    validateCall(path, method, d, user);
    const json = JSON.stringify(d);
    if (json.length > 100000)
      throw new HttpError(413, 'Dados demasiado grandes. Use o envio de ficheiros.');
    if (path === 'profile' && d.photo && !/^\/api\/uploads\/[a-f0-9-]+$/.test(d.photo))
      throw new HttpError(400, 'Fotografia inválida.');
    return createEngine(state, user.id).api(path, method, d);
  });
}
