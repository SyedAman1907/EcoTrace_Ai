import { useState } from 'react';
import { Camera, Download, Printer, Sparkles, Upload } from 'lucide-react';
import { api } from '../../services/api';
import { AIClassificationResult, WasteBatch } from '../../types';
import { Button, Card, Input } from '../../components/ui/Primitives';

const CATEGORIES = ['PET', 'HDPE', 'PVC', 'LDPE', 'PP', 'PS', 'OTHER'];

export function RegisterWastePage() {
  const [files, setFiles] = useState<File[]>([]);
  const [aiResult, setAiResult] = useState<AIClassificationResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createdBatch, setCreatedBatch] = useState<WasteBatch | null>(null);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    title: '',
    description: '',
    plasticCode: 'PET',
    estimatedWeightKg: '',
    itemCount: '',
    deliveryMode: 'PICKUP' as 'PICKUP' | 'SELF_DELIVERY',
    pickupAddress: '',
    pickupCity: '',
    preferredPickupAt: '',
    isCleanSegregated: true,
    aiCorrectionNotes: '',
  });

  const handleFiles = async (selected: FileList | null) => {
    if (!selected || selected.length === 0) return;
    const arr = Array.from(selected).slice(0, 5);
    setFiles(arr);

    // Run preliminary AI classification on first image
    setAnalyzing(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('image', arr[0]);
      const res = await api.post('/classification/analyze', fd);
      const analysis: AIClassificationResult = res.data.data;
      setAiResult(analysis);
      if (CATEGORIES.includes(analysis.predictedCategory)) {
        setForm((prev) => ({ ...prev, plasticCode: analysis.predictedCategory }));
      }
    } catch {
      setAiResult(null);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const fd = new FormData();
      files.forEach((f) => fd.append('images', f));
      fd.append('title', form.title || `${form.plasticCode} Plastic Batch`);
      if (form.description) fd.append('description', form.description);
      fd.append('plasticCode', form.plasticCode);
      fd.append('estimatedWeightKg', form.estimatedWeightKg);
      if (form.itemCount) fd.append('itemCount', form.itemCount);
      fd.append('deliveryMode', form.deliveryMode);
      if (form.pickupAddress) fd.append('pickupAddress', form.pickupAddress);
      if (form.pickupCity) fd.append('pickupCity', form.pickupCity);
      if (form.preferredPickupAt) fd.append('preferredPickupAt', form.preferredPickupAt);
      fd.append('isCleanSegregated', String(form.isCleanSegregated));
      if (aiResult && aiResult.predictedCategory !== form.plasticCode) {
        fd.append('aiOverrideCategory', form.plasticCode);
        fd.append('aiCorrectionNotes', form.aiCorrectionNotes || 'Contributor manual resin confirmation');
      }

      const res = await api.post('/waste', fd);
      setCreatedBatch(res.data.data.batch);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to register waste batch');
    } finally {
      setSubmitting(false);
    }
  };

  if (createdBatch) {
    return (
      <Card className="max-w-xl mx-auto p-6 text-center space-y-5">
        <h2 className="text-2xl font-bold text-[#22C55E]">Digital Waste Passport Created</h2>
        <p className="text-sm text-muted-foreground">
          Attach or print this QR label for your waste batch. No personal data is encoded inside the QR.
        </p>
        <div className="p-4 rounded-2xl bg-[#F5F7F2] text-[#172D23] inline-block mx-auto border border-border">
          {createdBatch.qrCode?.qrDataUrl && (
            <img
              src={createdBatch.qrCode.qrDataUrl}
              alt={createdBatch.batchNumber}
              className="w-52 h-52 mx-auto"
            />
          )}
          <p className="font-mono font-bold text-lg mt-2">{createdBatch.batchNumber}</p>
          <p className="text-xs">
            {createdBatch.plasticType?.code || form.plasticCode} • {createdBatch.estimatedWeightKg} kg
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          {createdBatch.qrCode?.qrDataUrl && (
            <a
              href={createdBatch.qrCode.qrDataUrl}
              download={`${createdBatch.batchNumber}-qr.png`}
            >
              <Button variant="secondary">
                <Download className="w-4 h-4" /> Download QR
              </Button>
            </a>
          )}
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="w-4 h-4" /> Print Label
          </Button>
          <Button
            onClick={() => {
              setCreatedBatch(null);
              setFiles([]);
              setAiResult(null);
            }}
          >
            Register Another
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h2 className="text-xl font-bold">Register Plastic Waste</h2>
        <p className="text-xs text-muted-foreground">
          Upload photos for advisory AI resin triage, confirm the category, and generate a QR passport.
        </p>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-500/10 text-red-600 text-xs">{error}</div>}

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card className="p-5 space-y-4">
          <label className="block border-2 border-dashed border-border rounded-2xl p-6 text-center cursor-pointer hover:bg-muted/40 transition-colors">
            <Upload className="w-7 h-7 mx-auto text-[#22C55E] mb-2" />
            <p className="text-sm font-medium">
              Drag & drop waste photos or click to upload (up to 5 images)
            </p>
            <p className="text-xs text-muted-foreground mt-1">JPEG, PNG, WebP up to 5MB each</p>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
          </label>

          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium px-3 py-2 rounded-xl border border-border cursor-pointer hover:bg-muted">
              <Camera className="w-4 h-4 text-[#22C55E]" /> Capture with Camera
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => handleFiles(e.target.files)}
              />
            </label>
            {files.length > 0 && (
              <span className="text-xs text-muted-foreground">{files.length} image(s) selected</span>
            )}
          </div>

          {analyzing && (
            <div className="p-3 rounded-xl bg-muted text-xs flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#22C55E] animate-spin" />
              Running Gemini Vision advisory classification...
            </div>
          )}

          {aiResult && (
            <div className="p-4 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/5 space-y-2 text-xs">
              <div className="flex items-center justify-between font-semibold">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#22C55E]" />
                  AI Suggestion: {aiResult.predictedCategory}
                </span>
                <span>
                  {aiResult.confidenceScore !== null
                    ? `Confidence: ${(aiResult.confidenceScore * 100).toFixed(0)}%`
                    : aiResult.serviceAvailable
                      ? 'Unscored'
                      : 'Manual Fallback'}
                </span>
              </div>
              <p className="text-muted-foreground">{aiResult.recyclingRecommendations}</p>
              <p className="text-[11px] italic text-amber-600 dark:text-amber-400">
                {aiResult.advisoryNotice}
              </p>
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Confirmed Plastic Category (Resin 1–7)</label>
              <select
                value={form.plasticCode}
                onChange={(e) => setForm({ ...form, plasticCode: e.target.value })}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Estimated Weight (kg)</label>
              <Input
                type="number"
                step="0.01"
                min="0.1"
                required
                placeholder="e.g. 10"
                value={form.estimatedWeightKg}
                onChange={(e) => setForm({ ...form, estimatedWeightKg: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Batch Title</label>
              <Input
                placeholder="e.g. Clean PET Water Bottles"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Item Count (optional)</label>
              <Input
                type="number"
                min="1"
                placeholder="e.g. 45"
                value={form.itemCount}
                onChange={(e) => setForm({ ...form, itemCount: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">Delivery Mode</label>
            <div className="grid grid-cols-2 gap-3">
              {(['PICKUP', 'SELF_DELIVERY'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setForm({ ...form, deliveryMode: mode })}
                  className={`py-2.5 px-4 rounded-xl border text-xs font-semibold ${
                    form.deliveryMode === mode
                      ? 'bg-[#22C55E] text-white border-[#22C55E]'
                      : 'border-border hover:bg-muted'
                  }`}
                >
                  {mode === 'PICKUP' ? 'Request Collector Pickup' : 'Self-Delivery to Center'}
                </button>
              ))}
            </div>
          </div>

          {form.deliveryMode === 'PICKUP' && (
            <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-border">
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-medium">Collection Address</label>
                <Input
                  required
                  placeholder="Street address, landmark"
                  value={form.pickupAddress}
                  onChange={(e) => setForm({ ...form, pickupAddress: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">City</label>
                <Input
                  placeholder="Hyderabad"
                  value={form.pickupCity}
                  onChange={(e) => setForm({ ...form, pickupCity: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Preferred Pickup Date & Time</label>
                <Input
                  type="datetime-local"
                  value={form.preferredPickupAt}
                  onChange={(e) => setForm({ ...form, preferredPickupAt: e.target.value })}
                />
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={form.isCleanSegregated}
              onChange={(e) => setForm({ ...form, isCleanSegregated: e.target.checked })}
            />
            Items are rinsed, dried, and cleanly segregated by resin type (eligible for segregation bonus)
          </label>

          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting ? 'Generating Digital Waste Passport...' : 'Submit & Generate QR Passport'}
          </Button>
        </Card>
      </form>
    </div>
  );
}
