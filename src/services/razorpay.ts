import type { RazorpayCheckoutPayload, RazorpayPaymentResult } from './customerApi';

export type RazorpayFailureEvent = {
  error: { code?: string; description?: string; source?: string; step?: string; reason?: string; metadata?: { order_id?: string; payment_id?: string } };
};

export type RazorpayOptions = RazorpayCheckoutPayload & {
  handler: (response: RazorpayPaymentResult) => void;
  image?: string;
  modal?: { ondismiss?: () => void; confirm_close?: boolean; escape?: boolean; backdropclose?: boolean; animation?: boolean };
  theme?: { color?: string; backdrop_color?: string };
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

/** LUVZY brand look for Razorpay Standard Checkout: brand purple, a dark see-through backdrop so the popup sits over the page. */
export const CHECKOUT_THEME = { color: '#7C3AED', backdrop_color: 'rgba(9, 9, 22, 0.78)' } as const;

const CHECKOUT_LOGO = '/images/favicon.png';
let logo: Promise<string | undefined> | null = null;

/**
 * The LUVZY logo for the Checkout header. Razorpay renders it inside its own HTTPS frame, so a local http URL would be
 * blocked: an https page passes its absolute URL, anything else a data URL. Resolves undefined when unavailable.
 */
export function checkoutLogo(): Promise<string | undefined> {
  if (window.location.protocol === 'https:') return Promise.resolve(new URL(CHECKOUT_LOGO, window.location.origin).href);
  logo ??= fetch(CHECKOUT_LOGO)
    .then((response) => (response.ok ? response.blob() : Promise.reject(new Error('logo'))))
    .then((blob) => new Promise<string | undefined>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(blob);
    }))
    .catch(() => { logo = null; return undefined; });
  return logo;
}
