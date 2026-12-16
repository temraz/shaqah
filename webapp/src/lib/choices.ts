// Fixed choices for the listing flow. Values are English keys; labels go through t().

export const UNIT_TYPES = ['Apartment', 'Studio', 'Duplex', 'Penthouse', 'Roof apartment', 'Serviced apartment'];
export const FURNISHING = ['Furnished', 'Semi-furnished', 'Unfurnished'];
export const KITCHEN = ['Fitted kitchen', 'With appliances', 'No kitchen cabinets'];
export const AMENITIES = [
  'Air conditioning',
  'Elevator',
  'Parking',
  'Security',
  'Natural gas',
  'Internet',
  'Water heater',
  'Pool',
  'Gym',
  'Garden view',
  'Balcony',
  'Near metro',
];
export const MIN_CONTRACT = ['6 months', '1 year', '2 years', '3 years'];
export const PAY_EVERY = ['Monthly', 'Every 3 months', 'Every 6 months', 'Yearly'];
/** Payment plans a lease can use, and how many months each payment covers. */
export const PAY_PLANS = ['Monthly', 'Every 3 months', 'Every 6 months'];
export const planMonths = (plan: string) => ({ Monthly: 1, 'Every 3 months': 3, 'Every 6 months': 6 })[plan] ?? 1;
export const SUITS = ['Families', 'Professionals', 'Students', 'Expats'];
export const SLOTS = ['Morning', 'Afternoon', 'Evening'];
export const SLOT_HOURS: Record<string, string> = { Morning: '10 AM – 1 PM', Afternoon: '1 PM – 5 PM', Evening: '5 PM – 9 PM' };

