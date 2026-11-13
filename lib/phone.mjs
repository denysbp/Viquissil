const window = {};
(() => {
  const countries = [
    ['351', 'Portugal'],
    ['44', 'Reino Unido'],
    ['244', 'Angola'],
    ['55', 'Brasil'],
    ['238', 'Cabo Verde'],
    ['258', 'Moçambique'],
    ['33', 'França'],
    ['34', 'Espanha'],
    ['49', 'Alemanha'],
    ['1', 'Estados Unidos / Canadá'],
    ['39', 'Itália'],
    ['31', 'Países Baixos'],
    ['32', 'Bélgica'],
    ['41', 'Suíça'],
    ['352', 'Luxemburgo'],
    ['245', 'Guiné-Bissau'],
    ['239', 'São Tomé e Príncipe'],
  ];
  function compact(v) {
    return String(v || '')
      .trim()
      .replace(/[\s().-]/g, '')
      .replace(/^00/, '+');
  }
  const nationalLengths = {
    351: [9, 9],
    44: [10, 10],
    244: [9, 9],
    55: [10, 11],
    238: [7, 7],
    258: [9, 9],
    33: [9, 9],
    34: [9, 9],
    49: [5, 13],
    1: [10, 10],
    39: [6, 11],
    31: [9, 9],
    32: [8, 9],
    41: [9, 9],
    352: [8, 11],
    245: [9, 9],
    239: [7, 7],
  };
  function nationalHint(code) {
    const [min, max] = nationalLengths[code] || [7, 12];
    return min === max
      ? 'Exatamente ' + min + ' dígitos, sem espaços.'
      : 'Entre ' + min + ' e ' + max + ' dígitos, sem espaços.';
  }
  function nationalError(code, value) {
    const number = String(value || '').replace(/\s/g, '');
    const [min, max] = nationalLengths[code] || [7, 12];
    return /^\d+$/.test(number) && number.length >= min && number.length <= max
      ? ''
      : nationalHint(code);
  }
  function valid(v) {
    const s = compact(v);
    if (/^\d{9}$/.test(s)) return true;
    if (!/^\+[1-9]\d{6,14}$/.test(s)) return false;
    const country = [...countries]
      .sort((a, b) => b[0].length - a[0].length)
      .find(([code]) => s.startsWith('+' + code));
    return !country || !nationalError(country[0], s.slice(country[0].length + 1));
  }
  function normalize(v) {
    const s = compact(v);
    return valid(s) ? s : null;
  }
  function join(code, national) {
    let number = String(national || '').replace(/\D/g, '');
    code = String(code || '').replace(/\D/g, '');
    if (['44', '33', '49', '31', '32', '41'].includes(code)) number = number.replace(/^0/, '');
    return '+' + code + number;
  }
  function split(v) {
    const value = compact(v);
    if (!value.startsWith('+')) return { code: '351', national: value };
    const found = [...countries]
      .sort((a, b) => b[0].length - a[0].length)
      .find(([code]) => value.startsWith('+' + code));
    return found
      ? { code: found[0], national: value.slice(found[0].length + 1) }
      : { code: 'other', national: value, full: '' };
  }
  const e164 = (v) => {
    const s = normalize(v);
    return s ? (s.startsWith('+') ? s : '+351' + s) : null;
  };
  window.VQPhone = {
    countries,
    valid,
    normalize,
    join,
    split,
    e164,
    nationalLengths,
    nationalHint,
    nationalError,
  };
})();

export const { valid: validPhone, normalize: normalizePhone, e164: phoneE164 } = window.VQPhone;
