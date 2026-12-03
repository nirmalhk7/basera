export type PlanCityKey = 'bengaluru' | 'delhi' | 'mumbai' | 'hyderabad';
export type PlanCityName = 'Bengaluru' | 'Delhi' | 'Mumbai' | 'Hyderabad';

export const planCities: Record<PlanCityKey, {
  name: PlanCityName;
  aliases: readonly string[];
  contexts: readonly string[];
  viewport: [[number, number], [number, number]];
  collection: string;
}>;
export function resolvePlanArea(input: string): PlanCityKey | null;
export function getPlanDocumentScope(key: PlanCityKey): { aliases: readonly string[]; otherCities: readonly string[] };
