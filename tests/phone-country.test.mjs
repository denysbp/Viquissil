import assert from 'node:assert/strict';
import { validPhone, normalizePhone, phoneE164 } from '../lib/phone.mjs';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const window = {};
runInNewContext(readFileSync('public/phone.js', 'utf8'), { window });
const P = window.VQPhone;
for (const value of [
  '911111111',
  '+351911111111',
  '+351 911 111 111',
  '+447700900123',
  '+244911111111',
  '+2389911111',
  '+2399911111',
  '+33612345678',
  '+34612345678',
  '+15551234567',
  '+5511912345678',
]) {
  assert(validPhone(value), value);
  assert.equal(P.valid(value), validPhone(value));
}
for (const value of [
  '+35191111111',
  '+3519111111111',
  '+35191111111x',
  '+44770090012',
  '+24491111111',
  '+238991111',
  '+3361234567',
  '+1555123456',
]) {
  assert.equal(validPhone(value), false, value);
  assert.equal(P.valid(value), false, value);
}
assert.equal(normalizePhone('+351 911 111 111'), '+351911111111');
assert.equal(phoneE164('911111111'), '+351911111111');
assert.equal(P.nationalError('351', '911 111 111'), '');
assert.match(P.nationalError('351', '91111111x'), /9 dígitos/);
assert.match(P.nationalError('44', '770090012'), /10 dígitos/);
console.log(
  'OK: shared country length validation rejects missing/extra digits and letters; whitespace normalization and national/international compatibility.',
);
