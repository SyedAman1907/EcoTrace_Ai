import { Prisma } from '@prisma/client';

export async function calculateAndRecordImpact(
  tx: Prisma.TransactionClient,
  params: {
    wasteBatchId: string;
    plasticTypeId: string;
    recycledWeightKg: number;
    recyclingMethod?: string;
  }
) {
  if (params.recycledWeightKg <= 0) return null;

  const method = params.recyclingMethod || 'MECHANICAL';
  const factors = await tx.environmentalFactor.findMany({
    where: {
      plasticTypeId: params.plasticTypeId,
      recyclingMethod: method,
      isActive: true,
    },
  });

  if (factors.length === 0) {
    // Do not generate arbitrary impact values when validated conversion factors are unavailable
    return null;
  }

  const getFactor = (metric: string) => {
    const f = factors.find((x) => x.metricType === metric);
    return f ? Number(f.factorValue) : 0;
  };

  const co2e = Number((params.recycledWeightKg * getFactor('CO2E_AVOIDED_KG')).toFixed(4));
  const energy = Number((params.recycledWeightKg * getFactor('ENERGY_SAVED_KWH')).toFixed(4));
  const virgin = Number(
    (params.recycledWeightKg * getFactor('VIRGIN_PLASTIC_DISPLACED_KG')).toFixed(4)
  );
  const landfill = Number((params.recycledWeightKg * getFactor('LANDFILL_DIVERTED_KG')).toFixed(4));

  return tx.environmentalImpact.create({
    data: {
      wasteBatchId: params.wasteBatchId,
      recycledWeightKg: new Prisma.Decimal(params.recycledWeightKg),
      co2eAvoidedKg: new Prisma.Decimal(co2e),
      energySavedKwh: new Prisma.Decimal(energy),
      virginPlasticDisplacedKg: new Prisma.Decimal(virgin),
      landfillDivertedKg: new Prisma.Decimal(landfill),
      factorSnapshot: factors.map((f) => ({
        metricType: f.metricType,
        factorValue: Number(f.factorValue),
        unit: f.unit,
        sourceReference: f.sourceReference,
      })),
    },
  });
}
