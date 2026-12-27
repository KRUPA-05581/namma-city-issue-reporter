import React, { useState, useRef, useEffect } from 'react';
import L from 'leaflet';
import {
  X,
  Camera,
  MapPin,
  AlertTriangle,
  CheckCircle,
  BrainCircuit,
  Loader2,
  Navigation,
  RefreshCw,
  ThumbsUp
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { CATEGORIES } from '../translations/i18n';
import { Complaint } from '../types';
import { api, AiAnalyzeApiResult } from '../services/api';
import { checkForDuplicateComplaints } from '../services/duplicateDetector';
import { saveFeedbackToken } from '../services/storage';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingComplaints: Complaint[];
  lang: 'en' | 'kn';
  onComplaintSubmitted: (complaint: Complaint) => void;
  onUpvoteComplaint?: (complaintId: string) => void;
}

interface DuplicateDisplay {
  reason: string;
  similarityScore: number;
  id: string;
  title: string;
  status: string;
  upvotes: number;
  upvotedByMe?: boolean;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  isOpen,
  onClose,
  existingComplaints,
  lang,
  onComplaintSubmitted,
  onUpvoteComplaint,
}) => {
  const [photoPreview, setPhotoPreview] = useState<string>('');
  const [uploadedMediaId, setUploadedMediaId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState<number>(1);
  const [citizenName, setCitizenName] = useState('');
  const [citizenPhone, setCitizenPhone] = useState('');
  const [citizenEmail, setCitizenEmail] = useState('');
  const [location, setLocation] = useState({
    lat: 12.9716,
    lng: 77.5946,
    address: '',
    ward: 'Bengaluru (pin or detect GPS)',
    zone: 'Bengaluru',
  });

  const [isUploading, setIsUploading] = useState(false);
  const [isAnalyzingAI, setIsAnalyzingAI] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<AiAnalyzeApiResult | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<DuplicateDisplay | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [locationNote, setLocationNote] = useState<string>('');
  const [submitError, setSubmitError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showLocationPickerMap, setShowLocationPickerMap] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const miniMapContainerRef = useRef<HTMLDivElement>(null);
  const miniMapInstanceRef = useRef<L.Map | null>(null);
  const miniMarkerRef = useRef<L.Marker | null>(null);
  const categoryIdRef = useRef(categoryId);
  const existingComplaintsRef = useRef(existingComplaints);

  useEffect(() => {
    categoryIdRef.current = categoryId;
  }, [categoryId]);

  useEffect(() => {
    existingComplaintsRef.current = existingComplaints;
  }, [existingComplaints]);

  const runLocationLookup = async (lat: number, lng: number, fallbackAddr?: string) => {
    try {
      const info = await api.lookupLocation(lat, lng);
      setLocation({
        lat,
        lng,
        address: info.suggestedAddress || fallbackAddr || `Pinned (${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E)`,
        ward: info.ward.wardLabel,
        zone: info.ward.zone,
      });
    } catch {
      setLocation((prev) => ({
        ...prev,
        lat,
        lng,
        address: fallbackAddr || `Pinned (${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E)`,
        ward: lang === 'en' ? 'Ward pending lookup' : 'ವಾರ್ಡ್ ಪರಿಶೀಲನೆ ಬಾಕಿ',
        zone: 'Bengaluru',
      }));
    }
  };

  const runDuplicateCheck = async (lat: number, lng: number, catId: number, mediaId?: string | null) => {
    try {
      const dup = await api.checkDuplicates({
        lat,
        lng,
        categoryId: catId,
        title,
        description,
        mediaId: mediaId ?? uploadedMediaId,
      });
      if (dup.isPotentialDuplicate && dup.matches.length > 0) {
        const m = dup.matches[0];
        const local = existingComplaintsRef.current.find((c) => c.id === m.trackingCode);
        setDuplicateWarning({
          reason: dup.reason,
          similarityScore: m.similarityScore,
          id: m.trackingCode,
          title: m.title,
          status: m.status,
          upvotes: local?.upvotes ?? m.upvoteCount,
          upvotedByMe: local?.upvotedByMe,
        });
      } else {
        setDuplicateWarning(null);
      }
    } catch {
      // Lightweight client-side Haversine fallback
      const dup = checkForDuplicateComplaints(lat, lng, catId, existingComplaintsRef.current);
      if (dup.isPotentialDuplicate && dup.matchedComplaint) {
        setDuplicateWarning({
          reason: dup.reason,
          similarityScore: dup.similarityScore,
          id: dup.matchedComplaint.id,
          title: dup.matchedComplaint.title,
          status: dup.matchedComplaint.status,
          upvotes: dup.matchedComplaint.upvotes,
          upvotedByMe: dup.matchedComplaint.upvotedByMe,
        });
      } else {
        setDuplicateWarning(null);
      }
    }
  };

  useEffect(() => {
    if (!isOpen || !showLocationPickerMap || !miniMapContainerRef.current) {
      if (miniMapInstanceRef.current) {
        miniMapInstanceRef.current.remove();
        miniMapInstanceRef.current = null;
        miniMarkerRef.current = null;
      }
      return;
    }

    const miniMap = L.map(miniMapContainerRef.current, {
      center: [location.lat, location.lng],
      zoom: 13,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 18,
    }).addTo(miniMap);

    const marker = L.marker([location.lat, location.lng], { draggable: true }).addTo(miniMap);

    const updateCoords = (lat: number, lng: number) => {
      setLocationNote('');
      void runLocationLookup(lat, lng);
      void runDuplicateCheck(lat, lng, categoryIdRef.current);
    };

    miniMap.on('click', (e) => {
      marker.setLatLng(e.latlng);
      updateCoords(e.latlng.lat, e.latlng.lng);
    });
    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      updateCoords(pos.lat, pos.lng);
    });

    miniMarkerRef.current = marker;
    miniMapInstanceRef.current = miniMap;
    const timer = setTimeout(() => miniMap.invalidateSize(), 200);

    return () => {
      clearTimeout(timer);
      miniMap.remove();
      miniMapInstanceRef.current = null;
      miniMarkerRef.current = null;
    };
  }, [isOpen, showLocationPickerMap, lang]);

  useEffect(() => {
    if (!isOpen) {
      setSubmitError('');
      setLocationNote('');
      setShowLocationPickerMap(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const runAiAnalyze = async (mediaId: string | null, currentTitle: string, currentDesc: string) => {
    setIsAnalyzingAI(true);
    try {
      const result = await api.analyzeIssue({
        mediaId,
        title: currentTitle,
        description: currentDesc,
        categoryId,
      });
      setAiAnalysis(result);
      if (result.suggestedCategoryId && result.confidenceBand !== 'none') {
        setCategoryId(result.suggestedCategoryId);
      } else if (result.suggestedCategoryId && result.mode === 'lightweight') {
        setCategoryId(result.suggestedCategoryId);
      }
    } catch {
      // AI triage is optional; citizen can continue with manual category selection
    } finally {
      setIsAnalyzingAI(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setSubmitError(
        lang === 'en'
          ? 'Please upload a JPEG, PNG, or WebP image file.'
          : 'ದಯವಿಟ್ಟು JPEG, PNG, ಅಥವಾ WebP ಚಿತ್ರದ ಫೈಲ್ ಅನ್ನು ಆಯ್ಕೆ ಮಾಡಿ.'
      );
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setSubmitError(
        lang === 'en'
          ? 'Image must be under 5 MB.'
          : 'ಚಿತ್ರದ ಗಾತ್ರ 5 MB ಒಳಗಿರಬೇಕು.'
      );
      return;
    }

    setSubmitError('');
    setIsUploading(true);
    try {
      const uploaded = await api.uploadImage(file, 'evidence');
      setUploadedMediaId(uploaded.mediaId);
      setPhotoPreview(uploaded.url);
      await runAiAnalyze(uploaded.mediaId, title, description);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDetectGPS = () => {
    setIsLocating(true);
    setLocationNote('');
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          await runLocationLookup(lat, lng, `GPS: ${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E`);
          if (miniMarkerRef.current && miniMapInstanceRef.current) {
            miniMarkerRef.current.setLatLng([lat, lng]);
            miniMapInstanceRef.current.setView([lat, lng], 14);
          }
          await runDuplicateCheck(lat, lng, categoryId);
          setIsLocating(false);
        },
        () => {
          setLocationNote(
            lang === 'en'
              ? 'Could not detect GPS location. Please enter the address or pin the spot on the map.'
              : 'ಜಿಪಿಎಸ್ ಸ್ಥಳ ಪತ್ತೆಹಚ್ಚಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ ಅಥವಾ ನಕ್ಷೆಯಲ್ಲಿ ಗುರುತಿಸಿ.'
          );
          setIsLocating(false);
        },
        { timeout: 8000 }
      );
    } else {
      setLocationNote(
        lang === 'en'
          ? 'Geolocation is not supported by your browser. Please pin the spot on the map.'
          : 'ನಿಮ್ಮ ಬ್ರೌಸರ್ ಜಿಪಿಎಸ್ ಬೆಂಬಲಿಸುವುದಿಲ್ಲ. ದಯವಿಟ್ಟು ನಕ್ಷೆಯಲ್ಲಿ ಗುರುತಿಸಿ.'
      );
      setIsLocating(false);
    }
  };

  const handleCategoryChange = (newCatId: number) => {
    setCategoryId(newCatId);
    void runDuplicateCheck(location.lat, location.lng, newCatId);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      setSubmitError(lang === 'en' ? 'Please fill in the title and description.' : 'ದಯವಿಟ್ಟು ಶೀರ್ಷಿಕೆ ಮತ್ತು ವಿವರಣೆಯನ್ನು ನಮೂದಿಸಿ.');
      return;
    }
    if (citizenPhone && !/^\+?[0-9\s\-]{8,15}$/.test(citizenPhone.trim())) {
      setSubmitError(lang === 'en' ? 'Please enter a valid phone number.' : 'ದಯವಿಟ್ಟು ಸರಿಯಾದ ದೂರವಾಣಿ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.');
      return;
    }

    setSubmitError('');
    setIsSubmitting(true);
    try {
      const result = await api.createComplaint({
        title: title.trim(),
        description: description.trim(),
        categoryId,
        lat: location.lat,
        lng: location.lng,
        address: location.address.trim(),
        mediaId: uploadedMediaId,
        citizenName: citizenName.trim() || undefined,
        citizenPhone: citizenPhone.trim() || undefined,
        citizenEmail: citizenEmail.trim() || undefined,
        aiPredictionId: aiAnalysis?.predictionId ?? null,
      });

      if (result.feedbackToken) {
        saveFeedbackToken(result.complaint.id, result.feedbackToken);
      }

      onComplaintSubmitted(result.complaint);
      setPhotoPreview('');
      setUploadedMediaId(null);
      setTitle('');
      setDescription('');
      setAiAnalysis(null);
      setDuplicateWarning(null);
      setCitizenName('');
      setCitizenPhone('');
      setCitizenEmail('');

      confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not submit complaint.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Report a Civic Issue"
    >
      <div className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-8 animate-in fade-in zoom-in-95">
        <div className="bg-gradient-to-r from-emerald-700 to-green-700 px-6 py-4 text-white flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Camera className="w-5 h-5 text-emerald-200" />
            <h3 className="font-bold text-lg">
              {lang === 'en' ? 'Report a Civic Issue' : 'ನಾಗರಿಕ ಸಮಸ್ಯೆ ವರದಿ ಮಾಡಿ'}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-emerald-100 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Step 1: Optional Photo Upload & AI Analysis */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              {lang === 'en'
                ? '1. Photograph / Evidence (Optional — JPEG, PNG, WebP up to 5 MB)'
                : '1. ಛಾಯಾಚಿತ್ರ (ಐಚ್ಛಿಕ — 5 MB ಒಳಗೆ)'}
            </label>

            {photoPreview ? (
              <div className="relative rounded-xl overflow-hidden border-2 border-emerald-500 bg-slate-900 h-48 group">
                <img src={photoPreview} alt="Civic Issue Preview" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    setPhotoPreview('');
                    setUploadedMediaId(null);
                    setAiAnalysis(null);
                  }}
                  className="absolute top-2 right-2 bg-red-600 text-white p-1.5 rounded-lg text-xs font-semibold shadow hover:bg-red-700"
                >
                  <X className="w-4 h-4" />
                </button>
                <div className="absolute bottom-2 left-2 bg-black/70 backdrop-blur-md text-white text-[10px] px-2.5 py-1 rounded-md font-mono">
                  EXIF stripped & saved securely
                </div>
              </div>
            ) : (
              <div
                onClick={() => !isUploading && fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 hover:border-emerald-500 rounded-xl p-6 text-center cursor-pointer bg-slate-50 hover:bg-emerald-50/40 transition group"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
                <div className="w-12 h-12 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mb-2 group-hover:scale-110 transition">
                  {isUploading ? <Loader2 className="w-6 h-6 animate-spin" /> : <Camera className="w-6 h-6" />}
                </div>
                <p className="text-sm font-semibold text-slate-700">
                  {isUploading
                    ? lang === 'en' ? 'Validating & uploading...' : 'ಅಪ್‌ಲೋಡ್ ಆಗುತ್ತಿದೆ...'
                    : lang === 'en' ? 'Take Photo or Upload Image (Optional)' : 'ಫೋಟೋ ತೆಗೆಯಿರಿ ಅಥವಾ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ (ಐಚ್ಛಿಕ)'}
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  {lang === 'en'
                    ? 'You can also submit without a photo. Local open-source AI assists categorization when available.'
                    : 'ಛಾಯಾಚಿತ್ರ ಇಲ್ಲದೆಯೂ ದೂರು ಸಲ್ಲಿಸಬಹುದು.'}
                </p>
              </div>
            )}

            {isAnalyzingAI && (
              <div className="mt-3 p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center space-x-2 text-xs text-emerald-800">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                <span className="font-semibold">
                  {lang === 'en'
                    ? 'Running local open-source analysis...'
                    : 'ಸ್ಥಳೀಯ AI ವಿಶ್ಲೇಷಣೆ ನಡೆಯುತ್ತಿದೆ...'}
                </span>
              </div>
            )}

            {aiAnalysis && (
              <div className="mt-3 p-3.5 bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 rounded-xl text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-emerald-900">
                  <span className="flex items-center space-x-1.5">
                    <BrainCircuit className="w-4 h-4 text-emerald-600" />
                    <span>
                      {aiAnalysis.predictedLabel
                        ? `Suggested: ${aiAnalysis.predictedLabel}`
                        : 'Select category manually'}
                    </span>
                  </span>
                  <div className="flex items-center space-x-2">
                    <span className="bg-emerald-600 text-white px-2 py-0.5 rounded text-[10px]">
                      {aiAnalysis.confidence !== null
                        ? `${Math.round(aiAnalysis.confidence * 100)}% (${aiAnalysis.confidenceBand})`
                        : aiAnalysis.aiStatus === 'unavailable'
                        ? 'AI offline'
                        : 'Rule hint'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void runAiAnalyze(uploadedMediaId, title, description)}
                      className="flex items-center space-x-1 text-[10px] text-emerald-700 hover:text-emerald-900 underline font-semibold"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Re-analyze</span>
                    </button>
                  </div>
                </div>
                <p className="text-slate-600">{aiAnalysis.note}</p>
                {aiAnalysis.isLikelySpam && aiAnalysis.spamReason && (
                  <p className="text-amber-800 font-semibold">⚠️ {aiAnalysis.spamReason}</p>
                )}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {aiAnalysis.hazardTags.map((tag, idx) => (
                    <span key={idx} className="bg-white text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full text-[10px] font-medium">
                      ⚠️ {tag}
                    </span>
                  ))}
                  <span className="bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded-full text-[10px] font-bold">
                    Rule Priority: {aiAnalysis.suggestedPriority.toUpperCase()} ({aiAnalysis.priorityScore}/100)
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Location Detection */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                {lang === 'en' ? '2. Incident Location (Bengaluru)' : '2. ಘಟನಾ ಸ್ಥಳ (ಬೆಂಗಳೂರು)'}
              </label>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setShowLocationPickerMap(!showLocationPickerMap)}
                  className="text-xs font-semibold text-blue-700 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-lg transition"
                >
                  {showLocationPickerMap ? 'Hide Map' : '📍 Pick on Map'}
                </button>
                <button
                  type="button"
                  onClick={handleDetectGPS}
                  disabled={isLocating}
                  className="flex items-center space-x-1 text-xs text-emerald-700 hover:text-emerald-800 font-semibold bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg transition"
                >
                  {isLocating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Navigation className="w-3.5 h-3.5" />}
                  <span>{lang === 'en' ? 'Auto-Detect GPS' : 'ಸ್ವಯಂ ಜಿಪಿಎಸ್'}</span>
                </button>
              </div>
            </div>

            {showLocationPickerMap && (
              <div className="mb-2 rounded-xl overflow-hidden border-2 border-emerald-500 shadow-md h-48 relative">
                <div ref={miniMapContainerRef} className="w-full h-full" />
                <span className="absolute bottom-2 left-2 z-[400] bg-black/75 text-white text-[10px] px-2 py-1 rounded font-medium">
                  Click or drag pin to select exact issue spot
                </span>
              </div>
            )}

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <div className="flex items-start space-x-2 text-xs">
                <MapPin className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <input
                    type="text"
                    required
                    value={location.address}
                    onChange={(e) => setLocation({ ...location, address: e.target.value })}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 font-medium focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    placeholder="Enter street or landmark in Bengaluru (or use GPS / Map pin)"
                  />
                  <div className="flex items-center space-x-2 mt-1.5 text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-700">{location.ward}</span>
                    <span>•</span>
                    <span>Zone: {location.zone}</span>
                    <span>•</span>
                    <span className="font-mono">{location.lat.toFixed(4)}, {location.lng.toFixed(4)}</span>
                  </div>
                  {locationNote && <p className="mt-1.5 text-[11px] font-medium text-amber-700">{locationNote}</p>}
                </div>
              </div>
            </div>

            {duplicateWarning && (() => {
              const latestMatch = existingComplaints.find((c) => c.id === duplicateWarning.id);
              const upvotes = latestMatch?.upvotes ?? duplicateWarning.upvotes;
              const upvotedByMe = latestMatch?.upvotedByMe ?? duplicateWarning.upvotedByMe;
              return (
                <div className="mt-2.5 p-3.5 bg-amber-50 border-2 border-amber-300 rounded-xl text-xs space-y-2">
                  <div className="flex items-center space-x-2 font-bold text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      {lang === 'en' ? 'Potential Duplicate Complaint Detected!' : 'ಸಮೀಪದಲ್ಲೇ ಇದೇ ರೀತಿಯ ದೂರು ದಾಖಲಾಗಿದೆ!'}
                    </span>
                  </div>
                  <p className="text-slate-700">
                    {duplicateWarning.reason} (Similarity: {duplicateWarning.similarityScore}%)
                  </p>
                  <div className="p-2 bg-white rounded-lg border border-amber-200 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-800 text-[11px]">
                        #{duplicateWarning.id}: {duplicateWarning.title}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        Current Status: {duplicateWarning.status.replace('_', ' ').toUpperCase()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpvoteComplaint?.(duplicateWarning.id)}
                      disabled={!onUpvoteComplaint}
                      className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                        upvotedByMe
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                          : 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                      }`}
                    >
                      <ThumbsUp className={`w-3.5 h-3.5 ${upvotedByMe ? 'text-emerald-600 fill-emerald-600' : ''}`} />
                      <span>{upvotedByMe ? `Supported (${upvotes})` : `Upvote Existing (${upvotes})`}</span>
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Step 3: Category Selection */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              {lang === 'en' ? '3. Civic Category (10 Categories)' : '3. ನಾಗರಿಕ ವರ್ಗ (10 ವರ್ಗಗಳು)'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {CATEGORIES.map((cat) => {
                const isSelected = categoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleCategoryChange(cat.id)}
                    className={`p-2.5 rounded-xl border text-left transition flex flex-col justify-between h-20 ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-900 shadow-sm ring-2 ring-emerald-500'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold font-mono">#{cat.id}</span>
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cat.color }} />
                    </div>
                    <p className="text-xs font-semibold leading-tight line-clamp-2">
                      {lang === 'en' ? cat.nameEn : cat.nameKn}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 4: Details */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                {lang === 'en' ? '4. Description & Details (English / ಕನ್ನಡ / Kanglish)' : '4. ವಿವರಣೆ ಮತ್ತು ವಿವರಗಳು'}
              </label>
              <button
                type="button"
                onClick={() => void runAiAnalyze(uploadedMediaId, title, description)}
                className="text-[11px] font-semibold text-emerald-700 hover:underline flex items-center space-x-1"
              >
                <BrainCircuit className="w-3.5 h-3.5" />
                <span>Analyze Text</span>
              </button>
            </div>
            <input
              type="text"
              required
              minLength={5}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={lang === 'en' ? 'Issue Title (e.g. Broken water pipe flooding 100ft road)' : 'ಶೀರ್ಷಿಕೆ'}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-800 font-medium focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            />
            <textarea
              required
              minLength={10}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={lang === 'en' ? 'Describe the severity, how long it has been present, and immediate hazards...' : 'ಸಮಸ್ಯೆಯ ವಿವರ...'}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs text-slate-800 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            />
          </div>

          {/* Optional Private Contact Info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                {lang === 'en' ? 'Name (Optional, Private)' : 'ಹೆಸರು (ಐಚ್ಛಿಕ, ಖಾಸಗಿ)'}
              </label>
              <input
                type="text"
                value={citizenName}
                onChange={(e) => setCitizenName(e.target.value)}
                placeholder="Anonymous allowed"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                {lang === 'en' ? 'Phone (Optional, Private)' : 'ದೂರವಾಣಿ (ಐಚ್ಛಿಕ, ಖಾಸಗಿ)'}
              </label>
              <input
                type="tel"
                value={citizenPhone}
                onChange={(e) => setCitizenPhone(e.target.value)}
                placeholder="+91 98450 12345"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                {lang === 'en' ? 'Email (Optional, Private)' : 'ಇಮೇಲ್ (ಐಚ್ಛಿಕ, ಖಾಸಗಿ)'}
              </label>
              <input
                type="email"
                value={citizenEmail}
                onChange={(e) => setCitizenEmail(e.target.value)}
                placeholder="you@example.org"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          {submitError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700">
              {submitError}
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
            >
              {lang === 'en' ? 'Cancel' : 'ರದ್ದುಮಾಡಿ'}
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isUploading}
              className="px-6 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-700 hover:to-green-700 text-white shadow-lg active:scale-95 transition flex items-center space-x-2 disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{lang === 'en' ? 'Registering...' : 'ದಾಖಲಿಸಲಾಗುತ್ತಿದೆ...'}</span>
                </>
              ) : (
                <>
                  <CheckCircle className="w-4 h-4" />
                  <span>{lang === 'en' ? 'Submit Official Complaint' : 'ದೂರನ್ನು ಸಲ್ಲಿಸಿ'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
