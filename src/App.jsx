import React, { useState, useEffect, useCallback } from 'react';
import { LogOut, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { supabase } from './lib/supabase';
import LoginPage from './components/auth/LoginPage';
import AdminDashboard from './components/admin/AdminDashboard';
import TeacherDashboard from './components/teacher/TeacherDashboard';
import StudentDashboard from './components/student/StudentDashboard';
import StudentExamRoom from './components/student/StudentExamRoom';
import PrincipalDashboard from './components/kepsek/PrincipalDashboard';
import Footer from './components/common/Footer';

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);

  const [users, setUsers] = useState([]);
  const [exams, setExams] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [activeExam, setActiveExam] = useState(null);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    const saved = localStorage.getItem('ujianguard_user');
    if (saved) {
      try {
        setCurrentUser(JSON.parse(saved));
      } catch (e) {
        localStorage.removeItem('ujianguard_user');
      }
    }
  }, []);

  const fetchAllData = useCallback(async () => {
    if (!currentUser) return;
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
      console.error('Error fetching data:', err);
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    if (currentUser) {
      fetchAllData();
    }
  }, [currentUser, fetchAllData]);

  const handleLogin = async (username, password) => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('username', username.trim())
        .eq('password', password.trim())
        .single();

      if (error || !data) {
        showToast('Username atau Password salah!', 'error');
      } else {
        setCurrentUser(data);
        localStorage.setItem('ujianguard_user', JSON.stringify(data));
        showToast(`Selamat datang, ${data.name}!`);
      }
    } catch (err) {
      showToast('Terjadi kesalahan koneksi database.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setActiveExam(null);
    localStorage.removeItem('ujianguard_user');
  };

  const getRoleLabel = (role) => {
    if (role === 'kepsek') return 'Portal Kepala Sekolah';
    return `Portal ${role}`;
  };

  if (!currentUser) {
    return (
      <>
        {toast && <ToastBanner toast={toast} />}
        <LoginPage onLogin={handleLogin} loading={loading} />
      </>
    );
  }

  if (currentUser.role === 'siswa' && activeExam) {
    return (
      <>
        {toast && <ToastBanner toast={toast} />}
        <StudentExamRoom
          exam={activeExam}
          student={currentUser}
          onFinish={() => {
            setActiveExam(null);
            fetchAllData();
          }}
          showToast={showToast}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800 flex flex-col">
      {toast && <ToastBanner toast={toast} />}

      <header className="bg-sky-600-950 text-white shadow-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/logo.png" alt="Logo" className="w-9 h-9 object-contain" />
            <div>
              <h1 className="font-bold text-base sm:text-lg leading-tight">Ujian Online SMA IT Rijalul God</h1>
              <p className="text-[11px] text-sky-600-300 uppercase tracking-wider font-semibold">
                {getRoleLabel(currentUser.role)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:block text-right">
              <p className="text-sm font-semibold">{currentUser.name}</p>
              <p className="text-xs text-sky-600-300">
                {currentUser.role === 'siswa' ? `Kelas ${currentUser.class_name || '-'}` : `@${currentUser.username}`}
              </p>
            </div>
            {currentUser.photo_url && (
              <img
                src={currentUser.photo_url}
                alt={currentUser.name}
                className={`object-cover border border-sky-600-300 shrink-0 ${
                  currentUser.role === 'siswa' ? 'w-8 h-10 rounded-md' : 'w-9 h-9 rounded-full'
                }`}
              />
            )}
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-medium px-3 py-2 rounded-xl transition"
            >
              <LogOut className="w-4 h-4" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-6">
        {currentUser.role === 'admin' && (
          <AdminDashboard
            users={users}
            exams={exams}
            submissions={submissions}
            schedules={schedules}
            refreshData={fetchAllData}
            showToast={showToast}
          />
        )}

        {currentUser.role === 'kepsek' && (
          <PrincipalDashboard
            currentUser={currentUser}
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
            currentUser={currentUser}
            exams={exams}
            submissions={submissions}
            users={users}
            schedules={schedules}
            refreshData={fetchAllData}
            showToast={showToast}
          />
        )}

        {currentUser.role === 'siswa' && (
          <StudentDashboard
            currentUser={currentUser}
            exams={exams}
            submissions={submissions}
            schedules={schedules}
            onStartExam={(exam) => setActiveExam(exam)}
            showToast={showToast}
          />
        )}
      </main>
      <Footer />
    </div>
  );
}

function ToastBanner({ toast }) {
  return (
    <div
      className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-2xl shadow-xl text-white text-sm font-medium flex items-center gap-2.5 animate-bounce ${
        toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
      }`}
    >
      {toast.type === 'error' ? <AlertTriangle className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
      <span>{toast.message}</span>
    </div>
  );
}
