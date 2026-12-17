/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_WS_URL?: string;
  readonly VITE_KDS_URL?: string;
  readonly VITE_POS_URL?: string;
  readonly VITE_GUEST_APP_URL?: string;
  readonly VITE_CUSTOMER_URL?: string;
  readonly VITE_RAZORPAY_KEY_ID?: string;
  readonly VITE_SUPER_ADMIN_URL?: string;
  readonly VITE_POSTHOG_KEY?: string;
  readonly VITE_POSTHOG_HOST?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
