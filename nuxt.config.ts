import { readFileSync } from 'node:fs'
import { appleStartupImages } from './pwa/apple-startup'
import { DASHBOARD_THEME_BOOTSTRAP_SCRIPT } from './app/utils/theme/dashboard-theme-bootstrap'
import { PORTAL_THEME_BOOTSTRAP_SCRIPT } from './app/utils/theme/portal-theme-bootstrap'

// Bumped by .github/workflows/release.yml on every merge to main.
const appVersion: string = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version ?? ""

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",

  future: {
    compatibilityVersion: 4,
  },

  devtools: { enabled: process.env.NODE_ENV !== "production" },

  devServer: {
    https: true,
  },

  modules: [
    "@pinia/nuxt",
    "nuxt-svgo",
    "@nuxt/eslint",
    "@nuxtjs/tailwindcss",
    "@nuxtjs/supabase",
    "@vite-pwa/nuxt",
    "@vueuse/nuxt",
    "@nuxt/image",
  ],

  tailwindcss: {
    cssPath: "~/assets/scss/main.scss",
  },

  // Runtime config — NUXT_* env vars are auto-mapped
  runtimeConfig: {
    dashboardSnapshotV2: process.env.NUXT_DASHBOARD_SNAPSHOT_V2 === "true", // NUXT_DASHBOARD_SNAPSHOT_V2; server-only, off by default. Call dashboard_source_snapshot_v2 (keeps prior-year debt, D2) once its migration is applied; falls back to v1 if missing
    buildingFinanceSummary: process.env.NUXT_BUILDING_FINANCE_SUMMARY === "true", // NUXT_BUILDING_FINANCE_SUMMARY; server-only, off by default. Adds `finance` to the building summary for billing.read
    apiPerfSampleRate: process.env.NUXT_API_PERF_SAMPLE_RATE ?? "0", // NUXT_API_PERF_SAMPLE_RATE; 0..1 share of fast 2xx/4xx API requests logged as kind=sample (default 0 = off); server-only
    deploymentEnv: process.env.NUXT_DEPLOYMENT_ENV || process.env.VERCEL_ENV || "", // NUXT_DEPLOYMENT_ENV (fallback VERCEL_ENV); only "production" may issue invoices/send tenant content to any building
    nonprodDbRef: process.env.NUXT_NONPROD_DB_REF || "", // NUXT_NONPROD_DB_REF; Supabase project ref (20 chars from the URL) that nonproduction writes may target
    nonprodWriteBuildingIds: process.env.NUXT_NONPROD_WRITE_BUILDING_IDS || "", // NUXT_NONPROD_WRITE_BUILDING_IDS; comma-separated QA building UUIDs writable outside production
    qaOutboundRecipientEmails: "", // NUXT_QA_OUTBOUND_RECIPIENT_EMAILS; exact QA test emails, no wildcard/domain grants
    qaOutboundTenantIds: "", // NUXT_QA_OUTBOUND_TENANT_IDS; exact fictional QA tenant UUIDs allowed Web Push
    qaOutboundPushSubscriptionIds: "", // NUXT_QA_OUTBOUND_PUSH_SUBSCRIPTION_IDS; exact QA test devices
    checkoutEnabled: process.env.NUXT_CHECKOUT_ENABLED === "true", // NUXT_CHECKOUT_ENABLED; opt-in after cloud verification
    checkoutBuildingIds: process.env.NUXT_CHECKOUT_BUILDING_IDS || "", // NUXT_CHECKOUT_BUILDING_IDS; comma-separated UUIDs
    resendApiKey: process.env.NUXT_RESEND_API_KEY || "", // NUXT_RESEND_API_KEY
    resendFrom: process.env.NUXT_RESEND_FROM  || "", // NUXT_RESEND_FROM
    resendReplyTo: process.env.NUXT_RESEND_REPLY_TO || "", // NUXT_RESEND_REPLY_TO
    resendWebhookSecret: process.env.NUXT_RESEND_WEBHOOK_SECRET || "", // NUXT_RESEND_WEBHOOK_SECRET
    invoiceEmailDispatchSecret: process.env.NUXT_INVOICE_EMAIL_DISPATCH_SECRET || "", // NUXT_INVOICE_EMAIL_DISPATCH_SECRET
    vapidPrivateKey: process.env.NUXT_VAPID_PRIVATE_KEY || "", // NUXT_VAPID_PRIVATE_KEY; pairs with NUXT_PUBLIC_VAPID_PUBLIC_KEY
    vapidSubject: process.env.NUXT_VAPID_SUBJECT || "", // NUXT_VAPID_SUBJECT; mailto: contact sent to push services
    tenantNotificationsDispatchSecret: process.env.NUXT_TENANT_NOTIFICATIONS_DISPATCH_SECRET || "", // NUXT_TENANT_NOTIFICATIONS_DISPATCH_SECRET; same value as Vault tenant_notifications_dispatch_secret
    tenantPushDispatchEnabled: process.env.NUXT_TENANT_PUSH_DISPATCH_ENABLED === "true", // NUXT_TENANT_PUSH_DISPATCH_ENABLED; global Web Push kill switch, off by default
    tenantPushDispatchBatchSize: Number(process.env.NUXT_TENANT_PUSH_DISPATCH_BATCH_SIZE) || 50, // NUXT_TENANT_PUSH_DISPATCH_BATCH_SIZE; deliveries per claim, tune after the pilot load test
    contractAmendmentsApplySecret: process.env.NUXT_CONTRACT_AMENDMENTS_APPLY_SECRET || "", // NUXT_CONTRACT_AMENDMENTS_APPLY_SECRET
    contractDocumentsCleanupSecret: process.env.NUXT_CONTRACT_DOCUMENTS_CLEANUP_SECRET || "", // NUXT_CONTRACT_DOCUMENTS_CLEANUP_SECRET
    tenantLinkSecret: process.env.NUXT_TENANT_LINK_SECRET || "", // NUXT_TENANT_LINK_SECRET; >= 32 chars, cross-owner tenant linking is off without it
    aiProvider: process.env.NUXT_AI_PROVIDER || "openrouter", // NUXT_AI_PROVIDER (openrouter | google)
    aiOpenrouterApiKey: process.env.NUXT_AI_OPENROUTER_API_KEY || "", // NUXT_AI_OPENROUTER_API_KEY
    aiGoogleApiKey: process.env.NUXT_AI_GOOGLE_API_KEY || "", // NUXT_AI_GOOGLE_API_KEY
    aiModel: process.env.NUXT_AI_MODEL || "nvidia/nemotron-3-super-120b-a12b:free", // NUXT_AI_MODEL
    aiModelFallback: process.env.NUXT_AI_MODEL_FALLBACK || "google/gemma-4-31b-it:free", // NUXT_AI_MODEL_FALLBACK
    aiAllowPaidPrimary: process.env.NUXT_AI_ALLOW_PAID_PRIMARY === "true", // NUXT_AI_ALLOW_PAID_PRIMARY
    aiMaxSteps: process.env.NUXT_AI_MAX_STEPS ? parseInt(process.env.NUXT_AI_MAX_STEPS) : 8, // NUXT_AI_MAX_STEPS
    aiMaxOutputTokens: process.env.NUXT_AI_MAX_OUTPUT_TOKENS ? parseInt(process.env.NUXT_AI_MAX_OUTPUT_TOKENS) : 1200, // NUXT_AI_MAX_OUTPUT_TOKENS
    aiChatEnabled: process.env.NODE_ENV !== "production", // NUXT_AI_CHAT_ENABLED
    aiReadToolsEnabled: process.env.NODE_ENV !== "production", // NUXT_AI_READ_TOOLS_ENABLED
    aiMutationPlanningEnabled: process.env.NODE_ENV !== "production", // NUXT_AI_MUTATION_PLANNING_ENABLED
    aiMutationExecutionEnabled: process.env.NODE_ENV !== "production", // NUXT_AI_MUTATION_EXECUTION_ENABLED
    aiInvoiceIssueEnabled: process.env.NODE_ENV !== "production", // NUXT_AI_INVOICE_ISSUE_ENABLED
    aiInvoiceVoidEnabled: process.env.NODE_ENV !== "production", // NUXT_AI_INVOICE_VOID_ENABLED
    aiInvoiceReissueEnabled: process.env.NODE_ENV !== "production", // NUXT_AI_INVOICE_REISSUE_ENABLED
    aiInvoiceAdjustmentEnabled: process.env.NODE_ENV !== "production", // NUXT_AI_INVOICE_ADJUSTMENT_ENABLED
    aiInvoicePaymentEnabled: process.env.NODE_ENV !== "production", // NUXT_AI_INVOICE_PAYMENT_ENABLED
    aiProviderTimeoutMs: process.env.NUXT_AI_PROVIDER_TIMEOUT_MS ? parseInt(process.env.NUXT_AI_PROVIDER_TIMEOUT_MS) : 120_000, // NUXT_AI_PROVIDER_TIMEOUT_MS
    aiChatRateLimit: process.env.NUXT_AI_CHAT_RATE_LIMIT ? parseInt(process.env.NUXT_AI_CHAT_RATE_LIMIT) : 20, // NUXT_AI_CHAT_RATE_LIMIT
    aiActionRateLimit: process.env.NUXT_AI_ACTION_RATE_LIMIT ? parseInt(process.env.NUXT_AI_ACTION_RATE_LIMIT) : 30, // NUXT_AI_ACTION_RATE_LIMIT
    aiRateWindowSeconds: process.env.NUXT_AI_RATE_WINDOW_SECONDS ? parseInt(process.env.NUXT_AI_RATE_WINDOW_SECONDS) : 60, // NUXT_AI_RATE_WINDOW_SECONDS
    tenantIdentityConflictLimit: process.env.NUXT_TENANT_IDENTITY_CONFLICT_LIMIT ? parseInt(process.env.NUXT_TENANT_IDENTITY_CONFLICT_LIMIT) : 10, // NUXT_TENANT_IDENTITY_CONFLICT_LIMIT
    tenantIdentityConflictWindowSeconds: process.env.NUXT_TENANT_IDENTITY_CONFLICT_WINDOW_SECONDS ? parseInt(process.env.NUXT_TENANT_IDENTITY_CONFLICT_WINDOW_SECONDS) : 900, // NUXT_TENANT_IDENTITY_CONFLICT_WINDOW_SECONDS
    aiCircuitFailureThreshold: process.env.NUXT_AI_CIRCUIT_FAILURE_THRESHOLD ? parseInt(process.env.NUXT_AI_CIRCUIT_FAILURE_THRESHOLD) : 5, // NUXT_AI_CIRCUIT_FAILURE_THRESHOLD
    aiCircuitCooldownMs: process.env.NUXT_AI_CIRCUIT_COOLDOWN_MS ? parseInt(process.env.NUXT_AI_CIRCUIT_COOLDOWN_MS) : 60_000, // NUXT_AI_CIRCUIT_COOLDOWN_MS
    aiMaxContextMessages: process.env.NUXT_AI_MAX_CONTEXT_MESSAGES ? parseInt(process.env.NUXT_AI_MAX_CONTEXT_MESSAGES) : 20, // NUXT_AI_MAX_CONTEXT_MESSAGES
    aiMaxContextChars: process.env.NUXT_AI_MAX_CONTEXT_CHARS ? parseInt(process.env.NUXT_AI_MAX_CONTEXT_CHARS) : 12_000, // NUXT_AI_MAX_CONTEXT_CHARS
    aiGlobalDailyLimit: process.env.NUXT_AI_GLOBAL_DAILY_LIMIT ? parseInt(process.env.NUXT_AI_GLOBAL_DAILY_LIMIT) : 40, // NUXT_AI_GLOBAL_DAILY_LIMIT
    aiActionLeaseSeconds: process.env.NUXT_AI_ACTION_LEASE_SECONDS ? parseInt(process.env.NUXT_AI_ACTION_LEASE_SECONDS) : 30, // NUXT_AI_ACTION_LEASE_SECONDS
    aiRetentionCleanupEnabled: process.env.NUXT_AI_RETENTION_CLEANUP_ENABLED !== "false", // NUXT_AI_RETENTION_CLEANUP_ENABLED
    aiRetentionCleanupBatchSize: process.env.NUXT_AI_RETENTION_CLEANUP_BATCH_SIZE ? parseInt(process.env.NUXT_AI_RETENTION_CLEANUP_BATCH_SIZE) : 500, // NUXT_AI_RETENTION_CLEANUP_BATCH_SIZE
    aiRetentionCleanupSecret: process.env.NUXT_AI_RETENTION_CLEANUP_SECRET || "", // NUXT_AI_RETENTION_CLEANUP_SECRET
    aiReadPilot: process.env.NUXT_AI_READ_PILOT === "true", // NUXT_AI_READ_PILOT; deterministic read path + free-model LLM, off in every environment by default
    aiModelEnabled: process.env.NODE_ENV !== "production", // NUXT_AI_MODEL_ENABLED; kill switch for provider calls in the read pilot, off in production unless set
    aiGlobalMinuteLimit: process.env.NUXT_AI_GLOBAL_MINUTE_LIMIT ? parseInt(process.env.NUXT_AI_GLOBAL_MINUTE_LIMIT) : 15, // NUXT_AI_GLOBAL_MINUTE_LIMIT; provider calls per minute
    aiUserDailyProviderLimit: process.env.NUXT_AI_USER_DAILY_PROVIDER_LIMIT ? parseInt(process.env.NUXT_AI_USER_DAILY_PROVIDER_LIMIT) : 10, // NUXT_AI_USER_DAILY_PROVIDER_LIMIT; provider calls per user per day
    aiTenantVisionEnabled: process.env.NUXT_AI_TENANT_VISION_ENABLED === "true", // NUXT_AI_TENANT_VISION_ENABLED; off until privacy, benchmark and security gates pass
    aiTenantAnthropicApiKey: process.env.NUXT_AI_TENANT_ANTHROPIC_API_KEY || "", // NUXT_AI_TENANT_ANTHROPIC_API_KEY
    aiTenantAnthropicWorkspaceId: process.env.NUXT_AI_TENANT_ANTHROPIC_WORKSPACE_ID || "", // NUXT_AI_TENANT_ANTHROPIC_WORKSPACE_ID; only for keys not scoped to a workspace
    aiTenantVisionModel: process.env.NUXT_AI_TENANT_VISION_MODEL || "claude-haiku-5-5", // NUXT_AI_TENANT_VISION_MODEL
    aiTenantVisionTimeoutMs: process.env.NUXT_AI_TENANT_VISION_TIMEOUT_MS ? parseInt(process.env.NUXT_AI_TENANT_VISION_TIMEOUT_MS) : 30_000, // NUXT_AI_TENANT_VISION_TIMEOUT_MS
    aiTenantOcrDailyLimit: process.env.NUXT_AI_TENANT_OCR_DAILY_LIMIT ? parseInt(process.env.NUXT_AI_TENANT_OCR_DAILY_LIMIT) : 20, // NUXT_AI_TENANT_OCR_DAILY_LIMIT
    aiTenantOcrUserDailyLimit: process.env.NUXT_AI_TENANT_OCR_USER_DAILY_LIMIT ? parseInt(process.env.NUXT_AI_TENANT_OCR_USER_DAILY_LIMIT) : 10, // NUXT_AI_TENANT_OCR_USER_DAILY_LIMIT
    aiTenantOcrDailyBudgetMicroUsd: process.env.NUXT_AI_TENANT_OCR_DAILY_BUDGET_MICRO_USD ? parseInt(process.env.NUXT_AI_TENANT_OCR_DAILY_BUDGET_MICRO_USD) : 1_000_000, // NUXT_AI_TENANT_OCR_DAILY_BUDGET_MICRO_USD
    aiTenantOcrInputPricePerMTokMicroUsd: process.env.NUXT_AI_TENANT_OCR_INPUT_PRICE_PER_MTOK_MICRO_USD ? parseInt(process.env.NUXT_AI_TENANT_OCR_INPUT_PRICE_PER_MTOK_MICRO_USD) : 100_000, // NUXT_AI_TENANT_OCR_INPUT_PRICE_PER_MTOK_MICRO_USD
    aiTenantOcrOutputPricePerMTokMicroUsd: process.env.NUXT_AI_TENANT_OCR_OUTPUT_PRICE_PER_MTOK_MICRO_USD ? parseInt(process.env.NUXT_AI_TENANT_OCR_OUTPUT_PRICE_PER_MTOK_MICRO_USD) : 500_000, // NUXT_AI_TENANT_OCR_OUTPUT_PRICE_PER_MTOK_MICRO_USD
    aiTenantOcrReserveMicroUsd: process.env.NUXT_AI_TENANT_OCR_RESERVE_MICRO_USD ? parseInt(process.env.NUXT_AI_TENANT_OCR_RESERVE_MICRO_USD) : 20_000, // NUXT_AI_TENANT_OCR_RESERVE_MICRO_USD
    adminEmail: process.env.ADMIN_EMAIL || "", // ADMIN_EMAIL
    turnstileSecretKey: process.env.NUXT_TURNSTILE_SECRET_KEY || "", // NUXT_TURNSTILE_SECRET_KEY
    operationsReportAutoCloseSecret: process.env.NUXT_OPERATIONS_REPORT_AUTO_CLOSE_SECRET || "", // NUXT_OPERATIONS_REPORT_AUTO_CLOSE_SECRET
    public: {
      appVersion, // package.json version
      siteUrl: process.env.NUXT_PUBLIC_SITE_URL || "", // NUXT_PUBLIC_SITE_URL
      gaId: process.env.NUXT_PUBLIC_GA_ID || "", // NUXT_PUBLIC_GA_ID
      turnstileSiteKey: process.env.NUXT_PUBLIC_TURNSTILE_SITE_KEY || "", // NUXT_PUBLIC_TURNSTILE_SITE_KEY
      aiDevChatEnabled: process.env.NUXT_PUBLIC_AI_DEV_CHAT_ENABLED === "true", // NUXT_PUBLIC_AI_DEV_CHAT_ENABLED
      aiTenantVisionEnabled: process.env.NUXT_PUBLIC_AI_TENANT_VISION_ENABLED === "true", // NUXT_PUBLIC_AI_TENANT_VISION_ENABLED; shows the scanner entry point only
      // Feature flag: one-click auto-issue ("Đã thu") on draft rows. Public so
      // the client can gate the row action; default off until staging-verified.
      billingAutoIssueEnabled: process.env.NUXT_PUBLIC_BILLING_AUTO_ISSUE_ENABLED === "true", // NUXT_PUBLIC_BILLING_AUTO_ISSUE_ENABLED
      // Feature flag: Dashboard and Building Detail read occupancy from the Property facade. Default off.
      propertySummaryV2: process.env.NUXT_PUBLIC_PROPERTY_SUMMARY_V2 === "true", // NUXT_PUBLIC_PROPERTY_SUMMARY_V2
      // Feature flag: approved Dashboard and Building Detail layout (receivables first, rooms by floor). Default off;
      // turn on after propertySummaryV2 and buildingFinanceSummary.
      buildingIntelligenceUi: process.env.NUXT_PUBLIC_BUILDING_INTELLIGENCE_UI === "true", // NUXT_PUBLIC_BUILDING_INTELLIGENCE_UI
      invoiceEmailEnabled: process.env.NUXT_PUBLIC_INVOICE_EMAIL_ENABLED === "true", // NUXT_PUBLIC_INVOICE_EMAIL_ENABLED
      vapidPublicKey: process.env.NUXT_PUBLIC_VAPID_PUBLIC_KEY || "", // NUXT_PUBLIC_VAPID_PUBLIC_KEY; empty → device push shows "not configured", inbox still works
    },
  },

  app: {
    head: {
      charset: "utf-8",
      viewport: "width=device-width, initial-scale=1, viewport-fit=cover",
      htmlAttrs: {
        lang: "vi",
      },
      title: "Zeno House",
      meta: [
        {
          name: "description",
          content: "Zeno House - Hệ thống quản lý bất động sản",
        },
        // Keyed so the tenant portal layout can replace it with its chrome colour.
        { key: "theme-color", name: "theme-color", content: "#ffffff" },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: "Zeno House" },
        { property: "og:locale", content: "vi_VN" },
        // PWA / installed app metadata (Android + iOS).
        { name: "mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-status-bar-style", content: "default" },
        { name: "apple-mobile-web-app-title", content: "Zeno" },
      ],
      script: [
        {
          id: 'dashboard-theme-bootstrap',
          innerHTML: DASHBOARD_THEME_BOOTSTRAP_SCRIPT,
          tagPosition: 'head',
        },
        {
          id: 'portal-theme-bootstrap',
          innerHTML: PORTAL_THEME_BOOTSTRAP_SCRIPT,
          tagPosition: 'head',
        },
      ],
      link: [
        { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
        { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" },
        ...appleStartupImages,
      ],
    },
  },

  typescript: {
    strict: true,
    typeCheck: true,
  },

  // Auto-import composables từ tất cả subdirectories
  imports: {
    dirs: ['composables/**'],
  },

  // Components dùng filename làm tên (không prefix directory)
  components: [
    { path: '~/components', pathPrefix: false },
  ],

  svgo: {
    autoImportPath: "./assets/icons/",
    defaultImport: "component",
    componentPrefix: "Icon",
  },
  supabase: {
    redirect: false,
  },

  pwa: {
    // Single installable PWA for the whole app on one domain. Install once,
    // then `getRedirectByRole` routes the user to /portal or /dashboard.
    registerType: "prompt",
    injectRegister: false,
    // Custom SW so authenticated SSR pages + /api/tenant/** payloads (including
    // signed URLs) are NEVER cached; only static assets + offline shell are.
    strategies: "injectManifest",
    srcDir: "service-worker",
    filename: "sw.ts",
    injectManifest: {
      globPatterns: ["offline.html", "icons/*.png", "favicon.ico"],
    },
    manifest: {
      name: "Zeno House",
      short_name: "Zeno",
      description: "Cổng thông tin người thuê Zeno House",
      lang: "vi",
      display: "standalone",
      orientation: "portrait",
      start_url: "/",
      scope: "/",
      theme_color: "#1e3a5f",
      background_color: "#f8fafc",
      icons: [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        {
          src: "/icons/maskable-512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable",
        },
      ],
    },
    client: {
      // Custom registration keeps another tab's update from discarding unsaved forms.
      registerPlugin: false,
      // We present our own dismissible install prompt (PortalInstallPrompt).
      installPrompt: false,
    },
    devOptions: {
      enabled: false,
    },
  },
});
