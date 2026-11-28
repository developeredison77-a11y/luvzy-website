import type { RazorpayCheckoutPayload, RazorpayPaymentResult } from './customerApi';

export type RazorpayFailureEvent = {
  error: { code?: string; description?: string; source?: string; step?: string; reason?: string; metadata?: { order_id?: string; payment_id?: string } };
};

export type RazorpayOptions = RazorpayCheckoutPayload & {
  handler: (response: RazorpayPaymentResult) => void;
  modal?: { ondismiss?: () => void };
  theme?: { color?: string };
};

export interface RazorpayInstance {
  open: () => void;
  close: () => void;
  on: (event: 'payment.failed', handler: (response: RazorpayFailureEvent) => void) => void;
}

export type RazorpayConstructor = new (options: RazorpayOptions) => RazorpayInstance;

declare global {
  interface Window { Razorpay?: RazorpayConstructor }
}

const CHECKOUT_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';
let loading: Promise<RazorpayConstructor> | null = null;

/** Loads Razorpay's official Checkout script on demand (once) and resolves with its constructor. */
export function loadRazorpay(): Promise<RazorpayConstructor> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  loading ??= new Promise<RazorpayConstructor>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = CHECKOUT_SCRIPT;
    script.async = true;
    script.onload = () => {
      loading = null;
      if (window.Razorpay) resolve(window.Razorpay);
      else reject(new Error("Checkout could not be started."));
    };
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("Checkout could not be loaded. Check your connection and try again."));
    };
    document.head.appendChild(script);
  });
  return loading;
}
