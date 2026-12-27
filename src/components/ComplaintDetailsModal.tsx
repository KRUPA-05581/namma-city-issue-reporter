import React, { useState, useEffect } from 'react';
import {
  X,
  MapPin,
  ThumbsUp,
  CheckCircle2,
  Building2,
  AlertCircle,
  Star,
  BrainCircuit,
  Share2,
  FileText,
  ImageOff
} from 'lucide-react';
import { Complaint, ComplaintStatus } from '../types';
import { CATEGORIES, STATUS_LABELS, PRIORITY_LABELS } from '../translations/i18n';
import { getFeedbackToken, isSafeImageUrl } from '../services/storage';
import { api } from '../services/api';

interface ComplaintDetailsModalProps {
  complaint: Complaint | null;
  onClose: () => void;
  onUpvote: (id: string) => void;
  onFeedbackSaved?: (updated: Complaint) => void;
  lang: 'en' | 'kn';
}

export const ComplaintDetailsModal: React.FC<ComplaintDetailsModalProps> = ({
  complaint,
  onClose,
  onUpvote,
  onFeedbackSaved,
  lang,
}) => {
  const [feedbackRating, setFeedbackRating] = useState<number>(complaint?.feedbackRating || 5);
  const [feedbackComment, setFeedbackComment] = useState<string>(complaint?.feedbackComment || '');
  const [feedbackSubmitted, setFeedbackSubmitted] = useState<boolean>(!!complaint?.feedbackRating);
  const [photoError, setPhotoError] = useState(false);
  const [proofError, setProofError] = useState(false);

  // Reset feedback & image error states whenever the selected complaint changes
  useEffect(() => {
    setFeedbackRating(complaint?.feedbackRating || 5);
    setFeedbackComment(complaint?.feedbackComment || '');
    setFeedbackSubmitted(!!complaint?.feedbackRating);
    setPhotoError(false);
    setProofError(false);
  }, [complaint?.id, complaint?.feedbackRating, complaint?.feedbackComment]);

  useEffect(() => {
    if (!complaint) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [complaint, onClose]);

  if (!complaint) return null;

  const hasValidPhoto = isSafeImageUrl(complaint.photoUrl) && !photoError;
  const hasValidProof = isSafeImageUrl(complaint.resolutionProofPhoto) && !proofError;

  const cat = CATEGORIES.find((c) => c.id === complaint.categoryId) || CATEGORIES[0];
  const statusMeta = STATUS_LABELS[complaint.status] || STATUS_LABELS.submitted;
  const priorityMeta = PRIORITY_LABELS[complaint.priority] || PRIORITY_LABELS.medium;

  // The 7 official visual tracking statuses (6 linear stages + rejected)
  const steps: { key: ComplaintStatus; titleEn: string; titleKn: string; descEn: string; descKn: string }[] = [
    {
      key: 'submitted',
      titleEn: 'Submitted',
      titleKn: 'ಸಲ್ಲಿಸಲಾಗಿದೆ',
      descEn: 'Complaint logged into municipal digital registry.',
      descKn: 'ದೂರು ನೋಂದಣಿ ವ್ಯವಸ್ಥೆಯಲ್ಲಿ ದಾಖಲಾಗಿದೆ.',
    },
    {
      key: 'under_review',
      titleEn: 'Under Review',
      titleKn: 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ',
      descEn: 'BBMP Control Room verifying coordinates & photos.',
      descKn: 'ಬಿಬಿಎಂಪಿ ಕಂಟ್ರೋಲ್ ರೂಮ್ ಪರಿಶೀಲಿಸುತ್ತಿದೆ.',
    },
    {
      key: 'approved',
      titleEn: 'Approved',
      titleKn: 'ಅನುಮೋದಿಸಲಾಗಿದೆ',
      descEn: 'Verified and approved for municipal action.',
      descKn: 'ಪರಿಶೀಲಿಸಿ ಕ್ರಮಕ್ಕಾಗಿ ಅನುಮೋದಿಸಲಾಗಿದೆ.',
    },
    {
      key: 'assigned',
      titleEn: 'Assigned to Dept',
      titleKn: 'ಇಲಾಖೆಗೆ ನಿಯೋಜಿಸಲಾಗಿದೆ',
      descEn: `Dispatched to ${complaint.assignedDepartment || 'responsible civic division'}.`,
      descKn: 'ಸಂಬಂಧಪಟ್ಟ ಇಲಾಖೆಗೆ ವರ್ಗಾಯಿಸಲಾಗಿದೆ.',
    },
    {
      key: 'in_progress',
      titleEn: 'Work in Progress',
      titleKn: 'ಕೆಲಸ ಪ್ರಗತಿಯಲ್ಲಿದೆ',
      descEn: 'Field engineering crew deployed on-site.',
      descKn: 'ಸ್ಥಳದಲ್ಲಿ ಕಾಮಗಾರಿ ಆರಂಭವಾಗಿದೆ.',
    },
    {
      key: 'resolved',
      titleEn: 'Resolved',
      titleKn: 'ಪರಿಹರಿಸಲಾಗಿದೆ',
      descEn: 'Work completed, verified & photographic proof uploaded.',
      descKn: 'ಕಾಮಗಾರಿ ಪೂರ್ಣಗೊಂಡಿದೆ ಮತ್ತು ಪರಿಶೀಲಿಸಲಾಗಿದೆ.',
    },
  ];

  const currentStepIdx = steps.findIndex((s) => s.key === complaint.status);
  const isRejected = complaint.status === 'rejected';

  const [feedbackError, setFeedbackError] = useState<string>('');

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackError('');
    try {
      const updated = await api.submitFeedback(
        complaint.id,
        feedbackRating,
        feedbackComment,
        getFeedbackToken(complaint.id)
      );
      setFeedbackSubmitted(true);
      onFeedbackSaved?.(updated);
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Failed to save feedback.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Complaint Details"
    >
      <div className="relative w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-6 animate-in fade-in zoom-in-95">
        {/* Modal Top Header */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <span className="font-mono text-xs bg-emerald-600 px-2.5 py-1 rounded-md font-bold">
              {complaint.id}
            </span>
            <span className="text-xs text-slate-300">
              {new Date(complaint.submittedAt).toLocaleString([], {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </span>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => {
                if (navigator.share) {
                  navigator.share({
                    title: `Namma City: ${complaint.title}`,
                    text: `Track this civic issue in Bengaluru: ${complaint.title}`,
                    url: window.location.href,
                  });
                } else {
                  navigator.clipboard.writeText(window.location.href);
                  alert(lang === 'en' ? 'Complaint link copied to clipboard!' : 'ದೂರಿನ ಲಿಂಕ್ ಕಾಪಿ ಮಾಡಲಾಗಿದೆ!');
                }
              }}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition"
              title="Share complaint link"
            >
              <Share2 className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Content Body */}
        <div className="p-6 max-h-[82vh] overflow-y-auto space-y-6">
          {/* Title & Category Info */}
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span
                className="text-xs font-bold px-2.5 py-1 rounded-full text-white"
                style={{ backgroundColor: cat.color }}
              >
                #{cat.id} {lang === 'en' ? cat.nameEn : cat.nameKn}
              </span>
              <span className={`text-xs font-bold px-2.5 py-1 rounded-full border ${priorityMeta.badgeBg}`}>
                {lang === 'en' ? `Priority: ${priorityMeta.labelEn}` : `ಆದ್ಯತೆ: ${priorityMeta.labelKn}`}
              </span>
              <span className={`text-xs font-bold px-2.5 py-1 rounded-full border ${statusMeta.badgeBg}`}>
                {lang === 'en' ? statusMeta.labelEn : statusMeta.labelKn}
              </span>
            </div>

            <h2 className="text-xl font-black text-slate-900 leading-tight">
              {complaint.title}
            </h2>

            <p className="text-xs text-slate-500 mt-1 flex items-center space-x-1">
              <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>{complaint.location.address} • {complaint.location.ward}</span>
            </p>
          </div>

          {/* Photographs Section: Before & After */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <p className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                {lang === 'en' ? 'Original Evidence Photo' : 'ಮೂಲ ಸಾಕ್ಷ್ಯ ಛಾಯಾಚಿತ್ರ'}
              </p>
              <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 h-56 flex items-center justify-center">
                {hasValidPhoto ? (
                  <img
                    src={complaint.photoUrl}
                    alt="Complaint Evidence"
                    className="w-full h-full object-cover"
                    onError={() => setPhotoError(true)}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-slate-400 space-y-2 p-4 text-center">
                    <ImageOff className="w-8 h-8" />
                    <span className="text-xs font-medium">
                      {lang === 'en' ? 'No photo provided' : 'ಯಾವುದೇ ಛಾಯಾಚಿತ್ರ ನೀಡಿಲ್ಲ'}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {hasValidProof ? (
              <div>
                <p className="text-xs font-bold text-emerald-700 uppercase tracking-wider mb-1.5 flex items-center space-x-1">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>{lang === 'en' ? 'Official Resolution Proof' : 'ಪರಿಹಾರದ ಅಧಿಕೃತ ಫೋಟೋ'}</span>
                </p>
                <div className="rounded-xl overflow-hidden border-2 border-emerald-500 bg-slate-100 h-56">
                  <img
                    src={complaint.resolutionProofPhoto}
                    alt="Resolution Evidence"
                    className="w-full h-full object-cover"
                    onError={() => setProofError(true)}
                  />
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 flex flex-col justify-center text-xs text-slate-500 space-y-2 h-56">
                <div className="flex items-center space-x-2 font-semibold text-slate-700">
                  <Building2 className="w-4 h-4 text-emerald-600" />
                  <span>{lang === 'en' ? 'Assigned Civic Authority' : 'ನಿಯೋಜಿತ ಪ್ರಾಧಿಕಾರ'}</span>
                </div>
                <p className="text-slate-800 font-bold">{complaint.assignedDepartment}</p>
                {complaint.departmentOfficer && (
                  <p className="text-[11px] text-slate-600">Officer: {complaint.departmentOfficer}</p>
                )}
                <div className="pt-2 text-[11px] text-slate-400 border-t border-slate-200">
                  Resolution photo proof will be published here upon work completion.
                </div>
              </div>
            )}
          </div>

          {/* Description */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs space-y-1">
            <span className="font-bold text-slate-700 uppercase tracking-wider text-[10px]">
              {lang === 'en' ? 'Detailed Citizen Description' : 'ನಾಗರಿಕರ ವಿವರಣೆ'}
            </span>
            <p className="text-slate-800 leading-relaxed">{complaint.description}</p>
          </div>

          {/* AI Insights Card */}
          {complaint.aiInsights && (
            <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 rounded-xl p-4 text-xs space-y-2">
              <div className="flex items-center justify-between font-bold text-emerald-950">
                <span className="flex items-center space-x-1.5">
                  <BrainCircuit className="w-4 h-4 text-emerald-600" />
                  <span>AI Automated Triage & Impact Analysis</span>
                </span>
                <span className="text-[10px] bg-emerald-600 text-white px-2 py-0.5 rounded">
                  Confidence: {(complaint.aiInsights.confidence * 100).toFixed(0)}%
                </span>
              </div>
              <p className="text-slate-700">{complaint.aiInsights.summary}</p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {complaint.aiInsights.hazardTags.map((tag, i) => (
                  <span
                    key={i}
                    className="bg-white border border-emerald-200 text-emerald-800 text-[10px] px-2 py-0.5 rounded-full font-medium"
                  >
                    ⚠️ {tag}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* 5. Complaint Tracking System: Visual Stepper */}
          <div className="space-y-3 pt-2">
            <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider">
              {lang === 'en' ? 'Visual Complaint Tracking Timeline' : 'ದೂರು ಪ್ರಗತಿ ಹಂತಗಳು'}
            </h4>

            {isRejected ? (
              <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 space-y-1">
                <p className="font-bold flex items-center space-x-1">
                  <AlertCircle className="w-4 h-4 text-red-600" />
                  <span>Complaint Rejected</span>
                </p>
                <p>Reason: {complaint.rejectionReason || 'Duplicate submission or out of municipal jurisdiction.'}</p>
              </div>
            ) : (
              <div className="relative">
                {/* Horizontal progress bar behind steps */}
                <div className="hidden sm:block absolute top-5 left-8 right-8 h-1 bg-slate-200 -z-0">
                  <div
                    className="h-full bg-emerald-600 transition-all duration-500"
                    style={{
                      width: `${(Math.max(0, currentStepIdx) / (steps.length - 1)) * 100}%`,
                    }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-6 gap-2 relative z-10">
                  {steps.map((step, idx) => {
                    const isPassed = idx <= currentStepIdx;
                    const isCurrent = idx === currentStepIdx;

                    return (
                      <div
                        key={step.key}
                        className={`flex sm:flex-col items-center sm:text-center p-2.5 rounded-xl transition ${
                          isCurrent
                            ? 'bg-emerald-50 border border-emerald-300 ring-2 ring-emerald-500/20'
                            : isPassed
                            ? 'bg-white'
                            : 'bg-slate-50 opacity-60'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs shrink-0 sm:mb-2 transition ${
                            isPassed
                              ? 'bg-emerald-600 text-white shadow'
                              : 'bg-slate-200 text-slate-500'
                          }`}
                        >
                          {isPassed ? <CheckCircle2 className="w-5 h-5" /> : idx + 1}
                        </div>
                        <div className="ml-3 sm:ml-0">
                          <p className="font-bold text-xs text-slate-800">
                            {lang === 'en' ? step.titleEn : step.titleKn}
                          </p>
                          <p className="text-[10px] text-slate-500 leading-tight hidden sm:block mt-0.5">
                            {lang === 'en' ? step.descEn : step.descKn}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Official Remarks History */}
          {complaint.officialRemarks && complaint.officialRemarks.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs space-y-2">
              <span className="font-bold text-slate-700 uppercase tracking-wider text-[10px] flex items-center space-x-1.5">
                <FileText className="w-3.5 h-3.5 text-emerald-600" />
                <span>{lang === 'en' ? 'Municipal Action Log & Remarks' : 'ಅಧಿಕಾರಿಗಳ ಟಿಪ್ಪಣಿಗಳು'}</span>
              </span>
              <ul className="space-y-1.5">
                {complaint.officialRemarks.map((remark, idx) => (
                  <li key={idx} className="flex items-start space-x-2 text-slate-700">
                    <span className="text-emerald-600 font-bold">•</span>
                    <span>{remark}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Citizen Post-Resolution Feedback & Star Rating */}
          {complaint.status === 'resolved' && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-emerald-950 uppercase tracking-wider text-[11px] flex items-center space-x-1.5">
                  <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                  <span>
                    {lang === 'en'
                      ? 'Citizen Resolution Feedback & Rating'
                      : 'ಪರಿಹಾರದ ನಂತರ ನಾಗರಿಕ ತೃಪ್ತಿ ರೇಟಿಂಗ್'}
                  </span>
                </span>
                {feedbackSubmitted && (
                  <span className="text-emerald-700 font-bold bg-white px-2 py-0.5 rounded text-[10px] border border-emerald-300">
                    ✓ Feedback Recorded
                  </span>
                )}
              </div>

              {feedbackSubmitted ? (
                <div className="space-y-1 text-slate-700">
                  <div className="flex items-center space-x-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`w-4 h-4 ${
                          star <= feedbackRating
                            ? 'text-amber-500 fill-amber-500'
                            : 'text-slate-300'
                        }`}
                      />
                    ))}
                    <span className="font-bold text-slate-800 ml-2">{feedbackRating}/5 Stars</span>
                  </div>
                  {feedbackComment && (
                    <p className="text-xs italic bg-white p-2.5 rounded-lg border border-emerald-100">
                      "{feedbackComment}"
                    </p>
                  )}
                </div>
              ) : (
                <form onSubmit={handleFeedbackSubmit} className="space-y-2.5">
                  <div className="flex items-center space-x-2">
                    <span className="text-slate-600 font-medium">Rate the resolution quality:</span>
                    <div className="flex space-x-1">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setFeedbackRating(s)}
                          className="p-1 hover:scale-125 transition"
                        >
                          <Star
                            className={`w-5 h-5 ${
                              s <= feedbackRating
                                ? 'text-amber-500 fill-amber-500'
                                : 'text-slate-300'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="text"
                    value={feedbackComment}
                    onChange={(e) => setFeedbackComment(e.target.value)}
                    placeholder={
                      lang === 'en'
                        ? 'Leave a note for the municipal engineering crew...'
                        : 'ಕಾಮಗಾರಿಯ ಬಗ್ಗೆ ನಿಮ್ಮ ಅಭಿಪ್ರಾಯ ತಿಳಿಸಿ...'
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs shadow"
                  >
                    {lang === 'en' ? 'Submit Rating' : 'ರೇಟಿಂಗ್ ಸಲ್ಲಿಸಿ'}
                  </button>
                  {feedbackError && (
                    <p className="text-[11px] font-semibold text-red-600">{feedbackError}</p>
                  )}
                </form>
              )}
            </div>
          )}

          {/* Bottom Actions */}
          <div className="pt-2 flex items-center justify-between border-t border-slate-100">
            <button
              onClick={() => onUpvote(complaint.id)}
              className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-bold transition border ${
                complaint.upvotedByMe
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <ThumbsUp
                className={`w-4 h-4 ${
                  complaint.upvotedByMe ? 'text-emerald-600 fill-emerald-600' : ''
                }`}
              />
              <span>
                {complaint.upvotes} {lang === 'en' ? 'Citizens Supported' : 'ನಾಗರಿಕರು ಬೆಂಬಲಿಸಿದ್ದಾರೆ'}
              </span>
            </button>

            <button
              onClick={onClose}
              className="bg-slate-900 text-white px-5 py-2 rounded-xl text-xs font-bold hover:bg-slate-800 transition"
            >
              {lang === 'en' ? 'Close Window' : 'ಮುಚ್ಚಿ'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
