import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import L from 'leaflet';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Download,
  Flashlight,
  Loader2,
  MapPin,
  Printer,
  QrCode,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { AIClassificationResult, WasteBatch } from '../../types';
import { Button, Card, Input } from '../../components/ui/Primitives';
import { attachConfiguredTileLayer } from '../../config/mapProvider';

const CATEGORIES = ['PET', 'HDPE', 'PVC', 'LDPE', 'PP', 'PS', 'OTHER'];
const EWASTE_CATEGORIES = [
  'MOBILE_PHONE',
  'LAPTOP',
  'DESKTOP_COMPUTER',
  'KEYBOARD',
  'CHARGER',
  'CABLE',
  'CIRCUIT_BOARD',
  'MONITOR',
  'TELEVISION',
  'SMALL_APPLIANCE',
  'BATTERY',
  'OTHER_EWASTE',
];

/**
 * Compresses large images client-side to <= 1024px max dimension and ~200-450 KB
 * while preserving visible resin identification symbols.
 */
async function compressForClassification(file: File): Promise<File> {
  if (file.size <= 250 * 1024) return file;
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 1024;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(file);
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) return resolve(file);
          resolve(new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.8
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

export function RegisterWastePage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [cameraActive, setCameraActive] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyzeAbortRef = useRef<AbortController | null>(null);

  const [aiResult, setAiResult] = useState<any>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdBatch, setCreatedBatch] = useState<WasteBatch | null>(null);
  const [error, setError] = useState('');

  // GPS & Reverse Geocoding states
  const [gpsStatus, setGpsStatus] = useState('');
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [detectingGps, setDetectingGps] = useState(false);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  const [form, setForm] = useState({
    title: '',
    description: '',
    wasteDomain: 'PLASTIC' as 'PLASTIC' | 'ELECTRONIC' | 'BATTERY' | 'MIXED',
    ewasteCategory: '',
    plasticCode: 'PET',
    weightValue: '',
    weightUnit: 'kg' as 'mg' | 'g' | 'kg',
    deliveryMode: 'PICKUP' as 'PICKUP' | 'SELF_DELIVERY',
    pickupAddress: user?.profile?.address || '',
    pickupCity: user?.profile?.city || '',
    pickupDistrict: user?.profile?.district || '',
    pickupState: user?.profile?.state || '',
    pickupPostalCode: user?.profile?.postalCode || '',
    pickupLat: user?.profile?.latitude ? String(user.profile.latitude) : '',
    pickupLng: user?.profile?.longitude ? String(user.profile.longitude) : '',
    preferredPickupAt: '',
    isCleanSegregated: true,
    aiCorrectionNotes: '',
  });

  useEffect(() => {
    if (!user?.profile) return;
    setForm((prev) => ({
      ...prev,
      pickupAddress: prev.pickupAddress || user.profile?.address || '',
      pickupCity: prev.pickupCity || user.profile?.city || '',
      pickupDistrict: prev.pickupDistrict || user.profile?.district || '',
      pickupState: prev.pickupState || user.profile?.state || '',
      pickupPostalCode: prev.pickupPostalCode || user.profile?.postalCode || '',
      pickupLat: prev.pickupLat || (user.profile?.latitude ? String(user.profile.latitude) : ''),
      pickupLng: prev.pickupLng || (user.profile?.longitude ? String(user.profile.longitude) : ''),
    }));
  }, [user?.profile]);

  const { data: rewardRules } = useQuery({
    queryKey: ['reward-rules'],
    queryFn: async () => (await api.get('/rewards/rules')).data.data,
    staleTime: 60_000,
  });

  const { data: recommendedFacilities } = useQuery({
    queryKey: ['recommended-facilities', form.pickupCity, form.plasticCode],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (form.pickupCity) params.set('city', form.pickupCity);
      if (form.plasticCode) params.set('plastic', form.plasticCode);
      if (form.pickupLat && form.pickupLng) {
        params.set('lat', form.pickupLat);
        params.set('lng', form.pickupLng);
      }
      return (await api.get(`/facilities/recommend?${params.toString()}`)).data.data;
    },
    enabled: step === 2,
  });

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
    setCameraActive(false);
  };

  useEffect(() => () => {
    stopCamera();
    if (analyzeAbortRef.current) analyzeAbortRef.current.abort();
  }, []);

  // Initialize / sync interactive pickup location map in Step 2
  useEffect(() => {
    if (step !== 2 || form.deliveryMode !== 'PICKUP' || !mapContainerRef.current) return;
    const lat = Number(form.pickupLat);
    const lng = Number(form.pickupLng);
    const hasCoords = !Number.isNaN(lat) && !Number.isNaN(lng) && form.pickupLat !== '';

    if (!mapRef.current) {
      mapRef.current = L.map(mapContainerRef.current).setView(
        hasCoords ? [lat, lng] : [20.5937, 78.9629],
        hasCoords ? 15 : 5
      );
      attachConfiguredTileLayer(mapRef.current);

      mapRef.current.on('click', (e: L.LeafletMouseEvent) => {
        updateCoordinatesAndReverseGeocode(e.latlng.lat, e.latlng.lng);
      });
    }

    if (hasCoords) {
      mapRef.current.setView([lat, lng], 15);
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      } else {
        markerRef.current = L.marker([lat, lng], { draggable: true }).addTo(mapRef.current);
        markerRef.current.on('dragend', () => {
          const pos = markerRef.current?.getLatLng();
          if (pos) updateCoordinatesAndReverseGeocode(pos.lat, pos.lng);
        });
      }
    }

    return () => {
      if (step !== 2 && mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
      }
    };
  }, [step, form.deliveryMode, form.pickupLat, form.pickupLng]);

  const startCamera = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      const caps = (track?.getCapabilities?.() || {}) as { torch?: boolean };
      setTorchSupported(Boolean(caps.torch));
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);
    } catch {
      setError('Unable to access camera. Allow camera permission or upload an image.');
    }
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn } as any] });
      setTorchOn((t) => !t);
    } catch {
      // torch unsupported
    }
  };

  const captureFromCamera = async () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      async (blob) => {
        if (!blob) return;
        const captured = new File([blob], `capture-${Date.now()}.jpg`, { type: 'image/jpeg' });
        stopCamera();
        await handleIncomingFiles([captured]);
      },
      'image/jpeg',
      0.85
    );
  };

  const runAutoAnalysis = async (imageFile: File) => {
    if (analyzeAbortRef.current) {
      analyzeAbortRef.current.abort();
    }
    const controller = new AbortController();
    analyzeAbortRef.current = controller;

    setAnalyzing(true);
    setAiError('');
    try {
      const fd = new FormData();
      fd.append('image', imageFile);
      const res = await api.post('/classification/analyze', fd, {
        signal: controller.signal,
        timeout: 20000,
      });
      const analysis = res.data.data;
      setAiResult(analysis);
      const detectedDomain =
        analysis.wasteDomain === 'ELECTRONIC' ||
        analysis.wasteDomain === 'BATTERY' ||
        analysis.wasteDomain === 'MIXED'
          ? analysis.wasteDomain
          : 'PLASTIC';
      setForm((prev) => ({
        ...prev,
        wasteDomain: detectedDomain,
        ewasteCategory: analysis.ewasteCategory || prev.ewasteCategory,
        plasticCode: CATEGORIES.includes(analysis.predictedCategory)
          ? analysis.predictedCategory
          : prev.plasticCode,
        title: prev.title || analysis.suggestedTitle || `${analysis.predictedCategory} Waste Batch`,
      }));
      if (!analysis.serviceAvailable) {
        setAiError(`AI fallback (${analysis.errorCategory || 'UNAVAILABLE'}). Confirm category manually or retry.`);
      }
    } catch (err: any) {
      if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
      setAiError(err.response?.data?.message || 'AI analysis failed. Select plastic category manually or retry.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleIncomingFiles = async (incoming: File[]) => {
    setError('');
    const valid: File[] = [];
    for (const f of incoming) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) {
        setError('Only JPG, JPEG, PNG, and WEBP images are supported.');
        continue;
      }
      if (f.size > 5 * 1024 * 1024) {
        setError('Each image must be 5 MB or smaller.');
        continue;
      }
      // Show immediate preview (<300ms) while compressing
      valid.push(f);
    }
    if (valid.length === 0) return;

    const immediatePreviews = valid.map((f) => URL.createObjectURL(f));
    setPreviews((prev) => [...prev, ...immediatePreviews].slice(0, 5));

    const compressed = await Promise.all(valid.map((f) => compressForClassification(f)));
    const nextFiles = [...files, ...compressed].slice(0, 5);
    setFiles(nextFiles);

    // Automatically trigger AI classification on the first/new image
    await runAutoAnalysis(compressed[0]);
  };

  const removeImage = (idx: number) => {
    const nextFiles = files.filter((_, i) => i !== idx);
    setFiles(nextFiles);
    setPreviews(nextFiles.map((f) => URL.createObjectURL(f)));
    if (nextFiles.length === 0) {
      setAiResult(null);
      setAiError('');
    }
  };

  const updateCoordinatesAndReverseGeocode = async (lat: number, lng: number) => {
    setForm((prev) => ({
      ...prev,
      pickupLat: lat.toFixed(6),
      pickupLng: lng.toFixed(6),
    }));
    try {
      const res = await api.get(`/facilities/reverse-geocode?lat=${lat}&lng=${lng}`, {
        timeout: 8000,
      });
      const addr = res.data.data;
      if (addr) {
        setForm((prev) => ({
          ...prev,
          pickupAddress: addr.streetAddress || addr.displayName || prev.pickupAddress,
          pickupCity: addr.city || addr.locality || prev.pickupCity,
          pickupDistrict: addr.district || prev.pickupDistrict,
          pickupState: addr.state || prev.pickupState,
          pickupPostalCode: addr.postalCode || prev.pickupPostalCode,
        }));
      }
      setGpsStatus(`GPS locked (${lat.toFixed(4)}, ${lng.toFixed(4)}). Address updated.`);
    } catch {
      setGpsStatus(`GPS locked (${lat.toFixed(4)}, ${lng.toFixed(4)}). Reverse geocoding unavailable; verify address manually.`);
    }
  };

  const detectGPS = async () => {
    setError('');
    setGpsStatus('');
    if (!window.isSecureContext && window.location.hostname !== 'localhost') {
      setGpsStatus('Insecure context: GPS requires HTTPS or localhost.');
      return;
    }
    if (!navigator.geolocation) {
      setGpsStatus('Browser geolocation is not supported on this device.');
      return;
    }

    if (navigator.permissions?.query) {
      try {
        const perm = await navigator.permissions.query({ name: 'geolocation' });
        if (perm.state === 'denied') {
          setGpsStatus('Location permission is blocked. Enable location in browser settings or enter address manually.');
          return;
        }
      } catch {
        // ignore permissions API fallback
      }
    }

    setDetectingGps(true);
    setGpsStatus('Detecting device coordinates...');

    const onSuccess = async (pos: GeolocationPosition) => {
      setGpsAccuracy(Math.round(pos.coords.accuracy));
      setGpsStatus(`GPS locked (±${Math.round(pos.coords.accuracy)}m). Populating address...`);
      await updateCoordinatesAndReverseGeocode(pos.coords.latitude, pos.coords.longitude);
      setDetectingGps(false);
    };

    // Fast initial request, with higher-accuracy fallback
    navigator.geolocation.getCurrentPosition(
      onSuccess,
      (err) => {
        if (err.code === 1) setGpsStatus('Permission denied. Enter your address or click the map.');
        else if (err.code === 2) setGpsStatus('Position unavailable. Check device location services.');
        else setGpsStatus('Location request timed out. Retry or click the map.');
        setDetectingGps(false);
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const fd = new FormData();
      files.forEach((f) => fd.append('images', f));
      fd.append('title', form.title || `${form.wasteDomain === 'PLASTIC' ? form.plasticCode : form.ewasteCategory || form.wasteDomain} Waste Batch`);
      if (form.description) fd.append('description', form.description);
      fd.append('wasteDomain', form.wasteDomain);
      if (form.ewasteCategory) fd.append('ewasteCategory', form.ewasteCategory);
      fd.append('plasticCode', form.wasteDomain === 'PLASTIC' ? form.plasticCode : 'OTHER');
      fd.append('enteredWeightValue', form.weightValue);
      fd.append('enteredWeightUnit', form.weightUnit);
      fd.append('deliveryMode', form.deliveryMode);
      if (form.pickupAddress) fd.append('pickupAddress', form.pickupAddress);
      if (form.pickupCity) fd.append('pickupCity', form.pickupCity);
      if (form.pickupDistrict) fd.append('pickupDistrict', form.pickupDistrict);
      if (form.pickupState) fd.append('pickupState', form.pickupState);
      if (form.pickupPostalCode) fd.append('pickupPostalCode', form.pickupPostalCode);
      if (form.pickupLat) fd.append('pickupLat', form.pickupLat);
      if (form.pickupLng) fd.append('pickupLng', form.pickupLng);
      if (form.preferredPickupAt) fd.append('preferredPickupAt', form.preferredPickupAt);
      fd.append('isCleanSegregated', String(form.isCleanSegregated));
      if (aiResult && aiResult.predictedCategory !== form.plasticCode) {
        fd.append('aiOverrideCategory', form.plasticCode);
        fd.append('aiCorrectionNotes', form.aiCorrectionNotes || 'Contributor confirmation');
      }

      const res = await api.post('/waste', fd);
      setCreatedBatch(res.data.data.batch);
      // Invalidate batches & contributor dashboard caches immediately
      qc.invalidateQueries({ queryKey: ['batches'] });
      qc.invalidateQueries({ queryKey: ['contributor-dashboard'] });
      setStep(3);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to register waste batch');
    } finally {
      setSubmitting(false);
    }
  };

  const currentRule = (rewardRules || []).find((r: any) => r.plasticType?.code === form.plasticCode);
  const ratePerKg = currentRule ? Number(currentRule.pointsPerKg) : 10;
  const rawWeight = Number(form.weightValue || 0);
  const normalizedKg =
    rawWeight > 0
      ? form.weightUnit === 'mg'
        ? rawWeight / 1_000_000
        : form.weightUnit === 'g'
          ? rawWeight / 1_000
          : rawWeight
      : 0;
  const estPoints = normalizedKg > 0 ? Number((normalizedKg * ratePerKg).toFixed(2)) : 0;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h2 className="text-xl font-bold">Register Plastic Waste</h2>
        <p className="text-xs text-muted-foreground">
          Streamlined 3-step registration with automatic Gemini classification, GPS &amp; QR Passport.
        </p>
      </div>

      {/* 3-Step Progress Indicator */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { num: 1, label: '1. Capture / Upload & AI' },
          { num: 2, label: '2. Pickup & Reward' },
          { num: 3, label: '3. QR Waste Passport' },
        ].map((s) => (
          <div
            key={s.num}
            className={`py-2 px-3 rounded-xl text-xs font-semibold text-center border ${
              step === s.num
                ? 'bg-[#22C55E] text-white border-[#22C55E]'
                : step > s.num
                  ? 'bg-[#22C55E]/15 text-[#172D23] dark:text-[#A3E635] border-[#22C55E]/40'
                  : 'border-border text-muted-foreground'
            }`}
          >
            {s.label}
          </div>
        ))}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 text-xs">
          {error}
        </div>
      )}

      {/* STEP 1: Capture/Upload + Automatic AI + Weight */}
      {step === 1 && (
        <Card className="p-6 space-y-5">
          <div className="flex flex-wrap gap-3 items-center justify-between">
            <Button type="button" variant="secondary" onClick={cameraActive ? stopCamera : startCamera}>
              <Camera className="w-4 h-4" />
              {cameraActive ? 'Close Camera' : 'Scan Plastic Using Camera'}
            </Button>
            {files.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={analyzing}
                onClick={() => runAutoAnalysis(files[0])}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${analyzing ? 'animate-spin' : ''}`} />
                Retry AI Analysis
              </Button>
            )}
          </div>

          {cameraActive && (
            <div className="space-y-3">
              <video ref={videoRef} className="w-full max-h-72 rounded-xl bg-black object-cover" playsInline muted />
              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={captureFromCamera}>Capture Photo</Button>
                {torchSupported && (
                  <Button type="button" variant="outline" onClick={toggleTorch}>
                    <Flashlight className="w-4 h-4" /> {torchOn ? 'Flash On' : 'Flash Off'}
                  </Button>
                )}
                <Button type="button" variant="outline" onClick={stopCamera}>Cancel</Button>
              </div>
            </div>
          )}

          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleIncomingFiles(Array.from(e.dataTransfer.files));
            }}
            className="block border-2 border-dashed border-border rounded-2xl p-6 text-center cursor-pointer hover:bg-muted/40 transition-colors"
          >
            <Upload className="w-7 h-7 mx-auto text-[#22C55E] mb-2" />
            <p className="text-sm font-medium">Upload Plastic Image (Automatic AI Classification)</p>
            <p className="text-xs text-muted-foreground mt-1">JPG, JPEG, PNG, WEBP • Compressed automatically</p>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => e.target.files && handleIncomingFiles(Array.from(e.target.files))}
            />
          </label>

          {previews.length > 0 && (
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
              {previews.map((src, i) => (
                <div key={src} className="relative rounded-xl overflow-hidden border border-border">
                  <img src={src} alt={`Upload ${i + 1}`} className="w-full h-24 object-cover" />
                  <button
                    type="button"
                    onClick={() => removeImage(i)}
                    className="absolute top-1 right-1 p-1 rounded-full bg-black/70 text-white"
                    aria-label="Remove image"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {analyzing && (
            <div className="p-3 rounded-xl bg-muted text-xs flex items-center gap-2">
              <Loader2 className="w-4 h-4 text-[#22C55E] animate-spin" />
              Running automatic Gemini Vision classification...
            </div>
          )}

          {aiError && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs">
              {aiError}
            </div>
          )}

          {aiResult && aiResult.serviceAvailable && (
            <div className="p-4 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/5 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-sm">
                <span className="flex items-center gap-1.5 text-[#142D23] dark:text-[#A3E635]">
                  <Sparkles className="w-4 h-4 text-[#22C55E]" />
                  {aiResult.detectedObjectName || aiResult.predictedCategory} → {aiResult.predictedCategory}
                </span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-muted">
                  Certainty: {aiResult.certaintyLabel || 'PROVISIONAL'} • {aiResult.latencyMs} ms
                </span>
              </div>
              <div className="grid sm:grid-cols-3 gap-2">
                <p><strong>Resin Code:</strong> {aiResult.resinCodeVisible ? `#${aiResult.resinCode}` : 'Not visible'}</p>
                <p><strong>Objects:</strong> {aiResult.objectCount || 1}</p>
                <p><strong>Recyclability:</strong> {aiResult.recyclability || 'MEDIUM'}</p>
              </div>
              {aiResult.multiObjectBreakdown?.length > 0 && (
                <p>
                  <strong>Multi-Object Breakdown:</strong>{' '}
                  {aiResult.multiObjectBreakdown
                    .map((m: any) => `${m.count}× ${m.objectName} (${m.suggestedCategory})`)
                    .join(', ')}
                </p>
              )}
              {aiResult.potentialRecycledProducts?.length > 0 && (
                <p>
                  <strong>Potential Recycled Products (AI):</strong>{' '}
                  {aiResult.potentialRecycledProducts.join(', ')}
                </p>
              )}
              {aiResult.estimatedWeightRange && (
                <p className="text-muted-foreground">
                  <strong>Rough Visual Weight Range:</strong> {aiResult.estimatedWeightRange.minKg}–
                  {aiResult.estimatedWeightRange.maxKg} kg ({aiResult.estimatedWeightRange.disclaimer})
                </p>
              )}
              <p><strong>Quality &amp; Guidance:</strong> {aiResult.qualityAssessment?.condition} • {aiResult.recyclingRecommendations}</p>
              {aiResult.dataPrivacyReminder && (
                <div className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-200">
                  <strong>Data Privacy Reminder:</strong> {aiResult.dataPrivacyReminder}
                </div>
              )}
              {aiResult.specialHandlingRequired && (
                <div className="p-2.5 rounded-lg bg-blue-500/10 border border-blue-500/30 text-blue-800 dark:text-blue-200">
                  <strong>Special Handling:</strong> Route to an authorized {aiResult.suggestedFacilityCategory?.replace(/_/g, ' ').toLowerCase() || 'e-waste facility'}. Do not mix with household plastics.
                </div>
              )}
              <p className="text-[11px] italic text-muted-foreground">{aiResult.advisoryNotice}</p>
            </div>
          )}

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-border">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Waste Type</label>
              <select
                value={form.wasteDomain}
                onChange={(e) =>
                  setForm({
                    ...form,
                    wasteDomain: e.target.value as 'PLASTIC' | 'ELECTRONIC' | 'BATTERY' | 'MIXED',
                  })
                }
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                <option value="PLASTIC">Plastic Waste</option>
                <option value="ELECTRONIC">Electronic Waste (E-Waste)</option>
                <option value="BATTERY">Battery Waste</option>
                <option value="MIXED">Mixed Waste</option>
              </select>
            </div>
            {form.wasteDomain === 'PLASTIC' || form.wasteDomain === 'MIXED' ? (
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Plastic Category</label>
                <select
                  value={form.plasticCode}
                  onChange={(e) => setForm({ ...form, plasticCode: e.target.value })}
                  className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Electronic / Battery Category</label>
                <select
                  value={form.ewasteCategory || 'OTHER_EWASTE'}
                  onChange={(e) => setForm({ ...form, ewasteCategory: e.target.value })}
                  className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                >
                  {EWASTE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Batch Title</label>
              <Input
                placeholder="Auto-generated or custom"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Estimated Weight ({form.weightUnit})</label>
              <div className="flex gap-1.5">
                <Input
                  type="number"
                  step="any"
                  min="0.001"
                  required
                  placeholder={form.weightUnit === 'kg' ? '10' : form.weightUnit === 'g' ? '250' : '5000'}
                  value={form.weightValue}
                  onChange={(e) => setForm({ ...form, weightValue: e.target.value })}
                />
                <select
                  value={form.weightUnit}
                  onChange={(e) => setForm({ ...form, weightUnit: e.target.value as 'mg' | 'g' | 'kg' })}
                  className="h-10 rounded-xl border border-input bg-background px-2 text-xs font-semibold"
                  aria-label="Weight unit"
                >
                  <option value="mg">mg</option>
                  <option value="g">g</option>
                  <option value="kg">kg</option>
                </select>
              </div>
              {normalizedKg > 0 && (
                <p className="text-[11px] text-muted-foreground">
                  Normalized: {normalizedKg.toFixed(6).replace(/\.?0+$/, '')} kg
                </p>
              )}
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              disabled={!form.weightValue || normalizedKg <= 0}
              onClick={() => setStep(2)}
            >
              Next: Pickup &amp; Reward <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </Card>
      )}

      {/* STEP 2: Pickup Details, GPS, Reverse Geocoding & Reward Preview */}
      {step === 2 && (
        <form onSubmit={handleSubmit}>
          <Card className="p-6 space-y-5">
            <div className="p-4 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                <strong>{form.plasticCode}</strong> • {form.weightValue} {form.weightUnit} ({normalizedKg.toFixed(3)} kg)
              </span>
              <span className="font-bold text-[#142D23] dark:text-[#A3E635]">
                Estimated Reward: ~{estPoints} pts ({ratePerKg} pts/kg)
              </span>
            </div>

            {recommendedFacilities?.length > 0 && (
              <div className="p-3 rounded-xl border border-border bg-muted/30 text-xs space-y-1">
                <p className="font-semibold">Recommended Nearest Recycling Facility:</p>
                <p>
                  {recommendedFacilities[0].name} ({recommendedFacilities[0].city})
                  {recommendedFacilities[0].distanceKm !== null
                    ? ` • ${recommendedFacilities[0].distanceKm} km away`
                    : ''}
                  {' • '}
                  {recommendedFacilities[0].isActivePartner ? 'Verified Partner' : 'Discovered Listing'}
                </p>
              </div>
            )}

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
                  {mode === 'PICKUP' ? 'Request Collector Pickup' : 'Self-Delivery'}
                </button>
              ))}
            </div>

            {form.deliveryMode === 'PICKUP' && (
              <div className="space-y-3 pt-2 border-t border-border">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold">Pickup Location (Click or drag map pin)</span>
                  <Button type="button" size="sm" variant="outline" disabled={detectingGps} onClick={detectGPS}>
                    <MapPin className="w-3.5 h-3.5" />
                    {detectingGps ? 'Detecting GPS...' : 'Detect My GPS Location'}
                  </Button>
                </div>

                {gpsStatus && (
                  <p className="text-xs text-muted-foreground">
                    {gpsStatus} {gpsAccuracy !== null && `(Accuracy ±${gpsAccuracy}m)`}
                  </p>
                )}

                <div
                  ref={mapContainerRef}
                  className="w-full h-48 rounded-xl border border-border overflow-hidden z-0"
                />

                <Input
                  required
                  placeholder="Street address & landmark"
                  value={form.pickupAddress}
                  onChange={(e) => setForm({ ...form, pickupAddress: e.target.value })}
                />
                <div className="grid sm:grid-cols-2 gap-3">
                  <Input
                    required
                    placeholder="City (e.g. Nandyal)"
                    value={form.pickupCity}
                    onChange={(e) => setForm({ ...form, pickupCity: e.target.value })}
                  />
                  <Input
                    placeholder="District"
                    value={form.pickupDistrict}
                    onChange={(e) => setForm({ ...form, pickupDistrict: e.target.value })}
                  />
                  <Input
                    placeholder="State"
                    value={form.pickupState}
                    onChange={(e) => setForm({ ...form, pickupState: e.target.value })}
                  />
                  <Input
                    placeholder="PIN Code"
                    value={form.pickupPostalCode}
                    onChange={(e) => setForm({ ...form, pickupPostalCode: e.target.value })}
                  />
                </div>
                <Input
                  type="datetime-local"
                  value={form.preferredPickupAt}
                  onChange={(e) => setForm({ ...form, preferredPickupAt: e.target.value })}
                />
              </div>
            )}

            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={form.isCleanSegregated}
                onChange={(e) => setForm({ ...form, isCleanSegregated: e.target.checked })}
              />
              Items are rinsed, dried, and cleanly segregated
            </label>

            <div className="flex justify-between">
              <Button type="button" variant="outline" onClick={() => setStep(1)}>
                <ArrowLeft className="w-4 h-4" /> Back
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Generating QR Passport...' : 'Confirm & Register Waste'}
              </Button>
            </div>
          </Card>
        </form>
      )}

      {/* STEP 3: Digital Waste Passport */}
      {step === 3 && createdBatch && (
        <Card className="p-6 text-center space-y-5">
          <div className="flex items-center justify-center gap-2 text-[#22C55E] font-bold text-xl">
            <CheckCircle2 className="w-6 h-6" /> Digital Waste Passport Created
          </div>
          <div className="p-5 rounded-2xl bg-white text-[#172D23] inline-block mx-auto border border-border shadow-sm">
            {createdBatch.qrCode?.qrDataUrl && (
              <img
                src={createdBatch.qrCode.qrDataUrl}
                alt={createdBatch.batchNumber}
                className="w-56 h-56 mx-auto"
              />
            )}
            <p className="font-mono font-bold text-lg mt-2">{createdBatch.batchNumber}</p>
            <p className="text-xs">
              {createdBatch.plasticType?.code || form.plasticCode} • {createdBatch.estimatedWeightKg} kg
              {createdBatch.pickupCity ? ` • ${createdBatch.pickupCity}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            {createdBatch.qrCode?.qrDataUrl && (
              <a href={createdBatch.qrCode.qrDataUrl} download={`${createdBatch.batchNumber}-qr.png`}>
                <Button variant="secondary">
                  <Download className="w-4 h-4" /> Download QR
                </Button>
              </a>
            )}
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="w-4 h-4" /> Print Label
            </Button>
            <Link to={`/contributor/track/${createdBatch.batchNumber}`}>
              <Button>
                <QrCode className="w-4 h-4" /> Track Waste
              </Button>
            </Link>
            <Link to="/contributor/batches">
              <Button variant="outline">View My Waste Batches</Button>
            </Link>
          </div>
        </Card>
      )}
    </div>
  );
}
