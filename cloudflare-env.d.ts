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
  }
}
