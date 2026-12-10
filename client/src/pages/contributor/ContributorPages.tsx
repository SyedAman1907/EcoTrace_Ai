import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Download, Gift, MapPin, Recycle, Trophy } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { Button, Card, EmptyState, Input, StatCard } from '../../components/ui/Primitives';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { TrackingTimeline } from '../../components/shared/TrackingTimeline';
import { RecyclingMap } from '../../components/shared/RecyclingMap';

export function MyWasteBatchesPage() {
  const [search, setSearch] = useState('');
  const { data } = useQuery({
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

      <Card className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="border-b border-border bg-muted/40 text-xs uppercase">
            <tr>
              <th className="p-3.5">Batch ID</th>
              <th className="p-3.5">Category</th>
              <th className="p-3.5">Est. / Recycled</th>
              <th className="p-3.5">Mode</th>
              <th className="p-3.5">Status</th>
              <th className="p-3.5">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {(data || []).map((b: any) => (
              <tr key={b.id} className="hover:bg-muted/30">
                <td className="p-3.5 font-mono font-semibold">{b.batchNumber}</td>
                <td className="p-3.5">{b.plasticType?.code || 'OTHER'}</td>
                <td className="p-3.5">
                  {b.estimatedWeightKg} kg / {b.recycledWeightKg ?? '—'} kg
                </td>
                <td className="p-3.5 text-xs">{b.deliveryMode}</td>
                <td className="p-3.5">
                  <StatusBadge status={b.status} />
                </td>
                <td className="p-3.5">
                  <Link to={`/contributor/track/${b.batchNumber}`}>
                    <Button size="sm" variant="outline">Track</Button>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

export function BatchTrackDetailPage() {
  const { batchNumber } = useParams();
  const { data } = useQuery({
    queryKey: ['batch-detail', batchNumber],
    queryFn: async () => {
      const res = await api.get(`/waste/${encodeURIComponent(batchNumber || '')}`);
      return res.data.data;
    },
    enabled: Boolean(batchNumber),
  });

  if (!data) return <p className="text-sm text-muted-foreground">Loading batch passport...</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold font-mono">{data.batchNumber}</h2>
          <p className="text-xs text-muted-foreground">{data.title}</p>
        </div>
        <StatusBadge status={data.status} />
      </div>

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
          <h3 className="font-bold text-sm">Live Lifecycle Timeline</h3>
          <TrackingTimeline events={data.trackingHistory || []} />
        </Card>
      </div>
    </div>
  );
}

export function RewardWalletPage() {
  const qc = useQueryClient();
  const [rewardTitle, setRewardTitle] = useState('Eco Store Digital Coupon (500 pts)');
  const [points, setPoints] = useState('500');
  const [msg, setMsg] = useState('');

  const { data: wallet } = useQuery({
    queryKey: ['reward-wallet'],
    queryFn: async () => {
      const res = await api.get('/rewards/wallet');
      return res.data.data;
    },
  });

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      await api.post('/rewards/redeem', { pointsSpent: Number(points), rewardTitle });
      setMsg('Reward coupon generated!');
      qc.invalidateQueries({ queryKey: ['reward-wallet'] });
    } catch (err: any) {
      setMsg(err.response?.data?.message || 'Redemption failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-3 gap-4">
        <StatCard title="Available Balance" value={`${wallet?.balancePoints ?? 0} pts`} icon={Award} accent />
        <StatCard title="Lifetime Earned" value={`${wallet?.lifetimeEarned ?? 0} pts`} icon={Recycle} />
        <StatCard title="Lifetime Redeemed" value={`${wallet?.lifetimeRedeemed ?? 0} pts`} icon={Gift} />
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card className="p-5 space-y-4">
          <h3 className="font-bold text-sm">Redeem Points for Digital Coupons</h3>
          <p className="text-xs text-muted-foreground">
            Points are platform loyalty rewards and do not represent cash currency.
          </p>
          {msg && <p className="text-xs font-semibold text-[#22C55E]">{msg}</p>}
          <form onSubmit={handleRedeem} className="space-y-3">
            <select
              value={rewardTitle}
              onChange={(e) => {
                setRewardTitle(e.target.value);
                setPoints(e.target.value.includes('200') ? '200' : '500');
              }}
              className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="Eco Store Digital Coupon (500 pts)">Eco Store Digital Coupon (500 pts)</option>
              <option value="Campus Canteen Green Voucher (200 pts)">Campus Canteen Green Voucher (200 pts)</option>
            </select>
            <Button type="submit">Redeem {points} Points</Button>
          </form>

          {wallet?.redemptions?.length > 0 && (
            <div className="pt-3 border-t border-border space-y-2">
              <p className="text-xs font-semibold">Your Digital Coupons</p>
              {wallet.redemptions.map((r: any) => (
                <div key={r.id} className="p-2.5 rounded-xl bg-muted text-xs flex justify-between">
                  <span>{r.rewardTitle}</span>
                  <span className="font-mono font-bold text-[#22C55E]">{r.couponCode}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-3">
          <h3 className="font-bold text-sm">Immutable Reward Ledger</h3>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {(wallet?.transactions || []).map((t: any) => (
              <div key={t.id} className="p-3 rounded-xl border border-border flex justify-between text-xs">
                <div>
                  <p className="font-semibold">{t.description}</p>
                  <p className="text-muted-foreground">{new Date(t.createdAt).toLocaleString()}</p>
                </div>
                <span className={`font-bold ${Number(t.points) >= 0 ? 'text-[#22C55E]' : 'text-red-500'}`}>
                  {Number(t.points) >= 0 ? `+${t.points}` : t.points} pts
                </span>
              </div>
            ))}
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
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [city, setCity] = useState(user?.profile?.city || '');
  const [lang, setLang] = useState<'en' | 'te' | 'hi'>(user?.profile?.preferredLang || 'en');
  const [saved, setSaved] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.patch('/users/profile', { fullName, city, preferredLang: lang });
    await refreshUser();
    setSaved(true);
  };

  return (
    <Card className="max-w-lg p-6 space-y-4">
      <h2 className="text-xl font-bold">Profile & Preferences</h2>
      {saved && <p className="text-xs text-[#22C55E] font-semibold">Profile saved!</p>}
      <form onSubmit={save} className="space-y-3">
        <div className="space-y-1">
          <label className="text-xs font-medium">Full Name</label>
          <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">City</label>
          <Input value={city} onChange={(e) => setCity(e.target.value)} />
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
        <Button type="submit">Save Changes</Button>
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
