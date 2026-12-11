import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import L from 'leaflet';
import {
  Compass,
  ExternalLink,
  Leaf,
  List,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Navigation,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { Button, Card, Input } from '../../components/ui/Primitives';
import { attachConfiguredTileLayer } from '../../config/mapProvider';

function getMarkerColor(f: any): string {
  if (f.verificationStatus === 'PENDING_VERIFICATION') return '#64748B'; // Grey: unverified
  switch (f.category) {
    case 'PLASTIC_RECYCLING_FACTORY':
    case 'MATERIAL_RECOVERY_FACILITY':
    case 'SOLID_WASTE_PROCESSING_CENTER':
      return '#22C55E'; // Green
    case 'PLASTIC_COLLECTION_CENTER':
      return '#3B82F6'; // Blue
    case 'PLASTIC_REGENERATION_PLANT':
    case 'GRANULE_MANUFACTURER':
    case 'PET_FLAKES_PRODUCER':
      return '#A855F7'; // Purple
    case 'SCRAP_DEALER':
      return '#F97316'; // Orange
    case 'MUNICIPAL_COLLECTION_CENTER':
      return '#EAB308'; // Yellow
    case 'AUTHORIZED_DROPOFF_STATION':
      return '#14B8A6'; // Teal
    default:
      return '#64748B';
  }
}

export function EcoMapPage() {
  const { user } = useAuth();
  const { socket } = useSocket();
  const [cityQuery, setCityQuery] = useState(user?.profile?.city || '');
  const [radiusKm, setRadiusKm] = useState('50');
  const [category, setCategory] = useState('');
  const [plastic, setPlastic] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [discoverOsm, setDiscoverOsm] = useState(false);
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [fullScreen, setFullScreen] = useState(false);
  const [tileError, setTileError] = useState('');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(() =>
    user?.profile?.latitude && user?.profile?.longitude
      ? { lat: Number(user.profile.latitude), lng: Number(user.profile.longitude) }
      : null
  );
  const [liveVehicles, setLiveVehicles] = useState<any[]>([]);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (user?.profile?.city) {
      setCityQuery(user.profile.city);
    }
    if (user?.profile?.latitude && user?.profile?.longitude) {
      setUserCoords({
        lat: Number(user.profile.latitude),
        lng: Number(user.profile.longitude),
      });
    }
  }, [user?.profile?.city, user?.profile?.latitude, user?.profile?.longitude]);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['ecomap-facilities', cityQuery, radiusKm, category, plastic, verifiedOnly, discoverOsm, userCoords],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (cityQuery) params.set('city', cityQuery);
      params.set('radiusKm', radiusKm);
      if (category) params.set('category', category);
      if (plastic) params.set('plastic', plastic);
      if (verifiedOnly) params.set('verifiedOnly', 'true');
      if (discoverOsm) params.set('discover', 'true');
      if (userCoords) {
        params.set('lat', String(userCoords.lat));
        params.set('lng', String(userCoords.lng));
      }
      const res = await api.get(`/facilities?${params.toString()}`);
      return res.data.data;
    },
  });

  // Load authorized live vehicles
  useEffect(() => {
    if (!user) return;
    api
      .get('/fleet/vehicles/live')
      .then((res) => setLiveVehicles(res.data.data || []))
      .catch(() => {});
  }, [user?.id]);

  // Listen to real-time GPS updates
  useEffect(() => {
    if (!socket) return;
    const handler = (payload: any) => {
      setLiveVehicles((prev) => {
        const idx = prev.findIndex((v) => v.id === payload.vehicleId);
        const updatedItem = {
          id: payload.vehicleId,
          registrationNumber: payload.registrationNumber,
          lastKnownLat: payload.latitude,
          lastKnownLng: payload.longitude,
          lastLocationAt: payload.lastLocationAt,
          gpsTrackingActive: true,
        };
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = { ...copy[idx], ...updatedItem };
          return copy;
        }
        return [...prev, updatedItem];
      });
    };
    socket.on('vehicle:location', handler);
    return () => {
      socket.off('vehicle:location', handler);
    };
  }, [socket]);

  const facilities = data?.facilities || [];

  useEffect(() => {
    if (viewMode !== 'map' || !mapContainerRef.current) return;

    if (!mapRef.current) {
      mapRef.current = L.map(mapContainerRef.current).setView([15.4777, 78.4836], 8);
      attachConfiguredTileLayer(mapRef.current, setTileError);
    }

    const map = mapRef.current;
    map.eachLayer((layer) => {
      if (layer instanceof L.CircleMarker || layer instanceof L.Marker) {
        map.removeLayer(layer);
      }
    });

    const bounds: [number, number][] = [];

    facilities.forEach((f: any) => {
      if (!f.latitude || !f.longitude) return;
      const lat = Number(f.latitude);
      const lng = Number(f.longitude);
      bounds.push([lat, lng]);
      const color = getMarkerColor(f);

      L.circleMarker([lat, lng], {
        radius: 9,
        color: '#172D23',
        fillColor: color,
        fillOpacity: 0.92,
        weight: 2,
      })
        .bindPopup(
          `<div style="font-size:12px;">
            <strong>${f.name}</strong><br/>
            <span>${f.category.replace(/_/g, ' ')}</span><br/>
            <span>${f.address}, ${f.city}, ${f.state}</span><br/>
            <span>Status: ${f.verificationStatus.replace(/_/g, ' ')}</span>
            ${f.distanceKm !== null ? `<br/><strong>${f.distanceKm} km away</strong>` : ''}
          </div>`
        )
        .addTo(map);
    });

    liveVehicles.forEach((v) => {
      if (!v.lastKnownLat || !v.lastKnownLng) return;
      const lat = Number(v.lastKnownLat);
      const lng = Number(v.lastKnownLng);
      bounds.push([lat, lng]);
      L.circleMarker([lat, lng], {
        radius: 10,
        color: '#ffffff',
        fillColor: '#0EA5E9',
        fillOpacity: 1,
        weight: 3,
      })
        .bindPopup(
          `<strong>Collection Van: ${v.registrationNumber}</strong><br/>Last GPS: ${
            v.lastLocationAt ? new Date(v.lastLocationAt).toLocaleTimeString() : 'Active'
          }`
        )
        .addTo(map);
    });

    if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [35, 35], maxZoom: 13 });
    } else if (data?.searchCenter) {
      map.setView([data.searchCenter.lat, data.searchCenter.lng], 11);
    }
  }, [facilities, liveVehicles, viewMode, data?.searchCenter]);

  const useMyLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
    });
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="border-b border-border bg-card/90 px-4 sm:px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link to="/" className="flex items-center gap-2 font-bold text-lg">
            <Leaf className="w-5 h-5 text-[#22C55E]" /> EcoTrace AI
          </Link>
          <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#22C55E]/15 text-[#172D23] dark:text-[#A3E635]">
            EcoMap Live Network
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/partnerships">
            <Button size="sm" variant="outline">Partner With Us</Button>
          </Link>
          <Link to={user ? '/contributor' : '/login'}>
            <Button size="sm">{user ? 'My Portal' : 'Sign In'}</Button>
          </Link>
        </div>
      </header>

      <div className="p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-4 flex-1">
        {/* Filter Bar */}
        <Card className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-center">
          <div className="lg:col-span-2 flex gap-2">
            <Input
              placeholder="City, district, or PIN (e.g. Nandyal)"
              value={cityQuery}
              onChange={(e) => {
                setUserCoords(null);
                setCityQuery(e.target.value);
              }}
            />
            <Button size="sm" variant="outline" onClick={useMyLocation} title="Use current GPS">
              <Navigation className="w-4 h-4" />
            </Button>
          </div>

          <select
            value={radiusKm}
            onChange={(e) => setRadiusKm(e.target.value)}
            className="h-10 rounded-xl border border-input bg-background px-3 text-xs"
          >
            {[5, 10, 25, 50, 100, 250].map((r) => (
              <option key={r} value={r}>Within {r} km</option>
            ))}
          </select>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-10 rounded-xl border border-input bg-background px-3 text-xs"
          >
            <option value="">All Facility Categories</option>
            <option value="PLASTIC_RECYCLING_FACTORY">Recycling Factory</option>
            <option value="PLASTIC_COLLECTION_CENTER">Collection Center</option>
            <option value="PLASTIC_REGENERATION_PLANT">Regeneration Plant</option>
            <option value="PET_FLAKES_PRODUCER">PET Flakes Producer</option>
            <option value="SOLID_WASTE_PROCESSING_CENTER">SWPC / MRF</option>
            <option value="SCRAP_DEALER">Scrap Dealer</option>
            <option value="MUNICIPAL_COLLECTION_CENTER">Municipal Facility</option>
            <option value="WASTE_COPROCESSING_FACILITY">Cement Co-Processing</option>
          </select>

          <select
            value={plastic}
            onChange={(e) => setPlastic(e.target.value)}
            className="h-10 rounded-xl border border-input bg-background px-3 text-xs"
          >
            <option value="">All Plastics (1–7)</option>
            {['PET', 'HDPE', 'PVC', 'LDPE', 'PP', 'PS', 'OTHER'].map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>

          <div className="flex gap-2 justify-end">
            <Button
              size="sm"
              variant={discoverOsm ? 'primary' : 'outline'}
              onClick={() => {
                setDiscoverOsm(true);
                setTimeout(() => refetch(), 50);
              }}
              disabled={isFetching}
            >
              <Compass className="w-4 h-4" /> Discover
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setViewMode((v) => (v === 'map' ? 'list' : 'map'))}
            >
              {viewMode === 'map' ? <List className="w-4 h-4" /> : <MapIcon className="w-4 h-4" />}
            </Button>
          </div>
        </Card>

        {/* Legend & Verified Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {[
              { label: 'Recycling', color: '#22C55E' },
              { label: 'Collection', color: '#3B82F6' },
              { label: 'Regeneration', color: '#A855F7' },
              { label: 'Scrap Dealer', color: '#F97316' },
              { label: 'Municipal', color: '#EAB308' },
              { label: 'Unverified', color: '#64748B' },
              { label: 'Live Van', color: '#0EA5E9' },
            ].map((l) => (
              <span key={l.label} className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: l.color }} />
                {l.label}
              </span>
            ))}
          </div>
          <label className="inline-flex items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={verifiedOnly}
              onChange={(e) => setVerifiedOnly(e.target.checked)}
            />
            Verified Facilities Only ({facilities.length} found)
          </label>
        </div>

        {/* Map + Sidebar */}
        {tileError && (
          <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs">
            {tileError}
          </div>
        )}
        <div className={`grid gap-4 ${fullScreen ? '' : 'lg:grid-cols-3'}`}>
          {viewMode === 'map' && (
            <div className={`${fullScreen ? 'col-span-full' : 'lg:col-span-2'} relative`}>
              <div
                ref={mapContainerRef}
                style={{ height: fullScreen ? '78vh' : '540px' }}
                className="w-full rounded-2xl border border-border overflow-hidden z-0"
              />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setFullScreen((f) => !f)}
                className="absolute top-3 right-3 z-[400]"
              >
                {fullScreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </Button>
            </div>
          )}

          {!fullScreen && (
            <div className={`space-y-3 max-h-[540px] overflow-y-auto ${viewMode === 'list' ? 'lg:col-span-3 grid sm:grid-cols-2 lg:grid-cols-3 gap-4 space-y-0' : ''}`}>
              {facilities.map((f: any) => (
                <Card key={f.id} className="p-4 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-sm">{f.name}</h3>
                      <p className="text-muted-foreground">
                        {f.category.replace(/_/g, ' ')} • {f.recoveryClassification.replace(/_/g, ' ')}
                      </p>
                    </div>
                    {f.isActivePartner && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#22C55E]/15 text-[#22C55E] font-semibold">
                        <ShieldCheck className="w-3 h-3" /> Partner
                      </span>
                    )}
                  </div>
                  <p className="text-muted-foreground">
                    {[f.address, f.city, f.district, f.state, f.postalCode].filter(Boolean).join(', ')}
                  </p>
                  <div className="flex items-center justify-between pt-1">
                    <span className="font-semibold">
                      {f.distanceKm !== null ? `${f.distanceKm} km away` : f.verificationStatus.replace(/_/g, ' ')}
                    </span>
                    {f.latitude && f.longitude && (
                      <a
                        href={`https://www.openstreetmap.org/directions?to=${f.latitude},${f.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#22C55E] hover:underline"
                      >
                        Directions <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </Card>
              ))}
              {facilities.length === 0 && (
                <Card className="p-6 text-center text-xs text-muted-foreground col-span-full">
                  <Search className="w-5 h-5 mx-auto mb-2 opacity-50" />
                  No facilities found for this filter. Try expanding the radius or clicking Discover.
                </Card>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
