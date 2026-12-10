import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, QrCode, X } from 'lucide-react';
import { Button, Card, Input } from '../ui/Primitives';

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
  const [scanning, setScanning] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;

    const startCamera = async () => {
      try {
        setCameraError(null);
        const qr = new Html5Qrcode('ecotrace-qr-reader');
        scannerRef.current = qr;
        setScanning(true);
        await qr.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            if (!active) return;
            try {
              const parsed = JSON.parse(decodedText);
              onScan(parsed.token || parsed.batchNumber || decodedText);
            } catch {
              onScan(decodedText);
            }
            qr.stop().catch(() => {});
            onClose();
          },
          () => {}
        );
      } catch {
        setCameraError('Camera access unavailable. Use manual Batch ID or QR Token below.');
        setScanning(false);
      }
    };

    startCamera();

    return () => {
      active = false;
      if (scannerRef.current && scanning) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, [open]);

  if (!open) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    onScan(manualInput.trim());
    setManualInput('');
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
          <Button variant="ghost" size="sm" onClick={onClose}>
            <X className="w-4 h-4" />
          </Button>
        </div>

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
