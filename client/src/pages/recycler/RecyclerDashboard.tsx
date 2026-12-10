import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Factory, QrCode, Recycle, Scale } from 'lucide-react';
import { api } from '../../services/api';
import { Button, Card, Input, StatCard } from '../../components/ui/Primitives';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { QRScannerModal } from '../../components/shared/QRScannerModal';

export function RecyclerDashboard() {
  const qc = useQueryClient();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [activeBatch, setActiveBatch] = useState<any>(null);
  const [receiveWeight, setReceiveWeight] = useState('');
  const [recycledKg, setRecycledKg] = useState('');
  const [rejectedKg, setRejectedKg] = useState('0');
  const [lossKg, setLossKg] = useState('0');
  const [confirmedCat, setConfirmedCat] = useState('PET');
  const [regenStage, setRegenStage] = useState('CLEANING_WASHING');
  const [outputMaterial, setOutputMaterial] = useState('PET_FLAKES');
  const [msg, setMsg] = useState('');

  const { data: center, isLoading } = useQuery({
    queryKey: ['recycler-dashboard'],
    queryFn: async () => (await api.get('/recycling/dashboard')).data.data,
  });

  if (isLoading) return <p className="text-sm">Loading recycling center portal...</p>;

  if (!center?.isApproved) {
    return (
      <Card className="p-8 text-center max-w-lg mx-auto space-y-2">
        <Factory className="w-10 h-10 mx-auto text-amber-500" />
        <h2 className="text-xl font-bold">Pending Administrator Approval</h2>
        <p className="text-sm text-muted-foreground">
          Your recycling center is awaiting administrator verification.
        </p>
      </Card>
    );
  }

  const handleScan = async (tokenOrBatch: string) => {
    setMsg('');
    try {
      const res = await api.post('/waste/scan-qr', { qrToken: tokenOrBatch });
      const b = res.data.data;
      setActiveBatch(b);
      setReceiveWeight(String(b.collectedWeightKg || b.estimatedWeightKg));
      setConfirmedCat(b.plasticType?.code || 'PET');
    } catch (err: any) {
      setMsg(err.response?.data?.message || 'Scan failed');
    }
  };

  const receiveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBatch) return;
    try {
      const res = await api.post(`/recycling/receive/${activeBatch.id}`, {
        receivedWeightKg: Number(receiveWeight),
        confirmedCategory: confirmedCat,
        accept: true,
      });
      setActiveBatch(res.data.data);
      setMsg(`Batch ${activeBatch.batchNumber} received (${receiveWeight} kg). Ready for recycling verification.`);
      qc.invalidateQueries({ queryKey: ['recycler-dashboard'] });
    } catch (err: any) {
      setMsg(err.response?.data?.message || 'Receipt failed');
    }
  };

  const verifyRecycling = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBatch) return;
    try {
      const res = await api.post(`/recycling/verify/${activeBatch.id}`, {
        confirmedCategory: confirmedCat,
        recycledWeightKg: Number(recycledKg),
        rejectedWeightKg: Number(rejectedKg),
        processingLossKg: Number(lossKg),
      });
      const cert = res.data.data.certificate?.certificateNumber;
      setMsg(
        `Mass balance verified and recycling completed!${cert ? ` Certificate: ${cert}` : ''}`
      );
      setActiveBatch(null);
      qc.invalidateQueries({ queryKey: ['recycler-dashboard'] });
    } catch (err: any) {
      setMsg(err.response?.data?.message || 'Verification failed');
    }
  };

  const recordRegenStage = async () => {
    if (!activeBatch) return;
    await api.post(`/regeneration/process/${activeBatch.id}`, { stage: regenStage });
    setMsg(`Recorded regeneration stage: ${regenStage.replace(/_/g, ' ')}`);
  };

  const createRegenPassport = async () => {
    if (!activeBatch || !recycledKg) return;
    const res = await api.post('/regeneration/output-batch', {
      inputPlasticCategory: confirmedCat,
      outputMaterialType: outputMaterial,
      outputWeightKg: Number(recycledKg),
      rejectedWeightKg: Number(rejectedKg || 0),
      processingLossKg: Number(lossKg || 0),
      inputs: [
        {
          wasteBatchId: activeBatch.id,
          contributedWeightKg: Number(activeBatch.receivedWeightKg || recycledKg),
        },
      ],
    });
    setMsg(`Recycled Material Passport issued: ${res.data.data.outputBatchNumber}`);
  };

  const totalRecycled = (center.inventories || []).reduce(
    (acc: number, inv: any) => acc + Number(inv.totalRecycledKg),
    0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{center.centerName}</h2>
          <p className="text-xs text-muted-foreground">
            {center.city}, {center.state} • Supported: {center.supportedPlastics?.join(', ')}
          </p>
        </div>
        <Button onClick={() => setScannerOpen(true)}>
          <QrCode className="w-4 h-4" /> Scan Incoming Batch QR
        </Button>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-[#22C55E]/15 text-[#172D23] dark:text-[#A3E635] text-xs font-semibold">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Storage Used"
          value={`${center.currentStorageKg} / ${center.storageCapacityKg} kg`}
          icon={Factory}
        />
        <StatCard
          title="Daily Processing Cap"
          value={`${center.dailyCapacityKg} kg`}
          icon={Scale}
        />
        <StatCard
          title="Total Verified Recycled"
          value={`${totalRecycled.toFixed(2)} kg`}
          icon={Recycle}
          accent
        />
      </div>

      {activeBatch && (
        <Card className="p-5 border-2 border-[#22C55E] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold">Active Batch: {activeBatch.batchNumber}</h3>
            <StatusBadge status={activeBatch.status} />
          </div>

          {['COLLECTED', 'IN_TRANSIT', 'CLASSIFIED'].includes(activeBatch.status) ? (
            <form onSubmit={receiveBatch} className="grid sm:grid-cols-3 gap-3">
              <Input
                type="number"
                step="0.01"
                required
                placeholder="Actual Received Weight (kg)"
                value={receiveWeight}
                onChange={(e) => setReceiveWeight(e.target.value)}
              />
              <select
                value={confirmedCat}
                onChange={(e) => setConfirmedCat(e.target.value)}
                className="h-10 rounded-xl border border-input bg-background px-3 text-sm"
              >
                {['PET', 'HDPE', 'PVC', 'LDPE', 'PP', 'PS', 'OTHER'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <Button type="submit">Confirm Receipt</Button>
            </form>
          ) : (
            <form onSubmit={verifyRecycling} className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Mass Balance Equation: Received ({activeBatch.receivedWeightKg} kg) = Recycled +
                Rejected + Processing Loss + Remaining
              </p>
              <div className="grid sm:grid-cols-4 gap-3">
                <Input
                  type="number"
                  step="0.01"
                  required
                  placeholder="Recycled (kg)"
                  value={recycledKg}
                  onChange={(e) => setRecycledKg(e.target.value)}
                />
                <Input
                  type="number"
                  step="0.01"
                  required
                  placeholder="Rejected (kg)"
                  value={rejectedKg}
                  onChange={(e) => setRejectedKg(e.target.value)}
                />
                <Input
                  type="number"
                  step="0.01"
                  required
                  placeholder="Processing Loss (kg)"
                  value={lossKg}
                  onChange={(e) => setLossKg(e.target.value)}
                />
                <Button type="submit">Verify &amp; Issue Certificate</Button>
              </div>
              <div className="pt-3 border-t border-border grid sm:grid-cols-4 gap-2 items-center">
                <select
                  value={regenStage}
                  onChange={(e) => setRegenStage(e.target.value)}
                  className="h-9 rounded-xl border border-input bg-background px-2 text-xs"
                >
                  {[
                    'WASTE_RECEIVED',
                    'PLASTIC_SEGREGATION',
                    'CLEANING_WASHING',
                    'SHREDDING',
                    'FLAKE_PRODUCTION',
                    'MELTING_EXTRUSION',
                    'PELLET_GRANULE_PRODUCTION',
                    'QUALITY_VERIFICATION',
                  ].map((s) => (
                    <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
                  ))}
                </select>
                <Button type="button" size="sm" variant="outline" onClick={recordRegenStage}>
                  Log Stage
                </Button>
                <select
                  value={outputMaterial}
                  onChange={(e) => setOutputMaterial(e.target.value)}
                  className="h-9 rounded-xl border border-input bg-background px-2 text-xs"
                >
                  <option value="PET_FLAKES">PET Flakes</option>
                  <option value="HDPE_GRANULES">HDPE Granules</option>
                  <option value="PP_PELLETS">PP Pellets</option>
                  <option value="LDPE_GRANULES">LDPE Granules</option>
                </select>
                <Button type="button" size="sm" variant="secondary" onClick={createRegenPassport}>
                  Issue Regen Passport
                </Button>
              </div>
            </form>
          )}
        </Card>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        <Card className="p-5 space-y-3">
          <h3 className="font-bold text-sm">Plastic Inventory</h3>
          <div className="space-y-2">
            {(center.inventories || []).map((inv: any) => (
              <div key={inv.id} className="p-3 rounded-xl border border-border flex justify-between text-xs">
                <span className="font-bold">{inv.plasticType?.code}</span>
                <span>Available: {inv.availableWeightKg} kg • Recycled: {inv.totalRecycledKg} kg</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <h3 className="font-bold text-sm">Assigned & Incoming Batches</h3>
          <div className="space-y-2">
            {(center.assignedBatches || []).map((b: any) => (
              <div key={b.id} className="p-3 rounded-xl border border-border flex items-center justify-between text-xs">
                <div>
                  <p className="font-mono font-bold">{b.batchNumber}</p>
                  <p className="text-muted-foreground">{b.plasticType?.code} • {b.estimatedWeightKg} kg</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={b.status} />
                  {['IN_TRANSIT', 'RECEIVED', 'PROCESSING', 'PARTIALLY_RECYCLED'].includes(b.status) && (
                    <Button size="sm" variant="outline" onClick={() => handleScan(b.batchNumber)}>
                      Process
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <QRScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleScan}
      />
    </div>
  );
}
