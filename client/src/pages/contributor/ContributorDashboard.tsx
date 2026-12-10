import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  CheckCircle2,
  Clock,
  Leaf,
  PlusCircle,
  Recycle,
  Scale,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../services/api';
import { Button, Card, EmptyState, Skeleton, StatCard } from '../../components/ui/Primitives';
import { StatusBadge } from '../../components/shared/StatusBadge';

export function ContributorDashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ['contributor-dashboard'],
    queryFn: async () => {
      const res = await api.get('/analytics/contributor');
      return res.data.data;
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  const impactChartData = [
    { name: 'Estimated (kg)', value: data?.totalEstimatedKg ?? 0 },
    { name: 'Verified (kg)', value: data?.totalVerifiedKg ?? 0 },
    { name: 'Recycled (kg)', value: data?.totalRecycledKg ?? 0 },
    { name: 'CO₂e Avoided (kg)', value: data?.environmentalImpact?.co2eAvoidedKg ?? 0 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Contributor Overview</h2>
          <p className="text-xs text-muted-foreground">
            Real-time plastic recovery, verified recycling, and reward balance
          </p>
        </div>
        <Link to="/contributor/register-waste">
          <Button>
            <PlusCircle className="w-4 h-4" /> Register Waste
          </Button>
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Contributed"
          value={`${data?.totalEstimatedKg ?? 0} kg`}
          subtitle={`${data?.totalBatches ?? 0} total batches`}
          icon={Scale}
        />
        <StatCard
          title="Verified Recycled"
          value={`${data?.totalRecycledKg ?? 0} kg`}
          subtitle={`Verified collected: ${data?.totalVerifiedKg ?? 0} kg`}
          icon={Recycle}
          accent
        />
        <StatCard
          title="Pickups"
          value={`${data?.completedPickups ?? 0} done`}
          subtitle={`${data?.pendingPickups ?? 0} pending`}
          icon={Clock}
        />
        <StatCard
          title="Reward Balance"
          value={`${data?.rewardPointsBalance ?? 0} pts`}
          subtitle={`~${Number(data?.environmentalImpact?.co2eAvoidedKg ?? 0).toFixed(1)} kg CO₂e avoided`}
          icon={Award}
          accent
        />
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card className="p-5 space-y-4">
          <h3 className="font-bold text-sm">Recovery & Estimated Impact Summary</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={impactChartData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="value" fill="#22C55E" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[11px] text-muted-foreground">
            * Environmental metrics are estimates derived from configured LCA conversion factors.
          </p>
        </Card>

        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm">Recent Waste Batches</h3>
            <Link to="/contributor/batches" className="text-xs text-[#22C55E] hover:underline">
              View all
            </Link>
          </div>
          {data?.recentActivity?.length ? (
            <div className="space-y-2.5">
              {data.recentActivity.map((b: any) => (
                <Link
                  key={b.id}
                  to={`/contributor/track/${b.batchNumber}`}
                  className="flex items-center justify-between p-3 rounded-xl border border-border hover:bg-muted/50 transition-colors"
                >
                  <div>
                    <p className="font-semibold text-sm">{b.batchNumber}</p>
                    <p className="text-xs text-muted-foreground">
                      {b.plasticType?.code || 'Plastic'} • {b.estimatedWeightKg} kg
                    </p>
                  </div>
                  <StatusBadge status={b.status} />
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Leaf}
              title="No waste batches yet"
              description="Register your first plastic waste batch to get a Digital Waste Passport QR."
              action={
                <Link to="/contributor/register-waste">
                  <Button size="sm">Register Waste</Button>
                </Link>
              }
            />
          )}
        </Card>
      </div>
    </div>
  );
}
