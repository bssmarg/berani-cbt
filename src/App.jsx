import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from './lib/supabase';
import LoginPage from './components/auth/LoginPage';
import AdminDashboard from './components/admin/AdminDashboard';
import TeacherDashboard from './components/teacher/TeacherDashboard';
import StudentDashboard from './components/student/StudentDashboard';
import { LogOut, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';

export default function App() {
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('cbt_mts_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [users, setUsers] = useState([]);
  const [exams, setExams] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3500);
  }, []);

  const refreshData = useCallback(async () => {
    if (!currentUser) return;
    setLoadingData(true);
    try {
      const [usersRes, examsRes, subsRes, schedRes] = await Promise.all([
        supabase.from('users').select('*').order('name', { ascending: true }),
        supabase
          .from('exams')
          .select('id, title, subject, target_class, duration_minutes, token, teacher_id, created_at')
          .order('created_at', { ascending: false }),
        supabase
          .from('submissions')
          .select('id, exam_id, student_id, pg_score, essay_score, total_score, is_essay_graded, submitted_at, status')
          .order('submitted_at', { ascending: false }),
        supabase.from('schedules').select('*').order('exam_date', { ascending: true }),
      ]);

      if (usersRes.data) setUsers(usersRes.data);
      if (examsRes.data) setExams(examsRes.data);
      if (subsRes.data) setSubmissions(subsRes.data);
      if (schedRes.data) setSchedules(schedRes.data);
    } catch (err) {
      console.error('Gagal memuat data:', err);
    } finally {
      setLoadingData(false);
    }
  }, [currentUser]);

  useEffect(() => {
    if (currentUser) {
      refreshData();
    }
  }, [currentUser, refreshData]);

  const handleLoginSuccess = (userObj) => {
    setCurrentUser(userObj);
    try {
      localStorage.setItem('cbt_mts_user', JSON.stringify(userObj));
    } catch {
      // abaikan jika storage penuh
    }
  };

  const handleLogout = () => {
    setCurrentUser(null);
    try {
      localStorage.removeItem('cbt_mts_user');
    } catch {
      // abaikan
    }
    showToast('Anda telah keluar dari sistem.');
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800 font-sans">
      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 px-4 py-3 rounded-2xl shadow-xl border flex items-center gap-2.5 text-xs sm:text-sm font-bold transition-all ${
            toast.type === 'error'
              ? 'bg-rose-600 text-white border-rose-700'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {!currentUser ? (
        <LoginPage onLoginSuccess={handleLoginSuccess} showToast={showToast} />
      ) : (
        <>
          <header className="bg-indigo-950 text-white sticky top-0 z-40 shadow-md border-b-2 border-amber-400">
            <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/logo.png"
                  alt="Logo MTs"
                  className="w-9 h-9 rounded-xl bg-white p-1 object-contain"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
                <div>
                  <h1 className="font-extrabold text-sm sm:text-base tracking-tight leading-tight">
                    CBT MTs SUBANUL YAUM
                  </h1>
                  <p className="text-[11px] text-indigo-200">
                    {currentUser.name} •{' '}
                    <span className="uppercase font-bold text-amber-300">{currentUser.role}</span>
                    {currentUser.class_name ? ` (${currentUser.class_name})` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={refreshData}
                  disabled={loadingData}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
                  title="Muat Ulang Data"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="hidden sm:inline">Keluar</span>
                </button>
              </div>
            </div>
          </header>

          <main className="max-w-7xl mx-auto px-4 py-6">
            {currentUser.role === 'admin' && (
              <AdminDashboard
                currentUser={currentUser}
                users={users}
                exams={exams}
                submissions={submissions}
                schedules={schedules}
                refreshData={refreshData}
                showToast={showToast}
              />
            )}

            {currentUser.role === 'teacher' && (
              <TeacherDashboard
                currentUser={currentUser}
                users={users}
                exams={exams}
                submissions={submissions}
                schedules={schedules}
                refreshData={refreshData}
                showToast={showToast}
              />
            )}

            {currentUser.role === 'student' && (
              <StudentDashboard
                currentUser={currentUser}
                exams={exams}
                submissions={submissions}
                schedules={schedules}
                refreshData={refreshData}
                showToast={showToast}
              />
            )}
          </main>
        </>
      )}
    </div>
  );
}
