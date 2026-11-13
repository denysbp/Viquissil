import { initialState } from './initial-state.mjs';
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export async function readState(db) {
  const row = await db.prepare('SELECT revision, payload FROM platform_state WHERE id = 1').first();
  return row
    ? { revision: row.revision, state: JSON.parse(row.payload) }
    : { revision: -1, state: structuredClone(initialState) };
}
// Optimistic compare-and-swap prevents two requests from losing each other's changes.
export async function transact(db, fn) {
  for (let retry = 0; retry < 8; retry++) {
    const { revision, state } = await readState(db),
      result = await fn(state);
    const payload = JSON.stringify(state);
    if (new TextEncoder().encode(payload).byteLength > 1800000)
      throw new HttpError(
        507,
        'O armazenamento atingiu o limite desta versão. Contacte a direção.',
      );
    const now = new Date().toISOString();
    const write =
      revision < 0
        ? await db
            .prepare(
              'INSERT OR IGNORE INTO platform_state (id,revision,payload,updated_at) VALUES (1,0,?,?)',
            )
            .bind(payload, now)
            .run()
        : await db
            .prepare(
              'UPDATE platform_state SET payload = ?, revision = revision + 1, updated_at = ? WHERE id = 1 AND revision = ?',
            )
            .bind(payload, now, revision)
            .run();
    if (write.meta.changes === 1) return result;
  }
  throw new HttpError(409, 'Houve outra alteração ao mesmo tempo. Tente novamente.');
}
