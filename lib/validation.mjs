export const specialties = [
  'Tranças',
  'Locs',
  'Sobrancelhas',
  'Twist',
  'Tranças de homem',
  'Corridas / viradas',
  'Tranças com postiço',
  'Corridas / viradas com postiço',
  'Tranças e Twist soltas com postiço',
];
export { validPhone, validPhone as phone9, normalizePhone, phoneE164 } from './phone.mjs';
export const validAge = (v) => Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 120;
export const fullName = (v) =>
  typeof v === 'string' && v.trim().length <= 200 && v.trim().split(/\s+/).length >= 2;
