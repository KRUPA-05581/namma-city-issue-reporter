import React, { useState, useEffect } from 'react';
import {
  MapPin,
  ThumbsUp,
  ArrowRight,
  ImageOff
} from 'lucide-react';
import { Complaint } from '../types';
import { CATEGORIES, STATUS_LABELS } from '../translations/i18n';
import { isSafeImageUrl } from '../services/storage';

interface ComplaintCardProps {
  complaint: Complaint;
  onSelect: (id: string) => void;
  onUpvote: (id: string) => void;
  lang: 'en' | 'kn';
}

export const ComplaintCard: React.FC<ComplaintCardProps> = ({
  complaint,
  onSelect,
  onUpvote,
  lang,
}) => {
  const cat = CATEGORIES.find((c) => c.id === complaint.categoryId) || CATEGORIES[0];
  const statusMeta = STATUS_LABELS[complaint.status] || STATUS_LABELS.submitted;
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [complaint.photoUrl]);

  const hasValidPhoto = isSafeImageUrl(complaint.photoUrl) && !imgError;

  // Visual status step indices (0 to 5)
  const statusSteps = ['submitted', 'under_review', 'approved', 'assigned', 'in_progress', 'resolved'];
  const currentStepIndex = statusSteps.indexOf(complaint.status);

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-all duration-200 overflow-hidden flex flex-col group">
      {/* Top Image Banner */}
      <div className="relative h-48 w-full bg-slate-100 overflow-hidden cursor-pointer flex items-center justify-center" onClick={() => onSelect(complaint.id)}>
        {hasValidPhoto ? (
          <img
            src={complaint.photoUrl}
            alt={complaint.title}
            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="flex flex-col items-center justify-center text-slate-400 space-y-1.5">
            <ImageOff className="w-8 h-8" />
            <span className="text-[11px] font-medium">
              {lang === 'en' ? 'No photo provided' : 'ಚಿತ್ರ ನೀಡಿಲ್ಲ'}
            </span>
          </div>
        )}

        {/* Priority & Status Badges */}
        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          <span
            className="text-[10px] font-bold px-2 py-0.5 rounded-full text-white shadow-sm flex items-center space-x-1"
            style={{ backgroundColor: cat.color }}
          >
            <span>{cat.id}.</span>
            <span>{lang === 'en' ? cat.nameEn.split(' ')[0] : cat.nameKn.split(' ')[0]}</span>
          </span>

          {complaint.priority === 'critical' && (
            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-red-600 text-white shadow-md animate-pulse">
              🚨 {lang === 'en' ? 'CRITICAL' : 'ತುರ್ತು'}
            </span>
          )}
        </div>

        <div className="absolute top-3 right-3">
          <span className="bg-black/75 backdrop-blur-md text-white text-[10px] font-mono font-bold px-2 py-1 rounded-lg">
            #{complaint.id}
          </span>
        </div>

        {/* Bottom overlay with location */}
        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-slate-950/80 via-slate-950/40 to-transparent p-3 pt-6 text-white text-xs flex items-center justify-between">
          <span className="flex items-center space-x-1 truncate font-medium">
            <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">{complaint.location.ward}</span>
          </span>
          <span className="text-[10px] text-slate-300 shrink-0">
            {new Date(complaint.submittedAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
          </span>
        </div>
      </div>

      {/* Card Content Body */}
      <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
        <div>
          <h3
            onClick={() => onSelect(complaint.id)}
            className="font-bold text-slate-900 text-sm leading-snug line-clamp-2 hover:text-emerald-700 cursor-pointer transition"
          >
            {complaint.title}
          </h3>

          <p className="text-xs text-slate-500 line-clamp-2 mt-1.5">
            {complaint.description}
          </p>
        </div>

        {/* 7-stage miniature visual tracking progress bar */}
        <div className="pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between text-[11px] mb-1.5 font-medium">
            <span className="text-slate-500">{lang === 'en' ? 'Status' : 'ಸ್ಥಿತಿ'}:</span>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${statusMeta.badgeBg}`}
            >
              {lang === 'en' ? statusMeta.labelEn : statusMeta.labelKn}
            </span>
          </div>

          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden flex">
            {complaint.status === 'rejected' ? (
              <div className="w-full bg-red-500 h-full"></div>
            ) : (
              statusSteps.map((stepKey, step) => {
                const isPassed = step <= currentStepIndex;
                const isCurrent = step === currentStepIndex;
                return (
                  <div
                    key={stepKey}
                    className={`flex-1 h-full border-r border-white/50 ${
                      isPassed
                        ? step === statusSteps.length - 1
                          ? 'bg-emerald-600'
                          : 'bg-emerald-500'
                        : 'bg-slate-200'
                    } ${isCurrent ? 'animate-pulse' : ''}`}
                  />
                );
              })
            )}
          </div>
        </div>

        {/* Card Footer: Upvote + Details CTA */}
        <div className="pt-2 flex items-center justify-between">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onUpvote(complaint.id);
            }}
            className={`flex items-center space-x-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border transition ${
              complaint.upvotedByMe
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
            title="Upvote / Support this civic report"
          >
            <ThumbsUp
              className={`w-3.5 h-3.5 ${
                complaint.upvotedByMe ? 'text-emerald-600 fill-emerald-600' : ''
              }`}
            />
            <span>{complaint.upvotes}</span>
            <span className="hidden sm:inline">
              {lang === 'en' ? 'Support' : 'ಬೆಂಬಲಿಸಿ'}
            </span>
          </button>

          <button
            onClick={() => onSelect(complaint.id)}
            className="flex items-center space-x-1 text-xs font-bold text-emerald-700 hover:text-emerald-800 transition group/btn"
          >
            <span>{lang === 'en' ? 'Track Progress' : 'ಪ್ರಗತಿ ನೋಡಿ'}</span>
            <ArrowRight className="w-3.5 h-3.5 group-hover/btn:translate-x-0.5 transition" />
          </button>
        </div>
      </div>
    </div>
  );
};
