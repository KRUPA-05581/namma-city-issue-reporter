import { Complaint, ComplaintStatus, DepartmentType, NotificationItem, WardStat } from '../types';

const configuredApiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
const API_BASE = configuredApiBase ? configuredApiBase.replace(/\/+$/, '') : '/api/v1';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: 'admin' | 'officer' | 'moderator' | 'citizen';
  departmentId: number | null;
  mustChangePassword: boolean;
  permissions: string[];
}

export interface AiAnalyzeApiResult {
  predictionId: string | null;
  aiStatus: 'ok' | 'lightweight' | 'unavailable';
  mode: string;
  modelName: string;
  modelVersion: string;
  detectedLanguage: 'en' | 'kn' | 'kn-en' | 'other';
  suggestedCategoryId: number | null;
  predictedLabel: string | null;
  confidence: number | null;
  confidenceBand: 'high' | 'low' | 'none';
  isLikelySpam: boolean;
  spamReason: string | null;
  isBlurry: boolean;
  suggestedPriority: 'low' | 'medium' | 'high' | 'critical';
  priorityScore: number;
  severity: number;
  hazardTags: string[];
  priorityReasons: string[];
  rawScores: Record<string, number>;
  latencyMs: number;
  note: string;
}

export interface DuplicateCheckApiResult {
  isPotentialDuplicate: boolean;
  reason: string;
  matches: Array<{
    id: string;
    trackingCode: string;
    title: string;
    status: ComplaintStatus;
    upvoteCount: number;
    distanceMeters: number;
    textSimilarity: number;
    imageMatched: boolean;
    similarityScore: number;
    submittedAt: string;
  }>;
}

export interface DepartmentStat {
  id: number;
  code: string;
  name: string;
  total: number;
  approved: number;
  resolved: number;
  rate: number;
  avgDays: number | null;
}

export interface StaffUserItem {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  role: { name: string };
  officerProfile?: {
    designation: string;
    department: { id: number; nameEn: string };
  } | null;
}

export interface AuditLogItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
  createdAt: string;
  actor?: { email: string; fullName: string; role: { name: string } } | null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(init?.headers || {}),
      },
    });
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error(
        'Cannot connect to the backend server. Please verify that the API server is running on port 4000 and try again.'
      );
    }
    throw err instanceof Error ? err : new Error('Network error while contacting the server.');
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const text = await res.text();
      if (text) {
        const data = JSON.parse(text) as {
          error?: string;
          details?: Record<string, string[] | undefined>;
        };
        if (data.error) {
          const fieldMessages = data.details
            ? Object.entries(data.details)
                .flatMap(([field, errs]) => (errs ?? []).map((e) => `${field}: ${e}`))
                .filter(Boolean)
            : [];
          message =
            fieldMessages.length > 0 ? `${data.error} (${fieldMessages.join('; ')})` : data.error;
        }
      } else if (res.status >= 500 && res.status <= 504) {
        message =
          'Backend server is unreachable or did not respond. Please verify that the API server and database are running.';
      }
    } catch {
      if (res.status >= 500 && res.status <= 504) {
        message =
          'Backend server is unreachable or returned an invalid response. Please verify that the API server and database are running.';
      }
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Auth
  async getMe(): Promise<AuthUser | null> {
    try {
      const data = await request<{ user: AuthUser }>('/auth/me');
      return data.user;
    } catch {
      return null;
    }
  },
  async login(email: string, password: string): Promise<AuthUser> {
    const data = await request<{ user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    return data.user;
  },
  async register(email: string, password: string, fullName: string, phone?: string): Promise<AuthUser> {
    const data = await request<{ user: AuthUser }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, fullName, phone }),
    });
    return data.user;
  },
  async logout(): Promise<void> {
    await request('/auth/logout', { method: 'POST', body: JSON.stringify({}) });
  },
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await request('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },

  // Complaints
  async listComplaintsPage(params?: {
    q?: string;
    status?: string;
    categoryId?: number | 'all';
    sort?: 'newest' | 'upvotes';
    page?: number;
    limit?: number;
  }): Promise<{ items: Complaint[]; total: number; page: number; limit: number }> {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.categoryId && params.categoryId !== 'all') qs.set('categoryId', String(params.categoryId));
    if (params?.sort) qs.set('sort', params.sort);
    if (params?.page) qs.set('page', String(params.page));
    qs.set('limit', String(params?.limit ?? 100));
    return request<{ items: Complaint[]; total: number; page: number; limit: number }>(
      `/complaints?${qs.toString()}`
    );
  },

  async createComplaint(payload: {
    title: string;
    description: string;
    categoryId: number;
    lat: number;
    lng: number;
    address: string;
    mediaId?: string | null;
    citizenName?: string;
    citizenPhone?: string;
    citizenEmail?: string;
    aiPredictionId?: string | null;
  }): Promise<{
    complaint: Complaint;
    feedbackToken: string | null;
    wardMatchType: string;
    priorityExplanation: string[];
  }> {
    return request('/complaints', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async toggleUpvote(idOrCode: string): Promise<{ upvoteCount: number; upvotedByMe: boolean }> {
    return request(`/complaints/${encodeURIComponent(idOrCode)}/upvote`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  async submitFeedback(
    idOrCode: string,
    rating: number,
    comment?: string,
    feedbackToken?: string
  ): Promise<Complaint> {
    const data = await request<{ complaint: Complaint }>(`/complaints/${encodeURIComponent(idOrCode)}/feedback`, {
      method: 'POST',
      body: JSON.stringify({ rating, comment, feedbackToken }),
    });
    return data.complaint;
  },

  // Media
  async uploadImage(file: File, mediaType: 'evidence' | 'resolution_proof' = 'evidence'): Promise<{
    mediaId: string;
    url: string;
    width: number;
    height: number;
  }> {
    const form = new FormData();
    form.append('file', file);
    form.append('mediaType', mediaType);
    return request('/media/upload', { method: 'POST', body: form });
  },

  // Locations
  async lookupLocation(lat: number, lng: number): Promise<{
    ward: { id: number | null; wardNumber: number | null; wardName: string; wardLabel: string; zone: string; matchType: string };
    suggestedAddress: string | null;
  }> {
    return request(`/locations/lookup?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`);
  },

  // AI/ML
  async analyzeIssue(payload: {
    mediaId?: string | null;
    title: string;
    description: string;
    categoryId?: number;
  }): Promise<AiAnalyzeApiResult> {
    return request('/ai/analyze', { method: 'POST', body: JSON.stringify(payload) });
  },

  async checkDuplicates(payload: {
    lat: number;
    lng: number;
    categoryId: number;
    title: string;
    description: string;
    mediaId?: string | null;
  }): Promise<DuplicateCheckApiResult> {
    return request('/ai/duplicates', { method: 'POST', body: JSON.stringify(payload) });
  },

  // Analytics & Notifications
  async getPublicAnalytics(): Promise<{ departments: DepartmentStat[]; wards: WardStat[] }> {
    return request('/analytics/public');
  },

  async listNotifications(): Promise<NotificationItem[]> {
    const data = await request<{ items: NotificationItem[] }>('/notifications');
    return data.items;
  },

  async markAllNotificationsRead(): Promise<void> {
    await request('/notifications/read-all', { method: 'POST', body: JSON.stringify({}) });
  },

  // Admin / Officer
  async updateComplaintStatus(
    idOrCode: string,
    payload: {
      status: ComplaintStatus;
      remark?: string;
      rejectionReason?: string;
      departmentName?: DepartmentType;
      departmentOfficer?: string;
      resolutionProofMediaId?: string | null;
      resolutionProofUrl?: string;
    }
  ): Promise<Complaint> {
    const data = await request<{ complaint: Complaint }>(
      `/admin/complaints/${encodeURIComponent(idOrCode)}/status`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    );
    return data.complaint;
  },

  async viewComplaintContact(idOrCode: string): Promise<{
    citizenName: string | null;
    citizenPhone: string | null;
    citizenEmail: string | null;
  }> {
    const data = await request<{
      contact: { citizenName: string | null; citizenPhone: string | null; citizenEmail: string | null };
    }>(`/admin/complaints/${encodeURIComponent(idOrCode)}/contact`);
    return data.contact;
  },

  async getAuditLogs(): Promise<AuditLogItem[]> {
    const data = await request<{ items: AuditLogItem[] }>('/admin/audit-logs?limit=50');
    return data.items;
  },

  async importLegacyComplaints(complaints: unknown[]): Promise<{ imported: number; skipped: number }> {
    return request('/admin/import-legacy', {
      method: 'POST',
      body: JSON.stringify({ complaints }),
    });
  },

  async listStaffUsers(): Promise<StaffUserItem[]> {
    const data = await request<{ items: StaffUserItem[] }>('/admin/users');
    return data.items;
  },

  async createStaffUser(payload: {
    email: string;
    fullName: string;
    password: string;
    role: 'admin' | 'officer' | 'moderator';
    departmentId?: number;
    designation?: string;
  }): Promise<StaffUserItem> {
    const data = await request<{ user: StaffUserItem }>('/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data.user;
  },

  async updateStaffUser(
    id: string,
    payload: { isActive?: boolean; fullName?: string; departmentId?: number }
  ): Promise<void> {
    await request(`/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async correctAiPrediction(predictionId: string, correctedLabel: string): Promise<void> {
    await request(`/admin/ai-predictions/${encodeURIComponent(predictionId)}/correct`, {
      method: 'PATCH',
      body: JSON.stringify({ correctedLabel }),
    });
  },
};
