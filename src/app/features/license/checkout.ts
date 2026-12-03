import { AnalyticsService } from '../../core/analytics.service';

export type CheckoutTier = 'trial' | 'annual';

export const CHECKOUT_URLS: Record<CheckoutTier, string> = {
  trial: 'https://stevenscape253.gumroad.com/l/sevendays',
  annual: 'https://stevenscape253.gumroad.com/l/oneyear'
};

/** The one place begin_checkout is sent from in the app (licence badge and offer dialog).
 *  GA4 ecommerce event, imported into Google Ads as a "Begin checkout" conversion. Values
 *  are unchanged from before this helper existed. */
export function trackBeginCheckout(analytics: AnalyticsService, tier: CheckoutTier, extra: Record<string, string> = {}): void {
  analytics.trackEvent('license_purchase_clicked', { tier });
  analytics.trackEvent('begin_checkout', { currency: 'GBP', value: tier === 'trial' ? 7 : 39, plan: tier, ...extra });
}
