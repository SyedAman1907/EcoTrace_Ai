import crypto from 'crypto';

export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function sha256(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function generateReferralCode(name: string): string {
  const prefix = name
    .replace(/[^a-zA-Z]/g, '')
    .slice(0, 4)
    .toUpperCase()
    .padEnd(4, 'X');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}${suffix}`;
}

export function generateBatchNumber(sequence: number): string {
  const year = new Date().getFullYear();
  return `ECO-${year}-${String(sequence).padStart(6, '0')}`;
}

export function generateCertificateNumber(sequence: number): string {
  const year = new Date().getFullYear();
  return `CERT-${year}-${String(sequence).padStart(6, '0')}`;
}

export function generateReceiptNumber(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `RCP-${ts}-${rand}`;
}
