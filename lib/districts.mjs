// Distritos de Portugal continental; não inclui regiões autónomas.
export const continentalDistricts = Object.freeze([
  'Aveiro', 'Beja', 'Braga', 'Bragança', 'Castelo Branco', 'Coimbra',
  'Évora', 'Faro', 'Guarda', 'Leiria', 'Lisboa', 'Portalegre',
  'Porto', 'Santarém', 'Setúbal', 'Viana do Castelo', 'Vila Real', 'Viseu',
]);
export const bookingZoneForDistrict = (district) =>
  district === 'Setúbal' ? 'Margem Sul' : district;
export const normalizedInstagram = (input) => {
  const value = String(input ?? '').trim().replace(/^@/, '');
  if (!value) return '';
  if (!/^[a-zA-Z0-9._]{1,30}$/.test(value)) return null;
  return '@' + value;
};
