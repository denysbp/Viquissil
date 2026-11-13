# Lembretes de marcações Viquissil

O site tem um servidor MCP em `/mcp`, declarado no manifesto Sites. Só a identidade verificada da proprietária, cujo e-mail coincide com `VQ_OWNER_EMAIL`, pode executar as ferramentas. Não existe endpoint público de escrita sem autenticação.

- `run_booking_reminders`: cria notificações persistentes no painel para clientes e profissionais com marcações confirmadas para amanhã (Europe/Lisbon), com sinal confirmado. Cada marcação/data/hora/profissional recebe no máximo um lembrete. Envia SMS operacionais apenas quando a configuração Twilio existe e a cliente autorizou. Não envia marketing, e-mail, WhatsApp ou Instagram.
- `reminder_status`: devolve contagem e canal, sem dados pessoais.

A rotina diária deve chamar `run_booking_reminders` às 09:00 Europe/Lisbon. Não altera código, não publica o site, não toma decisões de pagamento ou aprovação. Se a ligação autenticada não estiver disponível, comunicar a falha; não contornar a autorização. Confirmações feitas no dia anterior também geram o aviso imediatamente após a ação.

As clientes podem adicionar um evento `.ics` ao seu calendário com um alerta de 24 horas; os alertas dependem da importação e das permissões do dispositivo. O calendário não sincroniza alterações posteriores: é necessário atualizar o evento ao remarcar.

Integração SMS preparada em `lib/sms.mjs`, com API oficial Twilio. Requer os segredos de runtime TWILIO_ACCOUNT_SID, TWILIO_API_KEY, TWILIO_API_SECRET e TWILIO_FROM ou TWILIO_MESSAGING_SERVICE_SID. Não publicar segredos no código. Enquanto não existirem, a rotina prepara os avisos e devolve `not_configured`, sem enviar mensagens.

A cliente deve marcar a autorização SMS na reserva; Iliana também pode registar essa autorização nas reservas manuais. Destinos portugueses: +351 seguido do telemóvel com nove dígitos. Estado `accepted` significa aceite pelo fornecedor, não entregue. Timeout/resultado incerto fica `unknown` e não é repetido automaticamente; verificar no fornecedor. A fila é anulada ao mudar a data, hora, estado ou autorização da reserva antes do envio.

A implementação e deduplicação foram testadas com respostas simuladas do fornecedor. A ativação requer uma conta SMS, remetente autorizado e teste real após configurar os segredos. Não anunciar a entrega SMS como ativa antes disso.
