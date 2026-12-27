export type ComplaintStatus =
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'assigned'
  | 'in_progress'
  | 'resolved'
  | 'rejected';

export type ComplaintPriority = 'low' | 'medium' | 'high' | 'critical';

export type DepartmentType =
  | 'BBMP Road Infrastructure'
  | 'BBMP Solid Waste Management'
  | 'BWSSB Water & Drainage'
  | 'BESCOM Electrical'
  | 'Bengaluru Traffic Police (BTP)'
  | 'BBMP Health & Sanitation'
  | 'BBMP Forest & Parks'
  | 'General Municipal Administration';

export interface LocationCoords {
  lat: number;
  lng: number;
  address: string;
  ward: string;
  zone: string;
}

export interface Complaint {
  id: string; // e.g. "NC-BLR-2026-001"
  title: string;
  description: string;
  categoryId: number; // 1 to 10
  categoryName: string;
  photoUrl: string;
  location: LocationCoords;
  status: ComplaintStatus;
  priority: ComplaintPriority;
  assignedDepartment?: DepartmentType;
  departmentOfficer?: string;
  submittedAt: string;
  updatedAt: string;
  approvedAt?: string;
  resolvedAt?: string;
  rejectionReason?: string;
  officialRemarks?: string[];
  resolutionProofPhoto?: string;
  upvotes: number;
  upvotedByMe?: boolean;
  isFlaggedSpam?: boolean;
  citizenName?: string;
  citizenPhone?: string;
  citizenEmail?: string;
  duplicateOf?: string;
  feedbackRating?: number; // 1 to 5
  feedbackComment?: string;
  statusHistory?: Array<{
    id: string;
    fromStatus: ComplaintStatus | null;
    toStatus: ComplaintStatus;
    reason?: string | null;
    createdAt: string;
  }>;
  aiInsights?: {
    confidence: number;
    detectedCategory: string;
    detectedSeverity: number; // 1-10
    hazardTags: string[];
    summary: string;
  };
  aiPredictions?: Array<{
    id: string;
    task: string;
    modelName: string;
    predictedLabel: string;
    confidence: number;
    isOverridden: boolean;
    correctedLabel?: string | null;
  }>;
}

export interface CategoryDefinition {
  id: number;
  nameEn: string;
  nameKn: string;
  icon: string;
  color: string;
  department: DepartmentType;
  defaultPriority: ComplaintPriority;
}

export interface NotificationItem {
  id: string;
  complaintId: string;
  titleEn: string;
  titleKn: string;
  messageEn: string;
  messageKn: string;
  timestamp: string;
  read: boolean;
  type: 'submission' | 'verification' | 'approved' | 'assignment' | 'in_progress' | 'resolution' | 'info_request';
}

export interface WardStat {
  wardName: string;
  wardNumber: number;
  zone: string;
  totalComplaints: number;
  resolvedComplaints: number;
  avgResolutionDays: number | null;
  resolutionRate: number;
}
