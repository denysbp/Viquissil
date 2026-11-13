import { env } from 'cloudflare:workers';
import { readState, transact } from '../../lib/store.mjs';
import { runSMS, smsConfigured } from '../../lib/sms.mjs';
export const dynamic = 'force-dynamic';
const tools = [
  {
    name: 'run_booking_reminders',
    description:
      'Prepara lembretes para marcações confirmadas amanhã, hora de Lisboa. Envia SMS apenas se o fornecedor estiver configurado e a cliente tiver autorizado os avisos. Não envia marketing.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'reminder_status',
    description:
      'Verifica o estado e o número de lembretes internos, sem revelar dados de clientes.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
];
export async function POST(request: Request) {
  const body = (await request.json()) as any;
  const reply = (result: any) =>
    Response.json(
      { jsonrpc: '2.0', id: body.id ?? null, result },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  if (body.method === 'server/discover')
    return reply({ supportedVersions: ['2026-07-28'], capabilities: { tools: {} } });
  if (body.method === 'initialize')
    return reply({
      protocolVersion: '2026-07-28',
      capabilities: { tools: {} },
      serverInfo: { name: 'Viquissil', version: '1.0' },
    });
  if (body.method === 'notifications/initialized') return new Response(null, { status: 202 });
  if (body.method === 'tools/list') return reply({ tools });
  if (body.method !== 'tools/call')
    return Response.json({
      jsonrpc: '2.0',
      id: body.id,
      error: { code: -32601, message: 'Método inválido' },
    });
  const email = request.headers.get('oai-authenticated-user-email'),
    id = request.headers.get('oai-authenticated-user-id');
  if (
    !id ||
    !email ||
    request.headers.get('x-vq-email-verified') === '0' ||
    !env.VQ_OWNER_EMAIL ||
    email.toLowerCase() !== env.VQ_OWNER_EMAIL.toLowerCase()
  )
    return reply({
      isError: true,
      content: [{ type: 'text', text: 'Apenas a direção pode executar os lembretes.' }],
    });
  try {
    let result;
    if (body.params?.name === 'run_booking_reminders') result = await runSMS(env.DB, env);
    else if (body.params?.name === 'reminder_status') {
      const { state } = await readState(env.DB);
      result = {
        channel: smsConfigured(env) ? 'sms' : 'painel',
        external_delivery: smsConfigured(env),
        runs: state.reminder_runs?.length || 0,
      };
    } else throw Error('Ferramenta inválida');
    return reply({ content: [{ type: 'text', text: JSON.stringify(result) }] });
  } catch {
    return reply({
      isError: true,
      content: [{ type: 'text', text: 'Não foi possível executar. Tente novamente.' }],
    });
  }
}
