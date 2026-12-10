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
  const trackingUrl = `${env.CLIENT_URL}/track/${encodeURIComponent(batchNumber)}?t=${encodeURIComponent(qrToken)}`;

  const qrDataUrl = await QRCode.toDataURL(
    JSON.stringify({
      v: 1,
      batchNumber,
      token: qrToken,
    }),
    {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 320,
      color: {
        dark: '#172D23',
        light: '#F5F7F2',
      },
    }
  );

  return { qrToken, qrDataUrl, trackingUrl };
}

export async function generateCertificateQR(
  certificateNumber: string,
  verificationToken: string
): Promise<string> {
  const verifyUrl = `${env.CLIENT_URL}/verify-certificate/${encodeURIComponent(
    certificateNumber
  )}?token=${encodeURIComponent(verificationToken)}`;

  return QRCode.toDataURL(verifyUrl, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 220,
    color: {
      dark: '#172D23',
      light: '#FFFFFF',
    },
  });
}
