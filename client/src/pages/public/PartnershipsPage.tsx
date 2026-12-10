import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, CheckCircle2, Leaf } from 'lucide-react';
import { api } from '../../services/api';
import { Button, Card, Input } from '../../components/ui/Primitives';

export function PartnershipsPage() {
  const [form, setForm] = useState({
    businessName: '',
    partnerCategory: 'RECYCLING_FACTORY',
    contactPerson: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    district: '',
    state: '',
    postalCode: '',
    regulatoryDocRef: '',
    serviceArea: '',
    dailyCapacityKg: '',
    vehicleCount: '',
  });
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/partnerships/apply', {
        ...form,
        dailyCapacityKg: form.dailyCapacityKg ? Number(form.dailyCapacityKg) : undefined,
        vehicleCount: form.vehicleCount ? Number(form.vehicleCount) : undefined,
      });
      setSubmitted(true);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Submission failed');
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/80 px-6 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 font-bold text-lg">
          <Leaf className="w-5 h-5 text-[#22C55E]" /> EcoTrace AI
        </Link>
        <Link to="/ecomap">
          <Button size="sm" variant="outline">Back to EcoMap</Button>
        </Link>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-10">
        {submitted ? (
          <Card className="p-8 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 mx-auto text-[#22C55E]" />
            <h1 className="text-2xl font-bold">Partnership Application Submitted</h1>
            <p className="text-sm text-muted-foreground">
              Our administrators will review your regulatory credentials and service area before
              activating operational access.
            </p>
          </Card>
        ) : (
          <Card className="p-6 space-y-5">
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-[#22C55E]" />
              <h1 className="text-xl font-bold">Municipal &amp; Business Partnership Onboarding</h1>
            </div>
            {error && <p className="text-xs text-red-600">{error}</p>}
            <form onSubmit={handleSubmit} className="space-y-3">
              <select
                value={form.partnerCategory}
                onChange={(e) => setForm({ ...form, partnerCategory: e.target.value })}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="MUNICIPAL_AUTHORITY">Municipal Authority</option>
                <option value="GRAM_PANCHAYAT">Gram Panchayat</option>
                <option value="SCRAP_DEALER">Scrap Dealer</option>
                <option value="PRIVATE_COLLECTOR_BUSINESS">Private Waste Collection Business</option>
                <option value="RECYCLING_FACTORY">Recycling Factory</option>
                <option value="REGENERATION_MANUFACTURER">Plastic Regeneration Manufacturer</option>
              </select>
              <Input
                required
                placeholder="Organization / Business Name"
                value={form.businessName}
                onChange={(e) => setForm({ ...form, businessName: e.target.value })}
              />
              <div className="grid sm:grid-cols-2 gap-3">
                <Input
                  required
                  placeholder="Contact Person"
                  value={form.contactPerson}
                  onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                />
                <Input
                  type="email"
                  required
                  placeholder="Contact Email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <Input
                required
                placeholder="Street Address"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
              <div className="grid sm:grid-cols-3 gap-3">
                <Input
                  required
                  placeholder="City"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                />
                <Input
                  placeholder="District"
                  value={form.district}
                  onChange={(e) => setForm({ ...form, district: e.target.value })}
                />
                <Input
                  required
                  placeholder="State"
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <Input
                  required
                  placeholder="Service Area (e.g. Nandyal & Kurnool)"
                  value={form.serviceArea}
                  onChange={(e) => setForm({ ...form, serviceArea: e.target.value })}
                />
                <Input
                  placeholder="CPCB / APPCB / Municipal License Ref"
                  value={form.regulatoryDocRef}
                  onChange={(e) => setForm({ ...form, regulatoryDocRef: e.target.value })}
                />
              </div>
              <Button type="submit" className="w-full">Submit Partnership Application</Button>
            </form>
          </Card>
        )}
      </main>
    </div>
  );
}
