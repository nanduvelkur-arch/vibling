/**
 * Popular services for the one-tap chips on an empty My payments page. Prices are typical US prices and only fill in
 * the form: people change them to what they actually pay. Links go to each service's own page for managing or
 * cancelling the plan.
 */
export interface Service { name: string; category: string; amount: string; yearly?: boolean; url?: string; letter?: string }
export const POPULAR: Service[] = [
  { name: 'Netflix', category: 'Streaming', amount: '17.99', url: 'https://www.netflix.com/cancelplan' },
  { name: 'Spotify', category: 'Music', amount: '11.99', url: 'https://www.spotify.com/account/subscription/' },
  { name: 'YouTube Premium', category: 'Streaming', amount: '13.99', url: 'https://www.youtube.com/paid_memberships' },
  { name: 'Disney+', category: 'Streaming', amount: '9.99', url: 'https://www.disneyplus.com/account' },
  { name: 'Amazon Prime', category: 'Shopping', amount: '14.99', url: 'https://www.amazon.com/gp/primecentral' },
  { name: 'Adobe Creative Cloud', category: 'Design', amount: '59.99', url: 'https://account.adobe.com/plans' },
  { name: 'iCloud+', category: 'Software', amount: '2.99' },
  { name: 'Gym membership', category: 'Health', amount: '40.00' },
];
