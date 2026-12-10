import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, QrCode, X } from 'lucide-react';
import { Button, Card, Input } from '../ui/Primitives';

function extractScanIdentifier(decodedText: string): string {
  const trimmed = decodedText.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const url = new URL(trimmed);
      const token = url.searchParams.get('t');
      if (token) return token;
      const match = url.pathname.match(/\/track\/([^/]+)/);
      if (match) return decodeURIComponent(match[1]);
    } catch {
      // fall through
    }
  }
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      return parsed.token || parsed.batchNumber || trimmed;
    } catch {
      // fall through
    }
  }
  return trimmed;
}

export function QRScannerModal({
  open,
  onClose,
  onScan,
}: {
  open: boolean;
  onClose: () => void;
  onScan: (tokenOrBatch: string) => void;
}) {
  const [manualInput, setManualInput] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isRunningRef = useRef(false);
  const hasScannedRef = useRef(false);

  const stopCamera = async () => {
    if (scannerRef.current && isRunningRef.current) {
      isRunningRef.current = false;
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // ignore stop errors
      }
    }
  };

  useEffect(() => {
    if (!open) return;
    hasScannedRef.current = false;
    let cancelled = false;

    Html5Qrcode.getCameras()
      .then((devices) => {
        if (cancelled) return;
        setCameras(devices);
        if (devices.length > 0) {
          const backCam = devices.find((d) => /back|rear|environment/i.test(d.label));
          setSelectedCameraId((prev) => prev || (backCam ? backCam.id : devices[0].id));
        } else {
          setCameraError('No camera detected. Use manual Batch ID entry below.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCameraError('Camera permission denied or unavailable. Use manual Batch ID below.');
        }
      });

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open]);

  useEffect(() => {
    if (!open || !selectedCameraId) return;
    let active = true;

    const start = async () => {
      await stopCamera();
      try {
        setCameraError(null);
        const qr = new Html5Qrcode('ecotrace-qr-reader');
        scannerRef.current = qr;
        await qr.start(
          selectedCameraId,
          { fps: 10, qrbox: { width: 220, height: 220 } },
          async (decodedText) => {
            if (!active || hasScannedRef.current) return;
            hasScannedRef.current = true;
            const identifier = extractScanIdentifier(decodedText);
            await stopCamera();
            onScan(identifier);
            onClose();
          },
          () => {}
        );
        if (active) isRunningRef.current = true;
      } catch {
        if (active) {
          setCameraError('Unable to start selected camera. Try another camera or manual entry.');
        }
      }
    };

    start();
    return () => {
      active = false;
      stopCamera();
    };
  }, [open, selectedCameraId]);

  if (!open) return null;

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    await stopCamera();
    onScan(extractScanIdentifier(manualInput));
    setManualInput('');
    onClose();
  };

  const handleClose = async () => {
    await stopCamera();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <Card className="w-full max-w-md p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold">
            <QrCode className="w-5 h-5 text-[#22C55E]" />
            <span>Scan Waste Passport QR</span>
          </div>
          <Button variant="ghost" size="sm" onClick={handleClose}>
            <X className="w-4 h-4" />
          </Button>
        </div>

        {cameras.length > 1 && (
          <select
            value={selectedCameraId}
            onChange={(e) => setSelectedCameraId(e.target.value)}
            className="w-full h-9 rounded-xl border border-input bg-background px-3 text-xs"
            aria-label="Select camera"
          >
            {cameras.map((c, idx) => (
              <option key={c.id} value={c.id}>
                {c.label || `Camera ${idx + 1}`}
              </option>
            ))}
          </select>
        )}

        <div
          id="ecotrace-qr-reader"
          className="w-full min-h-[220px] rounded-xl overflow-hidden bg-muted flex items-center justify-center"
        >
          {cameraError && (
            <div className="p-4 text-center text-xs text-muted-foreground space-y-2">
              <Camera className="w-6 h-6 mx-auto opacity-60" />
              <p>{cameraError}</p>
            </div>
          )}
        </div>

        <form onSubmit={handleManualSubmit} className="space-y-2">
          <label className="text-xs font-medium text-muted-foreground">
            Manual Batch ID or QR Token Fallback
          </label>
          <div className="flex gap-2">
            <Input
              placeholder="e.g. ECO-2026-000001"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
            />
            <Button type="submit">Verify</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
