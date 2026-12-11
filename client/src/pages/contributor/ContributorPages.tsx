import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Download, Gift, MapPin, Package, Recycle, Trophy, Truck } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { Button, Card, EmptyState, Input, Skeleton, StatCard } from '../../components/ui/Primitives';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { TrackingTimeline } from '../../components/shared/TrackingTimeline';
import { RecyclingMap } from '../../components/shared/RecyclingMap';

export function MyWasteBatchesPage() {
  const [search, setSearch] = useState('');
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['batches', search],
    queryFn: async () => {
      const res = await api.get(`/waste?search=${encodeURIComponent(search)}`);
      return res.data.data;
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">My Waste Batches</h2>
        <div className="flex gap-2">
          <Input
            placeholder="Search batch ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-56"
          />
          <Link to="/contributor/register-waste">
            <Button>New Batch</Button>
          </Link>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : isError ? (
        <Card className="p-6 text-center space-y-3">
          <p className="text-sm text-red-600">Unable to load your waste batches.</p>
          <Button size="sm" variant="outline" onClick={() => refetch()}>
            Retry
          </Button>
        </Card>
      ) : !data || data.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No waste batches found"
          description="Register your first plastic waste batch to generate a Digital Waste Passport QR."
          action={
            <Link to="/contributor/register-waste">
              <Button size="sm">Register Waste</Button>
            </Link>
          }
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase">
              <tr>
                <th className="p-3.5">Batch</th>
                <th className="p-3.5">Category</th>
                <th className="p-3.5">Est. / Verified</th>
                <th className="p-3.5">Mode</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5">Reward</th>
                <th className="p-3.5">Date</th>
                <th className="p-3.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.map((b: any) => (
                <tr key={b.id} className="hover:bg-muted/30">
                  <td className="p-3.5">
                    <div className="flex items-center gap-2.5">
                      {b.images?.[0]?.imageUrl && (
                        <img
                          src={b.images[0].imageUrl}
                          alt={b.batchNumber}
                          className="w-9 h-9 rounded-lg object-cover border border-border shrink-0"
                        />
                      )}
                      <div>
                        <p className="font-mono font-semibold text-xs">{b.batchNumber}</p>
                        <p className="text-xs text-muted-foreground truncate max-w-[140px]">
                          {b.title || 'Plastic Batch'}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="p-3.5 font-medium">{b.plasticType?.code || 'OTHER'}</td>
                  <td className="p-3.5 text-xs">
                    {b.estimatedWeightKg} kg / {b.collectedWeightKg ?? '—'} kg
                  </td>
                  <td className="p-3.5 text-xs">{b.deliveryMode}</td>
                  <td className="p-3.5">
                    <StatusBadge status={b.status} />
                  </td>
                  <td className="p-3.5 text-xs">
                    {b.rewardCredited ? (
                      <span className="text-[#22C55E] font-semibold">Credited</span>
                    ) : (
                      <span className="text-muted-foreground">Pending</span>
                    )}
                  </td>
                  <td className="p-3.5 text-xs text-muted-foreground">
                    {new Date(b.createdAt).toLocaleDateString()}
                  </td>
                  <td className="p-3.5">
                    <div className="flex items-center gap-1.5">
                      <Link to={`/contributor/track/${b.batchNumber}`}>
                        <Button size="sm" variant="outline">Track</Button>
                      </Link>
                      {b.qrCode?.qrDataUrl && (
                        <a href={b.qrCode.qrDataUrl} download={`${b.batchNumber}-qr.png`}>
                          <Button size="sm" variant="ghost" title="Download QR">
                            <Download className="w-3.5 h-3.5" />
                          </Button>
                        </a>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

export function BatchTrackDetailPage() {
  const { batchNumber } = useParams();
  const { socket } = useSocket();
  const [liveVan, setLiveVan] = useState<any>(null);

  const { data } = useQuery({
    queryKey: ['batch-detail', batchNumber],
    queryFn: async () => {
      const res = await api.get(`/waste/${encodeURIComponent(batchNumber || '')}`);
      return res.data.data;
    },
    enabled: Boolean(batchNumber),
  });

  useEffect(() => {
    if (!socket) return;
    const onVehicleLoc = (payload: any) => {
      if (!data || payload.batchId === data.id || !payload.batchId) {
        setLiveVan(payload);
      }
    };
    socket.on('vehicle:location', onVehicleLoc);
    return () => {
      socket.off('vehicle:location', onVehicleLoc);
    };
  }, [socket, data?.id]);

  if (!data) return <p className="text-sm text-muted-foreground">Loading batch passport...</p>;

  const isStale =
    liveVan?.lastLocationAt && Date.now() - new Date(liveVan.lastLocationAt).getTime() > 30_000;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold font-mono">{data.batchNumber}</h2>
          <p className="text-xs text-muted-foreground">{data.title}</p>
        </div>
        <StatusBadge status={data.status} />
      </div>

      {liveVan && (
        <Card className="p-4 border-[#22C55E]/50 bg-[#22C55E]/5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 font-semibold">
            <Truck className="w-4 h-4 text-[#22C55E]" />
            <span>
              Live Collection Van: {liveVan.registrationNumber} ({liveVan.collectorName})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {liveVan.distanceRemainingKm !== null && (
              <span>Distance: {liveVan.distanceRemainingKm} km</span>
            )}
            {liveVan.etaMinutes !== null && <span>ETA: ~{liveVan.etaMinutes} min</span>}
            <span>
              Updated: {new Date(liveVan.lastLocationAt).toLocaleTimeString()}
              {isStale ? ' (Stale)' : ' (Live)'}
            </span>
          </div>
        </Card>
      )}

      <div className="grid md:grid-cols-3 gap-6">
        <Card className="p-5 text-center space-y-3">
          <h3 className="font-bold text-sm">Digital Waste Passport QR</h3>
          {data.qrCode?.qrDataUrl && (
            <img src={data.qrCode.qrDataUrl} alt={data.batchNumber} className="w-44 h-44 mx-auto" />
          )}
          <p className="text-xs text-muted-foreground">
            Estimated: {data.estimatedWeightKg} kg • Collected: {data.collectedWeightKg ?? '—'} kg •
            Recycled: {data.recycledWeightKg ?? '—'} kg
          </p>
        </Card>

        <Card className="p-5 md:col-span-2 space-y-4">
          <h3 className="font-bold text-sm">Plastic Digital Twin &amp; Lifecycle Timeline</h3>
          <TrackingTimeline events={data.trackingHistory || []} />

          {data.regenerationProcesses?.length > 0 && (
            <div className="pt-4 border-t border-border space-y-2">
              <h4 className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">
                Regeneration Processing Stages
              </h4>
              <div className="flex flex-wrap gap-2">
                {data.regenerationProcesses.map((p: any) => (
                  <span
                    key={p.id}
                    className="px-2.5 py-1 rounded-full text-xs bg-[#22C55E]/15 text-[#142D23] dark:text-[#A3E635] font-medium"
                  >
                    {p.stage.replace(/_/g, ' ')}
                  </span>
                ))}
              </div>
            </div>
          )}

          {data.recycledMaterialOutputs?.length > 0 && (
            <div className="pt-4 border-t border-border space-y-2">
              <h4 className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">
                Regenerated Material Output Passport
              </h4>
              {data.recycledMaterialOutputs.map((out: any) => (
                <div key={out.id} className="p-3 rounded-xl border border-border text-xs space-y-1">
                  <div className="flex justify-between font-bold">
                    <span className="font-mono">{out.outputBatchNumber}</span>
                    <span className="text-[#22C55E]">{out.outputMaterialType}</span>
                  </div>
                  <p>
                    Contributed: {out.contributedWeightKg} kg → Output Batch Total: {out.outputWeightKg} kg
                  </p>
                  {out.dispatches?.length > 0 && (
                    <p className="text-muted-foreground">
                      Dispatched to: {out.dispatches.map((d: any) => `${d.manufacturerName} (${d.destinationCity})`).join(', ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export function RewardWalletPage() {
  const { data: wallet } = useQuery({
    queryKey: ['reward-wallet'],
    queryFn: async () => (await api.get('/rewards/wallet')).data.data,
  });

  const { data: marketplace } = useQuery({
    queryKey: ['rewards-marketplace'],
    queryFn: async () => (await api.get('/rewards/marketplace')).data.data,
  });

  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-3 gap-4">
        <StatCard title="Available Points" value={`${wallet?.balancePoints ?? 0} pts`} icon={Award} accent />
        <StatCard title="Lifetime Earned" value={`${wallet?.lifetimeEarned ?? 0} pts`} icon={Recycle} />
        <StatCard title="Marketplace Status" value="Coming Soon" icon={Gift} />
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm">EcoRewards Marketplace</h3>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
              Coming Soon
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            {marketplace?.notice || 'Marketplace redemptions are coming soon. Points are safely stored in your wallet.'}
          </p>
          <div className="grid sm:grid-cols-2 gap-3">
            {(marketplace?.items || []).map((item: any) => (
              <div key={item.id} className="p-3 rounded-xl border border-border space-y-2">
                <img
                  src={item.image}
                  alt={item.title}
                  loading="lazy"
                  className="w-full h-24 object-contain rounded-lg bg-[#F6F8F4]"
                />
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">{item.title}</span>
                  <span className="font-bold text-[#22C55E]">~{item.illustrativePoints} pts</span>
                </div>
                <Button size="sm" variant="outline" className="w-full" disabled>
                  Coming Soon
                </Button>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <h3 className="font-bold text-sm">Immutable Reward Ledger</h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {(wallet?.transactions || []).length === 0 ? (
              <p className="text-xs text-muted-foreground py-6 text-center">
                No reward transactions yet. Points are credited immediately after verified collection.
              </p>
            ) : (
              (wallet?.transactions || []).map((t: any) => (
                <div key={t.id} className="p-3 rounded-xl border border-border flex justify-between text-xs">
                  <div>
                    <p className="font-semibold">{t.description}</p>
                    <p className="text-muted-foreground">{new Date(t.createdAt).toLocaleString()}</p>
                  </div>
                  <span className={`font-bold ${Number(t.points) >= 0 ? 'text-[#22C55E]' : 'text-red-500'}`}>
                    {Number(t.points) >= 0 ? `+${t.points}` : t.points} pts
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

export function CertificatesPage() {
  const { data } = useQuery({
    queryKey: ['my-certificates'],
    queryFn: async () => {
      const res = await api.get('/reports/certificates');
      return res.data.data;
    },
  });

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold">Recycling Certificates</h2>
      {data?.length ? (
        <div className="grid md:grid-cols-2 gap-4">
          {data.map((c: any) => (
            <Card key={c.id} className="p-5 flex items-center justify-between gap-4">
              <div>
                <p className="font-mono font-bold text-sm">{c.certificateNumber}</p>
                <p className="text-xs text-muted-foreground">
                  {c.recycledWeightKg} kg {c.plasticCategory} • {c.recyclingCenter?.centerName}
                </p>
              </div>
              <div className="flex gap-2">
                <Link to={`/verify-certificate/${c.certificateNumber}`}>
                  <Button size="sm" variant="outline">Verify</Button>
                </Link>
                <a
                  href={`${import.meta.env.VITE_API_URL || '/api/v1'}/reports/certificates/${c.certificateNumber}/pdf`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Button size="sm">
                    <Download className="w-4 h-4" /> PDF
                  </Button>
                </a>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Award}
          title="No certificates yet"
          description="Verified recycling certificates are issued automatically once your batch is recycled."
        />
      )}
    </div>
  );
}

export function LeaderboardAndMapPage() {
  const [cityFilter, setCityFilter] = useState('');
  const { data: leaderboard } = useQuery({
    queryKey: ['leaderboard'],
    queryFn: async () => (await api.get('/challenges/leaderboard')).data.data,
  });
  const { data: centers } = useQuery({
    queryKey: ['centers', cityFilter],
    queryFn: async () =>
      (await api.get(`/recycling/centers?city=${encodeURIComponent(cityFilter)}`)).data.data,
  });
  const { data: hotspots } = useQuery({
    queryKey: ['hotspots'],
    queryFn: async () => (await api.get('/analytics/hotspots')).data.data,
  });

  return (
    <div className="space-y-6">
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-bold">
            <MapPin className="w-5 h-5 text-[#22C55E]" />
            Recycling Center Locator & Aggregated Hotspots
          </div>
          <Input
            placeholder="Filter by city..."
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            className="w-48"
          />
        </div>
        <RecyclingMap centers={centers || []} hotspots={hotspots || []} />
      </Card>

      <Card className="p-5 space-y-3">
        <div className="flex items-center gap-2 font-bold">
          <Trophy className="w-5 h-5 text-[#22C55E]" /> Verified Contribution Leaderboard
        </div>
        <div className="space-y-2">
          {(leaderboard || []).map((row: any) => (
            <div
              key={row.userId}
              className="flex items-center justify-between p-3 rounded-xl border border-border text-sm"
            >
              <div className="flex items-center gap-3">
                <span className="font-bold text-[#22C55E] w-6">#{row.rank}</span>
                <div>
                  <p className="font-semibold">{row.fullName}</p>
                  {row.organizationName && (
                    <p className="text-xs text-muted-foreground">{row.organizationName}</p>
                  )}
                </div>
              </div>
              <span className="font-bold">{row.verifiedRecycledKg} kg</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function ProfileSettingsPage() {
  const { user, refreshUser } = useAuth();
  const qc = useQueryClient();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [address, setAddress] = useState(user?.profile?.address || '');
  const [landmark, setLandmark] = useState((user?.profile as any)?.landmark || '');
  const [city, setCity] = useState(user?.profile?.city || '');
  const [district, setDistrict] = useState(user?.profile?.district || '');
  const [state, setState] = useState(user?.profile?.state || '');
  const [postalCode, setPostalCode] = useState(user?.profile?.postalCode || '');
  const [country, setCountry] = useState((user?.profile as any)?.country || 'India');
  const [latitude, setLatitude] = useState<string>(
    user?.profile?.latitude ? String(user.profile.latitude) : ''
  );
  const [longitude, setLongitude] = useState<string>(
    user?.profile?.longitude ? String(user.profile.longitude) : ''
  );
  const [lang, setLang] = useState<'en' | 'te' | 'hi'>(user?.profile?.preferredLang || 'en');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [gpsMsg, setGpsMsg] = useState('');

  useEffect(() => {
    if (!user) return;
    setFullName(user.fullName || '');
    if (user.profile) {
      setAddress(user.profile.address || '');
      setLandmark((user.profile as any).landmark || '');
      setCity(user.profile.city || '');
      setDistrict(user.profile.district || '');
      setState(user.profile.state || '');
      setPostalCode(user.profile.postalCode || '');
      setCountry((user.profile as any).country || 'India');
      setLatitude(user.profile.latitude ? String(user.profile.latitude) : '');
      setLongitude(user.profile.longitude ? String(user.profile.longitude) : '');
      setLang(user.profile.preferredLang || 'en');
    }
  }, [user]);

  const detectGps = () => {
    if (!navigator.geolocation) {
      setGpsMsg('Geolocation is not supported by your browser.');
      return;
    }
    setGpsMsg('Requesting GPS location...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setLatitude(lat.toFixed(6));
        setLongitude(lng.toFixed(6));
        setGpsMsg(`GPS locked (±${Math.round(pos.coords.accuracy)} m).`);
        try {
          const res = await api.get(`/facilities/reverse-geocode?lat=${lat}&lng=${lng}`);
          const g = res.data.data;
          if (g) {
            if (g.address) setAddress(g.address);
            if (g.city) setCity(g.city);
            if (g.district) setDistrict(g.district);
            if (g.state) setState(g.state);
            if (g.postalCode) setPostalCode(g.postalCode);
          }
        } catch {
          // keep coordinates even if reverse geocoding fails
        }
      },
      (err) => {
        setGpsMsg(err.message || 'Unable to access GPS location.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    try {
      await api.patch('/users/profile', {
        fullName,
        address,
        landmark,
        city,
        district,
        state,
        postalCode,
        country,
        ...(latitude && longitude
          ? {
              latitude: Number(latitude),
              longitude: Number(longitude),
              geocodeAccuracy: gpsMsg ? 'GPS_CONFIRMED' : 'PROFILE_SAVED',
            }
          : {}),
        preferredLang: lang,
      });
      await refreshUser();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['ecomap-facilities'] }),
        qc.invalidateQueries({ queryKey: ['recommended-facilities'] }),
        qc.invalidateQueries({ queryKey: ['contributor-dashboard'] }),
        qc.invalidateQueries({ queryKey: ['collector-dashboard'] }),
      ]);
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="max-w-lg p-6 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Profile &amp; Location Settings</h2>
        <Button type="button" variant="outline" size="sm" onClick={detectGps}>
          <MapPin className="w-3.5 h-3.5" /> Detect GPS
        </Button>
      </div>
      {gpsMsg && <p className="text-xs text-muted-foreground">{gpsMsg}</p>}
      {saved && (
        <p className="text-xs text-[#22C55E] font-semibold">
          Profile &amp; location synchronized across EcoMap and Waste Registration!
        </p>
      )}
      <form onSubmit={save} className="space-y-3">
        <div className="space-y-1">
          <label className="text-xs font-medium">Full Name</label>
          <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">Street Address</label>
          <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, house/building no." />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">Landmark</label>
          <Input value={landmark} onChange={(e) => setLandmark(e.target.value)} placeholder="Near landmark or locality" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium">City</label>
            <Input value={city} onChange={(e) => { setCity(e.target.value); setLatitude(''); setLongitude(''); }} placeholder="e.g. Nandyal" />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">District</label>
            <Input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="e.g. Nandyal" />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">State</label>
            <Input value={state} onChange={(e) => setState(e.target.value)} placeholder="e.g. Andhra Pradesh" />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">PIN Code</label>
            <Input value={postalCode} onChange={(e) => { setPostalCode(e.target.value); setLatitude(''); setLongitude(''); }} placeholder="518501" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium">Country</label>
            <Input value={country} onChange={(e) => setCountry(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Latitude</label>
            <Input value={latitude} onChange={(e) => setLatitude(e.target.value)} placeholder="Auto-geocoded" />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Longitude</label>
            <Input value={longitude} onChange={(e) => setLongitude(e.target.value)} placeholder="Auto-geocoded" />
          </div>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">Preferred Language</label>
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value as 'en' | 'te' | 'hi')}
            className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
          >
            <option value="en">English</option>
            <option value="te">Telugu (తెలుగు)</option>
            <option value="hi">Hindi (हिंदी)</option>
          </select>
        </div>
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving...' : 'Save Changes'}
        </Button>
      </form>
    </Card>
  );
}

export function SupportPage() {
  const qc = useQueryClient();
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Pickup Issue');
  const [description, setDescription] = useState('');
  const { data: tickets } = useQuery({
    queryKey: ['my-complaints'],
    queryFn: async () => (await api.get('/reports/complaints')).data.data,
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post('/reports/complaints', { subject, category, description });
    setSubject('');
    setDescription('');
    qc.invalidateQueries({ queryKey: ['my-complaints'] });
  };

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <Card className="p-5 space-y-4">
        <h2 className="text-lg font-bold">Help & Support</h2>
        <form onSubmit={submit} className="space-y-3">
          <Input placeholder="Subject" required value={subject} onChange={(e) => setSubject(e.target.value)} />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
          >
            <option>Pickup Issue</option>
            <option>Reward Discrepancy</option>
            <option>QR / App Support</option>
          </select>
          <textarea
            required
            rows={4}
            placeholder="Describe your issue..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-input bg-background p-3 text-sm"
          />
          <Button type="submit">Submit Ticket</Button>
        </form>
      </Card>

      <Card className="p-5 space-y-3">
        <h3 className="font-bold text-sm">Your Support Tickets</h3>
        <div className="space-y-2">
          {(tickets || []).map((t: any) => (
            <div key={t.id} className="p-3 rounded-xl border border-border text-xs space-y-1">
              <div className="flex justify-between font-semibold">
                <span>{t.subject}</span>
                <span className="text-[#22C55E]">{t.status}</span>
              </div>
              <p className="text-muted-foreground">{t.description}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
