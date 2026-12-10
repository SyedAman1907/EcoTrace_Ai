import { importInitialRealFacilities } from '../src/modules/facilities/discovery.service';
import { prisma } from '../src/config/prisma';

async function main() {
  console.log('Importing and geocoding initial 12 Nandyal & Kurnool facilities via Nominatim...');
  const res = await importInitialRealFacilities();
  const list = await prisma.facility.findMany({
    select: {
      name: true,
      city: true,
      category: true,
      recoveryClassification: true,
      latitude: true,
      longitude: true,
      verificationStatus: true,
    },
    orderBy: { name: 'asc' },
  });

  console.log('Import summary:', res);
  console.log('Total facilities in DB:', list.length);
  console.log('Geocoded facilities:', list.filter((f) => f.latitude !== null).length);
  for (const f of list) {
    console.log(
      ` - ${f.name} (${f.city}) | ${f.recoveryClassification} | coords: ${f.latitude ?? 'null'}, ${f.longitude ?? 'null'} | ${f.verificationStatus}`
    );
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
