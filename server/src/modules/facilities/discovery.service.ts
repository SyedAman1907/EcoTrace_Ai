import { FacilityCategory, RecoveryClassification } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { haversineDistanceKm } from '../collectors/collectors.service';

export interface GeocodeResult {
  latitude: number;
  longitude: number;
  displayName: string;
}

const geocodeCache = new Map<string, GeocodeResult | null>();
let lastNominatimCall = 0;

export async function geocodeAddressNominatim(query: string): Promise<GeocodeResult | null> {
  const key = query.trim().toLowerCase();
  if (geocodeCache.has(key)) {
    return geocodeCache.get(key) || null;
  }

  // Respect Nominatim 1 request/sec usage policy
  const now = Date.now();
  const elapsed = now - lastNominatimCall;
  if (elapsed < 1100) {
    await new Promise((r) => setTimeout(r, 1100 - elapsed));
  }
  lastNominatimCall = Date.now();

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
      query
    )}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'EcoTraceAI/1.0 (contact@ecotrace.ai)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      geocodeCache.set(key, null);
      return null;
    }

    const data = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
    if (!Array.isArray(data) || data.length === 0) {
      geocodeCache.set(key, null);
      return null;
    }

    const parsed: GeocodeResult = {
      latitude: Number(Number(data[0].lat).toFixed(7)),
      longitude: Number(Number(data[0].lon).toFixed(7)),
      displayName: data[0].display_name,
    };
    geocodeCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export interface ReverseGeocodeResult {
  streetAddress: string;
  landmark: string;
  locality: string;
  city: string;
  district: string;
  state: string;
  postalCode: string;
  country: string;
  displayName: string;
}

const reverseGeoCache = new Map<string, ReverseGeocodeResult | null>();

export async function reverseGeocodeNominatim(
  lat: number,
  lng: number
): Promise<ReverseGeocodeResult | null> {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  if (reverseGeoCache.has(key)) {
    return reverseGeoCache.get(key) || null;
  }

  const now = Date.now();
  const elapsed = now - lastNominatimCall;
  if (elapsed < 1100) {
    await new Promise((r) => setTimeout(r, 1100 - elapsed));
  }
  lastNominatimCall = Date.now();

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'EcoTraceAI/1.0 (contact@ecotrace.ai)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      reverseGeoCache.set(key, null);
      return null;
    }
    const data = (await res.json()) as {
      display_name?: string;
      address?: Record<string, string>;
    };
    const addr = data.address || {};
    const parsed: ReverseGeocodeResult = {
      streetAddress: [addr.house_number, addr.road, addr.neighbourhood].filter(Boolean).join(', '),
      landmark: addr.amenity || addr.building || '',
      locality: addr.suburb || addr.village || addr.town || '',
      city: addr.city || addr.town || addr.village || addr.municipality || '',
      district: addr.state_district || addr.county || '',
      state: addr.state || '',
      postalCode: addr.postcode || '',
      country: addr.country || 'India',
      displayName: data.display_name || '',
    };
    reverseGeoCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export const INITIAL_REAL_FACILITIES: Array<{
  name: string;
  category: FacilityCategory;
  recoveryClassification: RecoveryClassification;
  address: string;
  city: string;
  district: string;
  state: string;
  postalCode?: string;
  sourceName: string;
  sourceUrl?: string;
  supportedPlastics?: string[];
  notes?: string;
}> = [
  {
    name: 'GS Plastic Recycling',
    category: 'PLASTIC_RECYCLING_FACTORY',
    recoveryClassification: 'MATERIAL_RECYCLING',
    address: 'Aditya Nagar, Kalluru',
    city: 'Kurnool',
    district: 'Kurnool',
    state: 'Andhra Pradesh',
    postalCode: '518003',
    sourceName: 'APPCB_DIRECTORY',
  },
  {
    name: 'Amrutha Plastics',
    category: 'PLASTIC_RECYCLING_FACTORY',
    recoveryClassification: 'MATERIAL_RECYCLING',
    address: 'Nannur, Orvakal Mandal',
    city: 'Orvakal',
    district: 'Kurnool',
    state: 'Andhra Pradesh',
    postalCode: '518002',
    sourceName: 'APPCB_DIRECTORY',
  },
  {
    name: 'SM Traders',
    category: 'SCRAP_DEALER',
    recoveryClassification: 'MATERIAL_RECYCLING',
    address: 'Road No. 3, Auto Nagar',
    city: 'Nandyal',
    district: 'Nandyal',
    state: 'Andhra Pradesh',
    postalCode: '518502',
    sourceName: 'MUNICIPAL_DIRECTORY',
  },
  {
    name: 'Model SWPC Kowlur',
    category: 'SOLID_WASTE_PROCESSING_CENTER',
    recoveryClassification: 'MATERIAL_RECYCLING',
    address: 'Kowlur',
    city: 'Kowlur',
    district: 'Nandyal',
    state: 'Andhra Pradesh',
    postalCode: '518112',
    sourceName: 'SWACHH_ANDHRA_DIRECTORY',
  },
  {
    name: 'SWPC Gospadu',
    category: 'SOLID_WASTE_PROCESSING_CENTER',
    recoveryClassification: 'MATERIAL_RECYCLING',
    address: 'Gospadu',
    city: 'Gospadu',
    district: 'Nandyal',
    state: 'Andhra Pradesh',
    postalCode: '518674',
    sourceName: 'SWACHH_ANDHRA_DIRECTORY',
  },
  {
    name: 'SWPC Yerraguntla',
    category: 'SOLID_WASTE_PROCESSING_CENTER',
    recoveryClassification: 'MATERIAL_RECYCLING',
    address: 'Yerraguntla, Sirvel Mandal',
    city: 'Sirvel',
    district: 'Nandyal',
    state: 'Andhra Pradesh',
    postalCode: '518510',
    sourceName: 'SWACHH_ANDHRA_DIRECTORY',
  },
  {
    name: 'Model SWPC Uyyalawada',
    category: 'SOLID_WASTE_PROCESSING_CENTER',
    recoveryClassification: 'MATERIAL_RECYCLING',
    address: 'Uyyalawada',
    city: 'Uyyalawada',
    district: 'Nandyal',
    state: 'Andhra Pradesh',
    postalCode: '518155',
    sourceName: 'SWACHH_ANDHRA_DIRECTORY',
  },
  {
    name: 'Balaji Recyclers and Polymers',
    category: 'PLASTIC_REGENERATION_PLANT',
    recoveryClassification: 'MATERIAL_RECYCLING',
    address: 'Jammalamadugu',
    city: 'Jammalamadugu',
    district: 'YSR Kadapa',
    state: 'Andhra Pradesh',
    postalCode: '516434',
    sourceName: 'CPCB_PWP_DIRECTORY',
  },
  {
    name: 'Aslam Industries Plastic and Iron Scrap',
    category: 'SCRAP_DEALER',
    recoveryClassification: 'MATERIAL_RECYCLING',
    address: 'Mydukur',
    city: 'Mydukur',
    district: 'YSR Kadapa',
    state: 'Andhra Pradesh',
    postalCode: '516502',
    sourceName: 'LOCAL_TRADE_DIRECTORY',
  },
  {
    name: 'JSW Cement',
    category: 'WASTE_COPROCESSING_FACILITY',
    recoveryClassification: 'CEMENT_COPROCESSING',
    address: 'Bilakalaguduru, Gadiwemula',
    city: 'Gadiwemula',
    district: 'Nandyal',
    state: 'Andhra Pradesh',
    postalCode: '518501',
    sourceName: 'CPCB_COPROCESSING_DIRECTORY',
    notes: 'Cement kiln co-processing (AFR); not classified as material plastic recycling.',
  },
  {
    name: 'MKB Enterprises',
    category: 'PET_FLAKES_PRODUCER',
    recoveryClassification: 'MATERIAL_RECYCLING',
    address: 'RTC Colony, Dd Padu',
    city: 'Kurnool',
    district: 'Kurnool',
    state: 'Andhra Pradesh',
    postalCode: '518002',
    sourceName: 'CPCB_PWP_DIRECTORY',
    supportedPlastics: ['PET'],
  },
  {
    name: 'Nandyal Municipality Office',
    category: 'MUNICIPAL_COLLECTION_CENTER',
    recoveryClassification: 'MUNICIPAL_COORDINATION',
    address: 'Atmakur Road, Srinivasa Nagar',
    city: 'Nandyal',
    district: 'Nandyal',
    state: 'Andhra Pradesh',
    postalCode: '518501',
    sourceName: 'MUNICIPAL_DIRECTORY',
    notes: 'Municipal coordination authority; not a recycling processing plant.',
  },
];

export async function importInitialRealFacilities() {
  let importedCount = 0;
  let skippedCount = 0;

  for (const item of INITIAL_REAL_FACILITIES) {
    // Deduplicate by name + city
    const existing = await prisma.facility.findFirst({
      where: {
        name: { equals: item.name, mode: 'insensitive' },
        city: { equals: item.city, mode: 'insensitive' },
        deletedAt: null,
      },
    });
    if (existing) {
      skippedCount += 1;
      continue;
    }

    // Geocode via Nominatim with cascading fallback queries (address -> city+state -> postalCode)
    const queries = [
      `${item.address}, ${item.city}, ${item.state}, India`,
      `${item.city}, ${item.district}, ${item.state}, India`,
      item.postalCode ? `${item.postalCode}, ${item.state}, India` : '',
    ].filter(Boolean);

    let geo: GeocodeResult | null = null;
    for (const q of queries) {
      geo = await geocodeAddressNominatim(q);
      if (geo) break;
    }

    const externalId = `${item.sourceName}:${item.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;

    await prisma.facility.create({
      data: {
        name: item.name,
        category: item.category,
        recoveryClassification: item.recoveryClassification,
        address: item.address,
        city: item.city,
        district: item.district,
        state: item.state,
        postalCode: item.postalCode,
        latitude: geo ? geo.latitude : null,
        longitude: geo ? geo.longitude : null,
        verificationStatus: 'PENDING_VERIFICATION',
        isActivePartner: false,
        sources: {
          create: {
            sourceName: item.sourceName,
            externalId,
            sourceUrl: item.sourceUrl,
            rawPayload: item.notes ? { notes: item.notes } : undefined,
          },
        },
        ...(item.supportedPlastics?.length
          ? {
              materials: {
                create: item.supportedPlastics.map((code) => ({
                  plasticCode: code,
                })),
              },
            }
          : {}),
      },
    });

    importedCount += 1;
  }

  return { importedCount, skippedCount, totalCatalog: INITIAL_REAL_FACILITIES.length };
}

export async function discoverOverpassFacilities(lat: number, lng: number, radiusKm = 25) {
  const radiusMeters = Math.min(50000, Math.max(1000, Math.round(radiusKm * 1000)));
  const query = `[out:json][timeout:12];(node["amenity"="recycling"](around:${radiusMeters},${lat},${lng});node["amenity"="waste_transfer_station"](around:${radiusMeters},${lat},${lng});way["amenity"="recycling"](around:${radiusMeters},${lat},${lng}););out center 25;`;

  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'EcoTraceAI/1.0',
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) return { discovered: 0 };
    const data = (await res.json()) as {
      elements?: Array<{
        id: number;
        type: string;
        lat?: number;
        lon?: number;
        center?: { lat: number; lon: number };
        tags?: Record<string, string>;
      }>;
    };

    let discovered = 0;
    for (const el of data.elements || []) {
      const elLat = el.lat ?? el.center?.lat;
      const elLng = el.lon ?? el.center?.lon;
      if (elLat === undefined || elLng === undefined) continue;

      const externalId = `OSM:${el.type}:${el.id}`;
      const existingSource = await prisma.facilitySource.findUnique({
        where: { sourceName_externalId: { sourceName: 'OSM_OVERPASS', externalId } },
      });
      if (existingSource) continue;

      const tags = el.tags || {};
      const name = tags.name || tags.operator || `OSM Recycling Point #${el.id}`;
      const city = tags['addr:city'] || tags['addr:town'] || tags['addr:village'] || 'Discovered Area';

      // Proximity + name deduplication
      const candidates = await prisma.facility.findMany({
        where: { deletedAt: null, latitude: { not: null }, longitude: { not: null } },
        select: { id: true, name: true, latitude: true, longitude: true },
        take: 100,
      });
      const dup = candidates.find(
        (c) =>
          c.latitude &&
          c.longitude &&
          haversineDistanceKm(elLat, elLng, Number(c.latitude), Number(c.longitude)) < 0.25 &&
          c.name.toLowerCase() === name.toLowerCase()
      );
      if (dup) continue;

      await prisma.facility.create({
        data: {
          name,
          category:
            tags.amenity === 'waste_transfer_station'
              ? 'SOLID_WASTE_PROCESSING_CENTER'
              : 'AUTHORIZED_DROPOFF_STATION',
          recoveryClassification: 'MATERIAL_RECYCLING',
          address: tags['addr:street'] || 'OpenStreetMap Location',
          city,
          district: tags['addr:district'] || null,
          state: tags['addr:state'] || 'Unknown',
          postalCode: tags['addr:postcode'] || null,
          latitude: elLat,
          longitude: elLng,
          verificationStatus: 'PENDING_VERIFICATION',
          isActivePartner: false,
          sources: {
            create: {
              sourceName: 'OSM_OVERPASS',
              externalId,
              sourceUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
              rawPayload: tags,
            },
          },
        },
      });
      discovered += 1;
    }

    return { discovered };
  } catch {
    return { discovered: 0 };
  }
}
