import { z } from 'zod';

const optionalNonEmptyString = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
  z.string().trim().optional()
);

const optionalPhone = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
  z.string().trim().min(7, 'Phone number must be at least 7 digits').max(20).optional()
);

export const registerSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Please enter a valid email address.'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters long.')
      .regex(/[A-Z]/, 'Password must contain at least one uppercase letter.')
      .regex(/[0-9]/, 'Password must contain at least one number.'),
    fullName: z.string().trim().min(2, 'Name must be at least 2 characters.').max(120).optional(),
    name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(120).optional(),
    phone: optionalPhone,
    role: z.enum(['CONTRIBUTOR', 'COLLECTOR', 'RECYCLING_CENTER']).default('CONTRIBUTOR'),
    referralCode: optionalNonEmptyString,
    organizationCode: optionalNonEmptyString,
    department: z.preprocess(
      (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
      z.string().trim().max(100).optional()
    ),
    // Collector fields
    vehicleType: optionalNonEmptyString,
    vehicleNumber: optionalNonEmptyString,
    maxCapacityKg: z.coerce.number().positive('Max capacity must be positive').optional(),
    serviceArea: optionalNonEmptyString,
    // Recycling center fields
    centerName: optionalNonEmptyString,
    registrationNumber: optionalNonEmptyString,
    address: optionalNonEmptyString,
    city: optionalNonEmptyString,
    state: optionalNonEmptyString,
    latitude: z.coerce.number().optional(),
    longitude: z.coerce.number().optional(),
    supportedPlastics: z.array(z.string()).optional(),
    storageCapacityKg: z.coerce.number().positive().optional(),
    dailyCapacityKg: z.coerce.number().positive().optional(),
  })
  .refine((data) => Boolean(data.fullName || data.name), {
    message: 'Full name is required.',
    path: ['fullName'],
  })
  .transform((data) => ({
    ...data,
    fullName: (data.fullName || data.name)!,
  }));

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address.'),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter.')
    .regex(/[0-9]/, 'Password must contain at least one number.'),
});

export const verifyEmailSchema = z.object({
  token: z.string().min(10),
});

export const refreshSchema = z.object({
  refreshToken: z.string().optional(),
});
