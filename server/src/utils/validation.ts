import { z } from 'zod';

const safeHttpUrl = z
  .string()
  .trim()
  .url()
  .refine((v) => {
    try {
      const p = new URL(v).protocol;
      return p === 'http:' || p === 'https:';
    } catch {
      return false;
    }
  }, 'Only http:// and https:// URLs are allowed');

export const complaintStatusSchema = z.enum([
  'submitted',
  'under_review',
  'approved',
  'assigned',
  'in_progress',
  'resolved',
  'rejected',
]);

export const complaintPrioritySchema = z.enum(['low', 'medium', 'high', 'critical']);

export const registerSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Please enter a valid email address')
    .max(255)
    .transform((v) => v.toLowerCase()),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .max(128, 'Password must not exceed 128 characters'),
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(120, 'Full name must not exceed 120 characters'),
  phone: z
    .string()
    .trim()
    .refine(
      (val) => {
        if (!val) return true;
        if (!/^\+?[0-9\s\-()]+$/.test(val)) return false;
        const digits = val.replace(/\D/g, '');
        return digits.length >= 8 && digits.length <= 15;
      },
      'Phone number must contain 8–15 digits'
    )
    .optional()
    .or(z.literal('')),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(255).transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(128),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(10, 'New password must be at least 10 characters').max(128),
});

export const createComplaintSchema = z.object({
  title: z.string().trim().min(5, 'Title must be at least 5 characters').max(180),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(4000),
  categoryId: z.coerce.number().int().min(1).max(10),
  lat: z.coerce.number().min(12.5).max(13.5),
  lng: z.coerce.number().min(77.2).max(78.0),
  address: z.string().trim().min(3).max(400),
  wardLabel: z.string().trim().max(160).optional(),
  zone: z.string().trim().max(80).optional(),
  mediaId: z.string().uuid().optional().nullable(),
  citizenName: z.string().trim().max(120).optional().or(z.literal('')),
  citizenPhone: z.string().trim().regex(/^\+?[0-9\s\-]{8,15}$/).optional().or(z.literal('')),
  citizenEmail: z.string().trim().email().max(255).optional().or(z.literal('')),
  aiPredictionId: z.string().uuid().optional().nullable(),
});

export const editComplaintSchema = z.object({
  title: z.string().trim().min(5).max(180).optional(),
  description: z.string().trim().min(10).max(4000).optional(),
  address: z.string().trim().min(3).max(400).optional(),
});

export const feedbackSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional().or(z.literal('')),
  feedbackToken: z.string().trim().max(128).optional(),
});

export const adminStatusUpdateSchema = z.object({
  status: complaintStatusSchema,
  remark: z.string().trim().max(1000).optional().or(z.literal('')),
  rejectionReason: z.string().trim().max(600).optional().or(z.literal('')),
  departmentId: z.coerce.number().int().positive().optional(),
  departmentName: z.string().trim().max(120).optional(),
  departmentOfficer: z.string().trim().max(160).optional().or(z.literal('')),
  assignedOfficerId: z.string().uuid().optional().nullable(),
  resolutionProofMediaId: z.string().uuid().optional().nullable(),
  resolutionProofUrl: safeHttpUrl.optional().or(z.literal('')),
});

export const adminAssignSchema = z.object({
  departmentId: z.coerce.number().int().positive().optional(),
  departmentName: z.string().trim().max(120).optional(),
  assignedOfficerId: z.string().uuid().optional().nullable(),
  departmentOfficer: z.string().trim().max(160).optional().or(z.literal('')),
  remark: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const remarkSchema = z.object({
  body: z.string().trim().min(2).max(1500),
  isPublic: z.boolean().default(true),
});

export const aiAnalyzeSchema = z.object({
  mediaId: z.string().uuid().optional().nullable(),
  title: z.string().trim().max(180).default(''),
  description: z.string().trim().max(4000).default(''),
  categoryId: z.coerce.number().int().min(1).max(10).optional(),
});

export const aiDuplicateSchema = z.object({
  lat: z.coerce.number().min(12.5).max(13.5),
  lng: z.coerce.number().min(77.2).max(78.0),
  categoryId: z.coerce.number().int().min(1).max(10),
  title: z.string().trim().max(180).default(''),
  description: z.string().trim().max(4000).default(''),
  mediaId: z.string().uuid().optional().nullable(),
  thresholdMeters: z.coerce.number().int().min(50).max(2000).default(250),
});

export const aiCorrectionSchema = z.object({
  correctedLabel: z.string().trim().min(2).max(120),
});

export const createUserSchema = z.object({
  email: z.string().trim().email().max(255).transform((v) => v.toLowerCase()),
  fullName: z.string().trim().min(2).max(120),
  password: z.string().min(12, 'Password must be at least 12 characters').max(128),
  role: z.enum(['admin', 'officer', 'moderator']),
  departmentId: z.coerce.number().int().positive().optional(),
  designation: z.string().trim().max(120).optional(),
});

export const updateUserSchema = z.object({
  isActive: z.boolean().optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
  departmentId: z.coerce.number().int().positive().optional(),
});

export const legacyImportSchema = z.object({
  complaints: z
    .array(
      z.object({
        id: z
          .string()
          .trim()
          .regex(/^[A-Za-z0-9_-]{3,40}$/, 'Tracking code contains invalid characters')
          .optional(),
        title: z.string().trim().min(3).max(180),
        description: z.string().trim().min(1).max(4000),
        categoryId: z.coerce.number().int().min(1).max(10),
        photoUrl: z.string().optional(),
        resolutionProofPhoto: z.string().optional(),
        location: z.object({
          lat: z.coerce.number().min(-90).max(90),
          lng: z.coerce.number().min(-180).max(180),
          address: z.string().max(400),
          ward: z.string().max(160).optional(),
          zone: z.string().max(80).optional(),
        }),
        status: complaintStatusSchema.default('submitted'),
        priority: complaintPrioritySchema.default('medium'),
        assignedDepartment: z.string().max(120).optional(),
        departmentOfficer: z.string().max(160).optional(),
        submittedAt: z.string().optional(),
        updatedAt: z.string().optional(),
        resolvedAt: z.string().optional(),
        rejectionReason: z.string().max(600).optional(),
        officialRemarks: z.array(z.string().max(1500)).optional(),
        upvotes: z.coerce.number().int().min(0).max(100000).default(0),
        citizenName: z.string().max(120).optional(),
        citizenPhone: z.string().max(24).optional(),
        citizenEmail: z.string().max(255).optional(),
        feedbackRating: z.coerce.number().int().min(1).max(5).optional(),
        feedbackComment: z.string().max(1000).optional(),
      })
    )
    .max(200),
});
