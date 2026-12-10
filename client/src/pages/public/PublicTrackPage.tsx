import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Leaf, QrCode, Search } from 'lucide-react';
import { api } from '../../services/api';
import { Button, Card, Input } from '../../components/ui/Primitives';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { TrackingTimeline } from '../../components/shared/TrackingTimeline';

export function PublicTrackPage() {
  const { identifier } = useParams();
  const [searchParams] = useSearchParams();
  const initialQuery = searchParams.get('t') || identifier || '';
  const [queryInput, setQueryInput] = useState(initialQuery);
  const [activeId, setActiveId] = useState(initialQuery);

  const { data, isLoading, error } = useQuery({
    queryKey: ['public-track', activeId],
    queryFn: async () => {
      const res = await api.get(`/waste/public/${encodeURIComponent(activeId)}`);
      return res.data.data;
    },
    enabled: Boolean(activeId),
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (queryInput.trim()) setActiveId(queryInput.trim());
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/80 px-4 sm:px-6 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 font-bold text-lg">
          <Leaf className="w-5 h-5 text-[#22C55E]" /> EcoTrace AI
        </Link>
        <Link to="/login">
          <Button size="sm" variant="outline">Portal Login</Button>
        </Link>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-10 space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-bold">Public Digital Waste Passport</h1>
          <p className="text-sm text-muted-foreground">
            Verify non-sensitive batch lifecycle, mass-balance weights, and recycling status.
          </p>
        </div>

        <form onSubmit={handleSearch} className="flex gap-2 max-w-lg mx-auto">
          <Input
            placeholder="Enter Batch ID (e.g. ECO-2026-000001) or QR Token"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
          />
          <Button type="submit">
            <Search className="w-4 h-4" /> Track
          </Button>
        </form>

        {isLoading && <p className="text-center text-sm">Loading waste passport...</p>}
        {error && (
          <Card className="p-6 text-center text-sm text-red-600">
            Waste batch not found. Please check your Batch ID or QR Token.
          </Card>
        )}

        {data && (
          <div className="space-y-6">
            <Card className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <QrCode className="w-5 h-5 text-[#22C55E]" />
                  <h2 className="text-xl font-bold">{data.batchNumber}</h2>
                </div>
                <StatusBadge status={data.status} />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-2 border-t border-border text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Plastic Category</p>
                  <p className="font-semibold">
                    {data.plasticType?.code || 'Pending'} ({data.plasticType?.name || 'Unclassified'})
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Estimated Weight</p>
                  <p className="font-semibold">{data.estimatedWeightKg} kg</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Verified Collected Weight</p>
                  <p className="font-semibold">{data.collectedWeightKg ?? '—'} kg</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Verified Recycled Weight</p>
                  <p className="font-semibold text-[#22C55E]">{data.recycledWeightKg ?? '—'} kg</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Registration Date</p>
                  <p className="font-semibold">{new Date(data.createdAt).toLocaleDateString()}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Recycling Center</p>
                  <p className="font-semibold">
                    {data.recyclingCenter
                      ? `${data.recyclingCenter.centerName} (${data.recyclingCenter.city})`
                      : 'Pending assignment'}
                  </p>
                </div>
              </div>
            </Card>

            <Card className="p-6 space-y-4">
              <h3 className="font-bold text-lg">Lifecycle Tracking History</h3>
              <TrackingTimeline events={data.trackingHistory || []} />
            </Card>
          </div>
        )}
      </main>
    </div>
  );
}
