import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldAlert,
  LogOut,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { supabase, supabaseUrl, supabaseAnonKey } from './lib/supabase';
import LoginPage from './components/auth/LoginPage';
import AdminDashboard from './components/admin/AdminDashboard';
import TeacherDashboard from './components/teacher/TeacherDashboard';
import StudentDashboard from './components/student/StudentDashboard';

export default function App() {
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('exam_user_session');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [users, setUsers] = useState([]);
  const [exams, setExams] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);
  const [examMode, setExamMode] = useState(false);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

  const fetchAllData = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setLoading(true);
    try {
      const [usersRes, examsRes, subsRes, schedRes] = await Promise.all([
        supabase.from('users').select('*').order('created_at', { ascending: false }),
        supabase.from('exams').select('*').order('created_at', { ascending: false }),
        supabase.from('submissions').select('*').order('submitted_at', { ascending: false }),
        supabase.from('exam_schedules').select('*').order('exam_date', { ascending: true }),
      ]);

      if (usersRes.data) setUsers(usersRes.data);
      if (examsRes.data) setExams(examsRes.data);
      if (subsRes.data) setSubmissions(subsRes.data);
      if (schedRes.data) setSchedules(schedRes.data);
    } catch (err) {
      console.error('Error fetching Supabase data:', err);
    } finally {
      setLoading(false);
    }
  }, [isSupabaseConfigured]);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  const handleLogin = async (username, password) => {
    if (!isSupabaseConfigured) {
      showToast('Konfigurasi Supabase (.env) belum terpasang!', 'error');
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('username', username.trim())
        .eq('password', password.trim())
        .maybeSingle();

      if (error) {
        showToast(`Gagal login: ${error.message}`, 'error');
        return;
      }
      if (!data) {
        showToast('Username atau Password salah!', 'error');
        return;
      }

      setCurrentUser(data);
      localStorage.setItem('exam_user_session', JSON.stringify(data));
      showToast(`Selamat datang, ${data.name}!`);
      fetchAllData();
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    if (examMode) {
      showToast('Tidak dapat keluar saat ujian sedang berlangsung!', 'error');
      return;
    }
    setCurrentUser(null);
    localStorage.removeItem('exam_user_session');
    showToast('Anda telah keluar dari sistem.');
  };

  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center p-6">
        <div className="max-w-lg bg-slate-800 border border-rose-500/40 rounded-2xl p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-3 text-rose-400">
            <AlertTriangle className="w-8 h-8 shrink-0" />
            <h1 className="text-xl font-bold">Konfigurasi Supabase Belum Terdeteksi</h1>
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">
            Pastikan Anda sudah membuat file <code className="bg-slate-950 px-2 py-0.5 rounded text-amber-300">.env</code> di folder utama proyek dan mengisinya dengan <b>VITE_SUPABASE_URL</b> serta <b>VITE_SUPABASE_ANON_KEY</b>, lalu jalankan ulang <code className="bg-slate-950 px-2 py-0.5 rounded text-emerald-300">npm run dev</code>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans">
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 transition-all ${
            toast.type === 'error'
              ? 'bg-rose-600 text-white'
              : 'bg-emerald-600 text-white'
          }`}
        >
          {toast.type === 'error' ? <ShieldAlert className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
          <span>{toast.message}</span>
        </div>
      )}

      {!currentUser ? (
        <LoginPage onLogin={handleLogin} loading={loading} />
      ) : (
        <div className="min-h-screen flex flex-col">
          {!examMode && (
            <header className="bg-indigo-950 text-white shadow-md sticky top-0 z-30">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <img src="/logo.png" alt="Logo" className="w-10 h-10 object-contain" />
                  <div>
                    <h1 className="font-bold text-base sm:text-lg leading-tight">Ujian Online MTs Subanul Yaum</h1>
                    <p className="text-[11px] text-indigo-300 uppercase tracking-wider">
                      Portal {currentUser.role} {currentUser.class_name ? `• Kelas ${currentUser.class_name}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 sm:gap-4">
                  <div className="hidden sm:block text-right">
                    <p className="text-sm font-semibold">{currentUser.name}</p>
                    <p className="text-xs text-indigo-300">@{currentUser.username}</p>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Keluar</span>
                  </button>
                </div>
              </div>
            </header>
          )}

          <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
            {currentUser.role === 'admin' && (
              <AdminDashboard
                user={currentUser}
                users={users}
                exams={exams}
                submissions={submissions}
                schedules={schedules}
                refreshData={fetchAllData}
                showToast={showToast}
              />
            )}
            {currentUser.role === 'guru' && (
              <TeacherDashboard
                user={currentUser}
                users={users}
                exams={exams}
                submissions={submissions}
                schedules={schedules}
                refreshData={fetchAllData}
                showToast={showToast}
              />
            )}
            {currentUser.role === 'siswa' && (
              <StudentDashboard
                user={currentUser}
                exams={exams}
                submissions={submissions}
                schedules={schedules}
                refreshData={fetchAllData}
                showToast={showToast}
                setExamMode={setExamMode}
              />
            )}
          </main>
        </div>
      )}
    </div>
  );
}
