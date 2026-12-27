import React, { useState, useEffect } from 'react';
import {
  Filter,
  CheckCircle2,
  Building2,
  Eye,
  LogOut,
  X,
  ImageOff,
  Lock,
  History,
  Upload,
  Database,
  Users,
  BrainCircuit
} from 'lucide-react';
import { Complaint, ComplaintStatus, DepartmentType } from '../types';
import { CATEGORIES, DEPARTMENTS, STATUS_LABELS } from '../translations/i18n';
import { PRIORITY_LABELS } from '../translations/i18n';
import { isSafeHttpUrl, isSafeImageUrl, getLegacyLocalComplaints } from '../services/storage';
import { api, AuditLogItem, AuthUser, DepartmentStat, StaffUserItem } from '../services/api';

interface AdminDashboardProps {
  complaints: Complaint[];
  departments: DepartmentStat[];
  user: AuthUser;
  lang: 'en' | 'kn';
  onSelectComplaint: (id: string) => void;
  onRefresh: () => Promise<void>;
  onLogout: () => Promise<void>;
}

const ALLOWED_NEXT: Record<ComplaintStatus, ComplaintStatus[]> = {
  submitted: ['under_review', 'rejected'],
  under_review: ['approved', 'rejected'],
  approved: ['assigned', 'rejected'],
  assigned: ['in_progress', 'rejected'],
  in_progress: ['resolved', 'rejected'],
  resolved: [],
  rejected: [],
};

const STATUS_OPTION_LABELS: Record<ComplaintStatus, string> = {
  submitted: '1. Submitted',
  under_review: '2. Under Review',
  approved: '3. Approved (Verified for action)',
  assigned: '4. Assigned to Department',
  in_progress: '5. Work in Progress (Crew deployed)',
  resolved: '6. Resolved (Work completed)',
  rejected: '7. Rejected (Outside scope / duplicate)',
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  complaints,
  departments,
  user,
  lang,
  onSelectComplaint,
  onRefresh,
  onLogout,
}) => {
  const [selectedDeptFilter, setSelectedDeptFilter] = useState<string>('all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('all');
  const [selectedPriorityFilter, setSelectedPriorityFilter] = useState<string>('all');

  const [activeManagingId, setActiveManagingId] = useState<string | null>(null);
  const [newStatus, setNewStatus] = useState<ComplaintStatus>('under_review');
  const [newRemarks, setNewRemarks] = useState<string>('');
  const [newResolutionProof, setNewResolutionProof] = useState<string>('');
  const [proofMediaId, setProofMediaId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState<string>('');
  const [officerName, setOfficerName] = useState<string>('');
  const [assignDept, setAssignDept] = useState<DepartmentType>('BBMP Road Infrastructure');
  const [proofUrlError, setProofUrlError] = useState<string>('');
  const [actionError, setActionError] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [failedThumbnails, setFailedThumbnails] = useState<Record<string, boolean>>({});

  const [privateContact, setPrivateContact] = useState<{
    citizenName: string | null;
    citizenPhone: string | null;
    citizenEmail: string | null;
  } | null>(null);
  const [contactLoading, setContactLoading] = useState(false);

  const [showAuditModal, setShowAuditModal] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [migrationStatus, setMigrationStatus] = useState<string>('');

  // Staff / Officer management state (Admin only)
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [staffUsers, setStaffUsers] = useState<StaffUserItem[]>([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffError, setStaffError] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffPassword, setNewStaffPassword] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<'officer' | 'admin'>('officer');
  const [newStaffDeptId, setNewStaffDeptId] = useState<number>(departments[0]?.id || 1);

  // AI prediction correction state
  const [aiCorrectionLabel, setAiCorrectionLabel] = useState('');
  const [aiCorrectionMsg, setAiCorrectionMsg] = useState('');

  const canAssign = user.permissions.includes('complaint:assign');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveManagingId(null);
        setShowAuditModal(false);
        setShowStaffModal(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const legacyCount = getLegacyLocalComplaints().length;
  const managingComplaint = complaints.find((c) => c.id === activeManagingId);

  const filtered = complaints.filter((c) => {
    const matchesDept = selectedDeptFilter === 'all' || c.assignedDepartment === selectedDeptFilter;
    const matchesStatus = selectedStatusFilter === 'all' || c.status === selectedStatusFilter;
    const matchesPriority = selectedPriorityFilter === 'all' || c.priority === selectedPriorityFilter;
    return matchesDept && matchesStatus && matchesPriority;
  });

  const total = complaints.length;
  const approved = complaints.filter((c) => c.status === 'approved').length;
  const resolved = complaints.filter((c) => c.status === 'resolved').length;
  const inProgress = complaints.filter((c) => c.status === 'in_progress').length;
  const critical = complaints.filter(
    (c) => c.priority === 'critical' && c.status !== 'resolved' && c.status !== 'rejected'
  ).length;
  const resolutionRate = total > 0 ? ((resolved / total) * 100).toFixed(1) : '0';

  const getStatusOptions = (current: ComplaintStatus): ComplaintStatus[] => {
    const next = ALLOWED_NEXT[current] || [];
    const options: ComplaintStatus[] = [current, ...next];
    if (current === 'resolved' && user.role === 'admin' && !options.includes('under_review')) {
      options.push('under_review');
    }
    return options;
  };

  const handleQuickApprove = async (c: Complaint) => {
    setActionError('');
    try {
      await api.updateComplaintStatus(c.id, {
        status: 'approved',
        remark: 'Verified and approved by Municipal Control Room.',
      });
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to approve complaint.');
    }
  };

  const handleOpenManageModal = (c: Complaint) => {
    setActiveManagingId(c.id);
    setNewStatus(c.status);
    setAssignDept(c.assignedDepartment || 'BBMP Road Infrastructure');
    setOfficerName(c.departmentOfficer || '');
    setNewRemarks('');
    setNewResolutionProof('');
    setProofMediaId(null);
    setRejectionReason('');
    setProofUrlError('');
    setActionError('');
    setPrivateContact(null);
  };

  const handleProofFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProofUrlError('');
    try {
      const uploaded = await api.uploadImage(file, 'resolution_proof');
      setProofMediaId(uploaded.mediaId);
      setNewResolutionProof('');
    } catch (err) {
      setProofUrlError(err instanceof Error ? err.message : 'Failed to upload proof photo.');
    }
  };

  const handleLoadContact = async (id: string) => {
    setContactLoading(true);
    try {
      const contact = await api.viewComplaintContact(id);
      setPrivateContact(contact);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not load contact details.');
    } finally {
      setContactLoading(false);
    }
  };

  const handleUpdateComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeManagingId) return;

    const trimmedProof = newResolutionProof.trim();
    if (trimmedProof && !isSafeHttpUrl(trimmedProof)) {
      setProofUrlError(lang === 'en' ? 'Please enter a valid http:// or https:// image URL.' : 'ಮಾನ್ಯ URL ನಮೂದಿಸಿ.');
      return;
    }

    setProofUrlError('');
    setActionError('');
    setIsSaving(true);
    try {
      await api.updateComplaintStatus(activeManagingId, {
        status: newStatus,
        remark: newRemarks.trim() || undefined,
        rejectionReason: newStatus === 'rejected' ? rejectionReason.trim() : undefined,
        ...(canAssign ? { departmentName: assignDept } : {}),
        departmentOfficer: officerName.trim() || undefined,
        resolutionProofMediaId: proofMediaId,
        resolutionProofUrl: !proofMediaId && trimmedProof ? trimmedProof : undefined,
      });
      await onRefresh();
      setActiveManagingId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update complaint status.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenStaffModal = async () => {
    setShowStaffModal(true);
    setStaffLoading(true);
    setStaffError('');
    if (departments.length > 0 && !departments.some((d) => d.id === newStaffDeptId)) {
      setNewStaffDeptId(departments[0].id);
    }
    try {
      setStaffUsers(await api.listStaffUsers());
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Failed to load staff accounts.');
    } finally {
      setStaffLoading(false);
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffError('');
    try {
      await api.createStaffUser({
        email: newStaffEmail.trim(),
        fullName: newStaffName.trim(),
        password: newStaffPassword,
        role: newStaffRole,
        departmentId: newStaffRole === 'officer' ? newStaffDeptId : undefined,
      });
      setNewStaffEmail('');
      setNewStaffName('');
      setNewStaffPassword('');
      setStaffUsers(await api.listStaffUsers());
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not create staff user.');
    }
  };

  const handleToggleStaffActive = async (s: StaffUserItem) => {
    setStaffError('');
    try {
      await api.updateStaffUser(s.id, { isActive: !s.isActive });
      setStaffUsers(await api.listStaffUsers());
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not update staff user.');
    }
  };

  const handleChangeStaffDept = async (s: StaffUserItem, deptId: number) => {
    setStaffError('');
    try {
      await api.updateStaffUser(s.id, { departmentId: deptId });
      setStaffUsers(await api.listStaffUsers());
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not update officer department.');
    }
  };

  const handleCorrectAi = async (predictionId: string) => {
    if (!aiCorrectionLabel) return;
    setAiCorrectionMsg('');
    try {
      await api.correctAiPrediction(predictionId, aiCorrectionLabel);
      setAiCorrectionMsg('AI correction saved for future model improvement.');
      await onRefresh();
    } catch (err) {
      setAiCorrectionMsg(err instanceof Error ? err.message : 'Failed to record correction.');
    }
  };

  const handleOpenAuditLogs = async () => {
    setShowAuditModal(true);
    setAuditLoading(true);
    try {
      const logs = await api.getAuditLogs();
      setAuditLogs(logs);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not load audit logs.');
    } finally {
      setAuditLoading(false);
    }
  };

  const handleImportLegacy = async () => {
    const legacy = getLegacyLocalComplaints();
    if (legacy.length === 0) return;
    setMigrationStatus('Importing...');
    try {
      const res = await api.importLegacyComplaints(legacy);
      setMigrationStatus(`Imported ${res.imported} complaint(s), skipped ${res.skipped} existing.`);
      await onRefresh();
    } catch (err) {
      setMigrationStatus(err instanceof Error ? err.message : 'Migration failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white rounded-2xl p-6 shadow-xl border border-blue-900/50">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
              <span className="text-xs font-bold uppercase tracking-wider text-blue-300">
                {user.fullName} • {user.role.toUpperCase()}
              </span>
            </div>
            <h1 className="text-2xl font-black tracking-tight">
              {lang === 'en' ? 'BBMP & Utility Grievance Command Center' : 'ಬಿಬಿಎಂಪಿ ಮತ್ತು ಸಾರ್ವಜನಿಕ ಕುಂದುಕೊರತೆ ನಿರ್ವಹಣಾ ಕೇಂದ್ರ'}
            </h1>
            <p className="text-xs text-slate-300 max-w-2xl">
              Enforced workflow: Submitted → Under Review → Approved → Assigned → In Progress → Resolved (or Rejected).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {user.permissions.includes('user:manage') && (
              <button
                onClick={() => void handleOpenStaffModal()}
                className="flex items-center space-x-1.5 bg-blue-900/60 hover:bg-blue-800 border border-blue-700/60 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Officers</span>
              </button>
            )}
            {user.permissions.includes('audit:read') && (
              <button
                onClick={() => void handleOpenAuditLogs()}
                className="flex items-center space-x-1.5 bg-blue-900/60 hover:bg-blue-800 border border-blue-700/60 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition"
              >
                <History className="w-3.5 h-3.5" />
                <span>Audit Logs</span>
              </button>
            )}
            <div className="hidden sm:flex items-center space-x-2 bg-blue-900/40 border border-blue-700/50 p-2 rounded-xl text-xs">
              <Building2 className="w-4 h-4 text-emerald-400" />
              <span className="font-semibold">BBMP • BWSSB • BESCOM • BTP</span>
            </div>
            <button
              onClick={() => void onLogout()}
              className="flex items-center space-x-1.5 bg-red-600/80 hover:bg-red-700 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition shadow"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'Sign Out' : 'ನಿರ್ಗಮಿಸಿ'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mt-6">
          <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/10">
            <p className="text-xs text-blue-200 font-medium">{lang === 'en' ? 'Total Complaints' : 'ಒಟ್ಟು ದೂರುಗಳು'}</p>
            <p className="text-2xl font-black mt-1 text-white">{total}</p>
            <p className="text-[10px] text-emerald-300 mt-0.5">PostgreSQL store</p>
          </div>

          <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/10">
            <p className="text-xs text-blue-200 font-medium">{lang === 'en' ? 'Approved Issues' : 'ಅನುಮೋದಿತ ದೂರುಗಳು'}</p>
            <p className="text-2xl font-black mt-1 text-teal-300">{approved}</p>
            <p className="text-[10px] text-teal-200 mt-0.5">Verified for assignment</p>
          </div>

          <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/10">
            <p className="text-xs text-blue-200 font-medium">{lang === 'en' ? 'Resolution Rate' : 'ಪರಿಹಾರದ ದರ'}</p>
            <p className="text-2xl font-black mt-1 text-emerald-400">{resolutionRate}%</p>
            <p className="text-[10px] text-emerald-300 mt-0.5">{resolved} issues resolved</p>
          </div>

          <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/10">
            <p className="text-xs text-blue-200 font-medium">{lang === 'en' ? 'Work in Progress' : 'ಪ್ರಗತಿಯಲ್ಲಿರುವ ಕಾಮಗಾರಿ'}</p>
            <p className="text-2xl font-black mt-1 text-amber-400">{inProgress}</p>
            <p className="text-[10px] text-amber-300 mt-0.5">Crew deployed on-site</p>
          </div>

          <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/10">
            <p className="text-xs text-blue-200 font-medium">{lang === 'en' ? 'Critical Action' : 'ತುರ್ತು ಕ್ರಮ ಅಗತ್ಯ'}</p>
            <p className="text-2xl font-black mt-1 text-red-400">{critical}</p>
            <p className="text-[10px] text-red-300 mt-0.5">Open high-hazard issues</p>
          </div>
        </div>
      </div>

      {/* Safe optional migration banner for legacy localStorage complaints */}
      {user.role === 'admin' && legacyCount > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center space-x-2 text-amber-900">
            <Database className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Detected <strong>{legacyCount}</strong> legacy complaint(s) in browser <code>localStorage</code>. Existing local data is preserved and never cleared automatically.
            </span>
          </div>
          <div className="flex items-center space-x-2">
            {migrationStatus && <span className="font-semibold text-emerald-700">{migrationStatus}</span>}
            <button
              onClick={() => void handleImportLegacy()}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold"
            >
              Migrate to PostgreSQL
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs font-semibold text-red-700">
          {actionError}
        </div>
      )}

      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-700">
            <Filter className="w-4 h-4 text-blue-600" />
            <span>{lang === 'en' ? 'Filter By:' : 'ಫಿಲ್ಟರ್:'}</span>
          </div>

          <select
            value={selectedDeptFilter}
            onChange={(e) => setSelectedDeptFilter(e.target.value)}
            className="text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">🏢 {lang === 'en' ? 'All Departments' : 'ಎಲ್ಲ ಇಲಾಖೆಗಳು'}</option>
            {DEPARTMENTS.map((dept) => (
              <option key={dept} value={dept}>{dept}</option>
            ))}
          </select>

          <select
            value={selectedStatusFilter}
            onChange={(e) => setSelectedStatusFilter(e.target.value)}
            className="text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">⚡ {lang === 'en' ? 'All Statuses' : 'ಎಲ್ಲ ಸ್ಥಿತಿಗಳು'}</option>
            <option value="submitted">Submitted</option>
            <option value="under_review">Under Review</option>
            <option value="approved">Approved</option>
            <option value="assigned">Assigned</option>
            <option value="in_progress">Work in Progress</option>
            <option value="resolved">Resolved</option>
            <option value="rejected">Rejected</option>
          </select>

          <select
            value={selectedPriorityFilter}
            onChange={(e) => setSelectedPriorityFilter(e.target.value)}
            className="text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">🎯 {lang === 'en' ? 'All Priorities' : 'ಎಲ್ಲ ಆದ್ಯತೆಗಳು'}</option>
            <option value="critical">🚨 Critical Only</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>

        <span className="text-xs font-semibold text-slate-500">
          {lang === 'en' ? `Showing ${filtered.length} of ${complaints.length} complaints` : `${complaints.length} ರಲ್ಲಿ ${filtered.length} ದೂರುಗಳು`}
        </span>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3.5">Complaint ID & Photo</th>
                <th className="p-3.5">Category & Title</th>
                <th className="p-3.5">Ward & Location</th>
                <th className="p-3.5">Priority</th>
                <th className="p-3.5">Department</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-500">
                    <p className="font-bold text-sm text-slate-700">
                      {complaints.length === 0 ? 'No complaints submitted yet' : 'No complaints match your filters'}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      {complaints.length === 0
                        ? 'Real citizen reports will appear here once submitted.'
                        : 'Try clearing or adjusting the selected filters.'}
                    </p>
                  </td>
                </tr>
              ) : filtered.map((c) => {
                const statusMeta = STATUS_LABELS[c.status] || STATUS_LABELS.submitted;
                const priorityMeta = PRIORITY_LABELS[c.priority] || PRIORITY_LABELS.medium;
                const cat = CATEGORIES.find((cat) => cat.id === c.categoryId) || CATEGORIES[0];

                return (
                  <tr key={c.id} className="hover:bg-slate-50/80 transition">
                    <td className="p-3.5 whitespace-nowrap">
                      <div className="flex items-center space-x-2.5">
                        {isSafeImageUrl(c.photoUrl) && !failedThumbnails[c.id] ? (
                          <img
                            src={c.photoUrl}
                            alt="thumbnail"
                            className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                            onError={() => setFailedThumbnails((prev) => ({ ...prev, [c.id]: true }))}
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 shrink-0 flex items-center justify-center text-slate-400">
                            <ImageOff className="w-4 h-4" />
                          </div>
                        )}
                        <div>
                          <p className="font-mono font-bold text-slate-900">{c.id}</p>
                          <p className="text-[10px] text-slate-400">
                            {new Date(c.submittedAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="p-3.5 max-w-xs">
                      <p className="font-bold text-slate-900 line-clamp-1">
                        {c.isFlaggedSpam && <span className="text-red-600 mr-1">[SPAM?]</span>}
                        {c.title}
                      </p>
                      <span className="text-[10px] font-semibold text-slate-500">{cat.nameEn}</span>
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      <p className="font-medium text-slate-800">{c.location.ward}</p>
                      <p className="text-[10px] text-slate-400">Zone: {c.location.zone}</p>
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${priorityMeta.badgeBg}`}>
                        {c.priority.toUpperCase()}
                      </span>
                    </td>
                    <td className="p-3.5 whitespace-nowrap font-medium text-slate-700">
                      {c.assignedDepartment ? c.assignedDepartment.replace('BBMP ', '') : <span className="text-amber-600 italic">Unassigned</span>}
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${statusMeta.badgeBg}`}>
                        {statusMeta.labelEn}
                      </span>
                    </td>
                    <td className="p-3.5 whitespace-nowrap text-right space-x-2">
                      <button
                        onClick={() => onSelectComplaint(c.id)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
                        title="View details"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {c.status === 'under_review' && user.permissions.includes('complaint:approve') && (
                        <button
                          onClick={() => void handleQuickApprove(c)}
                          className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-teal-50 text-teal-700 hover:bg-teal-100 border border-teal-200 transition"
                          title="Approve for assignment"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{lang === 'en' ? 'Approve' : 'ಅನುಮೋದಿಸಿ'}</span>
                        </button>
                      )}
                      <button
                        onClick={() => handleOpenManageModal(c)}
                        className="px-2.5 py-1 rounded-lg text-xs font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition"
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manage Complaint Modal */}
      {managingComplaint && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Manage Complaint"
        >
          <div className="relative w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-6">
            <div className="bg-gradient-to-r from-blue-900 to-indigo-900 text-white px-6 py-4 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">Municipal Action: #{managingComplaint.id}</h3>
                <p className="text-xs text-blue-200">{managingComplaint.title}</p>
              </div>
              <button onClick={() => setActiveManagingId(null)} className="text-blue-200 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateComplaint} className="p-6 space-y-4 text-xs">
              {/* Audited Private Contact Info */}
              {user.permissions.includes('pii:view') && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-700 flex items-center space-x-1.5">
                      <Lock className="w-3.5 h-3.5 text-slate-500" />
                      <span>Private Citizen Contact (audited access)</span>
                    </span>
                    {!privateContact && (
                      <button
                        type="button"
                        onClick={() => void handleLoadContact(managingComplaint.id)}
                        disabled={contactLoading}
                        className="text-[11px] font-bold text-blue-700 hover:underline"
                      >
                        {contactLoading ? 'Loading...' : 'Reveal Contact'}
                      </button>
                    )}
                  </div>
                  {privateContact && (
                    <div className="mt-2 text-slate-700 space-y-0.5">
                      <p>Name: {privateContact.citizenName || 'Anonymous'}</p>
                      <p>Phone: {privateContact.citizenPhone || 'Not provided'}</p>
                      <p>Email: {privateContact.citizenEmail || 'Not provided'}</p>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Assign Department {!canAssign && <span className="text-[10px] font-normal text-slate-500">(read-only for officers)</span>}
                </label>
                <select
                  value={assignDept}
                  disabled={!canAssign}
                  onChange={(e) => setAssignDept(e.target.value as DepartmentType)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-medium disabled:opacity-60"
                >
                  {DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                </select>
              </div>

              {user.permissions.includes('ai:correct') && managingComplaint.aiPredictions && managingComplaint.aiPredictions.length > 0 && (
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3 space-y-2">
                  <div className="flex items-center space-x-1.5 font-bold text-emerald-900">
                    <BrainCircuit className="w-3.5 h-3.5 text-emerald-600" />
                    <span>AI Prediction Review: {managingComplaint.aiPredictions[0].predictedLabel}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={aiCorrectionLabel}
                      onChange={(e) => setAiCorrectionLabel(e.target.value)}
                      className="flex-1 bg-white border border-emerald-300 rounded-lg p-1.5 text-xs"
                    >
                      <option value="">Select corrected category...</option>
                      {CATEGORIES.map((cat) => (
                        <option key={cat.id} value={cat.nameEn}>{cat.nameEn}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleCorrectAi(managingComplaint.aiPredictions![0].id)}
                      disabled={!aiCorrectionLabel}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold disabled:opacity-50"
                    >
                      Save Override
                    </button>
                  </div>
                  {aiCorrectionMsg && <p className="text-[11px] font-semibold text-emerald-800">{aiCorrectionMsg}</p>}
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Responsible Officer / Engineer</label>
                <input
                  type="text"
                  value={officerName}
                  onChange={(e) => setOfficerName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                  placeholder="e.g. Er. Manjunath (AEE - Road Infra)"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Update Official Status (Strict Workflow)</label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as ComplaintStatus)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold text-slate-800"
                >
                  {getStatusOptions(managingComplaint.status).map((st) => (
                    <option key={st} value={st}>{STATUS_OPTION_LABELS[st]}</option>
                  ))}
                </select>
                <p className="text-[10px] text-slate-500 mt-1">
                  Only valid next transitions are shown. Complaints must be Approved before Assigned.
                </p>
              </div>

              {newStatus === 'rejected' && (
                <div className="bg-red-50 border border-red-200 p-3 rounded-lg space-y-1">
                  <label className="block font-bold text-red-800 mb-1">Official Rejection Reason *</label>
                  <input
                    type="text"
                    required
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="e.g. Private property / Duplicate ticket"
                    className="w-full bg-white border border-red-300 rounded-lg p-2 text-slate-800"
                  />
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Official Engineering Remarks</label>
                <textarea
                  rows={2}
                  value={newRemarks}
                  onChange={(e) => setNewRemarks(e.target.value)}
                  placeholder="Inspection notes or work order reference..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                />
              </div>

              {newStatus === 'resolved' && (
                <div className="space-y-2 bg-emerald-50 border border-emerald-200 p-3 rounded-lg">
                  <label className="block font-bold text-emerald-800">Resolution Proof Photo (Upload or URL)</label>
                  <label className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 font-semibold cursor-pointer hover:bg-emerald-100">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{proofMediaId ? 'Proof photo uploaded ✓' : 'Upload proof image'}</span>
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleProofFileChange} className="hidden" />
                  </label>
                  <input
                    type="url"
                    value={newResolutionProof}
                    onChange={(e) => {
                      setNewResolutionProof(e.target.value);
                      setProofUrlError('');
                    }}
                    placeholder="Or paste https:// image URL"
                    className="w-full bg-white border border-emerald-300 rounded-lg p-2 text-slate-800"
                  />
                  {proofUrlError && <p className="text-[11px] text-red-600 font-semibold">{proofUrlError}</p>}
                </div>
              )}

              {actionError && <p className="text-xs font-semibold text-red-600">{actionError}</p>}

              <div className="pt-3 flex items-center justify-end space-x-2 border-t border-slate-100">
                <button type="button" onClick={() => setActiveManagingId(null)} className="px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-100 font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={isSaving} className="px-5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold shadow disabled:opacity-60">
                  {isSaving ? 'Saving...' : 'Save & Notify Citizen'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Officers & Staff Management Modal */}
      {showStaffModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Staff and Officer Management"
        >
          <div className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[85vh] flex flex-col">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-bold text-sm flex items-center space-x-2">
                <Users className="w-4 h-4 text-blue-300" />
                <span>Manage Officers & Admin Staff</span>
              </h3>
              <button onClick={() => setShowStaffModal(false)} className="text-slate-300 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-5 space-y-5 text-xs">
              <form onSubmit={handleCreateStaff} className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={newStaffName}
                  onChange={(e) => setNewStaffName(e.target.value)}
                  className="bg-white border border-slate-300 rounded-lg p-2"
                />
                <input
                  type="email"
                  required
                  placeholder="Email (e.g. officer@dept.gov.in)"
                  value={newStaffEmail}
                  onChange={(e) => setNewStaffEmail(e.target.value)}
                  className="bg-white border border-slate-300 rounded-lg p-2"
                />
                <input
                  type="password"
                  required
                  minLength={12}
                  placeholder="Temp Password (min 12 chars)"
                  value={newStaffPassword}
                  onChange={(e) => setNewStaffPassword(e.target.value)}
                  className="bg-white border border-slate-300 rounded-lg p-2"
                />
                <select
                  value={newStaffRole}
                  onChange={(e) => setNewStaffRole(e.target.value as 'officer' | 'admin')}
                  className="bg-white border border-slate-300 rounded-lg p-2 font-semibold"
                >
                  <option value="officer">Department Officer</option>
                  <option value="admin">Administrator</option>
                </select>
                {newStaffRole === 'officer' && (
                  <select
                    value={newStaffDeptId}
                    onChange={(e) => setNewStaffDeptId(Number(e.target.value))}
                    className="bg-white border border-slate-300 rounded-lg p-2 sm:col-span-2"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                )}
                <button
                  type="submit"
                  className="sm:col-span-2 bg-blue-700 hover:bg-blue-800 text-white font-bold py-2 rounded-lg"
                >
                  Create Account
                </button>
              </form>

              {staffError && <p className="text-red-600 font-semibold">{staffError}</p>}

              {staffLoading ? (
                <p className="text-slate-500">Loading staff accounts...</p>
              ) : (
                <table className="w-full text-left">
                  <thead className="border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 pr-3">Name & Email</th>
                      <th className="py-2 pr-3">Role</th>
                      <th className="py-2 pr-3">Department</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {staffUsers.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2 pr-3">
                          <p className="font-bold text-slate-800">{s.fullName}</p>
                          <p className="text-[11px] text-slate-500">{s.email}</p>
                        </td>
                        <td className="py-2 pr-3 font-semibold uppercase text-blue-700">{s.role.name}</td>
                        <td className="py-2 pr-3">
                          {s.role.name === 'officer' ? (
                            <select
                              value={s.officerProfile?.department.id || ''}
                              onChange={(e) => void handleChangeStaffDept(s, Number(e.target.value))}
                              className="bg-slate-50 border border-slate-200 rounded px-2 py-1 text-[11px]"
                            >
                              {departments.map((d) => (
                                <option key={d.id} value={d.id}>{d.name}</option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-slate-400">All</span>
                          )}
                        </td>
                        <td className="py-2">
                          <button
                            type="button"
                            disabled={s.id === user.id}
                            onClick={() => void handleToggleStaffActive(s)}
                            className={`px-2.5 py-1 rounded-lg font-bold border text-[11px] disabled:opacity-40 ${
                              s.isActive
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-red-50 text-red-700 border-red-200'
                            }`}
                          >
                            {s.isActive ? 'Active' : 'Disabled'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Audit Log Modal */}
      {showAuditModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Audit Logs"
        >
          <div className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[80vh] flex flex-col">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="font-bold text-sm flex items-center space-x-2">
                <History className="w-4 h-4 text-emerald-400" />
                <span>Immutable Security & Admin Audit Logs</span>
              </h3>
              <button onClick={() => setShowAuditModal(false)} className="text-slate-300 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 text-xs">
              {auditLoading ? (
                <p className="text-slate-500">Loading audit trail...</p>
              ) : auditLogs.length === 0 ? (
                <p className="text-slate-500">No audit entries recorded yet.</p>
              ) : (
                <table className="w-full text-left">
                  <thead className="border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 pr-3">Time</th>
                      <th className="py-2 pr-3">Actor</th>
                      <th className="py-2 pr-3">Action</th>
                      <th className="py-2">Entity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2 pr-3 whitespace-nowrap text-slate-500">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2 pr-3 font-medium text-slate-800">
                          {log.actor ? `${log.actor.fullName} (${log.actor.role.name})` : 'System / Unauthenticated'}
                        </td>
                        <td className="py-2 pr-3 font-mono font-bold text-blue-700">{log.action}</td>
                        <td className="py-2 font-mono text-slate-600">{log.entityType}:{log.entityId}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
