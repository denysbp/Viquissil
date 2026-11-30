declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    VQ_OWNER_EMAIL?: string;
    // Authentication: "local" (default, own accounts in D1) or "sites" (ChatGPT Sites host headers).
    AUTH_MODE?: string;
    VQ_OWNER_SETUP_TOKEN?: string;
    RESEND_API_KEY?: string;
    EMAIL_FROM?: string;
    // Stripe (server-side secrets; never sent to the browser except the publishable key).
    STRIPE_SECRET_KEY?: string;
    STRIPE_PUBLISHABLE_KEY?: string;
    STRIPE_WEBHOOK_SECRET?: string;
    APP_URL?: string;
    // WhatsApp Business Cloud API (Meta) — server-side only.
    WHATSAPP_ACCESS_TOKEN?: string;
    WHATSAPP_PHONE_NUMBER_ID?: string;
    WHATSAPP_BUSINESS_ACCOUNT_ID?: string;
    WHATSAPP_APP_SECRET?: string;
    WHATSAPP_VERIFY_TOKEN?: string;
    WHATSAPP_API_VERSION?: string;
    WHATSAPP_TEMPLATE_NAME?: string;
    WHATSAPP_TEMPLATE_LANGUAGE?: string;
  }
}
