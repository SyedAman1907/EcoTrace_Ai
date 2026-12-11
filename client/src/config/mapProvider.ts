import L from 'leaflet';

export interface TileProviderConfig {
  provider: 'geoapify' | 'maptiler' | 'carto';
  url: string;
  attribution: string;
  subdomains?: string;
  maxZoom: number;
}

export function getMapTileConfig(): TileProviderConfig {
  const configuredProvider = (import.meta.env.VITE_MAP_PROVIDER || '').toLowerCase();
  const geoapifyKey = import.meta.env.VITE_GEOAPIFY_API_KEY || '';
  const maptilerKey = import.meta.env.VITE_MAPTILER_API_KEY || '';

  if ((configuredProvider === 'geoapify' || (!configuredProvider && geoapifyKey)) && geoapifyKey) {
    return {
      provider: 'geoapify',
      url: `https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=${encodeURIComponent(geoapifyKey)}`,
      attribution:
        'Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a> | &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 20,
    };
  }

  if ((configuredProvider === 'maptiler' || (!configuredProvider && maptilerKey)) && maptilerKey) {
    return {
      provider: 'maptiler',
      url: `https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${encodeURIComponent(maptilerKey)}`,
      attribution:
        '&copy; <a href="https://www.maptiler.com/copyright/" target="_blank" rel="noreferrer">MapTiler</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 20,
    };
  }

  // Compliant CDN basemap fallback (never hits volunteer tile.openstreetmap.org directly)
  return {
    provider: 'carto',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 20,
  };
}

export function attachConfiguredTileLayer(
  map: L.Map,
  onTileError?: (message: string) => void
): L.TileLayer {
  const cfg = getMapTileConfig();
  let errorCount = 0;

  const layer = L.tileLayer(cfg.url, {
    attribution: cfg.attribution,
    maxZoom: cfg.maxZoom,
    ...(cfg.subdomains ? { subdomains: cfg.subdomains } : {}),
  });

  layer.on('tileerror', () => {
    errorCount += 1;
    if (errorCount === 3 && onTileError) {
      onTileError(
        'Map tiles are temporarily unavailable. Location coordinates, markers, and facility lists remain active.'
      );
    }
  });

  layer.addTo(map);
  return layer;
}
