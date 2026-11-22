import { formatINR, type StorefrontSettings } from '@bb/shared';
import { storeConfig } from './config';

type AnnouncementSettings = Pick<
  StorefrontSettings,
  'freeShippingThreshold' | 'prepaidDiscount' | 'giftWrapFee' | 'onlinePaymentsEnabled'
>;

/**
 * Announcement bar messages (section 5.1). Amounts come from checkout settings, never
 * hard-coded text; messages whose setting is switched off are dropped.
 */
export function announcementMessages(settings: AnnouncementSettings): string[] {
  const messages: string[] = [];
  messages.push(
    settings.freeShippingThreshold > 0
      ? `♡ free shipping above ${formatINR(settings.freeShippingThreshold)}`
      : '♡ free shipping on every order',
  );
  if (storeConfig.dropSchedule) messages.push(`new drop ${storeConfig.dropSchedule}`);
  if (settings.onlinePaymentsEnabled && settings.prepaidDiscount > 0) {
    messages.push(`pay online & save ${formatINR(settings.prepaidDiscount)}`);
  }
  messages.push('custom name tumblers now live');
  if (settings.giftWrapFee > 0) {
    messages.push(`gift wrap + handwritten note ${formatINR(settings.giftWrapFee)}`);
  } else {
    messages.push('gift wrap + handwritten note, free');
  }
  return messages;
}

/** The short single line shown on mobile instead of the marquee. */
export function announcementShort(settings: AnnouncementSettings): string {
  const parts = [
    settings.freeShippingThreshold > 0
      ? `♡ free shipping above ${formatINR(settings.freeShippingThreshold)}`
      : '♡ free shipping',
  ];
  if (settings.onlinePaymentsEnabled && settings.prepaidDiscount > 0) {
    parts.push(`UPI saves ${formatINR(settings.prepaidDiscount)}`);
  }
  return parts.join(' · ');
}
