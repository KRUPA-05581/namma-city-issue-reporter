import React, { useState } from 'react';
import {
  Flame,
  ThumbsUp,
  CheckCircle2,
  BookOpen,
  MapPin,
  HeartHandshake,
  Lightbulb,
  ShieldCheck,
  ImageIcon,
  ImageOff
} from 'lucide-react';
import { Complaint } from '../types';
import { CATEGORIES } from '../translations/i18n';
import { isSafeImageUrl } from '../services/storage';

interface CommunitySectionProps {
  complaints: Complaint[];
  onSelectComplaint: (id: string) => void;
  onUpvoteComplaint: (id: string) => void;
  lang: 'en' | 'kn';
}

export const CommunitySection: React.FC<CommunitySectionProps> = ({
  complaints,
  onSelectComplaint,
  onUpvoteComplaint,
  lang,
}) => {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const markFailed = (key: string) =>
    setFailedImages((prev) => (prev[key] ? prev : { ...prev, [key]: true }));

  // Sort by upvotes descending for trending
  const trending = [...complaints]
    .filter((c) => c.status !== 'resolved' && c.status !== 'rejected')
    .sort((a, b) => b.upvotes - a.upvotes)
    .slice(0, 4);

  // Resolved showcase (Hall of Impact)
  const resolvedShowcase = complaints
    .filter((c) => c.status === 'resolved' && c.resolutionProofPhoto)
    .slice(0, 3);

  return (
    <div className="space-y-8">
      {/* Hero Community Banner */}
      <div className="bg-gradient-to-r from-green-800 via-emerald-800 to-green-900 text-white rounded-2xl p-6 shadow-xl">
        <div className="max-w-3xl space-y-2">
          <span className="text-xs font-bold text-emerald-200 uppercase tracking-wider flex items-center space-x-1.5">
            <HeartHandshake className="w-4 h-4 text-amber-400" />
            <span>
              {lang === 'en' ? 'Citizen Collective Power' : 'ನಾಗರಿಕರ ಒಗ್ಗಟ್ಟಿನ ಶಕ್ತಿ'}
            </span>
          </span>
          <h1 className="text-2xl font-black tracking-tight">
            {lang === 'en' ? 'Community Voice & Civic Action' : 'ಸಮುದಾಯದ ಧ್ವನಿ ಮತ್ತು ಜವಾಬ್ದಾರಿ'}
          </h1>
          <p className="text-xs text-emerald-100 leading-relaxed">
            {lang === 'en'
              ? 'When citizens upvote and support shared neighborhood issues, municipal response times decrease by 45%. Explore trending civic priorities across Bengaluru and celebrate resolved transformations.'
              : 'ನಾಗರಿಕರು ಸಮಸ್ಯೆಗಳನ್ನು ಬೆಂಬಲಿಸಿದಾಗ ಬಿಬಿಎಂಪಿಯಿಂದ ಶೀಘ್ರ ಕ್ರಮ ಕೈಗೊಳ್ಳಲಾಗುತ್ತದೆ.'}
          </p>
        </div>
      </div>

      {/* Trending Civic Issues (High Citizen Upvotes) */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
              <Flame className="w-5 h-5 fill-amber-500" />
            </div>
            <div>
              <h2 className="font-black text-slate-900 text-base">
                {lang === 'en' ? 'Trending Civic Priorities' : 'ಟ್ರೆಂಡಿಂಗ್ ನಾಗರಿಕ ಸಮಸ್ಯೆಗಳು'}
              </h2>
              <p className="text-xs text-slate-500">
                Issues with highest neighborhood collective support
              </p>
            </div>
          </div>
        </div>

        {trending.length === 0 ? (
          <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center text-slate-500 space-y-1.5">
            <Flame className="w-7 h-7 mx-auto text-slate-300" />
            <p className="font-semibold text-xs text-slate-700">
              {lang === 'en' ? 'No active civic issues yet' : 'ಇನ್ನೂ ಯಾವುದೇ ಸಕ್ರಿಯ ದೂರುಗಳಿಲ್ಲ'}
            </p>
            <p className="text-[11px] text-slate-400">
              {lang === 'en'
                ? 'Trending issues with the highest citizen support will appear here once reports are submitted.'
                : 'ದೂರುಗಳು ಸಲ್ಲಿಕೆಯಾದ ನಂತರ ಹೆಚ್ಚು ಬೆಂಬಲಿತ ಸಮಸ್ಯೆಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.'}
            </p>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {trending.map((issue) => {
            const cat = CATEGORIES.find((c) => c.id === issue.categoryId) || CATEGORIES[0];
            return (
              <div
                key={issue.id}
                className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 hover:shadow-md transition flex flex-col justify-between space-y-3"
              >
                <div className="flex items-start space-x-3">
                  {isSafeImageUrl(issue.photoUrl) && !failedImages[`trend-${issue.id}`] ? (
                    <img
                      src={issue.photoUrl}
                      alt={issue.title}
                      className="w-20 h-20 rounded-lg object-cover border border-slate-200 shrink-0"
                      onError={() => markFailed(`trend-${issue.id}`)}
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-lg bg-slate-100 border border-slate-200 shrink-0 flex items-center justify-center text-slate-400">
                      <ImageOff className="w-5 h-5" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center space-x-1.5 mb-1">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="text-[10px] font-bold text-slate-500 uppercase truncate">
                        {cat.nameEn}
                      </span>
                    </div>
                    <h3
                      onClick={() => onSelectComplaint(issue.id)}
                      className="font-bold text-slate-900 text-xs leading-snug line-clamp-2 hover:text-emerald-700 cursor-pointer"
                    >
                      {issue.title}
                    </h3>
                    <p className="text-[11px] text-slate-500 flex items-center space-x-1 mt-1 truncate">
                      <MapPin className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span className="truncate">{issue.location.ward}</span>
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  <button
                    onClick={() => onUpvoteComplaint(issue.id)}
                    className={`flex items-center space-x-1.5 px-3 py-1 rounded-lg text-xs font-bold transition border ${
                      issue.upvotedByMe
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <ThumbsUp
                      className={`w-3.5 h-3.5 ${
                        issue.upvotedByMe ? 'text-emerald-600 fill-emerald-600' : ''
                      }`}
                    />
                    <span>{issue.upvotes} Citizens</span>
                  </button>

                  <button
                    onClick={() => onSelectComplaint(issue.id)}
                    className="text-xs font-bold text-emerald-700 hover:text-emerald-800"
                  >
                    Track Progress →
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        )}
      </div>

      {/* Hall of Impact: Resolved Showcase (Before & After Proof) */}
      <div>
        <div className="flex items-center space-x-2 mb-4">
          <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          </div>
          <div>
            <h2 className="font-black text-slate-900 text-base">
              {lang === 'en' ? 'Hall of Impact: Resolved Showcase' : 'ಪರಿಹಾರಗೊಂಡ ಕಾಮಗಾರಿಗಳ ಪ್ರದರ್ಶನ'}
            </h2>
            <p className="text-xs text-slate-500">
              Verified before-and-after photographic evidence by municipal teams
            </p>
          </div>
        </div>

        {resolvedShowcase.length === 0 ? (
          <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center text-slate-500 space-y-2">
            <ImageIcon className="w-8 h-8 mx-auto text-slate-400" />
            <p className="font-semibold text-xs text-slate-700">No resolved issues with proof photos yet</p>
            <p className="text-[11px] text-slate-400">
              When municipal engineers mark issues resolved and attach photographic proof, they will appear here in the Hall of Impact.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {resolvedShowcase.map((item) => (
              <div
                key={item.id}
                onClick={() => onSelectComplaint(item.id)}
                className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden hover:shadow-md transition cursor-pointer group"
              >
                <div className="grid grid-cols-2 h-36 bg-slate-100">
                  <div className="relative flex items-center justify-center">
                    {isSafeImageUrl(item.photoUrl) && !failedImages[`before-${item.id}`] ? (
                      <img
                        src={item.photoUrl}
                        alt="Before"
                        className="w-full h-full object-cover"
                        onError={() => markFailed(`before-${item.id}`)}
                      />
                    ) : (
                      <ImageOff className="w-6 h-6 text-slate-400" />
                    )}
                    <span className="absolute bottom-1 left-1 bg-black/70 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                      Before
                    </span>
                  </div>
                  <div className="relative border-l border-white flex items-center justify-center">
                    {isSafeImageUrl(item.resolutionProofPhoto) && !failedImages[`after-${item.id}`] ? (
                      <img
                        src={item.resolutionProofPhoto}
                        alt="After"
                        className="w-full h-full object-cover"
                        onError={() => markFailed(`after-${item.id}`)}
                      />
                    ) : (
                      <ImageOff className="w-6 h-6 text-slate-400" />
                    )}
                    <span className="absolute bottom-1 right-1 bg-emerald-700 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                      Resolved ✓
                    </span>
                  </div>
                </div>

                <div className="p-3 space-y-1">
                  <span className="text-[10px] font-bold text-emerald-700">#{item.id}</span>
                  <p className="font-bold text-xs text-slate-900 line-clamp-1 group-hover:text-emerald-700 transition">
                    {item.title}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">{item.location.address}</p>
                  {item.feedbackRating && (
                    <p className="text-[10px] text-amber-600 font-bold">
                      ★ {item.feedbackRating}/5 Citizen Satisfaction
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bengaluru Citizen Charter & Community Awareness */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-lg space-y-4">
        <div className="flex items-center space-x-2">
          <BookOpen className="w-5 h-5 text-emerald-400" />
          <h3 className="font-black text-lg">
            {lang === 'en'
              ? 'Bengaluru Citizen Civic Charter'
              : 'ಬೆಂಗಳೂರು ನಾಗರಿಕ ಸಂಹಿತೆ ಮತ್ತು ಜವಾಬ್ದಾರಿಗಳು'}
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-300">
          <div className="bg-white/5 p-4 rounded-xl border border-white/10 space-y-1.5">
            <span className="text-emerald-400 font-bold flex items-center space-x-1">
              <Lightbulb className="w-4 h-4" />
              <span>1. Segregation at Source</span>
            </span>
            <p>
              Always segregate waste into 2 bins and 1 bag (Wet, Dry, Sanitary). Helps BBMP pourakarmikas keep streets spotless.
            </p>
          </div>

          <div className="bg-white/5 p-4 rounded-xl border border-white/10 space-y-1.5">
            <span className="text-emerald-400 font-bold flex items-center space-x-1">
              <ShieldCheck className="w-4 h-4" />
              <span>2. No Debris Dumping</span>
            </span>
            <p>
              Report unauthorized construction debris dumping on storm water drains or lake buffer zones immediately with geo-tagged photos.
            </p>
          </div>

          <div className="bg-white/5 p-4 rounded-xl border border-white/10 space-y-1.5">
            <span className="text-emerald-400 font-bold flex items-center space-x-1">
              <HeartHandshake className="w-4 h-4" />
              <span>3. Pedestrian Walkways</span>
            </span>
            <p>
              Keep pedestrian footpaths clear of construction material, commercial signage, and two-wheeler parking.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
