import { BadRequestError } from './errors';
import { env } from '../config/env';

export type WeightUnit = 'mg' | 'g' | 'kg';

export const VALID_WEIGHT_UNITS: readonly WeightUnit[] = ['mg', 'g', 'kg'];

/**
 * Converts mg, g, or kg to normalized kilograms using integer microgram/milligram
 * arithmetic to prevent IEEE-754 floating-point drift.
 * 1 g = 1,000 mg | 1 kg = 1,000 g = 1,000,000 mg
 */
export function normalizeWeightToKg(value: number, unit: WeightUnit): number {
  if (!VALID_WEIGHT_UNITS.includes(unit)) {
    throw new BadRequestError(`Unsupported weight unit "${unit}". Use mg, g, or kg.`);
  }
  if (!Number.isFinite(value) || value <= 0) {
    throw new BadRequestError('Weight must be a positive number.');
  }

  let kg = 0;
  if (unit === 'mg') {
    kg = Math.round(value) / 1_000_000;
  } else if (unit === 'g') {
    kg = Math.round(value * 1_000) / 1_000_000;
  } else {
    kg = Math.round(value * 1_000_000) / 1_000_000;
  }

  if (kg <= 0) {
    throw new BadRequestError('Normalized weight must be greater than 0 kg.');
  }
  if (kg > env.MAX_CLAIM_WEIGHT_KG * 10) {
    throw new BadRequestError(
      `Weight exceeds maximum allowed single-batch limit (${env.MAX_CLAIM_WEIGHT_KG * 10} kg).`
    );
  }

  return Number(kg.toFixed(6));
}

export function formatWeightDisplay(kgValue: number | string): string {
  const kg = Number(kgValue);
  if (Number.isNaN(kg)) return '0 kg';
  if (kg < 0.001) return `${Math.round(kg * 1_000_000)} mg`;
  if (kg < 1) return `${Number((kg * 1_000).toFixed(2))} g`;
  return `${Number(kg.toFixed(3))} kg`;
}
