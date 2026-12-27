import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  MapPin,
  Bell,
  Languages,
  PlusCircle,
  ShieldCheck,
  UserCheck,
  BarChart3,
  Map as MapIcon,
  Flame,
  ListFilter,
  Lock,
  X,
  KeyRound,
  LogOut,
  UserPlus,
  LogIn,
  Eye,
  EyeOff,
  CheckCircle2
} from 'lucide-react';
import { NotificationItem } from '../types';
import { api, AuthUser } from '../services/api';

type AuthPanelMode = 'citizen_login' | 'citizen_register' | 'official_login';

interface NavbarProps {
  currentTab: 'map' | 'feed' | 'transparency' | 'community' | 'admin';
  setCurrentTab: (tab: 'map' | 'feed' | 'transparency' | 'community' | 'admin') => void;
  lang: 'en' | 'kn';
  setLang: (lang: 'en' | 'kn') => void;
  user: AuthUser | null;
  onAuthChange: (user: AuthUser | null) => void;
  openReportModal: () => void;
  notifications: NotificationItem[];
  onNotificationsRead: () => void;
  onSelectComplaint: (complaintId: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  setCurrentTab,
  lang,
  setLang,
  user,
  onAuthChange,
  openReportModal,
  notifications,
  onNotificationsRead,
  onSelectComplaint,
}) => {
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<AuthPanelMode>('citizen_login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Forced password change modal (when admin/staff signs in with a temporary password)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwChangeError, setPwChangeError] = useState('');
  const [pwChangeSuccess, setPwChangeSuccess] = useState(false);
  const [pwChangeLoading, setPwChangeLoading] = useState(false);

  const isStaff = !!user && ['admin', 'officer', 'moderator'].includes(user.role);
  const unreadCount = notifications.filter((n) => !n.read).length;

  // Close auth modal on Escape key
  useEffect(() => {
    if (!showAuthModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAuthModal(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showAuthModal]);

  const openAuth = (mode: AuthPanelMode) => {
    setAuthMode(mode);
    setAuthError('');
    setAuthSuccess('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowAuthModal(true);
  };

  const handleCitizenButton = () => {
    if (user && !isStaff) {
      if (currentTab === 'admin') setCurrentTab('map');
      return;
    }
    if (currentTab === 'admin') {
      setCurrentTab('map');
      return;
    }
    openAuth('citizen_login');
  };

  const handleOfficialClick = () => {
    if (isStaff) {
      setCurrentTab('admin');
    } else {
      openAuth('official_login');
    }
  };

  const handleSignOut = async () => {
    try {
      await api.logout();
    } catch {
      // Clear local auth state even if the backend session is already expired or unreachable
    }
    onAuthChange(null);
    if (currentTab === 'admin') setCurrentTab('map');
  };

  const handleAuthenticate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authLoading) return;
    setAuthError('');
    setAuthSuccess('');

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedName = fullName.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setAuthError('Please enter a valid email address.');
      return;
    }

    if (authMode === 'citizen_register') {
      if (trimmedName.length < 2) {
        setAuthError('Full name must be at least 2 characters long.');
        return;
      }
      if (trimmedPhone) {
        const digits = trimmedPhone.replace(/\D/g, '');
        if (!/^\+?[0-9\s\-()]+$/.test(trimmedPhone) || digits.length < 8 || digits.length > 15) {
          setAuthError('Phone number must contain 8–15 digits (optional +, spaces, or hyphens).');
          return;
        }
      }
      if (password.length < 10) {
        setAuthError('Password must be at least 10 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('Passwords do not match.');
        return;
      }
    }

    setAuthLoading(true);
    try {
      const loggedIn =
        authMode === 'citizen_register'
          ? await api.register(trimmedEmail, password, trimmedName, trimmedPhone || undefined)
          : await api.login(trimmedEmail, password);

      // Guard: if someone uses the Official tab with a citizen account, explain clearly
      if (authMode === 'official_login' && !['admin', 'officer', 'moderator'].includes(loggedIn.role)) {
        try {
          await api.logout();
        } catch {
          // ignore logout error during guard cleanup
        }
        onAuthChange(null);
        setAuthError('This account is a Citizen account. Please use the Citizen Sign In tab.');
        return;
      }

      onAuthChange(loggedIn);
      setEmail('');
      setPassword('');
      setConfirmPassword('');
      setFullName('');
      setPhone('');

      if (authMode === 'citizen_register') {
        setAuthSuccess('Registration successful! Welcome to Namma City.');
        if (currentTab === 'admin') {
          setCurrentTab('map');
        }
        setTimeout(() => {
          setShowAuthModal(false);
          setAuthSuccess('');
        }, 900);
        return;
      }

      setShowAuthModal(false);
      if (['admin', 'officer', 'moderator'].includes(loggedIn.role)) {
        setCurrentTab('admin');
      } else if (currentTab === 'admin') {
        setCurrentTab('map');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleForcePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwChangeError('');

    const minLen = isStaff ? 12 : 10;
    if (newPassword.length < minLen) {
      setPwChangeError(`New password must be at least ${minLen} characters long.`);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwChangeError('New passwords do not match.');
      return;
    }

    setPwChangeLoading(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setPwChangeSuccess(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      if (user) {
        onAuthChange({ ...user, mustChangePassword: false });
      }
      setTimeout(() => setPwChangeSuccess(false), 1200);
    } catch (err) {
      setPwChangeError(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setPwChangeLoading(false);
    }
  };

  const isOfficialMode = authMode === 'official_login';
  const isRegisterMode = authMode === 'citizen_register';

  const authModalPortal =
    showAuthModal && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[9999] flex min-h-screen items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-label="Authentication"
            onClick={() => setShowAuthModal(false)}
          >
            <div
              className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div
                className={`px-6 py-5 text-white flex items-start justify-between ${
                  isOfficialMode
                    ? 'bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900'
                    : 'bg-gradient-to-r from-emerald-700 via-green-700 to-teal-700'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center space-x-2">
                    {isOfficialMode ? (
                      <ShieldCheck className="w-5 h-5 text-blue-300" />
                    ) : isRegisterMode ? (
                      <UserPlus className="w-5 h-5 text-emerald-200" />
                    ) : (
                      <LogIn className="w-5 h-5 text-emerald-200" />
                    )}
                    <h3 className="font-black text-base tracking-tight">
                      {isOfficialMode
                        ? lang === 'en' ? 'Official / Admin Sign In' : 'ಅಧಿಕಾರಿ / ಆಡ್ಮಿನ್ ಲಾಗಿನ್'
                        : isRegisterMode
                        ? lang === 'en' ? 'New Citizen Registration' : 'ಹೊಸ ನಾಗರಿಕ ನೋಂದಣಿ'
                        : lang === 'en' ? 'Citizen Sign In' : 'ನಾಗರಿಕ ಲಾಗಿನ್'}
                    </h3>
                  </div>
                  <p className="text-xs text-white/80">
                    {isOfficialMode
                      ? 'Authorized municipal officers & administrators only.'
                      : isRegisterMode
                      ? 'Optional free account to track all your reports in one place.'
                      : 'Sign in to view your reports and notifications — or browse anonymously.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAuthModal(false)}
                  className="p-1 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition"
                  aria-label="Close login modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Role & Mode Switcher Tabs */}
              <div className="grid grid-cols-3 bg-slate-100 p-1.5 gap-1 border-b border-slate-200 text-[11px] font-bold">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => {
                    setAuthMode('citizen_login');
                    setAuthError('');
                    setAuthSuccess('');
                  }}
                  className={`py-2 px-2 rounded-lg transition flex items-center justify-center space-x-1 disabled:opacity-60 ${
                    authMode === 'citizen_login'
                      ? 'bg-white text-emerald-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Citizen Login</span>
                </button>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => {
                    setAuthMode('citizen_register');
                    setAuthError('');
                    setAuthSuccess('');
                  }}
                  className={`py-2 px-2 rounded-lg transition flex items-center justify-center space-x-1 disabled:opacity-60 ${
                    authMode === 'citizen_register'
                      ? 'bg-white text-emerald-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Register</span>
                </button>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => {
                    setAuthMode('official_login');
                    setAuthError('');
                    setAuthSuccess('');
                  }}
                  className={`py-2 px-2 rounded-lg transition flex items-center justify-center space-x-1 disabled:opacity-60 ${
                    authMode === 'official_login'
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Official</span>
                </button>
              </div>

              {/* Form Body */}
              <form onSubmit={handleAuthenticate} className="p-6 space-y-4 text-xs">
                {isRegisterMode && (
                  <>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Full Name *</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Ramesh Kumar"
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-800 text-xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Phone Number (Optional, Private)</label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98450 12345"
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-800 text-xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block font-bold text-slate-700 mb-1 flex items-center space-x-1">
                    <KeyRound className={`w-3.5 h-3.5 ${isOfficialMode ? 'text-blue-600' : 'text-emerald-600'}`} />
                    <span>Email Address *</span>
                  </label>
                  <input
                    type="email"
                    required
                    autoFocus
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setAuthError('');
                    }}
                    placeholder={isOfficialMode ? 'admin@department.gov.in' : 'you@example.com'}
                    className={`w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-800 text-xs focus:ring-2 focus:outline-none ${
                      isOfficialMode
                        ? 'focus:ring-blue-500 focus:border-blue-500'
                        : 'focus:ring-emerald-500 focus:border-emerald-500'
                    }`}
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Password *</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={isRegisterMode ? 10 : 1}
                      autoComplete={isRegisterMode ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setAuthError('');
                      }}
                      placeholder={isRegisterMode ? 'Minimum 10 characters' : 'Enter your password'}
                      className={`w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 pr-10 text-slate-800 text-xs focus:ring-2 focus:outline-none ${
                        isOfficialMode
                          ? 'focus:ring-blue-500 focus:border-blue-500'
                          : 'focus:ring-emerald-500 focus:border-emerald-500'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {isRegisterMode && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Confirm Password *</label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={10}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        setAuthError('');
                      }}
                      placeholder="Re-enter your password"
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-800 text-xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                )}

                {authError && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 font-semibold text-[11px]">
                    {authError}
                  </div>
                )}

                {authSuccess && (
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold text-[11px] flex items-center space-x-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{authSuccess}</span>
                  </div>
                )}

                {isOfficialMode && (
                  <p className="text-[11px] text-slate-500 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
                    Official accounts cannot be self-registered. Contact your municipal administrator for credentials.
                  </p>
                )}

                <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowAuthModal(false)}
                    className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold transition"
                  >
                    Continue as Guest
                  </button>
                  <button
                    type="submit"
                    disabled={authLoading || !!authSuccess}
                    className={`px-5 py-2.5 rounded-xl text-white font-bold shadow-md transition active:scale-95 disabled:opacity-60 ${
                      isOfficialMode
                        ? 'bg-blue-700 hover:bg-blue-800'
                        : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    {authLoading
                      ? 'Please wait...'
                      : authSuccess
                      ? 'Account Created!'
                      : isOfficialMode
                      ? 'Sign In to Control Room'
                      : isRegisterMode
                      ? 'Create Citizen Account'
                      : 'Sign In'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )
      : null;

  const forcePwModalPortal =
    user?.mustChangePassword && typeof document !== 'undefined'
      ? createPortal(
          <div className="fixed inset-0 z-[10000] flex min-h-screen items-center justify-center p-4 bg-slate-900/75 backdrop-blur-sm overflow-y-auto">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-auto">
              <div className="bg-gradient-to-r from-amber-600 to-orange-600 px-6 py-5 text-white">
                <div className="flex items-center space-x-2">
                  <KeyRound className="w-5 h-5 text-amber-100" />
                  <h3 className="font-black text-base">Password Change Required</h3>
                </div>
                <p className="text-xs text-amber-50 mt-1">
                  You signed in with a temporary password. Please set a new strong password to continue securely.
                </p>
              </div>
              <form onSubmit={handleForcePasswordChange} className="p-6 space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Current Temporary Password *</label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    New Password * (min {isStaff ? 12 : 10} chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={isStaff ? 12 : 10}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Confirm New Password *</label>
                  <input
                    type="password"
                    required
                    minLength={isStaff ? 12 : 10}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>
                {pwChangeError && (
                  <p className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 font-semibold text-[11px]">
                    {pwChangeError}
                  </p>
                )}
                {pwChangeSuccess && (
                  <p className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold text-[11px] flex items-center space-x-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Password updated successfully!</span>
                  </p>
                )}
                <div className="pt-2 flex items-center justify-between border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                  >
                    Sign Out
                  </button>
                  <button
                    type="submit"
                    disabled={pwChangeLoading}
                    className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shadow disabled:opacity-60"
                  >
                    {pwChangeLoading ? 'Updating...' : 'Save New Password'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-sm">
        {/* Top Banner Ribbon */}
        <div className="bg-gradient-to-r from-emerald-800 via-green-700 to-emerald-900 text-white text-xs px-4 py-1.5 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            <span className="font-semibold tracking-wide">
              {lang === 'en'
                ? 'BENGALURU CIVIC PORTAL • BBMP | BWSSB | BESCOM | BTP'
                : 'ಬೆಂಗಳೂರು ನಾಗರಿಕ ಪೋರ್ಟಲ್ • ಬಿಬಿಎಂಪಿ | ಬಿಡಬ್ಲ್ಯೂಎಸ್‌ಎಸ್‌ಬಿ | ಬೆಸ್ಕಾಂ'}
            </span>
          </div>
          <div className="flex items-center space-x-4">
            <span className="hidden sm:inline text-emerald-100">
              {lang === 'en' ? 'Toll Free Helpline: 1533' : 'ಉಚಿತ ಸಹಾಯವಾಣಿ: 1533'}
            </span>
            <button
              onClick={() => setLang(lang === 'en' ? 'kn' : 'en')}
              className="flex items-center space-x-1.5 bg-white/20 hover:bg-white/30 px-2 py-0.5 rounded text-xs transition font-medium"
              title="Toggle Language / ಭಾಷೆ ಬದಲಾಯಿಸಿ"
            >
              <Languages className="w-3.5 h-3.5 text-emerald-200" />
              <span>{lang === 'en' ? 'ಕನ್ನಡ' : 'English'}</span>
            </button>
          </div>
        </div>

        {/* Main Navbar */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Brand Logo & Tagline */}
            <div
              onClick={() => setCurrentTab('map')}
              className="flex items-center space-x-3 cursor-pointer group"
            >
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-600 to-green-700 flex items-center justify-center text-white shadow-md shadow-emerald-700/20 group-hover:scale-105 transition">
                <MapPin className="w-6 h-6 text-white" />
              </div>
              <div>
                <div className="flex items-center space-x-1.5">
                  <span className="font-black text-xl text-slate-900 tracking-tight">NAMMA</span>
                  <span className="font-black text-xl text-emerald-600 tracking-tight">CITY</span>
                  <span className="text-xs bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.5 rounded ml-1">
                    {lang === 'en' ? 'BLR' : 'ಬೆಂಗಳೂರು'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 font-medium hidden sm:block">
                  {lang === 'en'
                    ? 'Your City. Your Voice. Your Responsibility.'
                    : 'ನಿಮ್ಮ ನಗರ. ನಿಮ್ಮ ಧ್ವನಿ. ನಿಮ್ಮ ಜವಾಬ್ದಾರಿ.'}
                </p>
              </div>
            </div>

            {/* Navigation Links (Desktop) */}
            <nav className="hidden md:flex items-center space-x-1">
              <button
                onClick={() => setCurrentTab('map')}
                className={`flex items-center space-x-1.5 px-3 py-2 rounded-lg text-sm font-semibold transition ${
                  currentTab === 'map'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <MapIcon className="w-4 h-4" />
                <span>{lang === 'en' ? 'Interactive Map' : 'ನಗರ ನಕ್ಷೆ'}</span>
              </button>

              <button
                onClick={() => setCurrentTab('feed')}
                className={`flex items-center space-x-1.5 px-3 py-2 rounded-lg text-sm font-semibold transition ${
                  currentTab === 'feed'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <ListFilter className="w-4 h-4" />
                <span>{lang === 'en' ? 'All Complaints' : 'ಎಲ್ಲ ದೂರುಗಳು'}</span>
              </button>

              <button
                onClick={() => setCurrentTab('transparency')}
                className={`flex items-center space-x-1.5 px-3 py-2 rounded-lg text-sm font-semibold transition ${
                  currentTab === 'transparency'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <BarChart3 className="w-4 h-4" />
                <span>{lang === 'en' ? 'Transparency' : 'ಪಾರದರ್ಶಕತೆ'}</span>
              </button>

              <button
                onClick={() => setCurrentTab('community')}
                className={`flex items-center space-x-1.5 px-3 py-2 rounded-lg text-sm font-semibold transition ${
                  currentTab === 'community'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Flame className="w-4 h-4 text-amber-500" />
                <span>{lang === 'en' ? 'Community' : 'ಸಮುದಾಯ'}</span>
              </button>
            </nav>

            {/* Right Action Controls */}
            <div className="flex items-center space-x-2">
              {user && !isStaff ? (
                <div className="flex items-center space-x-1.5 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg text-xs">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-700" />
                  <span className="hidden lg:inline font-semibold text-emerald-900 max-w-[110px] truncate">
                    {user.fullName}
                  </span>
                  <button
                    onClick={() => void handleSignOut()}
                    className="text-slate-500 hover:text-red-600 p-0.5"
                    title="Sign Out"
                    aria-label="Sign Out"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
                  <button
                    onClick={handleCitizenButton}
                    className={`flex items-center space-x-1 px-2.5 py-1 rounded-md font-medium transition ${
                      currentTab !== 'admin'
                        ? 'bg-white text-emerald-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                    title="Citizen Sign In / Register"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span className="hidden lg:inline">{lang === 'en' ? 'Citizen' : 'ನಾಗರಿಕ'}</span>
                  </button>
                  <button
                    onClick={handleOfficialClick}
                    className={`flex items-center space-x-1 px-2.5 py-1 rounded-md font-medium transition ${
                      currentTab === 'admin'
                        ? 'bg-white text-blue-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                    title="Municipal Official Control Room"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span className="hidden lg:inline">{lang === 'en' ? 'Official' : 'ಅಧಿಕಾರಿ'}</span>
                  </button>
                </div>
              )}

              {/* Notification Bell */}
              <div className="relative">
                <button
                  onClick={() => setShowNotifMenu(!showNotifMenu)}
                  className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition"
                  aria-label="Notifications"
                >
                  <Bell className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white shadow">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {showNotifMenu && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-xl shadow-2xl border border-slate-200 py-2 z-50">
                    <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900">
                        {lang === 'en' ? 'Civic Notifications' : 'ನಾಗರಿಕ ಸೂಚನೆಗಳು'}
                      </span>
                      {unreadCount > 0 && (
                        <button
                          onClick={async () => {
                            await api.markAllNotificationsRead();
                            onNotificationsRead();
                          }}
                          className="text-xs text-emerald-600 hover:text-emerald-700 font-semibold"
                        >
                          {lang === 'en' ? 'Mark all read' : 'ಎಲ್ಲವನ್ನೂ ಓದಲಾಗಿದೆ'}
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {notifications.length === 0 ? (
                        <p className="p-4 text-xs text-slate-500 text-center">
                          {lang === 'en' ? 'No notifications yet.' : 'ಯಾವುದೇ ಸೂಚನೆಗಳಿಲ್ಲ.'}
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            onClick={() => {
                              setShowNotifMenu(false);
                              onSelectComplaint(n.complaintId);
                            }}
                            className={`p-3 text-xs cursor-pointer hover:bg-slate-50 transition ${
                              !n.read ? 'bg-emerald-50/50' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between font-semibold text-slate-800 mb-1">
                              <span>{lang === 'en' ? n.titleEn : n.titleKn}</span>
                              <span className="text-[10px] text-slate-400 font-normal">
                                {new Date(n.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                            <p className="text-slate-600 line-clamp-2">
                              {lang === 'en' ? n.messageEn : n.messageKn}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Primary CTA */}
              <button
                onClick={openReportModal}
                className="flex items-center space-x-1.5 bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-700 hover:to-green-700 text-white px-3.5 py-2 rounded-xl text-sm font-bold shadow-md shadow-emerald-600/30 active:scale-95 transition"
              >
                <PlusCircle className="w-4 h-4" />
                <span className="hidden sm:inline">
                  {lang === 'en' ? 'Report Civic Issue' : 'ದೂರು ಸಲ್ಲಿಸಿ'}
                </span>
                <span className="sm:hidden">{lang === 'en' ? 'Report' : 'ದೂರು'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Tab Navigation Bar */}
        <div className="md:hidden flex items-center justify-around border-t border-slate-100 bg-slate-50 py-1.5 px-2 text-xs">
          <button
            onClick={() => setCurrentTab('map')}
            className={`flex flex-col items-center py-1 px-2 rounded font-medium ${
              currentTab === 'map' ? 'text-emerald-700 font-bold' : 'text-slate-600'
            }`}
          >
            <MapIcon className="w-4 h-4" />
            <span>{lang === 'en' ? 'Map' : 'ನಕ್ಷೆ'}</span>
          </button>
          <button
            onClick={() => setCurrentTab('feed')}
            className={`flex flex-col items-center py-1 px-2 rounded font-medium ${
              currentTab === 'feed' ? 'text-emerald-700 font-bold' : 'text-slate-600'
            }`}
          >
            <ListFilter className="w-4 h-4" />
            <span>{lang === 'en' ? 'Feed' : 'ದೂರುಗಳು'}</span>
          </button>
          <button
            onClick={() => setCurrentTab('transparency')}
            className={`flex flex-col items-center py-1 px-2 rounded font-medium ${
              currentTab === 'transparency' ? 'text-emerald-700 font-bold' : 'text-slate-600'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>{lang === 'en' ? 'Stats' : 'ಅಂಕಿಅಂಶ'}</span>
          </button>
          <button
            onClick={() => setCurrentTab('community')}
            className={`flex flex-col items-center py-1 px-2 rounded font-medium ${
              currentTab === 'community' ? 'text-emerald-700 font-bold' : 'text-slate-600'
            }`}
          >
            <Flame className="w-4 h-4 text-amber-500" />
            <span>{lang === 'en' ? 'Voice' : 'ಧ್ವನಿ'}</span>
          </button>
          <button
            onClick={handleCitizenButton}
            className="flex flex-col items-center py-1 px-2 rounded font-medium text-emerald-700"
            aria-label={user && !isStaff ? 'Citizen Account' : 'Citizen Sign In or Register'}
          >
            <UserCheck className="w-4 h-4" />
            <span>{user && !isStaff ? (lang === 'en' ? 'Account' : 'ಖಾತೆ') : lang === 'en' ? 'Sign In' : 'ಲಾಗಿನ್'}</span>
          </button>
          <button
            onClick={handleOfficialClick}
            className={`flex flex-col items-center py-1 px-2 rounded font-medium ${
              currentTab === 'admin' ? 'text-blue-700 font-bold' : 'text-slate-600'
            }`}
          >
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            <span>{lang === 'en' ? 'Admin' : 'ಅಧಿಕಾರಿ'}</span>
          </button>
        </div>
      </header>

      {authModalPortal}
      {forcePwModalPortal}
    </>
  );
};
