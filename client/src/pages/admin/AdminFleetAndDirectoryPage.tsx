import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Database, Factory, Recycle, Truck } from 'lucide-react';
import { api } from '../../services/api';
import { Button, Card, Input } from '../../components/ui/Primitives';

export function AdminFleetAndDirectoryPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'facilities' | 'fleet' | 'partners' | 'regen' | 'sources'>('facilities');
  const [msg, setMsg] = useState('');
  const [csvText, setCsvText] = useState('');
  const [csvSourceName, setCsvSourceName] = useState('CPCB_CSV_DIRECTORY');
  const [vehicleForm, setVehicleForm] = useState({
    registrationNumber: '',
    vehicleType: 'MUNICIPAL_VAN',
    maxLoadKg: '500',
    serviceArea: '',
    driverName: '',
    driverLicense: '',
  });

  const { data: facilitiesData } = useQuery({
    queryKey: ['admin-facilities'],
    queryFn: async () => (await api.get('/facilities?radiusKm=250')).data.data,
  });

  const { data: vehicles } = useQuery({
    queryKey: ['admin-vehicles'],
    queryFn: async () => (await api.get('/fleet/vehicles')).data.data,
  });

  const { data: partners } = useQuery({
    queryKey: ['admin-partnerships'],
    queryFn: async () => (await api.get('/partnerships')).data.data,
  });

  const { data: regenBatches } = useQuery({
    queryKey: ['admin-regen'],
    queryFn: async () => (await api.get('/regeneration/output-batches')).data.data,
  });

  const { data: sourcesData, refetch: refetchSources } = useQuery({
    queryKey: ['admin-facility-sources'],
    queryFn: async () => (await api.get('/facilities/sources')).data.data,
    enabled: tab === 'sources',
  });

  const importInitialFacilities = async () => {
    setMsg('');
    const res = await api.post('/facilities/import-initial');
    setMsg(`Imported ${res.data.data.importedCount} facilities (skipped ${res.data.data.skippedCount} duplicates).`);
    qc.invalidateQueries({ queryKey: ['admin-facilities'] });
  };

  const verifyFacility = async (id: string, status: 'VERIFIED_PARTNER' | 'VERIFIED_EXTERNAL') => {
    await api.patch(`/facilities/${id}/verify`, {
      verificationStatus: status,
      isActivePartner: status === 'VERIFIED_PARTNER',
    });
    qc.invalidateQueries({ queryKey: ['admin-facilities'] });
  };

  const registerVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post('/fleet/vehicles', {
      ...vehicleForm,
      maxLoadKg: Number(vehicleForm.maxLoadKg),
    });
    setVehicleForm({
      registrationNumber: '',
      vehicleType: 'MUNICIPAL_VAN',
      maxLoadKg: '500',
      serviceArea: '',
      driverName: '',
      driverLicense: '',
    });
    qc.invalidateQueries({ queryKey: ['admin-vehicles'] });
  };

  const reviewPartner = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    await api.patch(`/partnerships/${id}/review`, {
      status,
      ...(status === 'REJECTED' ? { rejectionReason: 'Incomplete regulatory documentation' } : {}),
    });
    qc.invalidateQueries({ queryKey: ['admin-partnerships'] });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={tab === 'facilities' ? 'primary' : 'outline'} onClick={() => setTab('facilities')}>
          <Factory className="w-4 h-4" /> Real-World Facilities
        </Button>
        <Button size="sm" variant={tab === 'fleet' ? 'primary' : 'outline'} onClick={() => setTab('fleet')}>
          <Truck className="w-4 h-4" /> Collection Fleet &amp; GPS
        </Button>
        <Button size="sm" variant={tab === 'partners' ? 'primary' : 'outline'} onClick={() => setTab('partners')}>
          <Building2 className="w-4 h-4" /> Partner Approvals
        </Button>
        <Button size="sm" variant={tab === 'regen' ? 'primary' : 'outline'} onClick={() => setTab('regen')}>
          <Recycle className="w-4 h-4" /> Recycled Material Inventory
        </Button>
        <Button size="sm" variant={tab === 'sources' ? 'primary' : 'outline'} onClick={() => setTab('sources')}>
          <Database className="w-4 h-4" /> Data Sources
        </Button>
      </div>

      {msg && <div className="p-3 rounded-xl bg-[#22C55E]/15 text-xs font-semibold">{msg}</div>}

      {tab === 'facilities' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-bold">Facility Directory &amp; Verification</h3>
            <Button size="sm" onClick={importInitialFacilities}>
              Import 12 Nandyal &amp; Kurnool Facilities
            </Button>
          </div>
          <div className="grid md:grid-cols-2 gap-3">
            {(facilitiesData?.facilities || []).map((f: any) => (
              <Card key={f.id} className="p-4 space-y-2 text-xs">
                <div className="flex justify-between font-bold text-sm">
                  <span>{f.name}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-muted">
                    {f.verificationStatus}
                  </span>
                </div>
                <p className="text-muted-foreground">
                  {f.category.replace(/_/g, ' ')} • {f.recoveryClassification.replace(/_/g, ' ')}
                </p>
                <p>{[f.address, f.city, f.district, f.state, f.postalCode].filter(Boolean).join(', ')}</p>
                {f.verificationStatus === 'PENDING_VERIFICATION' && (
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" onClick={() => verifyFacility(f.id, 'VERIFIED_PARTNER')}>
                      Onboard Active Partner
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => verifyFacility(f.id, 'VERIFIED_EXTERNAL')}>
                      Verify External Listing
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        </div>
      )}

      {tab === 'fleet' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <Card className="p-5 space-y-3">
            <h3 className="font-bold text-sm">Register Collection Vehicle</h3>
            <form onSubmit={registerVehicle} className="space-y-2.5">
              <Input
                required
                placeholder="Registration Number (e.g. AP21TR1234)"
                value={vehicleForm.registrationNumber}
                onChange={(e) => setVehicleForm({ ...vehicleForm, registrationNumber: e.target.value })}
              />
              <select
                value={vehicleForm.vehicleType}
                onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleType: e.target.value })}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="MUNICIPAL_VAN">Municipal Collection Van</option>
                <option value="PRIVATE_VAN">Private Collection Van</option>
                <option value="MINI_TRUCK">Mini Truck</option>
                <option value="ELECTRIC_VEHICLE">Electric Collection Vehicle</option>
                <option value="COLLECTION_AUTO">Collection Auto</option>
                <option value="COMMERCIAL_TRUCK">Commercial Truck</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="number"
                  required
                  placeholder="Max Load (kg)"
                  value={vehicleForm.maxLoadKg}
                  onChange={(e) => setVehicleForm({ ...vehicleForm, maxLoadKg: e.target.value })}
                />
                <Input
                  required
                  placeholder="Service Area (e.g. Nandyal)"
                  value={vehicleForm.serviceArea}
                  onChange={(e) => setVehicleForm({ ...vehicleForm, serviceArea: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  placeholder="Driver Name"
                  value={vehicleForm.driverName}
                  onChange={(e) => setVehicleForm({ ...vehicleForm, driverName: e.target.value })}
                />
                <Input
                  placeholder="Driver License No."
                  value={vehicleForm.driverLicense}
                  onChange={(e) => setVehicleForm({ ...vehicleForm, driverLicense: e.target.value })}
                />
              </div>
              <Button type="submit" className="w-full">Register Vehicle</Button>
            </form>
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="font-bold text-sm">Active Fleet &amp; Live GPS Status</h3>
            <div className="space-y-2">
              {(vehicles || []).map((v: any) => (
                <div key={v.id} className="p-3 rounded-xl border border-border text-xs space-y-1">
                  <div className="flex justify-between font-bold">
                    <span>{v.registrationNumber} ({v.vehicleType.replace(/_/g, ' ')})</span>
                    <span className={v.gpsTrackingActive ? 'text-[#22C55E]' : 'text-muted-foreground'}>
                      {v.gpsTrackingActive ? 'GPS LIVE' : 'GPS IDLE'}
                    </span>
                  </div>
                  <p className="text-muted-foreground">
                    Area: {v.serviceArea} • Load: {v.currentLoadKg}/{v.maxLoadKg} kg
                  </p>
                  {v.lastKnownLat && (
                    <p className="text-[11px]">
                      Last GPS: {v.lastKnownLat}, {v.lastKnownLng} (
                      {v.lastLocationAt ? new Date(v.lastLocationAt).toLocaleString() : ''})
                    </p>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'partners' && (
        <div className="grid md:grid-cols-2 gap-4">
          {(partners || []).map((p: any) => (
            <Card key={p.id} className="p-4 space-y-2 text-xs">
              <div className="flex justify-between font-bold text-sm">
                <span>{p.businessName}</span>
                <span>{p.status}</span>
              </div>
              <p className="text-muted-foreground">
                {p.partnerCategory.replace(/_/g, ' ')} • {p.city}, {p.state}
              </p>
              <p>Contact: {p.contactPerson} ({p.email})</p>
              {p.status === 'PENDING' && (
                <div className="flex gap-2 pt-1">
                  <Button size="sm" onClick={() => reviewPartner(p.id, 'APPROVED')}>Approve</Button>
                  <Button size="sm" variant="destructive" onClick={() => reviewPartner(p.id, 'REJECTED')}>Reject</Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {tab === 'regen' && (
        <div className="grid md:grid-cols-2 gap-4">
          {(regenBatches || []).map((r: any) => (
            <Card key={r.id} className="p-4 space-y-1.5 text-xs">
              <div className="flex justify-between font-bold text-sm">
                <span className="font-mono">{r.outputBatchNumber}</span>
                <span className="text-[#22C55E]">{r.outputMaterialType}</span>
              </div>
              <p>
                Input: {r.totalInputWeightKg} kg ({r.inputPlasticCategory}) → Output: {r.outputWeightKg} kg
              </p>
              <p className="text-muted-foreground">
                Linked Input Batches: {r.inputs?.length || 0} • Dispatches: {r.dispatches?.length || 0}
              </p>
            </Card>
          ))}
        </div>
      )}

      {tab === 'sources' && (
        <div className="space-y-4">
          <div className="grid md:grid-cols-3 gap-4">
            {(sourcesData?.sources || []).map((s: any) => (
              <Card key={s.sourceName} className="p-4 space-y-1.5 text-xs">
                <div className="flex items-center justify-between font-bold text-sm">
                  <span>{s.sourceName}</span>
                  <span className={s.apiAvailable ? 'text-[#22C55E]' : 'text-amber-600'}>
                    {s.apiAvailable ? 'API Ready' : 'Manual CSV'}
                  </span>
                </div>
                <p className="text-muted-foreground break-all">{s.sourceUrl}</p>
                <p>Imported: {s.importedCount} • Status: {s.verificationStatus}</p>
                <p className="text-muted-foreground">
                  Last Sync: {s.lastSyncAt ? new Date(s.lastSyncAt).toLocaleString() : 'Never'}
                </p>
              </Card>
            ))}
          </div>

          <Card className="p-5 space-y-3">
            <h3 className="font-bold text-sm">CPCB / SPCB Directory CSV Import</h3>
            <p className="text-xs text-muted-foreground">
              Paste CSV lines in format: <code>name,category,address,city,district,state,postalCode,permitNumber</code>
            </p>
            <Input
              value={csvSourceName}
              onChange={(e) => setCsvSourceName(e.target.value)}
              placeholder="Source name (e.g. CPCB_EWASTE_2026)"
            />
            <textarea
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              rows={5}
              className="w-full rounded-xl border border-input bg-background p-3 text-xs font-mono"
              placeholder="Example Recycler,EWASTE_RECYCLING_CENTER,Industrial Estate,Nandyal,Nandyal,Andhra Pradesh,518502,APPCB-123"
            />
            <Button
              size="sm"
              onClick={async () => {
                const lines = csvText
                  .split('\n')
                  .map((l) => l.trim())
                  .filter(Boolean);
                const rows = lines.map((line) => {
                  const [name, category, address, city, district, state, postalCode, permitNumber] =
                    line.split(',').map((c) => c?.trim() || undefined);
                  return {
                    name: name || 'Unnamed Facility',
                    category: (category as any) || 'PLASTIC_RECYCLING_FACTORY',
                    address: address || city || 'India',
                    city,
                    district,
                    state,
                    postalCode,
                    permitNumber,
                  };
                });
                const res = await api.post('/facilities/import-csv', {
                  sourceName: csvSourceName,
                  rows,
                });
                setMsg(
                  `CSV Import: ${res.data.data.importedCount} imported, ${res.data.data.duplicateCount} duplicates, ${res.data.data.failedCount} failed.`
                );
                setCsvText('');
                refetchSources();
                qc.invalidateQueries({ queryKey: ['admin-facilities'] });
              }}
              disabled={!csvText.trim()}
            >
              Import Directory Rows
            </Button>
          </Card>
        </div>
      )}
    </div>
  );
}
