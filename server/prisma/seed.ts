import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding reference data for EcoTrace AI...');

  // 1. Seed 7 Standard Plastic Resin Categories
  const plastics = [
    {
      resinCode: 1,
      code: 'PET',
      name: 'Polyethylene Terephthalate',
      description: 'Clear, strong, and lightweight plastic widely used for beverage bottles and food jars.',
      examples: 'Water bottles, soda bottles, peanut butter jars, clamshell packaging',
      recyclabilityRating: 'HIGH',
      preparationTips: 'Empty liquids, rinse lightly, remove loose caps if required locally, and crush to save space.',
    },
    {
      resinCode: 2,
      code: 'HDPE',
      name: 'High-Density Polyethylene',
      description: 'Stiff, durable plastic resistant to moisture and chemicals.',
      examples: 'Milk jugs, detergent bottles, shampoo bottles, bleach containers',
      recyclabilityRating: 'HIGH',
      preparationTips: 'Rinse out soap or dairy residue and keep caps secure or sorted.',
    },
    {
      resinCode: 3,
      code: 'PVC',
      name: 'Polyvinyl Chloride',
      description: 'Rigid or flexible plastic used in construction and cabling; requires specialized recycling.',
      examples: 'PVC pipes, cable insulation, vinyl flooring, blister packs',
      recyclabilityRating: 'LOW',
      preparationTips: 'Keep separate from PET/HDPE streams as PVC contaminates standard bottle recycling.',
    },
    {
      resinCode: 4,
      code: 'LDPE',
      name: 'Low-Density Polyethylene',
      description: 'Flexible, thin plastic used in films, bags, and squeezable bottles.',
      examples: 'Grocery bags, shrink wrap, bread bags, squeezable bottles',
      recyclabilityRating: 'MEDIUM',
      preparationTips: 'Ensure films are dry and free of food grease; bundle bags together.',
    },
    {
      resinCode: 5,
      code: 'PP',
      name: 'Polypropylene',
      description: 'Heat-resistant, sturdy plastic common in food tubs and bottle caps.',
      examples: 'Yogurt tubs, takeout containers, bottle caps, medicine bottles',
      recyclabilityRating: 'HIGH',
      preparationTips: 'Wash food oils thoroughly before placing in dry plastic collection.',
    },
    {
      resinCode: 6,
      code: 'PS',
      name: 'Polystyrene',
      description: 'Lightweight rigid or foamed plastic used for insulation and disposable foodware.',
      examples: 'Foam cups, packing peanuts, disposable cutlery, CD cases',
      recyclabilityRating: 'LOW',
      preparationTips: 'Keep foam clean and dry; avoid mixing with rigid bottles.',
    },
    {
      resinCode: 7,
      code: 'OTHER',
      name: 'Other / Mixed Plastics',
      description: 'Multi-layer plastics, polycarbonate, bioplastics, or unidentified resin blends.',
      examples: 'Multi-layer snack pouches, polycarbonate jugs, composite plastics',
      recyclabilityRating: 'LOW',
      preparationTips: 'Submit for manual review so specialized centers can evaluate recovery options.',
    },
  ];

  for (const p of plastics) {
    await prisma.plasticType.upsert({
      where: { code: p.code },
      update: p,
      create: p,
    });
  }

  // 2. Seed Default Reward Rules
  const rewardRates: Record<string, number> = {
    PET: 20,
    HDPE: 25,
    PVC: 10,
    LDPE: 15,
    PP: 20,
    PS: 10,
    OTHER: 10,
  };

  for (const [code, pointsPerKg] of Object.entries(rewardRates)) {
    const pt = await prisma.plasticType.findUnique({ where: { code } });
    if (pt) {
      await prisma.rewardRule.upsert({
        where: { plasticTypeId: pt.id },
        update: { pointsPerKg, cleanSegregationBonusPct: 10 },
        create: {
          plasticTypeId: pt.id,
          pointsPerKg,
          cleanSegregationBonusPct: 10,
          isActive: true,
        },
      });
    }
  }

  // 3. Seed Environmental Conversion Factors (EPA WARM / PlasticsEurope reference estimates)
  const factorData: Array<{
    code: string;
    co2e: number;
    energy: number;
    virgin: number;
    landfill: number;
    source: string;
  }> = [
    { code: 'PET', co2e: 1.54, energy: 14.2, virgin: 0.92, landfill: 1.0, source: 'US EPA WARM v16 (Estimate)' },
    { code: 'HDPE', co2e: 1.38, energy: 13.5, virgin: 0.95, landfill: 1.0, source: 'US EPA WARM v16 (Estimate)' },
    { code: 'PVC', co2e: 1.10, energy: 9.8, virgin: 0.85, landfill: 1.0, source: 'PlasticsEurope LCA Reference (Estimate)' },
    { code: 'LDPE', co2e: 1.25, energy: 11.4, virgin: 0.88, landfill: 1.0, source: 'US EPA WARM v16 (Estimate)' },
    { code: 'PP', co2e: 1.32, energy: 12.1, virgin: 0.90, landfill: 1.0, source: 'PlasticsEurope LCA Reference (Estimate)' },
    { code: 'PS', co2e: 1.05, energy: 8.9, virgin: 0.80, landfill: 1.0, source: 'LCA Recycling Benchmark (Estimate)' },
    { code: 'OTHER', co2e: 0.95, energy: 7.5, virgin: 0.75, landfill: 1.0, source: 'Conservative Mixed Polymer Estimate' },
  ];

  for (const f of factorData) {
    const pt = await prisma.plasticType.findUnique({ where: { code: f.code } });
    if (!pt) continue;
    const metrics = [
      { metricType: 'CO2E_AVOIDED_KG', factorValue: f.co2e, unit: 'kg CO2e / kg' },
      { metricType: 'ENERGY_SAVED_KWH', factorValue: f.energy, unit: 'kWh / kg' },
      { metricType: 'VIRGIN_PLASTIC_DISPLACED_KG', factorValue: f.virgin, unit: 'kg / kg' },
      { metricType: 'LANDFILL_DIVERTED_KG', factorValue: f.landfill, unit: 'kg / kg' },
    ];
    for (const m of metrics) {
      await prisma.environmentalFactor.upsert({
        where: {
          plasticTypeId_recyclingMethod_metricType: {
            plasticTypeId: pt.id,
            recyclingMethod: 'MECHANICAL',
            metricType: m.metricType,
          },
        },
        update: {
          factorValue: m.factorValue,
          unit: m.unit,
          sourceReference: f.source,
        },
        create: {
          plasticTypeId: pt.id,
          recyclingMethod: 'MECHANICAL',
          metricType: m.metricType,
          factorValue: m.factorValue,
          unit: m.unit,
          sourceReference: f.source,
        },
      });
    }
  }

  // 4. Default System Settings
  await prisma.systemSetting.upsert({
    where: { key: 'MASS_BALANCE_TOLERANCE_PERCENT' },
    update: {},
    create: {
      key: 'MASS_BALANCE_TOLERANCE_PERCENT',
      value: { percent: 5 },
      description: 'Allowed percentage difference between collected weight and received weight before flagging discrepancy.',
    },
  });

  await prisma.systemSetting.upsert({
    where: { key: 'MAX_CLAIM_WEIGHT_KG' },
    update: {},
    create: {
      key: 'MAX_CLAIM_WEIGHT_KG',
      value: { maxKg: 500 },
      description: 'Maximum single-batch weight claim before fraud review is triggered.',
    },
  });

  // 5. Initial Administrator Account (reads credentials from environment variables)
  const adminEmail = process.env.ADMIN_EMAIL || process.env.DEV_ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD || process.env.DEV_ADMIN_PASSWORD;
  const adminName = process.env.ADMIN_NAME || 'EcoTrace System Administrator';

  if (adminEmail && adminPassword) {
    const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
    if (!existingAdmin) {
      const passwordHash = await bcrypt.hash(adminPassword, 12);
      await prisma.user.create({
        data: {
          email: adminEmail,
          passwordHash,
          fullName: adminName,
          role: 'ADMIN',
          status: 'ACTIVE',
          emailVerified: true,
          referralCode: 'ECOADMIN',
          profile: { create: { preferredLang: 'en' } },
          rewardWallet: { create: {} },
        },
      });
      console.log(`Administrator account seeded: ${adminEmail}`);
    }
  } else {
    console.log('Skipping admin seed: ADMIN_EMAIL or ADMIN_PASSWORD not configured.');
  }

  // 6. Development-Only Test Accounts (never seeded in production)
  if (process.env.NODE_ENV !== 'production') {
    const devContributorEmail = process.env.DEV_CONTRIBUTOR_EMAIL;
    const devContributorPassword = process.env.DEV_CONTRIBUTOR_PASSWORD;
    if (devContributorEmail && devContributorPassword) {
      const exists = await prisma.user.findUnique({ where: { email: devContributorEmail } });
      if (!exists) {
        const hash = await bcrypt.hash(devContributorPassword, 12);
        await prisma.user.create({
          data: {
            email: devContributorEmail,
            passwordHash: hash,
            fullName: 'Dev Contributor',
            role: 'CONTRIBUTOR',
            status: 'ACTIVE',
            emailVerified: true,
            referralCode: 'DEVCONT1',
            profile: { create: { city: 'Hyderabad', state: 'Telangana', preferredLang: 'en' } },
            rewardWallet: { create: {} },
          },
        });
        console.log(`Dev contributor seeded: ${devContributorEmail}`);
      }
    }

    const devCollectorEmail = process.env.DEV_COLLECTOR_EMAIL;
    const devCollectorPassword = process.env.DEV_COLLECTOR_PASSWORD;
    if (devCollectorEmail && devCollectorPassword) {
      const exists = await prisma.user.findUnique({ where: { email: devCollectorEmail } });
      if (!exists) {
        const hash = await bcrypt.hash(devCollectorPassword, 12);
        await prisma.user.create({
          data: {
            email: devCollectorEmail,
            passwordHash: hash,
            fullName: 'Dev Collector',
            role: 'COLLECTOR',
            status: 'ACTIVE',
            emailVerified: true,
            referralCode: 'DEVCOL1',
            profile: { create: { city: 'Hyderabad', state: 'Telangana', preferredLang: 'en' } },
            rewardWallet: { create: {} },
            collector: {
              create: {
                vehicleType: 'Electric Van',
                vehicleNumber: 'TS09EC1001',
                maxCapacityKg: 300,
                serviceArea: 'Hyderabad',
                isApproved: true,
                approvedAt: new Date(),
              },
            },
          },
        });
        console.log(`Dev collector seeded: ${devCollectorEmail}`);
      }
    }

    const devRecyclerEmail = process.env.DEV_RECYCLER_EMAIL;
    const devRecyclerPassword = process.env.DEV_RECYCLER_PASSWORD;
    if (devRecyclerEmail && devRecyclerPassword) {
      const exists = await prisma.user.findUnique({ where: { email: devRecyclerEmail } });
      if (!exists) {
        const hash = await bcrypt.hash(devRecyclerPassword, 12);
        await prisma.user.create({
          data: {
            email: devRecyclerEmail,
            passwordHash: hash,
            fullName: 'Dev Recycling Center',
            role: 'RECYCLING_CENTER',
            status: 'ACTIVE',
            emailVerified: true,
            referralCode: 'DEVREC1',
            profile: { create: { city: 'Hyderabad', state: 'Telangana', preferredLang: 'en' } },
            rewardWallet: { create: {} },
            recyclingCenter: {
              create: {
                centerName: 'GreenCycle Hub Hyderabad',
                registrationNumber: 'RC-HYD-2026-001',
                address: 'Industrial Estate Phase 2',
                city: 'Hyderabad',
                state: 'Telangana',
                latitude: 17.44,
                longitude: 78.3489,
                supportedPlastics: ['PET', 'HDPE', 'PP', 'LDPE'],
                storageCapacityKg: 10000,
                dailyCapacityKg: 2000,
                isApproved: true,
                approvedAt: new Date(),
              },
            },
          },
        });
        console.log(`Dev recycling center seeded: ${devRecyclerEmail}`);
      }
    }
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
