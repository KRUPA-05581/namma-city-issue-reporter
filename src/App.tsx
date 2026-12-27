import React, { useState, useEffect, useCallback } from 'react';
import { Search, PlusCircle, ArrowUpDown, Loader2, AlertTriangle } from 'lucide-react';
import { Complaint, NotificationItem, WardStat } from './types';
import { getLanguage, setLanguage } from './services/storage';
import { api, AuthUser, DepartmentStat } from './services/api';
import { CATEGORIES } from './translations/i18n';
import { Navbar } from './components/Navbar';
import { BengaluruMap } from './components/BengaluruMap';
import { ComplaintCard } from './components/ComplaintCard';
import { ComplaintDetailsModal } from './components/ComplaintDetailsModal';
import { ReportModal } from './components/ReportModal';
import { AdminDashboard } from './components/AdminDashboard';
import { PublicTransparency } from './components/PublicTransparency';
import { CommunitySection } from './components/CommunitySection';

export const App: React.FC = () => {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [totalComplaints, setTotalComplaints] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [dataVersion, setDataVersion] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [wards, setWards] = useState<WardStat[]>([]);
  const [departments, setDepartments] = useState<DepartmentStat[]>([]);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [lang, setLangState] = useState<'en' | 'kn'>(getLanguage());

  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState('');

  const [currentTab, setCurrentTab] = useState<'map' | 'feed' | 'transparency' | 'community' | 'admin'>('map');
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [selectedComplaintId, setSelectedComplaintId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<number | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<string | 'all'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'upvotes'>('newest');

  const refreshData = useCallback(async () => {
    setApiError('');
    try {
      const [pageData, notifs, analytics, me] = await Promise.all([
        api.listComplaintsPage({ page: 1, limit: 100 }),
        api.listNotifications(),
        api.getPublicAnalytics(),
        api.getMe(),
      ]);
      setComplaints(pageData.items);
      setTotalComplaints(pageData.total);
      setCurrentPage(1);
      setDataVersion((v) => v + 1);
      setNotifications(notifs);
      setWards(analytics.wards);
      setDepartments(analytics.departments);
      setUser(me);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? `Backend API unreachable (${err.message}). Start the server on http://localhost:4000.`
          : 'Backend API unreachable. Start the server on http://localhost:4000.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  // Search and filter on the server too, so matches beyond the loaded pages are found
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q && categoryFilter === 'all' && statusFilter === 'all' && sortBy === 'newest') return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        // Capped at 5 pages (500 results) to keep one search bounded
        for (let page = 1; page <= 5; page++) {
          const data = await api.listComplaintsPage({
            q,
            categoryId: categoryFilter,
            status: statusFilter,
            sort: sortBy,
            page,
            limit: 100,
          });
          if (cancelled) return;
          setComplaints((prev) => {
            const seen = new Set(prev.map((c) => c.id));
            return [...prev, ...data.items.filter((c) => !seen.has(c.id))];
          });
          if (page * 100 >= data.total) break;
        }
      } catch (err) {
        if (!cancelled) setApiError(err instanceof Error ? err.message : 'Search failed.');
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, categoryFilter, statusFilter, sortBy, dataVersion]);

  const handleLanguageChange = (newLang: 'en' | 'kn') => {
    setLanguage(newLang);
    setLangState(newLang);
  };

  const handleUpvote = async (id: string) => {
    try {
      const res = await api.toggleUpvote(id);
      setComplaints((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, upvotes: res.upvoteCount, upvotedByMe: res.upvotedByMe } : c
        )
      );
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Could not update upvote.');
    }
  };

  const handleLoadMore = async () => {
    try {
      const nextPage = currentPage + 1;
      const data = await api.listComplaintsPage({ page: nextPage, limit: 100 });
      setComplaints((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        return [...prev, ...data.items.filter((c) => !seen.has(c.id))];
      });
      setTotalComplaints(data.total);
      setCurrentPage(nextPage);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Could not load more complaints.');
    }
  };

  const handleLogout = async () => {
    await api.logout();
    setUser(null);
    setCurrentTab('map');
    await refreshData();
  };

  const selectedComplaint = complaints.find((c) => c.id === selectedComplaintId) || null;
  const isStaff = !!user && ['admin', 'officer', 'moderator'].includes(user.role);

  const filteredComplaints = complaints
    .filter((c) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        c.title.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.location.address.toLowerCase().includes(q) ||
        c.location.ward.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q);
      const matchesCat = categoryFilter === 'all' || c.categoryId === categoryFilter;
      const matchesStatus = statusFilter === 'all' || c.status === statusFilter;
      return matchesSearch && matchesCat && matchesStatus;
    })
    .sort((a, b) => {
      if (sortBy === 'upvotes') return b.upvotes - a.upvotes;
      return new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime();
    });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 font-sans text-slate-800">
      <Navbar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        lang={lang}
        setLang={handleLanguageChange}
        user={user}
        onAuthChange={(nextUser) => {
          setUser(nextUser);
          void refreshData();
        }}
        openReportModal={() => setIsReportModalOpen(true)}
        notifications={notifications}
        onNotificationsRead={() => {
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
        }}
        onSelectComplaint={(id) => setSelectedComplaintId(id)}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {apiError && (
          <div className="mb-4 p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-center justify-between gap-3">
            <div className="flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="font-semibold">{apiError}</span>
            </div>
            <button
              onClick={() => void refreshData()}
              className="px-3 py-1 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-700 shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="py-20 flex flex-col items-center justify-center text-slate-500 space-y-2">
            <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
            <p className="text-xs font-semibold">Loading civic registry...</p>
          </div>
        ) : (
          <>
            {currentTab === 'map' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                      {lang === 'en' ? 'Bengaluru Civic Issues Geospatial Map' : 'ಬೆಂಗಳೂರು ನಾಗರಿಕ ಸಮಸ್ಯೆಗಳ ಭೌಗೋಳಿಕ ನಕ್ಷೆ'}
                    </h1>
                    <p className="text-xs text-slate-500">
                      {lang === 'en'
                        ? 'Live OpenStreetMap layer showing reported issues across BBMP zones. Click any pin to inspect or track.'
                        : 'ಬಿಬಿಎಂಪಿ ವ್ಯಾಪ್ತಿಯ ದೂರುಗಳನ್ನು ನಕ್ಷೆಯಲ್ಲಿ ವೀಕ್ಷಿಸಿ ಮತ್ತು ಪರಿಶೀಲಿಸಿ.'}
                    </p>
                  </div>

                  <button
                    onClick={() => setIsReportModalOpen(true)}
                    className="flex items-center space-x-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-md shadow-emerald-600/20 active:scale-95 transition"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>{lang === 'en' ? 'Report New Issue' : 'ಹೊಸ ದೂರು ಸಲ್ಲಿಸಿ'}</span>
                  </button>
                </div>

                <BengaluruMap
                  complaints={complaints}
                  onSelectComplaint={(id) => setSelectedComplaintId(id)}
                  onUpvoteComplaint={handleUpvote}
                  lang={lang}
                />
              </div>
            )}

            {currentTab === 'feed' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                      {lang === 'en' ? 'Public Grievance Registry' : 'ಸಾರ್ವಜನಿಕ ದೂರುಗಳ ಪಟ್ಟಿ'}
                    </h1>
                    <p className="text-xs text-slate-500">
                      {lang === 'en'
                        ? 'Search, filter, and track verified civic issues reported across Bengaluru wards.'
                        : 'ಬೆಂಗಳೂರಿನ ಎಲ್ಲ ವಾರ್ಡ್‌ಗಳ ದೂರುಗಳನ್ನು ಹುಡುಕಿ, ಫಿಲ್ಟರ್ ಮಾಡಿ ಮತ್ತು ಪರಿಶೀಲಿಸಿ.'}
                    </p>
                  </div>

                  <button
                    onClick={() => setIsReportModalOpen(true)}
                    className="flex items-center space-x-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-md"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>{lang === 'en' ? 'Report Issue' : 'ದೂರು ಸಲ್ಲಿಸಿ'}</span>
                  </button>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={
                          lang === 'en'
                            ? 'Search by street, ward, title, or ID (e.g. Koramangala, Pothole, NC-BLR)...'
                            : 'ಸ್ಥಳ, ಶೀರ್ಷಿಕೆ ಅಥವಾ ದೂರು ಸಂಖ್ಯೆಯಿಂದ ಹುಡುಕಿ...'
                        }
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-800 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                    </div>

                    <button
                      onClick={() => setSortBy(sortBy === 'newest' ? 'upvotes' : 'newest')}
                      className="flex items-center space-x-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 transition"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5 text-emerald-600" />
                      <span>
                        {sortBy === 'newest'
                          ? lang === 'en' ? 'Sort: Newest' : 'ಹೊಸದು'
                          : lang === 'en' ? 'Sort: Most Upvoted' : 'ಹೆಚ್ಚು ಬೆಂಬಲಿತ'}
                      </span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    <select
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                      className="text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="all">{lang === 'en' ? 'All 10 Categories' : 'ಎಲ್ಲ 10 ವರ್ಗಗಳು'}</option>
                      {CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.id}. {lang === 'en' ? c.nameEn : c.nameKn}
                        </option>
                      ))}
                    </select>

                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="all">{lang === 'en' ? 'All Statuses' : 'ಎಲ್ಲ ಸ್ಥಿತಿಗಳು'}</option>
                      <option value="submitted">1. Submitted</option>
                      <option value="under_review">2. Under Review</option>
                      <option value="approved">3. Approved</option>
                      <option value="assigned">4. Assigned to Dept</option>
                      <option value="in_progress">5. Work in Progress</option>
                      <option value="resolved">6. Resolved</option>
                      <option value="rejected">7. Rejected</option>
                    </select>

                    <span className="text-xs text-slate-400 ml-auto font-medium">
                      {filteredComplaints.length} {lang === 'en' ? 'issues found' : 'ದೂರುಗಳು'}
                    </span>
                  </div>
                </div>

                {filteredComplaints.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
                    <div className="w-12 h-12 mx-auto rounded-full bg-slate-100 text-slate-400 flex items-center justify-center">
                      <Search className="w-6 h-6" />
                    </div>
                    <h3 className="font-bold text-slate-800 text-sm">
                      {lang === 'en' ? 'No complaints match your filters' : 'ಯಾವುದೇ ದೂರುಗಳು ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ'}
                    </h3>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                      {filteredComplaints.map((c) => (
                        <ComplaintCard
                          key={c.id}
                          complaint={c}
                          onSelect={(id) => setSelectedComplaintId(id)}
                          onUpvote={handleUpvote}
                          lang={lang}
                        />
                      ))}
                    </div>
                    {currentPage * 100 < totalComplaints && (
                      <div className="text-center pt-2">
                        <button
                          onClick={() => void handleLoadMore()}
                          className="px-5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-xs font-bold text-slate-700 shadow-sm"
                        >
                          Load more
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {currentTab === 'transparency' && (
              <PublicTransparency
                complaints={complaints}
                wards={wards}
                departments={departments}
                lang={lang}
              />
            )}

            {currentTab === 'community' && (
              <CommunitySection
                complaints={complaints}
                onSelectComplaint={(id) => setSelectedComplaintId(id)}
                onUpvoteComplaint={handleUpvote}
                lang={lang}
              />
            )}

            {currentTab === 'admin' && isStaff && user && (
              <AdminDashboard
                complaints={complaints}
                departments={departments}
                user={user}
                lang={lang}
                onSelectComplaint={(id) => setSelectedComplaintId(id)}
                onRefresh={refreshData}
                onLogout={handleLogout}
              />
            )}
          </>
        )}
      </main>

      <footer className="bg-slate-900 text-white border-t border-slate-800 mt-12 py-8 text-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-black text-emerald-400 text-base">NAMMA CITY</span>
              <span className="text-[10px] bg-slate-800 px-2 py-0.5 rounded text-slate-300">
                Bengaluru Civic Innovation
              </span>
            </div>
            <p className="text-slate-400 mt-1">
              {lang === 'en' ? 'Your City. Your Voice. Your Responsibility.' : 'ನಿಮ್ಮ ನಗರ. ನಿಮ್ಮ ಧ್ವನಿ. ನಿಮ್ಮ ಜವಾಬ್ದಾರಿ.'}
            </p>
          </div>
          <div className="text-slate-400 text-center sm:text-right space-y-1">
            <p>Integrated Municipal Bridge for BBMP, BWSSB, BESCOM & BTP</p>
            <p className="text-[11px] text-slate-500">
              OpenStreetMap Data &copy; OpenStreetMap contributors | 100% Free & Open-Source Stack
            </p>
          </div>
        </div>
      </footer>

      <ReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        existingComplaints={complaints}
        lang={lang}
        onComplaintSubmitted={async (newC) => {
          await refreshData();
          setSelectedComplaintId(newC.id);
        }}
        onUpvoteComplaint={handleUpvote}
      />

      <ComplaintDetailsModal
        complaint={selectedComplaint}
        onClose={() => setSelectedComplaintId(null)}
        onUpvote={handleUpvote}
        onFeedbackSaved={(updated) => {
          setComplaints((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
        }}
        lang={lang}
      />
    </div>
  );
};
export default App;
