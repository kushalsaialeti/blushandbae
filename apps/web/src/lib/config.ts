/**
 * Store facts (rule 8: never invent business facts). Every value the owner has not supplied is
 * `null` and marked TODO(owner); the UI hides anything that is null rather than showing a guess.
 * Policy texts live here too (section 3, /policies/[slug]): each is a list of paragraphs, or
 * null until the owner supplies it. A null policy has no page and no links (see lib/policies.ts).
 */

export const POLICY_SLUGS = ['shipping', 'returns', 'cod', 'privacy', 'terms'] as const;
export type PolicySlug = (typeof POLICY_SLUGS)[number];

export interface StoreConfig {
  name: string;
  displayName: string;
  tagline: string;
  instagram: { handle: string; url: string };
  /** WhatsApp number in international format, digits only, e.g. "919876543210". */
  whatsappNumber: string | null;
  whatsappHours: string | null;
  /** Weekly drop line in the announcement bar and hero, e.g. "every friday, 7 pm". */
  dropSchedule: string | null;
  /** Dispatch promise shown in the hero trust row, e.g. "ships in 24 hrs". */
  dispatchPromise: string | null;
  /** Image paths for the Instagram grid (empty = placeholders linking to the profile). */
  instagramTiles: string[];
  /** Paragraphs for /about, below the brand intro. */
  story: string[] | null;
  /** Full policy texts (paragraphs). Shipping and COD also show the live checkout settings. */
  policies: Record<PolicySlug, string[] | null>;
  /** Short policy lines on product pages. */
  policyLines: {
    personalisedReturns: string | null;
    damagedReplacement: string | null;
  };
  supportEmail: string | null;
  supportPhone: string | null;
  store: {
    address: string | null;
    hours: string | null;
    mapsUrl: string | null;
  };
  legal: {
    businessName: string | null;
    gstin: string | null;
    grievanceOfficer: string | null;
  };
}

export const storeConfig: StoreConfig = {
  name: 'BLUSH & BAE',
  displayName: 'blush & bae',
  tagline: 'Everything she loves, all in one place.',
  instagram: { handle: '@blushandbae.in', url: 'https://www.instagram.com/blushandbae.in' },
  whatsappNumber: null, // TODO(owner): WhatsApp business number
  whatsappHours: null, // TODO(owner): e.g. "10 am – 10 pm"
  dropSchedule: 'every friday, 7 pm', // TODO(owner): confirm (taken from the canvas copy)
  dispatchPromise: null, // TODO(owner): e.g. "ships in 24 hrs" (canvas copy, not confirmed)
  instagramTiles: [], // TODO(owner): add real post images
  story: null, // TODO(owner): the brand story for /about (who started it, where, why)
  policies: {
    shipping: null, // TODO(owner): courier partners, dispatch time, delivery areas, delays
    returns: null, // TODO(owner): return / exchange window, conditions, refund method and timing
    cod: null, // TODO(owner): anything beyond the checkout rules (refusals, RTO charges)
    privacy: null, // TODO(owner): privacy policy (legal review; DPDP Act 2023)
    terms: null, // TODO(owner): terms of use (legal review; business name, address, grievance officer)
  },
  policyLines: {
    // TODO(owner): confirm. Canvas copy: "Personalised items can't be returned, only replaced if damaged."
    personalisedReturns: null,
    // TODO(owner): confirm. Canvas copy: "replacement if it arrives damaged"
    damagedReplacement: null,
  },
  supportEmail: null, // TODO(owner)
  supportPhone: null, // TODO(owner)
  store: {
    address: null, // TODO(owner): store address
    hours: null, // TODO(owner): e.g. "11 am – 9 pm, all days"
    mapsUrl: null, // TODO(owner): Google Maps link
  },
  legal: {
    businessName: null, // TODO(owner): registered business name
    gstin: null, // TODO(owner): GSTIN
    grievanceOfficer: null, // TODO(owner): name + email (required by Indian e-commerce rules)
  },
};

export function whatsappUrl(config: StoreConfig = storeConfig): string | null {
  return config.whatsappNumber ? `https://wa.me/${config.whatsappNumber}` : null;
}
