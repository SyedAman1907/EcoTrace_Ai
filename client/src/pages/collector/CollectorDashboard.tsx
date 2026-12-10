import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, MapPin, QrCode, Scale, Truck, WifiOff } from 'lucide-react';
import { api } from '../../services/api';
import { Button, Card, Input, StatCard } from '../../components/ui/Primitives';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { QRScannerModal } from '../../components/shared/QRScannerModal';

export function CollectorDashboard() {
  const qc = useQueryClient();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannedBatch, setScannedBatch] = useState<any>(null);
  const [measuredWeight, setMeasuredWeight] = useState('');
  const [verifiedCategory, setVerifiedCategory] = useState('PET');
  const [selectedCenterId, setSelectedCenterId] = useState('');
  const [msg, setMsg] = useState('');
  const [offlineQueue, setOfflineQueue] = useState<any[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('ecotrace_offline_scans') || '[]');
    } catch {
      return [];
    }
  });

  const { data: collector, isLoading } = useQuery({
    queryKey: ['collector-dashboard'],
    queryFn: async () => (await api.get('/collectors/dashboard')).data.data,
  });

  const { data: centers } = useQuery({
    queryKey: ['centers-list'],
    queryFn: async () => (await api.get('/recycling/centers')).data.data,
  });

  if (isLoading) return <p className="text-sm">Loading collector portal...</p>;

  if (!collector?.isApproved) {
    return (
      <Card className="p-8 text-center max-w-lg mx-auto space-y-2">
        <Truck className="w-10 h-10 mx-auto text-amber-500" />
        <h2 className="text-xl font-bold">Pending Administrator Approval</h2>
        <p className="text-sm text-muted-foreground">
          Your collector account is awaiting administrator verification before you can accept pickups.
        </p>
      </Card>
    );
  }

  const toggleAvailability = async () => {
    await api.patch('/collectors/availability', { isAvailable: !collector.isAvailable });
    qc.invalidateQueries({ queryKey: ['collector-dashboard'] });
  };

  const respond = async (assignmentId: string, accept: boolean) => {
    await api.post(`/collectors/assignments/${assignmentId}/respond`, { accept });
    qc.invalidateQueries({ queryKey: ['collector-dashboard'] });
  };

  const handleQRScan = async (tokenOrBatch: string) => {
    setMsg('');
    try {
      const res = await api.post('/waste/scan-qr', { qrToken: tokenOrBatch });
      const b = res.data.data;
      setScannedBatch(b);
      setVerifiedCategory(b.plasticType?.code || 'PET');
      setMeasuredWeight(String(b.estimatedWeightKg));
    } catch (err: any) {
      setMsg(err.response?.data?.message || 'QR scan failed');
    }
  };

  const confirmCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scannedBatch) return;

    const payload = {
      verifiedCategory,
      measuredWeightKg: Number(measuredWeight),
    };

    if (!navigator.onLine) {
      const next = [...offlineQueue, { batchId: scannedBatch.id, ...payload }];
      localStorage.setItem('ecotrace_offline_scans', JSON.stringify(next));
      setOfflineQueue(next);
      setMsg('Offline: collection queued safely for sync.');
      setScannedBatch(null);
      return;
    }

    try {
      await api.post(`/collectors/collect/${scannedBatch.id}`, payload);
      setMsg(`Collection verified for ${scannedBatch.batchNumber}!`);
      setScannedBatch(null);
      qc.invalidateQueries({ queryKey: ['collector-dashboard'] });
    } catch (err: any) {
      setMsg(err.response?.data?.message || 'Collection failed');
    }
  };

  const dispatchBatch = async (batchId: string) => {
    if (!selectedCenterId) {
      setMsg('Select a recycling center first');
      return;
    }
    await api.post(`/collectors/dispatch/${batchId}`, { recyclingCenterId: selectedCenterId });
    setMsg('Batch dispatched to recycling center!');
    qc.invalidateQueries({ queryKey: ['collector-dashboard'] });
  };

  const syncOfflineQueue = async () => {
    const remaining: any[] = [];
    for (const item of offlineQueue) {
      try {
        await api.post(`/collectors/collect/${item.batchId}`, { ...item, offlineSynced: true });
      } catch {
        remaining.push(item);
      }
    }
    localStorage.setItem('ecotrace_offline_scans', JSON.stringify(remaining));
    setOfflineQueue(remaining);
    qc.invalidateQueries({ queryKey: ['collector-dashboard'] });
  };

  const pendingAssignments = (collector.assignments || []).filter((a: any) =>
    ['PENDING', 'ACCEPTED'].includes(a.status)
  );
  const totalCollectedKg = (collector.collections || []).reduce(
    (acc: number, c: any) => acc + Number(c.measuredWeightKg),
    0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button onClick={() => setScannerOpen(true)}>
            <QrCode className="w-4 h-4" /> Scan Waste QR
          </Button>
          <Button variant="outline" onClick={toggleAvailability}>
            {collector.isAvailable ? 'Status: Available' : 'Status: Offline'}
          </Button>
        </div>
        {offlineQueue.length > 0 && (
          <Button variant="secondary" onClick={syncOfflineQueue}>
            <WifiOff className="w-4 h-4" /> Sync {offlineQueue.length} Offline Scan(s)
          </Button>
        )}
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-[#22C55E]/15 text-[#172D23] dark:text-[#A3E635] text-xs font-semibold">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Active Pickups" value={pendingAssignments.length} icon={MapPin} accent />
        <StatCard title="Completed Collections" value={collector.collections?.length || 0} icon={CheckCircle2} />
        <StatCard
          title="Total Collected"
          value={`${totalCollectedKg.toFixed(2)} kg`}
          subtitle={`Daily Target: ${collector.dailyTargetKg} kg`}
          icon={Scale}
        />
      </div>

      {scannedBatch && (
        <Card className="p-5 border-2 border-[#22C55E] space-y-4">
          <h3 className="font-bold">Verify Collection: {scannedBatch.batchNumber}</h3>
          <form onSubmit={confirmCollection} className="grid sm:grid-cols-3 gap-3">
            <select
              value={verifiedCategory}
              onChange={(e) => setVerifiedCategory(e.target.value)}
              className="h-10 rounded-xl border border-input bg-background px-3 text-sm"
            >
              {['PET', 'HDPE', 'PVC', 'LDPE', 'PP', 'PS', 'OTHER'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <Input
              type="number"
              step="0.01"
              required
              placeholder="Actual Measured Weight (kg)"
              value={measuredWeight}
              onChange={(e) => setMeasuredWeight(e.target.value)}
            />
            <Button type="submit">Confirm Collection</Button>
          </form>
        </Card>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        <Card className="p-5 space-y-3">
          <h3 className="font-bold text-sm">Assigned Pickup Requests</h3>
          <div className="space-y-3">
            {pendingAssignments.map((a: any) => (
              <div key={a.id} className="p-3.5 rounded-xl border border-border space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold">
                    {a.pickupRequest?.wasteBatch?.batchNumber}
                  </span>
                  <StatusBadge status={a.pickupRequest?.wasteBatch?.status} />
                </div>
                <p className="text-muted-foreground">
                  {a.pickupRequest?.address} • Est. {a.pickupRequest?.wasteBatch?.estimatedWeightKg} kg
                </p>
                {a.status === 'PENDING' && (
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => respond(a.id, true)}>Accept</Button>
                    <Button size="sm" variant="outline" onClick={() => respond(a.id, false)}>Reject</Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <h3 className="font-bold text-sm">Dispatch Collected Batches to Center</h3>
          <select
            value={selectedCenterId}
            onChange={(e) => setSelectedCenterId(e.target.value)}
            className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
          >
            <option value="">Select Target Recycling Center...</option>
            {(centers || []).map((c: any) => (
              <option key={c.id} value={c.id}>
                {c.centerName} ({c.city})
              </option>
            ))}
          </select>
          <div className="space-y-2">
            {(collector.collections || [])
              .filter((c: any) => c.wasteBatch?.status === 'COLLECTED')
              .map((c: any) => (
                <div key={c.id} className="p-3 rounded-xl border border-border flex items-center justify-between text-xs">
                  <span>
                    <strong>{c.wasteBatch.batchNumber}</strong> • {c.measuredWeightKg} kg
                  </span>
                  <Button size="sm" onClick={() => dispatchBatch(c.wasteBatchId)}>
                    Dispatch
                  </Button>
                </div>
              ))}
          </div>
        </Card>
      </div>

      <QRScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleQRScan}
      />
    </div>
  );
}
