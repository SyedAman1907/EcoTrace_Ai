import { BadRequestError } from '../../utils/errors';

export interface MassBalanceInput {
  receivedWeightKg: number;
  recycledWeightKg: number;
  rejectedWeightKg: number;
  processingLossKg: number;
  collectedWeightKg?: number | null;
  tolerancePercent?: number;
}

export interface MassBalanceResult {
  valid: boolean;
  receivedMg: number;
  recycledMg: number;
  rejectedMg: number;
  lossMg: number;
  remainingInventoryKg: number;
  discrepancyFlagged: boolean;
  discrepancyPercent: number;
  discrepancyReason: string | null;
}

function toMilligrams(kg: number): number {
  return Math.round(kg * 1_000_000);
}

function toKg(mg: number): number {
  return Number((mg / 1_000_000).toFixed(3));
}

/**
 * Enforces:
 * Received Weight = Recycled Weight + Rejected Weight + Processing Loss + Remaining Inventory
 * Uses integer milligram math to avoid IEEE-754 floating-point drift.
 */
export function verifyMassBalance(input: MassBalanceInput): MassBalanceResult {
  const {
    receivedWeightKg,
    recycledWeightKg,
    rejectedWeightKg,
    processingLossKg,
    collectedWeightKg,
    tolerancePercent = 5,
  } = input;

  if (
    receivedWeightKg < 0 ||
    recycledWeightKg < 0 ||
    rejectedWeightKg < 0 ||
    processingLossKg < 0
  ) {
    throw new BadRequestError('Weight values cannot be negative');
  }

  if (receivedWeightKg === 0) {
    throw new BadRequestError('Received weight must be greater than 0 kg');
  }

  const receivedMg = toMilligrams(receivedWeightKg);
  const recycledMg = toMilligrams(recycledWeightKg);
  const rejectedMg = toMilligrams(rejectedWeightKg);
  const lossMg = toMilligrams(processingLossKg);

  const accountedMg = recycledMg + rejectedMg + lossMg;
  if (accountedMg > receivedMg) {
    throw new BadRequestError(
      `Mass balance violation: recycled (${recycledWeightKg} kg) + rejected (${rejectedWeightKg} kg) + loss (${processingLossKg} kg) exceeds received weight (${receivedWeightKg} kg)`
    );
  }

  const remainingMg = receivedMg - accountedMg;
  const remainingInventoryKg = toKg(remainingMg);

  let discrepancyFlagged = false;
  let discrepancyPercent = 0;
  let discrepancyReason: string | null = null;

  if (collectedWeightKg && collectedWeightKg > 0) {
    const diff = Math.abs(receivedWeightKg - collectedWeightKg);
    discrepancyPercent = Number(((diff / collectedWeightKg) * 100).toFixed(2));
    if (discrepancyPercent > tolerancePercent) {
      discrepancyFlagged = true;
      discrepancyReason = `Receipt weight (${receivedWeightKg} kg) differs from collected weight (${collectedWeightKg} kg) by ${discrepancyPercent}%, exceeding ${tolerancePercent}% tolerance.`;
    }
  }

  return {
    valid: true,
    receivedMg,
    recycledMg,
    rejectedMg,
    lossMg,
    remainingInventoryKg,
    discrepancyFlagged,
    discrepancyPercent,
    discrepancyReason,
  };
}
