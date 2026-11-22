import React, { useState, useEffect } from 'react';
import {
  ShieldAlert, LogOut, CheckCircle2, Camera, RefreshCw
} from 'lucide-react';
import { supabase, compressQuestionImage } from './lib/supabase';
import LoginPage from './components/auth/LoginPage';
import AdminDashboard from './components/admin/AdminDashboard';
import TeacherDashboard from './components/teacher/TeacherDashboard';
import StudentDashboard from './components/student/StudentDashboard';
import StudentExamRoom from './components/student/StudentExamRoom';

// ============================================================================
// KOMPONEN UTAMA APLIKASI
// ============================================================================
export default function App() {
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = sessionStorage.getItem('ujianguard_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [users, setUsers] = useState([]);
  const [exams, setExams] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [activeExam, setActiveExam] = useState(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Tarik data sesuai hak akses pengguna secara hemat bandwidth (Egress Optimization)
  const fetchAllData = async () => {
    if (!currentUser) return;
    setLoading(true);
    try {
      if (currentUser.role === 'siswa') {
        const stuClass = (currentUser.class_name || '').toUpperCase();
        const [examsRes, subsRes] = await Promise.all([
          supabase
            .from('exams')
            .select('id, title, subject, target_class, duration_minutes, token, questions, created_at')
            .eq('target_class', stuClass)
            .order('created_at', { ascending: false }),
          supabase
            .from('submissions')
            .select('id, exam_id, student_id, pg_score, essay_score, total_score, status, termination_reason, allow_retake, submitted_at')
            .eq('student_id', currentUser.id),
        ]);
        if (examsRes.data) setExams(examsRes.data);
        if (subsRes.data) setSubmissions(subsRes.data);
      } else if (currentUser.role === 'guru') {
        const [usersRes, examsRes, schedRes] = await Promise.all([
          supabase.from('users').select('id, username, name, role, class_name').order('name'),
          supabase
            .from('exams')
            .select('id, title, subject, target_class, duration_minutes, token, teacher_id, questions, created_at')
            .eq('teacher_id', currentUser.id)
            .order('created_at', { ascending: false }),
          supabase.from('exam_schedules').select('id, exam_date, slots').order('exam_date', { ascending: true }),
        ]);

        if (usersRes.data) setUsers(usersRes.data);
        if (schedRes.data) setSchedules(schedRes.data);

        const myExams = examsRes.data || [];
        setExams(myExams);

        if (myExams.length > 0) {
          const myExamIds = myExams.map((e) => e.id);
          const subsRes = await supabase
            .from('submissions')
            .select('id, exam_id, student_id, answers, pg_score, essay_score, essay_scores, total_score, is_essay_graded, status, termination_reason, violations, allow_retake, submitted_at')
            .in('exam_id', myExamIds);
          if (subsRes.data) setSubmissions(subsRes.data);
        } else {
          setSubmissions([]);
        }
      } else {
        // Admin: tarik data lengkap untuk kelola akun, kartu peserta, jadwal & monitoring
        const [usersRes, examsRes, subsRes, schedRes] = await Promise.all([
          supabase.from('users').select('*').order('name'),
          supabase
            .from('exams')
            .select('id, title, subject, target_class, duration_minutes, token, teacher_id, questions, created_at')
            .order('created_at', { ascending: false }),
          supabase
            .from('submissions')
            .select('id, exam_id, student_id, pg_score, essay_score, total_score, status, termination_reason, violations, allow_retake, submitted_at'),
          supabase.from('exam_schedules').select('id, exam_date, slots').order('exam_date', { ascending: true }),
        ]);

        if (usersRes.data) setUsers(usersRes.data);
        if (examsRes.data) setExams(examsRes.data);
        if (subsRes.data) setSubmissions(subsRes.data);
        if (schedRes.data) setSchedules(schedRes.data);
      }
    } catch (err) {
      console.error('Error fetching data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      fetchAllData();
    }
  }, [currentUser]);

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
        sessionStorage.setItem('ujianguard_user', JSON.stringify(data));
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
    sessionStorage.removeItem('ujianguard_user');
  };

  // Ganti Foto Profil Mandiri dari Top Navbar
  const handleSelfProfilePhotoChange = async (file) => {
    if (!file || !currentUser) return;
    try {
      const compressedPhoto = await compressQuestionImage(file, 240, 'image/jpeg');
      const { error } = await supabase
        .from('users')
        .update({ photo_url: compressedPhoto })
        .eq('id', currentUser.id);

      if (error) {
        showToast(`Gagal memperbarui foto profil: ${error.message}`, 'error');
        return;
      }

      const updatedUser = { ...currentUser, photo_url: compressedPhoto };
      setCurrentUser(updatedUser);
      sessionStorage.setItem('ujianguard_user', JSON.stringify(updatedUser));
      showToast('Foto profil Anda berhasil diperbarui!');
      fetchAllData();
    } catch (err) {
      showToast('Gagal memproses gambar foto profil.', 'error');
    }
  };

  // Jika siswa sedang berada di Ruang Ujian Aktif (Fullscreen Anti-Cheat)
  if (currentUser?.role === 'siswa' && activeExam) {
    return (
      <StudentExamRoom
        user={currentUser}
        exam={activeExam}
        onExitExam={() => {
          setActiveExam(null);
          fetchAllData();
        }}
        showToast={showToast}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans">
      {/* Notifikasi Toast */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 px-5 py-3.5 rounded-xl shadow-xl text-white font-medium text-sm flex items-center gap-2.5 transition-all ${
            toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
          }`}
        >
          {toast.type === 'error' ? <ShieldAlert className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
          <span>{toast.message}</span>
        </div>
      )}

      {!currentUser ? (
        <LoginPage onLogin={handleLogin} loading={loading} />
      ) : (
        <div className="min-h-screen flex flex-col">
          {/* Top Navbar */}
          <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img src="/logo.png" alt="Logo" className="w-10 h-10 object-contain shrink-0" />
                <div>
                  <span className="font-extrabold text-base sm:text-lg tracking-tight text-slate-900 block leading-none">
                    Ujian Online MTs Subanul Yaum
                  </span>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
                    Panel {currentUser.role}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={fetchAllData}
                  title="Segarkan Data"
                  className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
                <div className="hidden sm:block text-right">
                  <p className="text-sm font-bold text-slate-800 leading-tight">{currentUser.name}</p>
                  <p className="text-xs text-slate-500">
                    {currentUser.role === 'siswa' ? `Kelas ${currentUser.class_name}` : `@${currentUser.username}`}
                  </p>
                </div>

                {/* Avatar / Foto Profil dengan tombol ganti cepat */}
                <label
                  title="Klik untuk ganti foto profil"
                  className="relative group cursor-pointer shrink-0"
                >
                  {currentUser.photo_url ? (
                    <img
                      src={currentUser.photo_url}
                      alt={currentUser.name}
                      className="w-10 h-10 rounded-full object-cover border-2 border-indigo-200 group-hover:border-indigo-500 transition"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 font-extrabold text-sm flex items-center justify-center border-2 border-indigo-200 group-hover:border-indigo-500 transition uppercase">
                      {currentUser.name?.charAt(0) || 'U'}
                    </div>
                  )}
                  <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow">
                    <Camera className="w-2.5 h-2.5" />
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleSelfProfilePhotoChange(e.target.files[0])}
                    className="hidden"
                  />
                </label>

                <button
                  onClick={handleLogout}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs sm:text-sm font-semibold transition"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="hidden sm:inline">Keluar</span>
                </button>
              </div>
            </div>
          </header>

          {/* Main Content per Role */}
          <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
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

            {currentUser.role === 'guru' && (
              <TeacherDashboard
                user={currentUser}
                exams={exams}
                users={users}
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
                onStartExam={(exam) => setActiveExam(exam)}
                showToast={showToast}
              />
            )}
          </main>

          {/* Footer Copyright */}
          <footer className="bg-white border-t border-slate-200 py-4 px-4 sm:px-6 text-center text-xs text-slate-500">
            <p className="font-semibold text-slate-600">
              © {new Date().getFullYear()} Ujian Online MTs Subanul Yaum. Hak Cipta Dilindungi Undang-Undang.
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Developed by <span className="font-bold text-indigo-600">Cecep Suhendar</span>
            </p>
          </footer>
        </div>
      )}
    </div>
  );
}
