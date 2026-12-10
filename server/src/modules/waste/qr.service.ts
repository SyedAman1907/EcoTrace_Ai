import QRCode from 'qrcode';
import { env } from '../../config/env';
import { generateSecureToken } from '../../utils/crypto';

export interface GeneratedQRResult {
  qrToken: string;
  qrDataUrl: string;
  trackingUrl: string;
}

export async function generateWasteQR(batchNumber: string): Promise<GeneratedQRResult> {
  // Non-guessable cryptographic token; contains zero PII or auth secrets
  const qrToken = `ECOQR-${generateSecureToken(20)}`;
  const baseUrl = env.CLIENT_URL.replace(/\/+$/, '');
  const trackingUrl = `${baseUrl}/track/${encodeURIComponent(batchNumber)}?t=${encodeURIComponent(qrToken)}`;

  // Encode the public tracking URL directly so any mobile camera opens the tracking page,
  // while authorized Collector/Recycler portals parse the token/batchNumber from the URL.
  const qrDataUrl = await QRCode.toDataURL(trackingUrl, {
    errorCorrectionLevel: 'M',
    margin: 4,
    width: 360,
    color: {
      dark: '#172D23',
      light: '#FFFFFF',
    },
  });

  return { qrToken, qrDataUrl, trackingUrl };
}

export async function generateCertificateQR(
  certificateNumber: string,
  verificationToken: string
): Promise<string> {
  const baseUrl = env.CLIENT_URL.replace(/\/+$/, '');
  const verifyUrl = `${baseUrl}/verify-certificate/${encodeURIComponent(
    certificateNumber
  )}?token=${encodeURIComponent(verificationToken)}`;

  return QRCode.toDataURL(verifyUrl, {
    errorCorrectionLevel: 'M',
    margin: 4,
    width: 240,
    color: {
      dark: '#172D23',
      light: '#FFFFFF',
    },
  });
}
