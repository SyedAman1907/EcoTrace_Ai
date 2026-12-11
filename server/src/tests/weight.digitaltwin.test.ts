import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../app';
import { formatWeightDisplay, normalizeWeightToKg } from '../utils/weight';
import { calculateRewardPoints } from '../modules/rewards/rewards.service';

describe('Smart Weight Unit System & Feature Flags', () => {
  it('converts mg, g, and kg accurately to normalized kg', () => {
    expect(normalizeWeightToKg(1_000_000, 'mg')).toBe(1);
    expect(normalizeWeightToKg(2500, 'mg')).toBe(0.0025);
    expect(normalizeWeightToKg(250, 'g')).toBe(0.25);
    expect(normalizeWeightToKg(9.5, 'kg')).toBe(9.5);
  });

  it('formats normalized kg into readable mg, g, or kg', () => {
    expect(formatWeightDisplay(0.0005)).toBe('500 mg');
    expect(formatWeightDisplay(0.25)).toBe('250 g');
    expect(formatWeightDisplay(10)).toBe('10 kg');
  });

  it('rejects negative, zero, invalid unit, or excessive weight values', () => {
    expect(() => normalizeWeightToKg(0, 'kg')).toThrow();
    expect(() => normalizeWeightToKg(-50, 'g')).toThrow();
    expect(() => normalizeWeightToKg(10, 'lb' as any)).toThrow();
    expect(() => normalizeWeightToKg(100000, 'kg')).toThrow();
  });

  it('calculates fractional rewards accurately for gram and milligram contributions', () => {
    const gramReward = calculateRewardPoints({
      recycledWeightKg: normalizeWeightToKg(250, 'g'),
      pointsPerKg: 20,
    });
    expect(gramReward.totalPoints).toBe(5);

    const mgReward = calculateRewardPoints({
      recycledWeightKg: normalizeWeightToKg(2500, 'mg'),
      pointsPerKg: 20,
    });
    expect(mgReward.totalPoints).toBe(0.05);
  });

  it('GET /api/v1/system/features exposes disabled future hardware & marketplace flags', async () => {
    const res = await request(app).get('/api/v1/system/features');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      ecorewardsMarketplace: false,
      bluetoothScales: false,
      iotBins: false,
      reverseVendingMachines: false,
      commercialSubscriptions: false,
    });
  });
});
