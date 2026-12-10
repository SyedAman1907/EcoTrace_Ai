import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  Factory,
  ShieldAlert,
  Truck,
  Users,
} from 'lucide-react';
import { api, downloadAuthenticatedFile } from '../../services/api';
import { Button, Card, ConfirmDialog, StatCard } from '../../components/ui/Primitives';
import { StatusBadge } from '../../components/shared/StatusBadge';

export function AdminDashboard() {
  const qc = useQueryClient();
  const [confirmSuspend, setConfirmSuspend] = useState<{ id: string; name: string } | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [exportError, setExportError] = useState('');

  const { data: stats } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: async () => (await api.get('/analytics/admin')).data.data,
  });

  const { data: approvals } = useQuery({
    queryKey: ['admin-approvals'],
    queryFn: async () => (await api.get('/users/pending-approvals')).data.data,
  });

  const { data: fraudAlerts } = useQuery({
    queryKey: ['admin-fraud'],
    queryFn: async () => (await api.get('/fraud')).data.data,
  });

  const { data: pickups } = useQuery({
    queryKey: ['admin-pickups'],
    queryFn: async () => (await api.get('/pickups?status=REQUESTED')).data.data,
  });

  const { data: collectors } = useQuery({
    queryKey: ['admin-collectors'],
    queryFn: async () => (await api.get('/collectors')).data.data,
  });

  const { data: users } = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => (await api.get('/users')).data.data,
  });

  const handleApproval = async (userId: string, approved: boolean) => {
    await api.patch(`/users/${userId}/approval`, { approved });
    qc.invalidateQueries({ queryKey: ['admin-approvals'] });
    qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
    qc.invalidateQueries({ queryKey: ['admin-collectors'] });
  };

  const assignPickup = async (pickupRequestId: string, collectorId: string) => {
    if (!collectorId) return;
    await api.post('/collectors/assign', { pickupRequestId, collectorId });
    qc.invalidateQueries({ queryKey: ['admin-pickups'] });
    qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
  };

  const reviewFraud = async (alertId: string, status: 'RESOLVED_VALID' | 'RESOLVED_FRAUD') => {
    await api.patch(`/fraud/${alertId}/review`, {
      status,
      reviewNotes: `Reviewed by admin (${status})`,
    });
    qc.invalidateQueries({ queryKey: ['admin-fraud'] });
  };

  const suspendUser = async () => {
    if (!confirmSuspend) return;
    await api.patch(`/users/${confirmSuspend.id}/status`, { status: 'SUSPENDED' });
    setConfirmSuspend(null);
    qc.invalidateQueries({ queryKey: ['admin-users'] });
  };

  const handleExport = async (endpoint: string, filename: string) => {
    setExportError('');
    setDownloading(filename);
    try {
      await downloadAuthenticatedFile(endpoint, filename);
    } catch (err: any) {
      setExportError(err.response?.data?.message || 'Failed to download report.');
    } finally {
      setDownloading(null);
    }
  };

  const pendingCollectors = approvals?.collectors || [];
  const pendingCenters = approvals?.centers || [];

  return (
    <div className="space-y-6">
      {/* Prominent Pending Approvals Banner */}
      {(pendingCollectors.length > 0 || pendingCenters.length > 0) && (
        <Card className="p-5 border-2 border-amber-500/60 bg-amber-500/5 space-y-3">
          <div className="flex items-center gap-2 font-bold text-amber-600 dark:text-amber-400">
            <AlertTriangle className="w-5 h-5" />
            Pending Operational Approvals ({pendingCollectors.length + pendingCenters.length})
          </div>
          <div className="grid md:grid-cols-2 gap-3">
            {pendingCollectors.map((c: any) => (
              <div key={c.id} className="p-3 rounded-xl bg-card border border-border flex items-center justify-between text-xs">
                <div>
                  <p className="font-bold">{c.user?.fullName} (Collector)</p>
                  <p className="text-muted-foreground">{c.vehicleType} • {c.serviceArea}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => handleApproval(c.userId, true)}>Approve</Button>
                  <Button size="sm" variant="outline" onClick={() => handleApproval(c.userId, false)}>Reject</Button>
                </div>
              </div>
            ))}
            {pendingCenters.map((rc: any) => (
              <div key={rc.id} className="p-3 rounded-xl bg-card border border-border flex items-center justify-between text-xs">
                <div>
                  <p className="font-bold">{rc.centerName} (Recycling Center)</p>
                  <p className="text-muted-foreground">{rc.city}, {rc.state}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => handleApproval(rc.userId, true)}>Approve</Button>
                  <Button size="sm" variant="outline" onClick={() => handleApproval(rc.userId, false)}>Reject</Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Registered Users" value={stats?.totalUsers ?? 0} icon={Users} />
        <StatCard
          title="Approved Operations"
          value={`${stats?.activeCollectors ?? 0} Col / ${stats?.verifiedCenters ?? 0} Ctr`}
          icon={Factory}
        />
        <StatCard
          title="Verified Recycled"
          value={`${stats?.totalRecycledKg ?? 0} kg`}
          subtitle={`Efficiency: ${stats?.recyclingEfficiencyPct ?? 0}%`}
          icon={CheckCircle2}
          accent
        />
        <StatCard
          title="Rewards & Alerts"
          value={`${stats?.rewardPointsIssued ?? 0} pts`}
          subtitle={`${stats?.openFraudAlerts ?? 0} open fraud alerts`}
          icon={Award}
        />
      </div>

      {/* Authenticated Exports */}
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={downloading !== null}
            onClick={() => handleExport('/reports/export/csv?type=batches', 'ecotrace-batches-report.csv')}
          >
            <Download className="w-4 h-4" />
            {downloading === 'ecotrace-batches-report.csv' ? 'Downloading...' : 'Export Batches CSV'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={downloading !== null}
            onClick={() => handleExport('/reports/export/csv?type=rewards', 'ecotrace-rewards-report.csv')}
          >
            <Download className="w-4 h-4" />
            {downloading === 'ecotrace-rewards-report.csv' ? 'Downloading...' : 'Export Rewards CSV'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={downloading !== null}
            onClick={() => handleExport('/reports/export/csv?type=audit', 'ecotrace-audit-report.csv')}
          >
            <Download className="w-4 h-4" />
            {downloading === 'ecotrace-audit-report.csv' ? 'Downloading...' : 'Export Audit Logs CSV'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={downloading !== null}
            onClick={() => handleExport('/reports/export/pdf', 'ecotrace-summary-report.pdf')}
          >
            <Download className="w-4 h-4" />
            {downloading === 'ecotrace-summary-report.pdf' ? 'Downloading...' : 'Export Summary PDF'}
          </Button>
        </div>
        {exportError && <p className="text-xs text-red-600">{exportError}</p>}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Pickup Assignment */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Truck className="w-4 h-4 text-[#22C55E]" /> Unassigned Pickup Requests
          </div>
          <div className="space-y-2.5 max-h-72 overflow-y-auto">
            {(pickups || []).map((p: any) => (
              <div key={p.id} className="p-3 rounded-xl border border-border text-xs space-y-2">
                <div className="flex justify-between font-semibold">
                  <span>{p.wasteBatch?.batchNumber} ({p.wasteBatch?.estimatedWeightKg} kg)</span>
                  <StatusBadge status={p.wasteBatch?.status} />
                </div>
                <p className="text-muted-foreground">
                  {[p.address, p.city, p.district, p.state, p.postalCode].filter(Boolean).join(', ')}
                </p>
                <select
                  defaultValue=""
                  onChange={(e) => assignPickup(p.id, e.target.value)}
                  className="w-full h-9 rounded-lg border border-input bg-background px-2 text-xs"
                >
                  <option value="">Assign Approved Collector...</option>
                  {(collectors || [])
                    .filter((c: any) => c.isApproved)
                    .map((c: any) => (
                      <option key={c.id} value={c.id}>
                        {c.user?.fullName} ({c.serviceArea})
                      </option>
                    ))}
                </select>
              </div>
            ))}
          </div>
        </Card>

        {/* Fraud Detection Queue */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm">
            <ShieldAlert className="w-4 h-4 text-rose-500" /> Fraud Risk Review Queue
          </div>
          <div className="space-y-2.5 max-h-72 overflow-y-auto">
            {(fraudAlerts || []).map((a: any) => (
              <div key={a.id} className="p-3 rounded-xl border border-border text-xs space-y-2">
                <div className="flex justify-between font-semibold">
                  <span>{a.wasteBatch?.batchNumber || 'Account Alert'} (Risk: {a.riskScore}/100)</span>
                  <span className="text-rose-500">{a.status}</span>
                </div>
                <p className="text-muted-foreground">{a.explanation}</p>
                {a.status === 'OPEN' && (
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => reviewFraud(a.id, 'RESOLVED_VALID')}>
                      Mark Valid
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => reviewFraud(a.id, 'RESOLVED_FRAUD')}>
                      Confirm Fraud
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* User Management */}
      <Card className="p-5 space-y-3 overflow-x-auto">
        <h3 className="font-bold text-sm">User Management</h3>
        <table className="w-full text-xs text-left">
          <thead className="border-b border-border bg-muted/40 uppercase">
            <tr>
              <th className="p-3">Name</th>
              <th className="p-3">Email</th>
              <th className="p-3">Role</th>
              <th className="p-3">Status</th>
              <th className="p-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {(users || []).map((u: any) => (
              <tr key={u.id}>
                <td className="p-3 font-medium">{u.fullName}</td>
                <td className="p-3">{u.email}</td>
                <td className="p-3">{u.role}</td>
                <td className="p-3">{u.status}</td>
                <td className="p-3">
                  {u.role !== 'ADMIN' && u.status === 'ACTIVE' && (
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => setConfirmSuspend({ id: u.id, name: u.fullName })}
                    >
                      Suspend
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <ConfirmDialog
        open={Boolean(confirmSuspend)}
        title="Suspend User Account?"
        description={`Are you sure you want to suspend ${confirmSuspend?.name}? They will immediately lose portal access.`}
        confirmLabel="Suspend Account"
        destructive
        onConfirm={suspendUser}
        onCancel={() => setConfirmSuspend(null)}
      />
    </div>
  );
}
