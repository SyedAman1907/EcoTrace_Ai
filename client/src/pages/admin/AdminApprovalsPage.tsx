import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, ShieldAlert, UserCheck, XCircle } from 'lucide-react';
import { api } from '../../services/api';
import { Button, Card, EmptyState, Input } from '../../components/ui/Primitives';

type TabKey = 'pending' | 'approved' | 'rejected' | 'suspended';

export function AdminApprovalsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<TabKey>('pending');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-pending-users'],
    queryFn: async () => (await api.get('/admin/pending-users')).data.data,
  });

  const approveUser = async (id: string) => {
    await api.patch(`/admin/users/${id}/approve`);
    qc.invalidateQueries({ queryKey: ['admin-pending-users'] });
    qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
  };

  const submitReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingId || !rejectionReason.trim()) return;
    await api.patch(`/admin/users/${rejectingId}/reject`, {
      rejectionReason: rejectionReason.trim(),
    });
    setRejectingId(null);
    setRejectionReason('');
    qc.invalidateQueries({ queryKey: ['admin-pending-users'] });
  };

  const suspendUser = async (id: string) => {
    await api.patch(`/admin/users/${id}/suspend`);
    qc.invalidateQueries({ queryKey: ['admin-pending-users'] });
  };

  const list = data?.[tab] || [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold">Operational Approval Management</h2>
        <p className="text-xs text-muted-foreground">
          Review, approve, reject, or suspend Collector and Recycling Center registrations.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { key: 'pending', label: `Pending (${data?.pending?.length ?? 0})`, icon: Clock },
            { key: 'approved', label: `Approved (${data?.approved?.length ?? 0})`, icon: CheckCircle2 },
            { key: 'rejected', label: `Rejected (${data?.rejected?.length ?? 0})`, icon: XCircle },
            { key: 'suspended', label: `Suspended (${data?.suspended?.length ?? 0})`, icon: ShieldAlert },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <Button
              key={t.key}
              size="sm"
              variant={tab === t.key ? 'primary' : 'outline'}
              onClick={() => setTab(t.key)}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </Button>
          );
        })}
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading operational accounts...</p>
      ) : list.length === 0 ? (
        <EmptyState
          icon={UserCheck}
          title={`No ${tab} accounts`}
          description="Operational collector and recycling center registrations appear here."
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {list.map((u: any) => (
            <Card key={u.id} className="p-5 space-y-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold">{u.fullName}</p>
                  <p className="text-xs text-muted-foreground">
                    {u.email} • {u.phone || 'No phone'}
                  </p>
                </div>
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-muted">
                  {u.role.replace(/_/g, ' ')}
                </span>
              </div>

              {u.collector && (
                <div className="text-xs text-muted-foreground space-y-0.5 border-t border-border pt-2">
                  <p>Vehicle: {u.collector.vehicleType} ({u.collector.maxCapacityKg} kg)</p>
                  <p>Service Area: {u.collector.serviceArea}</p>
                </div>
              )}

              {u.recyclingCenter && (
                <div className="text-xs text-muted-foreground space-y-0.5 border-t border-border pt-2">
                  <p>Center: {u.recyclingCenter.centerName}</p>
                  <p>License: {u.recyclingCenter.registrationNumber}</p>
                  <p>
                    Location: {u.recyclingCenter.address}, {u.recyclingCenter.city},{' '}
                    {u.recyclingCenter.state}
                  </p>
                </div>
              )}

              {u.rejectionReason && (
                <p className="text-xs text-red-600">Rejection reason: {u.rejectionReason}</p>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-border text-xs">
                <span className="text-muted-foreground">
                  Applied {new Date(u.createdAt).toLocaleDateString()}
                </span>
                <div className="flex gap-2">
                  {tab === 'pending' && (
                    <>
                      <Button size="sm" onClick={() => approveUser(u.id)}>
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => setRejectingId(u.id)}
                      >
                        Reject
                      </Button>
                    </>
                  )}
                  {tab === 'approved' && (
                    <Button size="sm" variant="destructive" onClick={() => suspendUser(u.id)}>
                      Suspend
                    </Button>
                  )}
                  {(tab === 'rejected' || tab === 'suspended') && (
                    <Button size="sm" onClick={() => approveUser(u.id)}>
                      Re-Approve
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {rejectingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md p-6 space-y-4">
            <h3 className="font-bold text-lg">Reject Application</h3>
            <form onSubmit={submitReject} className="space-y-3">
              <Input
                required
                placeholder="Enter rejection reason (visible to applicant)"
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setRejectingId(null);
                    setRejectionReason('');
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="destructive">
                  Confirm Rejection
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
