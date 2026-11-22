import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createClient } from '@supabase/supabase-js';
import * as XLSX from 'xlsx';
import {
  ShieldAlert, LogOut, UserPlus, Upload, Download,
  FileSpreadsheet, Key, Clock, CheckCircle2, XCircle, AlertTriangle,
  Eye, Trash2, Plus, Play, Award, RefreshCw, Users, BookOpen,
  Maximize, CheckSquare, Edit3, Printer, Search, Lock, Image as ImageIcon,
  CreditCard, Camera, RotateCcw, Calendar, Activity, PlusCircle, Cloud, WifiOff,
  Copy, Volume2, FileText, Link as LinkIcon
} from 'lucide-react';

// ============================================================================
// KONFIGURASI KONEKSI SUPABASE (Membaca otomatis dari file .env / Vercel)
// ============================================================================
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Helper: Generate Token Unik 6 Karakter
const generateToken = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let token = '';
  for (let i = 0; i < 6; i++) {
    token += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return token;
};

// ============================================================================
// HELPER UPLOAD MEDIA KE SUPABASE STORAGE (Hemat Bandwidth & Database)
// ============================================================================
const MEDIA_BUCKET = 'exam-media';

const uploadBlobToStorage = async (blob, folder, ext) => {
  const fileName = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(fileName, blob, {
      cacheControl: '31536000',
      upsert: false,
      contentType: blob.type || undefined,
    });

  if (error) {
    throw new Error(`Gagal upload ke Storage (${MEDIA_BUCKET}): ${error.message}`);
  }

  const { data } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(fileName);
  return data.publicUrl;
};

// Helper: Kompresi Gambar Otomatis lalu Upload ke Supabase Storage
const compressQuestionImage = (file, maxWidth = 800, format = 'image/jpeg', folder = 'images') => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const ext = format === 'image/png' ? 'png' : 'jpg';
        const quality = format === 'image/png' ? undefined : 0.75;

        canvas.toBlob(
          async (blob) => {
            if (!blob) {
              reject(new Error('Gagal mengompresi gambar.'));
              return;
            }
            try {
              const publicUrl = await uploadBlobToStorage(blob, folder, ext);
              resolve(publicUrl);
            } catch (uploadErr) {
              // Fallback ke Data URL jika bucket Storage belum dibuat
              console.warn(uploadErr.message);
              resolve(canvas.toDataURL(format, quality));
            }
          },
          format,
          quality
        );
      };
      img.onerror = reject;
      img.src = event.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

// Helper: Upload File Audio (MP3/WAV/OGG/M4A) ke Supabase Storage (Maks 8 MB, CDN Streaming)
const readQuestionAudioFile = async (file) => {
  const maxBytes = 8 * 1024 * 1024; // 8 MB via Storage CDN
  if (file.size > maxBytes) {
    throw new Error('Ukuran file audio maksimal 8 MB. Gunakan kompresi MP3 atau tempel URL audio eksternal.');
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || 'mp3';
  return await uploadBlobToStorage(file, 'audio', ext);
};

// Komponen Pemutar Audio Soal untuk Siswa (Mendukung Batas Pemutaran Opsional)
function StudentQuestionAudioPlayer({ audioSrc, maxPlays = 0, playCount = 0, onPlayIncrement }) {
  const audioRef = useRef(null);
  if (!audioSrc) return null;

  const limit = Number(maxPlays) || 0;
  const isExhausted = limit > 0 && playCount >= limit;

  const handlePlay = () => {
    if (isExhausted && audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      return;
    }
    if (onPlayIncrement) onPlayIncrement();
  };

  return (
    <div className="bg-indigo-50/80 border border-indigo-200 p-3.5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
          <Volume2 className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs font-extrabold text-indigo-950">Audio Listening / Simakan Soal</p>
          <p className="text-[11px] text-indigo-700">
            {limit > 0
              ? `Batas pemutaran: ${playCount} / ${limit} kali digunakan`
              : 'Dengarkan rekaman audio berikut dengan saksama'}
          </p>
        </div>
      </div>

      {isExhausted ? (
        <span className="px-3 py-1.5 rounded-xl bg-rose-100 text-rose-700 text-xs font-bold">
          Batas Pemutaran Audio Habis ({limit}x)
        </span>
      ) : (
        <audio
          ref={audioRef}
          controls
          controlsList="nodownload"
          src={audioSrc}
          onPlay={handlePlay}
          className="h-9 w-full sm:w-72"
        />
      )}
    </div>
  );
}

// Helper: Hitung Poin Otomatis untuk 1 Butir Soal (PG, BS Tunggal/Tabel, MENJODOHKAN)
const calculateAutoQuestionScore = (q, studentAnswer) => {
  const pts = Number(q.points) || 10;

  if (q.type === 'PG') {
    return studentAnswer === q.correctAnswer ? pts : 0;
  }

  if (q.type === 'BS') {
    if (Array.isArray(q.statements) && q.statements.length > 0) {
      if (!studentAnswer || typeof studentAnswer !== 'object') return 0;
      let correctCount = 0;
      q.statements.forEach((st, idx) => {
        if (studentAnswer[idx] && studentAnswer[idx] === st.answer) {
          correctCount += 1;
        }
      });
      return Number(((correctCount / q.statements.length) * pts).toFixed(2));
    }
    return studentAnswer === q.correctAnswer ? pts : 0;
  }

  if (q.type === 'MENJODOHKAN') {
    const pairs = q.pairs || [];
    if (pairs.length === 0 || !studentAnswer || typeof studentAnswer !== 'object') return 0;
    let correctCount = 0;
    pairs.forEach((pair, idx) => {
      if (studentAnswer[idx] && studentAnswer[idx] === pair.right) {
        correctCount += 1;
      }
    });
    return Number(((correctCount / pairs.length) * pts).toFixed(2));
  }

  return 0;
};

export default function App() {
  // State Autentikasi & Data Global
  const [currentUser, setCurrentUser] = useState(() => {
    const saved = sessionStorage.getItem('ujianguard_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [users, setUsers] = useState([]);
  const [exams, setExams] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);

  // State Ujian Aktif (Mode Fullscreen Siswa)
  const [activeExam, setActiveExam] = useState(null);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // ============================================================================
  // SINKRONISASI DATA DARI SUPABASE (Teroptimasi per Role)
  // ============================================================================
  // ============================================================================
  // SINKRONISASI DATA DARI SUPABASE (Teroptimasi & Terfilter Ketat per Role)
  // ============================================================================
  const fetchAllData = async () => {
    if (!supabaseUrl || !supabaseAnonKey || !currentUser) return;
    setLoading(true);
    try {
      const mePromise = supabase
        .from('users')
        .select('id, username, name, role, class_name, photo_url')
        .eq('id', currentUser.id)
        .single();

      if (currentUser.role === 'siswa') {
        // Siswa HANYA menarik ujian kelasnya & riwayat nilainya sendiri (Hemat >90% Egress)
        const [examsRes, subsRes, meRes] = await Promise.all([
          supabase
            .from('exams')
            .select('*')
            .ilike('target_class', (currentUser.class_name || '').trim())
            .order('created_at', { ascending: false }),
          supabase
            .from('submissions')
            .select('*')
            .eq('student_id', currentUser.id)
            .order('submitted_at', { ascending: false }),
          mePromise,
        ]);

        if (examsRes.data) setExams(examsRes.data);
        if (subsRes.data) setSubmissions(subsRes.data);
        if (meRes.data) {
          setCurrentUser(meRes.data);
          sessionStorage.setItem('ujianguard_user', JSON.stringify(meRes.data));
        }
      } else {
        // Admin & Guru menarik data operasional sekolah
        const userColumns =
          currentUser.role === 'admin'
            ? 'id, username, password, name, role, class_name, photo_url, created_at'
            : 'id, username, name, role, class_name, created_at';

        const [usersRes, examsRes, subsRes, schedRes, meRes] = await Promise.all([
          supabase.from('users').select(userColumns).order('created_at', { ascending: false }),
          supabase.from('exams').select('*').order('created_at', { ascending: false }),
          supabase.from('submissions').select('*').order('submitted_at', { ascending: false }),
          supabase.from('exam_schedules').select('*').order('exam_date', { ascending: true }),
          mePromise,
        ]);

        if (usersRes.data) setUsers(usersRes.data);
        if (examsRes.data) setExams(examsRes.data);
        if (subsRes.data) setSubmissions(subsRes.data);
        if (schedRes.data) setSchedules(schedRes.data);
        if (meRes.data) {
          setCurrentUser(meRes.data);
          sessionStorage.setItem('ujianguard_user', JSON.stringify(meRes.data));
        }
      }
    } catch (err) {
      console.error('Gagal mengambil data:', err);
      showToast('Gagal terhubung ke server Supabase.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      fetchAllData();
    }
  }, [currentUser?.id]);

  // Login Pengguna
  const handleLogin = async (username, password) => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('users')
        .select('id, username, name, role, class_name, photo_url')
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
      showToast('Terjadi kesalahan koneksi saat login.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setActiveExam(null);
    sessionStorage.removeItem('ujianguard_user');
  };

  // Ganti Foto Profil Mandiri Lewat Klik Avatar Top Bar
  const handleSelfPhotoUpdate = async (file) => {
    if (!file || !currentUser) return;
    try {
      const compressedPhoto = await compressQuestionImage(file, 240, 'image/jpeg');
      const { error } = await supabase
        .from('users')
        .update({ photo_url: compressedPhoto })
        .eq('id', currentUser.id);

      if (error) {
        showToast(`Gagal mengganti foto profil: ${error.message}`, 'error');
      } else {
        const updatedUser = { ...currentUser, photo_url: compressedPhoto };
        setCurrentUser(updatedUser);
        sessionStorage.setItem('ujianguard_user', JSON.stringify(updatedUser));
        showToast('Foto profil berhasil diperbarui!');
        if (currentUser.role === 'admin') fetchAllData();
      }
    } catch (err) {
      showToast('Gagal memproses gambar foto.', 'error');
    }
  };

  // ============================================================================
  // TAMPILAN JIKA KONFIGURASI ENV BELUM DIISI
  // ============================================================================
  if (!supabaseUrl || !supabaseAnonKey) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center p-6">
        <div className="max-w-lg bg-slate-800 border border-slate-700 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex items-center gap-3 text-amber-400">
            <AlertTriangle className="w-8 h-8 shrink-0" />
            <h1 className="text-xl font-bold">Kunci Supabase Belum Terpasang</h1>
          </div>
          <p className="text-slate-300 text-sm leading-relaxed">
            Aplikasi belum menemukan <code className="bg-slate-900 px-1.5 py-0.5 rounded text-amber-300">VITE_SUPABASE_URL</code> dan{' '}
            <code className="bg-slate-900 px-1.5 py-0.5 rounded text-amber-300">VITE_SUPABASE_ANON_KEY</code>.
          </p>
          <div className="bg-slate-950 p-4 rounded-xl text-xs font-mono text-slate-300 space-y-1">
            <p className="text-slate-500"># Buat file bernama .env di folder utama proyek lalu isi:</p>
            <p>VITE_SUPABASE_URL=https://kode-proyek-anda.supabase.co</p>
            <p>VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsIn...</p>
          </div>
          <p className="text-xs text-slate-400">Setelah menyimpan file .env, muat ulang (refresh) halaman browser ini.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans">
      {/* Notifikasi Toast */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-[9999] px-4 py-3 rounded-xl shadow-lg text-white text-sm font-medium flex items-center gap-2 transition-all ${
            toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
          }`}
        >
          {toast.type === 'error' ? <XCircle className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Jika Siswa Sedang Mengerjakan Ujian -> Tampilkan Ruang Ujian Fullscreen */}
      {activeExam && currentUser?.role === 'siswa' ? (
        <StudentExamRoom
          exam={activeExam}
          student={currentUser}
          onFinish={() => {
            setActiveExam(null);
            fetchAllData();
          }}
          showToast={showToast}
        />
      ) : !currentUser ? (
        <LoginPage onLogin={handleLogin} loading={loading} />
      ) : (
        <div className="min-h-screen flex flex-col">
          {/* Top Navbar + Avatar Foto Profil Mandiri */}
          <header className="bg-indigo-950 text-white sticky top-0 z-40 shadow-md">
            <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img src="/logo.png" alt="Logo" className="w-10 h-10 object-contain" />
                <div>
                  <h1 className="font-bold text-base sm:text-lg leading-tight tracking-tight">Ujian Online</h1>
                  <p className="text-[11px] text-indigo-300 uppercase tracking-wider font-semibold">
                    Portal {currentUser.role}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 sm:gap-3.5">
                <button
                  onClick={fetchAllData}
                  title="Segarkan Data"
                  className="p-2 rounded-lg bg-indigo-900/70 hover:bg-indigo-800 text-indigo-200 transition"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>

                {/* Profil Pengguna (Klik Avatar untuk Ganti Foto Profil Mandiri) */}
                <div className="flex items-center gap-2.5">
                  <div className="hidden sm:block text-right">
                    <p className="text-sm font-semibold leading-none">{currentUser.name}</p>
                    <p className="text-xs text-indigo-300 mt-1">
                      {currentUser.role === 'siswa' ? `Kelas: ${currentUser.class_name || '-'}` : `@${currentUser.username}`}
                    </p>
                  </div>

                  <label
                    title="Klik untuk ganti foto profil"
                    className="relative group cursor-pointer shrink-0"
                  >
                    {currentUser.photo_url ? (
                      <img
                        src={currentUser.photo_url}
                        alt={currentUser.name}
                        className="w-9 h-9 sm:w-10 sm:h-10 rounded-full object-cover border-2 border-indigo-400 shadow-sm bg-indigo-900 group-hover:opacity-80 transition"
                      />
                    ) : (
                      <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-indigo-700 border-2 border-indigo-400/70 flex items-center justify-center font-extrabold text-sm text-white uppercase group-hover:bg-indigo-600 transition">
                        {currentUser.name?.charAt(0) || 'U'}
                      </div>
                    )}
                    <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-amber-400 text-indigo-950 flex items-center justify-center shadow border border-indigo-950">
                      <Camera className="w-2.5 h-2.5" />
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        handleSelfPhotoUpdate(e.target.files[0]);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                </div>

                <button
                  onClick={handleLogout}
                  className="flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-medium px-3 py-2 rounded-xl transition"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="hidden sm:inline">Keluar</span>
                </button>
              </div>
            </div>
          </header>

          {/* Main Dashboard per Role */}
          <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-6">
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
                currentUser={currentUser}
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
                currentUser={currentUser}
                exams={exams}
                submissions={submissions}
                onStartExam={(exam) => setActiveExam(exam)}
                showToast={showToast}
              />
            )}
          </main>

          {/* Footer Copyright */}
          <footer className="bg-white border-t border-slate-200 py-4 px-4 text-center text-xs text-slate-500 mt-auto">
            © 2026 <span className="font-bold text-slate-700">UJIAN ONLINE MTs Subanul Yaum</span> — Dikembangkan oleh{' '}
            <span className="font-semibold text-indigo-600">Fatwa Hadi</span>. Hak Cipta Dilindungi.
          </footer>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 1. HALAMAN LOGIN
// ============================================================================
function LoginPage({ onLogin, loading }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!username || !password) return;
    onLogin(username, password);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden">
        <div className="bg-indigo-600 p-6 sm:p-8 text-center text-white">
          <img src="/logo.png" alt="Logo" className="w-20 h-20 object-contain mx-auto mb-4" />
          <h1 className="text-2xl font-extrabold tracking-tight">Ujian Online MTs Subanul Yaum</h1>
          <p className="text-indigo-100 text-sm mt-1">Sistem Ujian Online Berbasis Pengawasan Aktif</p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-5">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Username / NISN
            </label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Masukkan username Anda"
              className="w-full px-4 py-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600 outline-none text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600 outline-none text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white font-bold rounded-xl shadow-lg shadow-indigo-200 transition flex items-center justify-center gap-2"
          >
            <Lock className="w-4 h-4" />
            <span>{loading ? 'Memeriksa Akun...' : 'Masuk ke Ruang Ujian'}</span>
          </button>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-500 text-center">
            Gunakan akun yang diberikan oleh Admin Sekolah. Hubungi pengawas jika mengalami kendala login.
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// KOMPONEN MODAL DUPLIKAT PAKET UJIAN (CLONE EXAM)
// ============================================================================
function CloneExamModal({ sourceExam, onClose, refreshData, showToast }) {
  const [title, setTitle] = useState(`${sourceExam.title} (Salinan)`);
  const [targetClass, setTargetClass] = useState(sourceExam.target_class || '');
  const [durationMinutes, setDurationMinutes] = useState(sourceExam.duration_minutes || 60);
  const [token, setToken] = useState(generateToken());
  const [cloning, setCloning] = useState(false);

  const handleConfirmClone = async (e) => {
    e.preventDefault();
    if (!title.trim() || !targetClass.trim()) return;
    setCloning(true);

    const clonedQuestions = JSON.parse(JSON.stringify(sourceExam.questions || [])).map((q, idx) => ({
      ...q,
      id: `q_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    }));

    const payload = {
      title: title.trim(),
      subject: sourceExam.subject,
      target_class: targetClass.trim().toUpperCase(),
      duration_minutes: Number(durationMinutes) || 60,
      token: token.trim().toUpperCase(),
      teacher_id: sourceExam.teacher_id,
      questions: clonedQuestions,
    };

    const { error } = await supabase.from('exams').insert([payload]);
    setCloning(false);

    if (error) {
      showToast(`Gagal menduplikasi paket ujian: ${error.message}`, 'error');
    } else {
      showToast(`Paket ujian berhasil diduplikasi! Token baru: ${payload.token}`);
      onClose();
      if (refreshData) refreshData();
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <form onSubmit={handleConfirmClone} className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
        <div className="p-5 bg-indigo-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Copy className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="font-bold text-base">Duplikat Paket Ujian</h3>
              <p className="text-[11px] text-indigo-300">
                Menyalin {sourceExam.questions?.length || 0} butir soal beserta gambar & audio
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20">
            <XCircle className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Judul Paket Ujian Baru</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Target Kelas Baru</label>
              <input
                type="text"
                required
                value={targetClass}
                onChange={(e) => setTargetClass(e.target.value)}
                placeholder="Contoh: VII-B"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm uppercase font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Durasi (Menit)</label>
              <input
                type="number"
                min="5"
                required
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Token Ujian Baru (6 Karakter)</label>
            <div className="flex items-center gap-2 bg-amber-50 border border-amber-300 rounded-xl px-3.5 py-2.5">
              <span className="font-mono font-extrabold text-amber-900 text-base tracking-widest flex-1">
                {token}
              </span>
              <button
                type="button"
                onClick={() => setToken(generateToken())}
                className="text-amber-700 hover:text-amber-900 p-1"
                title="Acak Token Baru"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-600"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={cloning}
            className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{cloning ? 'Menduplikasi...' : 'Buat Salinan Ujian'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// KOMPONEN REKAP BERITA ACARA & ABSENSI UJIAN OTOMATIS (ADMIN & GURU)
// ============================================================================
function BeritaAcaraAttendancePanel({ exams, users, submissions, schedules = [], defaultProctorName = '', showToast }) {
  const [selectedExamId, setSelectedExamId] = useState(exams[0]?.id || '');
  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(false);

  const activeExam = exams.find((e) => e.id === selectedExamId);

  useEffect(() => {
    if (!selectedExamId && exams.length > 0) {
      setSelectedExamId(exams[0].id);
    }
  }, [exams, selectedExamId]);

 const fetchSessions = useCallback(async () => {
    if (!selectedExamId) return;
    setLoadingSessions(true);
    try {
      const { data, error } = await supabase
        .from('exam_sessions')
        .select('id, exam_id, student_id, student_name, class_name, answered_count, total_questions, remaining_seconds, extra_minutes, status, last_active, started_at')
        .eq('exam_id', selectedExamId);
      if (!error && data) {
        setSessions(data);
      }
    } catch (err) {
      console.error('Gagal mengambil sesi live:', err);
    } finally {
      setLoadingSessions(false);
    }
  }, [selectedExamId]);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  // Deteksi jadwal & pengawas otomatis dari exam_schedules jika ada
  const matchedScheduleSlot = (() => {
    for (const sched of schedules) {
      const found = (sched.slots || []).find((sl) => sl.exam_id === selectedExamId);
      if (found) {
        return { exam_date: sched.exam_date, ...found };
      }
    }
    return null;
  })();

  const [meta, setMeta] = useState({
    schoolName: 'MTs SUBANUL YAUM',
    examEvent: 'UJIAN BERBASIS KOMPUTER / SMARTPHONE',
    roomName: 'Ruang Ujian 01',
    examDate: new Date().toISOString().split('T')[0],
    startTime: '07:30',
    endTime: '09:00',
    proctorName: defaultProctorName || '',
    proctorNip: '',
    notes: 'Pelaksanaan ujian berjalan dengan tertib, aman, dan lancar.',
  });

  useEffect(() => {
    if (matchedScheduleSlot) {
      setMeta((prev) => ({
        ...prev,
        examDate: matchedScheduleSlot.exam_date || prev.examDate,
        startTime: matchedScheduleSlot.start_time || prev.startTime,
        endTime: matchedScheduleSlot.end_time || prev.endTime,
        proctorName: matchedScheduleSlot.proctor_name || prev.proctorName,
      }));
    } else if (defaultProctorName) {
      setMeta((prev) => ({
        ...prev,
        proctorName: prev.proctorName || defaultProctorName,
      }));
    }
  }, [selectedExamId, matchedScheduleSlot, defaultProctorName]);

  if (exams.length === 0) {
    return (
      <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 text-sm">
        Belum ada paket ujian yang tersedia untuk dibuatkan Berita Acara & Absensi.
      </div>
    );
  }

  const teacherObj = users.find((u) => u.id === activeExam?.teacher_id);
  const targetStudents = activeExam
    ? users
        .filter(
          (u) =>
            u.role === 'siswa' &&
            u.class_name?.toUpperCase() === activeExam.target_class?.toUpperCase()
        )
        .sort((a, b) => a.name.localeCompare(b.name))
    : [];

  const examSubmissions = submissions.filter((s) => s.exam_id === selectedExamId);

  // Bangun daftar kehadiran otomatis tiap siswa
  const attendanceRows = targetStudents.map((stu, idx) => {
    const sub = examSubmissions.find((s) => s.student_id === stu.id);
    const sess = sessions.find((s) => s.student_id === stu.id);

    let statusCode = 'ALPA'; // HADIR_SELESAI | HADIR_PROSES | DIHENTIKAN | ALPA
    let statusLabel = 'Tidak Hadir / Belum Login';
    let timeInfo = '-';
    let note = '-';

    if (sub && sub.status === 'terminated' && !sub.allow_retake) {
      statusCode = 'DIHENTIKAN';
      statusLabel = 'Hadir (Dihentikan Paksa)';
      timeInfo = sub.submitted_at
        ? new Date(sub.submitted_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
        : '-';
      note = `Pelanggaran ${sub.violations?.length || 3}x (${sub.termination_reason || 'Ketertiban'})`;
    } else if (sub && sub.status !== 'terminated') {
      statusCode = 'HADIR_SELESAI';
      statusLabel = 'Hadir (Selesai)';
      timeInfo = sub.submitted_at
        ? new Date(sub.submitted_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
        : '-';
      note =
        (sub.violations?.length || 0) > 0
          ? `Tercatat ${sub.violations.length}x peringatan`
          : 'Tertib / Normal';
    } else if (sess) {
      statusCode = 'HADIR_PROSES';
      statusLabel = 'Hadir (Sedang Mengerjakan)';
      timeInfo = sess.started_at
        ? new Date(sess.started_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
        : 'Aktif';
      note = `Terjawab ${sess.answered_count || 0}/${activeExam?.questions?.length || 0} soal`;
    }

    return {
      no: idx + 1,
      student: stu,
      statusCode,
      statusLabel,
      timeInfo,
      note,
      score: sub ? sub.total_score : '-',
    };
  });

  const totalRegistered = attendanceRows.length;
  const totalPresent = attendanceRows.filter((r) => r.statusCode !== 'ALPA').length;
  const totalAbsent = totalRegistered - totalPresent;
  const totalCompleted = attendanceRows.filter((r) => r.statusCode === 'HADIR_SELESAI').length;
  const totalTerminated = attendanceRows.filter((r) => r.statusCode === 'DIHENTIKAN').length;

  const handlePrintBeritaAcaraPDF = () => {
    if (!activeExam) return;
    const printWindow = window.open('', '_blank', 'width=950,height=780');
    if (!printWindow) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak Berita Acara.', 'error');
      return;
    }

    const dateObj = new Date(`${meta.examDate}T00:00:00`);
    const dayName = dateObj.toLocaleDateString('id-ID', { weekday: 'long' });
    const fullDateIndo = dateObj.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    const absentNames = attendanceRows
      .filter((r) => r.statusCode === 'ALPA')
      .map((r) => `${r.student.name} (${r.student.username})`)
      .join(', ');

    const rowsHtml = attendanceRows
      .map(
        (r) => `
        <tr>
          <td style="text-align:center;">${r.no}</td>
          <td style="text-align:center; font-family:monospace;">${r.student.username}</td>
          <td>${r.student.name}</td>
          <td style="text-align:center;">${r.student.class_name || '-'}</td>
          <td style="text-align:center; font-weight:bold; color:${
            r.statusCode === 'ALPA' ? '#b91c1c' : r.statusCode === 'DIHENTIKAN' ? '#c2410c' : '#15803d'
          };">${r.statusLabel}</td>
          <td style="text-align:center;">${r.timeInfo}</td>
          <td>${r.note}</td>
        </tr>
      `
      )
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Berita Acara & Absensi - ${activeExam.title}</title>
        <style>
          body { font-family: "Times New Roman", Times, serif; padding: 26px 32px; color: #0f172a; font-size: 13px; line-height: 1.5; }
          .kop { text-align: center; border-bottom: 3px double #0f172a; padding-bottom: 10px; margin-bottom: 16px; }
          .kop h1 { margin: 0; font-size: 17px; text-transform: uppercase; letter-spacing: 0.5px; }
          .kop h2 { margin: 3px 0 0 0; font-size: 15px; text-transform: uppercase; }
          .kop p { margin: 3px 0 0 0; font-size: 12px; }
          .section-title { font-weight: bold; text-transform: uppercase; font-size: 13.5px; margin: 14px 0 8px 0; text-decoration: underline; }
          .meta-table { width: 100%; border-collapse: collapse; margin: 10px 0 14px 0; }
          .meta-table td { padding: 3px 6px; vertical-align: top; }
          .summary-box { border: 1px solid #334155; padding: 10px 14px; margin: 12px 0; background: #f8fafc; }
          .summary-table { width: 100%; border-collapse: collapse; }
          .summary-table td { padding: 3px 6px; }
          .notes-box { border: 1px solid #334155; padding: 8px 12px; min-height: 44px; margin-top: 6px; }
          .ttd-grid { display: flex; justify-content: space-between; margin-top: 26px; page-break-inside: avoid; }
          .ttd-col { width: 45%; text-align: center; }
          .page-break { page-break-before: always; break-before: page; }
          .absen-table { width: 100%; border-collapse: collapse; font-family: Arial, Helvetica, sans-serif; font-size: 11px; margin-top: 10px; }
          .absen-table th, .absen-table td { border: 1px solid #334155; padding: 5px 7px; }
          .absen-table th { background: #f1f5f9; text-align: center; font-weight: bold; }
          @media print {
            @page { size: A4 portrait; margin: 14mm; }
            body { padding: 0; }
          }
        </style>
      </head>
      <body>
        <!-- HALAMAN 1: BERITA ACARA PELAKSANAAN UJIAN -->
        <div class="kop">
          <h1>${meta.schoolName}</h1>
          <h2>Berita Acara Pelaksanaan ${meta.examEvent}</h2>
          <p>Tahun Pelajaran 2026/2027</p>
        </div>

        <p style="text-align:justify;">
          Pada hari ini <strong>${dayName}</strong> tanggal <strong>${fullDateIndo}</strong>, telah diselenggarakan
          <strong>${meta.examEvent}</strong> mulai pukul <strong>${meta.startTime}</strong> sampai dengan pukul
          <strong>${meta.endTime} WIB</strong> dengan rincian pelaksanaan sebagai berikut:
        </p>

        <table class="meta-table">
          <tr><td style="width:190px;">1. Mata Pelajaran</td><td style="width:12px;">:</td><td><strong>${activeExam.subject}</strong></td></tr>
          <tr><td>2. Judul Paket Ujian</td><td>:</td><td>${activeExam.title} (Token: <strong>${activeExam.token}</strong>)</td></tr>
          <tr><td>3. Kelas / Rombel</td><td>:</td><td><strong>${activeExam.target_class}</strong></td></tr>
          <tr><td>4. Ruang Pelaksanaan</td><td>:</td><td>${meta.roomName}</td></tr>
          <tr><td>5. Guru Pengampu Mapel</td><td>:</td><td>${teacherObj?.name || '-'}</td></tr>
          <tr><td>6. Pengawas Ruang Ujian</td><td>:</td><td><strong>${meta.proctorName || '-'}</strong></td></tr>
        </table>

        <div class="summary-box">
          <strong>Rekapitulasi Kehadiran Peserta Ujian (Otomatis Sistem):</strong>
          <table class="summary-table">
            <tr><td style="width:240px;">a. Jumlah Peserta Terdaftar</td><td style="width:12px;">:</td><td><strong>${totalRegistered}</strong> Orang</td></tr>
            <tr><td>b. Jumlah Peserta Hadir</td><td>:</td><td><strong>${totalPresent}</strong> Orang (Selesai: ${totalCompleted}, Dihentikan Paksa: ${totalTerminated})</td></tr>
            <tr><td>c. Jumlah Peserta Tidak Hadir</td><td>:</td><td><strong>${totalAbsent}</strong> Orang</td></tr>
            <tr><td>d. Daftar Peserta Tidak Hadir</td><td>:</td><td>${absentNames || '<em>Nihil (Semua peserta hadir)</em>'}</td></tr>
          </table>
        </div>

        <div>
          <strong>Catatan / Kejadian Penting Selama Ujian Berlangsung:</strong>
          <div class="notes-box">${meta.notes || '-'}</div>
        </div>

        <p style="margin-top:14px;">
          Demikian Berita Acara ini dibuat dengan sesungguhnya untuk dapat dipergunakan sebagaimana mestinya.
        </p>

        <div class="ttd-grid">
          <div class="ttd-col">
            <p>Mengetahui,<br/>Guru Mata Pelajaran</p>
            <br/><br/><br/>
            <p><strong><u>${teacherObj?.name || '....................................'}</u></strong></p>
          </div>
          <div class="ttd-col">
            <p>Bandung, ${fullDateIndo}<br/>Pengawas Ruang Ujian</p>
            <br/><br/><br/>
            <p><strong><u>${meta.proctorName || '....................................'}</u></strong>${
              meta.proctorNip ? `<br/><span style="font-size:11px;">NIP/NUPTK. ${meta.proctorNip}</span>` : ''
            }</p>
          </div>
        </div>

        <!-- HALAMAN 2: LAMPIRAN DAFTAR HADIR / ABSENSI OTOMATIS -->
        <div class="page-break"></div>
        <div class="kop">
          <h1>${meta.schoolName}</h1>
          <h2>Daftar Hadir (Absensi) Peserta Ujian Online</h2>
          <p>Mapel: <strong>${activeExam.subject}</strong> • Kelas: <strong>${activeExam.target_class}</strong> • Tanggal: ${fullDateIndo}</p>
        </div>

        <table class="absen-table">
          <thead>
            <tr>
              <th style="width:32px;">No</th>
              <th style="width:95px;">NISN / User</th>
              <th>Nama Lengkap Peserta</th>
              <th style="width:65px;">Kelas</th>
              <th style="width:135px;">Status Kehadiran</th>
              <th style="width:65px;">Waktu</th>
              <th>Keterangan Sistem</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || '<tr><td colspan="7" style="text-align:center;">Tidak ada siswa terdaftar di kelas ini.</td></tr>'}
          </tbody>
        </table>

        <div class="ttd-grid">
          <div class="ttd-col">
            <p>Rekap Kehadiran:<br/>Hadir: <strong>${totalPresent}</strong> • Tidak Hadir: <strong>${totalAbsent}</strong></p>
          </div>
          <div class="ttd-col">
            <p>Pengawas Ruang Ujian,</p>
            <br/><br/><br/>
            <p><strong><u>${meta.proctorName || '....................................'}</u></strong></p>
          </div>
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 300);
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const handleExportAbsensiExcel = () => {
    if (!activeExam) return;
    const rows = attendanceRows.map((r) => ({
      No: r.no,
      NISN_Username: r.student.username,
      Nama_Siswa: r.student.name,
      Kelas: r.student.class_name || '-',
      Status_Kehadiran: r.statusLabel,
      Waktu_Tercatat: r.timeInfo,
      Nilai_Sementara_Akhir: r.score,
      Keterangan_Sistem: r.note,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Absensi_Ujian');
    XLSX.writeFile(wb, `BeritaAcara_Absensi_${activeExam.target_class}_${activeExam.subject.replace(/\s+/g, '_')}.xlsx`);
    showToast('File Excel Absensi Ujian berhasil diunduh!');
  };

  return (
    <div className="space-y-5">
      {/* Filter Ujian & Tombol Cetak */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-800 text-base">Rekap Berita Acara & Absensi Ujian Otomatis</h2>
              <p className="text-xs text-slate-500">
                Kehadiran siswa direkap otomatis dari log login/pengerjaan ujian dan siap dicetak ke PDF resmi.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm font-bold text-slate-700 bg-white max-w-xs sm:max-w-md"
            >
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  [{ex.target_class}] {ex.subject} — {ex.title}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={fetchSessions}
              className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700"
              title="Segarkan Data Kehadiran"
            >
              <RefreshCw className={`w-4 h-4 ${loadingSessions ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Kartu Ringkasan Kehadiran Otomatis */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-slate-100 border border-slate-200">
            <span className="text-[11px] font-bold text-slate-600 block">Total Terdaftar ({activeExam?.target_class})</span>
            <span className="text-xl font-extrabold text-slate-900">{totalRegistered} Siswa</span>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
            <span className="text-[11px] font-bold text-emerald-700 block">✅ Hadir Ujian</span>
            <span className="text-xl font-extrabold text-emerald-900">{totalPresent} Siswa</span>
          </div>
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
            <span className="text-[11px] font-bold text-rose-700 block">❌ Tidak Hadir / Alpa</span>
            <span className="text-xl font-extrabold text-rose-900">{totalAbsent} Siswa</span>
          </div>
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
            <span className="text-[11px] font-bold text-amber-700 block">⛔ Dihentikan Pelanggaran</span>
            <span className="text-xl font-extrabold text-amber-900">{totalTerminated} Siswa</span>
          </div>
        </div>

        {/* Form Keterangan Berita Acara */}
        <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
            Data Dokumen Berita Acara (Dapat Disesuaikan Sebelum Cetak)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nama Sekolah / Madrasah</label>
              <input
                type="text"
                value={meta.schoolName}
                onChange={(e) => setMeta({ ...meta, schoolName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nama Kegiatan Ujian</label>
              <input
                type="text"
                value={meta.examEvent}
                onChange={(e) => setMeta({ ...meta, examEvent: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Ruang Pelaksanaan</label>
              <input
                type="text"
                value={meta.roomName}
                onChange={(e) => setMeta({ ...meta, roomName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tanggal Ujian</label>
              <input
                type="date"
                value={meta.examDate}
                onChange={(e) => setMeta({ ...meta, examDate: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Jam Mulai - Selesai</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="time"
                  value={meta.startTime}
                  onChange={(e) => setMeta({ ...meta, startTime: e.target.value })}
                  className="w-full px-2 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                />
                <span className="text-xs font-bold">-</span>
                <input
                  type="time"
                  value={meta.endTime}
                  onChange={(e) => setMeta({ ...meta, endTime: e.target.value })}
                  className="w-full px-2 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nama Pengawas Ruang</label>
              <input
                type="text"
                value={meta.proctorName}
                onChange={(e) => setMeta({ ...meta, proctorName: e.target.value })}
                placeholder="Nama Pengawas"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">NIP / NUPTK Pengawas (Opsional)</label>
              <input
                type="text"
                value={meta.proctorNip}
                onChange={(e) => setMeta({ ...meta, proctorNip: e.target.value })}
                placeholder="Opsional"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Catatan Kejadian Ujian</label>
              <input
                type="text"
                value={meta.notes}
                onChange={(e) => setMeta({ ...meta, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              />
            </div>
          </div>

          <div className="pt-2 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={handleExportAbsensiExcel}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 transition"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Absensi Excel</span>
            </button>
            <button
              type="button"
              onClick={handlePrintBeritaAcaraPDF}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shadow-sm transition"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak PDF Berita Acara & Daftar Hadir</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tabel Absensi Otomatis */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-bold text-slate-800 text-sm">
            Daftar Hadir Peserta Otomatis — Kelas {activeExam?.target_class}
          </h3>
          <span className="text-xs text-slate-500">
            Hadir: <b className="text-emerald-700">{totalPresent}</b> / {totalRegistered} Siswa
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-12 text-center">No</th>
                <th className="px-4 py-3">NISN / Username</th>
                <th className="px-4 py-3">Nama Siswa</th>
                <th className="px-4 py-3">Status Kehadiran</th>
                <th className="px-4 py-3">Waktu Tercatat</th>
                <th className="px-4 py-3">Keterangan Sistem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {attendanceRows.map((row) => (
                <tr key={row.student.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-center font-bold text-slate-500">{row.no}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{row.student.username}</td>
                  <td className="px-4 py-3 font-bold text-slate-800">{row.student.name}</td>
                  <td className="px-4 py-3">
                    {row.statusCode === 'HADIR_SELESAI' && (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700">
                        ✅ {row.statusLabel}
                      </span>
                    )}
                    {row.statusCode === 'HADIR_PROSES' && (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-sky-100 text-sky-700">
                        🟢 {row.statusLabel}
                      </span>
                    )}
                    {row.statusCode === 'DIHENTIKAN' && (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                        ⛔ {row.statusLabel}
                      </span>
                    )}
                    {row.statusCode === 'ALPA' && (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700">
                        ❌ {row.statusLabel}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-700">{row.timeInfo}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{row.note}</td>
                </tr>
              ))}
              {attendanceRows.length === 0 && (
                <tr>
                  <td colSpan="6" className="text-center py-8 text-slate-400 text-sm">
                    Tidak ada data siswa pada kelas <b>{activeExam?.target_class}</b>.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// KOMPONEN LIVE MONITORING & TAMBAHAN WAKTU (FASE 1 - ADMIN & GURU)
// ============================================================================
function LiveMonitoringPanel({ exams, users, submissions, refreshData, showToast }) {
  const [selectedExamId, setSelectedExamId] = useState(exams[0]?.id || '');
  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [customMinutes, setCustomMinutes] = useState(10);
  const [updatingTimeId, setUpdatingTimeId] = useState(null);

  useEffect(() => {
    if (!selectedExamId && exams.length > 0) {
      setSelectedExamId(exams[0].id);
    }
  }, [exams, selectedExamId]);

  const activeExam = exams.find((e) => e.id === selectedExamId);

  const fetchSessions = useCallback(async () => {
    if (!selectedExamId) return;
    setLoadingSessions(true);
    try {
      const { data, error } = await supabase
        .from('exam_sessions')
        .select('id, exam_id, student_id, student_name, class_name, answered_count, total_questions, remaining_seconds, extra_minutes, status, last_active, started_at')
        .eq('exam_id', selectedExamId);
      if (!error && data) {
        setSessions(data);
      }
    } catch (err) {
      console.error('Gagal mengambil sesi live:', err);
    } finally {
      setLoadingSessions(false);
    }
  }, [selectedExamId]);

  useEffect(() => {
    fetchSessions();
    const interval = setInterval(() => {
      fetchSessions();
    }, 10000); // Auto-refresh setiap 10 detik
    return () => clearInterval(interval);
  }, [fetchSessions]);

  // Daftar siswa kelas target untuk ujian terpilih
  const targetStudents = activeExam
    ? users
        .filter(
          (u) =>
            u.role === 'siswa' &&
            u.class_name?.toUpperCase() === activeExam.target_class?.toUpperCase()
        )
        .sort((a, b) => a.name.localeCompare(b.name))
    : [];

  const examSubmissions = submissions.filter((s) => s.exam_id === selectedExamId);

  // Tambah waktu untuk 1 siswa tertentu
  const handleAddTimeStudent = async (stu, minutesToAdd) => {
    if (!activeExam || !minutesToAdd || Number(minutesToAdd) <= 0) return;
    const mins = Number(minutesToAdd);
    setUpdatingTimeId(stu.id);

    try {
      const existingSession = sessions.find((s) => s.student_id === stu.id);
      if (existingSession) {
        const nextExtra = (Number(existingSession.extra_minutes) || 0) + mins;
        const nextRemaining = (Number(existingSession.remaining_seconds) || 0) + mins * 60;
        const { error } = await supabase
          .from('exam_sessions')
          .update({
            extra_minutes: nextExtra,
            remaining_seconds: nextRemaining,
          })
          .eq('id', existingSession.id);

        if (error) {
          showToast(`Gagal menambah waktu: ${error.message}`, 'error');
        } else {
          showToast(`+${mins} menit berhasil ditambahkan untuk ${stu.name}!`);
          fetchSessions();
        }
      } else {
        // Jika siswa belum klik mulai, siapkan jatah extra_minutes di exam_sessions
        const baseSecs = (Number(activeExam.duration_minutes) || 60) * 60 + mins * 60;
        const { error } = await supabase.from('exam_sessions').upsert(
          [
            {
              exam_id: activeExam.id,
              student_id: stu.id,
              student_name: stu.name,
              class_name: stu.class_name,
              answers: {},
              answered_count: 0,
              total_questions: activeExam.questions?.length || 0,
              remaining_seconds: baseSecs,
              extra_minutes: mins,
              status: 'working',
              last_active: new Date().toISOString(),
            },
          ],
          { onConflict: 'exam_id,student_id' }
        );

        if (error) {
          showToast(`Gagal menyiapkan tambahan waktu: ${error.message}`, 'error');
        } else {
          showToast(`+${mins} menit disiapkan untuk ${stu.name}!`);
          fetchSessions();
        }
      }
    } finally {
      setUpdatingTimeId(null);
    }
  };

  // Tambah waktu massal untuk semua siswa yang sedang mengerjakan
  const handleAddTimeAllWorking = async (minutesToAdd) => {
    if (!activeExam || !minutesToAdd || Number(minutesToAdd) <= 0) return;
    const mins = Number(minutesToAdd);
    const workingSessions = sessions.filter((s) => s.status === 'working');
    if (workingSessions.length === 0) {
      showToast('Tidak ada siswa yang berstatus sedang mengerjakan saat ini.', 'error');
      return;
    }
    if (
      !window.confirm(
        `Tambahkan +${mins} menit untuk seluruh ${workingSessions.length} siswa yang sedang mengerjakan ujian ini?`
      )
    ) {
      return;
    }

    setUpdatingTimeId('ALL');
    try {
      await Promise.all(
        workingSessions.map((sess) =>
          supabase
            .from('exam_sessions')
            .update({
              extra_minutes: (Number(sess.extra_minutes) || 0) + mins,
              remaining_seconds: (Number(sess.remaining_seconds) || 0) + mins * 60,
            })
            .eq('id', sess.id)
        )
      );
      showToast(`+${mins} menit berhasil ditambahkan ke ${workingSessions.length} peserta aktif!`);
      fetchSessions();
    } catch (err) {
      showToast('Terjadi kesalahan saat menambah waktu massal.', 'error');
    } finally {
      setUpdatingTimeId(null);
    }
  };

  // Reset sesi auto-save siswa jika terjadi kasus khusus
  const handleResetStudentSession = async (stu) => {
    if (!activeExam) return;
    if (
      !window.confirm(
        `Reset data sesi live / auto-save milik "${stu.name}"?\nGunakan ini hanya jika siswa diminta mengulang dari awal.`
      )
    ) {
      return;
    }
    const { error } = await supabase
      .from('exam_sessions')
      .delete()
      .eq('exam_id', activeExam.id)
      .eq('student_id', stu.id);

    if (!error) {
      showToast(`Sesi auto-save ${stu.name} berhasil direset.`);
      fetchSessions();
    }
  };

  const formatSec = (sec) => {
    if (sec === null || sec === undefined) return '-';
    const safe = Math.max(0, Number(sec));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (exams.length === 0) {
    return (
      <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 text-sm">
        Belum ada paket ujian yang tersedia untuk dipantau.
      </div>
    );
  }

  // Hitung ringkasan status
  let workingCount = 0;
  let idleCount = 0;
  let submittedCount = 0;
  let notStartedCount = 0;

  targetStudents.forEach((stu) => {
    const sub = examSubmissions.find((s) => s.student_id === stu.id);
    const sess = sessions.find((s) => s.student_id === stu.id);

    if (sub && !(sub.status === 'terminated' && sub.allow_retake)) {
      submittedCount += 1;
    } else if (sess && sess.status === 'working') {
      const diffSec = (Date.now() - new Date(sess.last_active).getTime()) / 1000;
      if (diffSec <= 40) workingCount += 1;
      else idleCount += 1;
    } else {
      notStartedCount += 1;
    }
  });

  return (
    <div className="space-y-4">
      {/* Header Kontrol & Filter Paket Ujian */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-slate-800 text-base">Live Monitoring & Tambahan Waktu</h2>
                <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 text-[10px] font-extrabold rounded-full uppercase animate-pulse">
                  LIVE 10s
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Pantau progres jawaban auto-save siswa secara real-time & berikan tambahan waktu jika diperlukan.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm font-bold text-slate-700 bg-white max-w-xs sm:max-w-md"
            >
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  [{ex.target_class}] {ex.subject} — {ex.title} (Token: {ex.token})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                fetchSessions();
                if (refreshData) refreshData();
              }}
              className="px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <RefreshCw className={`w-4 h-4 ${loadingSessions ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>
          </div>
        </div>

        {/* Kartu Ringkasan Live */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
            <span className="text-[11px] font-bold text-emerald-700 block">🟢 Sedang Mengerjakan</span>
            <span className="text-xl font-extrabold text-emerald-900">{workingCount} Siswa</span>
          </div>
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
            <span className="text-[11px] font-bold text-amber-700 block">🟡 Sinyal Terputus / Diam</span>
            <span className="text-xl font-extrabold text-amber-900">{idleCount} Siswa</span>
          </div>
          <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200">
            <span className="text-[11px] font-bold text-indigo-700 block">✅ Sudah Selesai</span>
            <span className="text-xl font-extrabold text-indigo-900">{submittedCount} Siswa</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-100 border border-slate-200">
            <span className="text-[11px] font-bold text-slate-600 block">⚪ Belum Masuk</span>
            <span className="text-xl font-extrabold text-slate-800">{notStartedCount} Siswa</span>
          </div>
        </div>

        {/* Toolbar Tambahan Waktu Massal */}
        <div className="bg-indigo-50/70 border border-indigo-200 p-3.5 rounded-xl flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-indigo-950">
            <span className="font-bold block">⏱️ Tambahan Waktu Massal (Seluruh Peserta Aktif):</span>
            <span className="text-indigo-700">
              Menambah menit sekaligus untuk semua siswa yang sedang mengerjakan ujian ini.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {[5, 10, 15].map((m) => (
              <button
                key={m}
                type="button"
                disabled={updatingTimeId === 'ALL'}
                onClick={() => handleAddTimeAllWorking(m)}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1 transition"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>+{m} Menit Semua</span>
              </button>
            ))}
            <div className="flex items-center gap-1 bg-white border border-indigo-300 rounded-lg px-2 py-1">
              <input
                type="number"
                min="1"
                max="120"
                value={customMinutes}
                onChange={(e) => setCustomMinutes(e.target.value)}
                className="w-12 text-xs font-bold text-center outline-none"
              />
              <button
                type="button"
                disabled={updatingTimeId === 'ALL'}
                onClick={() => handleAddTimeAllWorking(customMinutes)}
                className="px-2 py-1 bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold rounded"
              >
                +Menit
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Tabel Monitoring Peserta */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-10 text-center">No</th>
                <th className="px-4 py-3">Peserta ({activeExam?.target_class})</th>
                <th className="px-4 py-3">Status Live</th>
                <th className="px-4 py-3">Progres Jawaban</th>
                <th className="px-4 py-3">Sisa Waktu</th>
                <th className="px-4 py-3 text-right">Tambah Waktu / Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {targetStudents.map((stu, idx) => {
                const sub = examSubmissions.find((s) => s.student_id === stu.id);
                const sess = sessions.find((s) => s.student_id === stu.id);
                const totalQ = activeExam?.questions?.length || 0;
                const answeredQ = sess?.answered_count || 0;
                const pct = totalQ > 0 ? Math.min(100, Math.round((answeredQ / totalQ) * 100)) : 0;

                const isFinished = sub && !(sub.status === 'terminated' && sub.allow_retake);
                let liveBadge = (
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600">
                    ⚪ Belum Masuk
                  </span>
                );

                if (isFinished) {
                  liveBadge =
                    sub.status === 'terminated' ? (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700">
                        ⛔ Dihentikan (Nilai: {sub.total_score})
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700">
                        ✅ Selesai (Nilai: {sub.total_score})
                      </span>
                    );
                } else if (sess && sess.status === 'working') {
                  const diffSec = Math.round((Date.now() - new Date(sess.last_active).getTime()) / 1000);
                  if (diffSec <= 40) {
                    liveBadge = (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                        Aktif ({diffSec}d lalu)
                      </span>
                    );
                  } else {
                    const minsAgo = Math.floor(diffSec / 60);
                    liveBadge = (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 inline-flex items-center gap-1">
                        <WifiOff className="w-3 h-3" />
                        Terputus ({minsAgo > 0 ? `${minsAgo}m` : `${diffSec}d`} lalu)
                      </span>
                    );
                  }
                }

                return (
                  <tr key={stu.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-center font-bold text-slate-500">{idx + 1}</td>
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-800">{stu.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono">@{stu.username}</p>
                    </td>
                    <td className="px-4 py-3">{liveBadge}</td>
                    <td className="px-4 py-3 min-w-[140px]">
                      {isFinished ? (
                        <span className="text-xs font-semibold text-slate-500">Terkumpul ke Server</span>
                      ) : sess ? (
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] font-bold text-slate-700">
                            <span>
                              {answeredQ} / {totalQ} Soal
                            </span>
                            <span>{pct}%</span>
                          </div>
                          <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-full transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {isFinished ? (
                        <span className="text-xs text-slate-400">Selesai</span>
                      ) : sess ? (
                        <div>
                          <span className="font-mono font-extrabold text-sm text-slate-800">
                            {formatSec(sess.remaining_seconds)}
                          </span>
                          {Number(sess.extra_minutes) > 0 && (
                            <span className="ml-1.5 px-1.5 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-extrabold rounded">
                              +{sess.extra_minutes}m
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">{activeExam?.duration_minutes}:00</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {!isFinished ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={updatingTimeId === stu.id}
                            onClick={() => handleAddTimeStudent(stu, 5)}
                            className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200 rounded-lg text-[11px] font-bold transition"
                            title="Tambah 5 Menit"
                          >
                            +5m
                          </button>
                          <button
                            type="button"
                            disabled={updatingTimeId === stu.id}
                            onClick={() => handleAddTimeStudent(stu, 10)}
                            className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200 rounded-lg text-[11px] font-bold transition"
                            title="Tambah 10 Menit"
                          >
                            +10m
                          </button>
                          {sess && (
                            <button
                              type="button"
                              onClick={() => handleResetStudentSession(stu)}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                              title="Reset Sesi Auto-Save Siswa"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 font-semibold">Terkunci</span>
                      )}
                    </td>
                  </tr>
                );
              })}

              {targetStudents.length === 0 && (
                <tr>
                  <td colSpan="6" className="text-center py-8 text-slate-400 text-sm">
                    Tidak ada siswa terdaftar di kelas <b>{activeExam?.target_class}</b>.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. DASHBOARD ADMIN (Kelola Akun, Kartu Peserta, Jadwal Ujian, Live, Token, Retake)
// ============================================================================
function AdminDashboard({ users, exams, submissions, schedules = [], refreshData, showToast }) {
  const [tab, setTab] = useState('users'); // users | cards | schedules | live | exams | berita_acara | retakes
  const [cloningExam, setCloningExam] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');

  const [newUser, setNewUser] = useState({
    name: '',
    username: '',
    password: '',
    role: 'siswa',
    class_name: '',
    photo_url: null,
  });
  const [submitting, setSubmitting] = useState(false);
  const [audioPlaysMap, setAudioPlaysMap] = useState({});

  const [cardConfig, setCardConfig] = useState({
    schoolName: 'MTs SUBANUL YAUM',
    examTitle: 'PENILAIAN AKHIR SEMESTER (PAS)',
    examDate: new Date().toLocaleDateString('id-ID', { dateStyle: 'long' }),
    principalName: '',
    principalNip: '',
    signatureImg: null,
    selectedClass: 'ALL',
  });

  const students = users.filter((u) => u.role === 'siswa');
  const teachers = users.filter((u) => u.role === 'guru');
  const terminatedSubs = submissions.filter((s) => s.status === 'terminated');
  const uniqueClasses = [...new Set(students.map((s) => s.class_name).filter(Boolean))].sort();

  const handleNewUserPhotoUpload = async (file) => {
    if (!file) return;
    try {
      const compressedPhoto = await compressQuestionImage(file, 240, 'image/jpeg');
      setNewUser((prev) => ({ ...prev, photo_url: compressedPhoto }));
      showToast('Foto profil siap disimpan.');
    } catch (err) {
      showToast('Gagal memproses gambar foto.', 'error');
    }
  };

  const handleQuickUserPhotoUpdate = async (userId, userName, file) => {
    if (!file) return;
    try {
      const compressedPhoto = await compressQuestionImage(file, 240, 'image/jpeg');
      const { error } = await supabase
        .from('users')
        .update({ photo_url: compressedPhoto })
        .eq('id', userId);

      if (error) {
        showToast(`Gagal memperbarui foto: ${error.message}`, 'error');
      } else {
        showToast(`Foto profil ${userName} berhasil diperbarui!`);
        refreshData();
      }
    } catch (err) {
      showToast('Gagal memproses gambar foto.', 'error');
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    const payload = {
      name: newUser.name.trim(),
      username: newUser.username.trim(),
      password: newUser.password.trim(),
      role: newUser.role,
      class_name: newUser.role === 'siswa' ? newUser.class_name.trim().toUpperCase() : null,
      photo_url: newUser.photo_url || null,
    };

    const { error } = await supabase.from('users').insert([payload]);
    setSubmitting(false);

    if (error) {
      showToast(`Gagal menambah akun: ${error.message}`, 'error');
    } else {
      showToast('Akun berhasil dibuat!');
      setNewUser({ name: '', username: '', password: '', role: 'siswa', class_name: '', photo_url: null });
      refreshData();
    }
  };

  const downloadStudentTemplate = () => {
    const templateData = [
      { username: '1001', password: 'password123', nama: 'Ahmad Fauzi', kelas: 'VII-A' },
      { username: '1002', password: 'password123', nama: 'Siti Aminah', kelas: 'VII-A' },
      { username: '1003', password: 'password123', nama: 'Budi Santoso', kelas: 'VIII-B' },
    ];
    const ws = XLSX.utils.json_to_sheet(templateData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template_Siswa');
    XLSX.writeFile(wb, 'Template_Import_Akun_Siswa.xlsx');
  };

  const handleExcelUserUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const data = XLSX.utils.sheet_to_json(wb.Sheets[wsname]);

        const formattedUsers = data
          .filter((row) => row.username && row.nama)
          .map((row) => ({
            username: String(row.username).trim(),
            password: String(row.password || '123456').trim(),
            name: String(row.nama).trim(),
            role: 'siswa',
            class_name: String(row.kelas || 'UMUM').trim().toUpperCase(),
          }));

        if (formattedUsers.length === 0) {
          showToast('File Excel kosong atau format kolom tidak sesuai template!', 'error');
          return;
        }

        const { error } = await supabase.from('users').upsert(formattedUsers, { onConflict: 'username' });

        if (error) {
          showToast(`Gagal import Excel: ${error.message}`, 'error');
        } else {
          showToast(`Berhasil mengimpor ${formattedUsers.length} akun siswa!`);
          refreshData();
        }
      } catch (err) {
        showToast('Format file Excel tidak valid.', 'error');
      }
      e.target.value = '';
    };
    reader.readAsBinaryString(file);
  };

  const handleDeleteUser = async (id, name) => {
    if (!window.confirm(`Hapus akun "${name}"?`)) return;
    const { error } = await supabase.from('users').delete().eq('id', id);
    if (!error) {
      showToast('Akun dihapus.');
      refreshData();
    }
  };

  const toggleRetakePermission = async (submission) => {
    const newStatus = !submission.allow_retake;
    const { error } = await supabase
      .from('submissions')
      .update({ allow_retake: newStatus })
      .eq('id', submission.id);

    if (!error) {
      showToast(
        newStatus
          ? 'Izin ujian ulang DIBERIKAN. Siswa dapat mengerjakan ulang sekarang.'
          : 'Izin ujian ulang DICABUT. Nilai dikunci permanen.'
      );
      refreshData();
    }
  };

  const filteredUsers = users.filter((u) => {
    let matchCategory = true;
    if (roleFilter === 'guru') matchCategory = u.role === 'guru';
    else if (roleFilter === 'admin') matchCategory = u.role === 'admin';
    else if (roleFilter === 'siswa') matchCategory = u.role === 'siswa';
    else if (roleFilter.startsWith('CLASS:')) {
      const targetCls = roleFilter.replace('CLASS:', '');
      matchCategory = u.role === 'siswa' && u.class_name === targetCls;
    }

    const matchSearch =
      u.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (u.class_name && u.class_name.toLowerCase().includes(searchTerm.toLowerCase()));
    return matchCategory && matchSearch;
  });

  const handleExportUsersExcel = () => {
    if (filteredUsers.length === 0) {
      showToast('Tidak ada data akun pada kategori yang dipilih untuk diunduh.', 'error');
      return;
    }

    const sortedData = [...filteredUsers].sort((a, b) => {
      const clsA = a.class_name || '';
      const clsB = b.class_name || '';
      if (clsA !== clsB) return clsA.localeCompare(clsB);
      return a.name.localeCompare(b.name);
    });

    const rows = sortedData.map((u, idx) => ({
      No: idx + 1,
      Nama_Lengkap: u.name,
      Peran: u.role.toUpperCase(),
      Kelas: u.class_name || '-',
      NISN_Username: u.username,
      Password_Aplikasi: u.password,
      Status_Foto: u.photo_url ? 'Sudah Ada' : 'Belum Ada',
    }));

    let categoryLabel = 'Semua_Akun';
    if (roleFilter === 'guru') categoryLabel = 'Akun_Guru';
    else if (roleFilter === 'admin') categoryLabel = 'Akun_Admin';
    else if (roleFilter === 'siswa') categoryLabel = 'Semua_Siswa';
    else if (roleFilter.startsWith('CLASS:')) {
      categoryLabel = `Siswa_Kelas_${roleFilter.replace('CLASS:', '').replace(/\s+/g, '_')}`;
    }

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Daftar_Akun');
    XLSX.writeFile(wb, `Data_${categoryLabel}.xlsx`);
    showToast(`Berhasil mengunduh ${rows.length} data akun (${categoryLabel.replace(/_/g, ' ')})!`);
  };

  const handleSignatureUpload = async (file) => {
    if (!file) return;
    try {
      const compressedSign = await compressQuestionImage(file, 400, 'image/png');
      setCardConfig({ ...cardConfig, signatureImg: compressedSign });
      showToast('Tanda tangan Kepala Sekolah berhasil diunggah.');
    } catch (err) {
      showToast('Gagal memproses gambar tanda tangan.', 'error');
    }
  };

  const cardTargetStudents = students
    .filter((s) => cardConfig.selectedClass === 'ALL' || s.class_name === cardConfig.selectedClass)
    .sort((a, b) => {
      const clsA = a.class_name || '';
      const clsB = b.class_name || '';
      if (clsA !== clsB) return clsA.localeCompare(clsB);
      return a.name.localeCompare(b.name);
    });

  const handlePrintParticipantCards = () => {
    if (cardTargetStudents.length === 0) {
      showToast('Tidak ada data siswa pada kelas yang dipilih.', 'error');
      return;
    }

    const printWindow = window.open('', '_blank', 'width=1000,height=750');
    if (!printWindow) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak kartu peserta.', 'error');
      return;
    }

    const logoFullUrl = `${window.location.origin}/logo.png`;

    const cardsHtml = cardTargetStudents
      .map((stu, idx) => {
        const regNumber = String(idx + 1).padStart(4, '0');
        const photoSection = stu.photo_url
          ? `<div class="photo-filled"><img src="${stu.photo_url}" alt="Foto ${stu.name}" /></div>`
          : `<div class="photo-box"><span>FOTO</span><span>3 x 4</span></div>`;

        return `
          <div class="card">
            <div class="card-header">
              <img src="${logoFullUrl}" alt="Logo" class="logo" onerror="this.style.display='none'" />
              <div class="header-text">
                <div class="school-name">${cardConfig.schoolName || 'MTs SUBANUL YAUM'}</div>
                <div class="exam-name">${cardConfig.examTitle || 'KARTU PESERTA UJIAN'}</div>
                <div class="card-badge">KARTU PESERTA UJIAN ONLINE • NO. ${regNumber}</div>
              </div>
            </div>

            <div class="card-body">
              <table class="info-table">
                <tr>
                  <td class="lbl">Nama Peserta</td>
                  <td class="sep">:</td>
                  <td class="val"><strong>${stu.name}</strong></td>
                </tr>
                <tr>
                  <td class="lbl">Kelas</td>
                  <td class="sep">:</td>
                  <td class="val">${stu.class_name || '-'}</td>
                </tr>
                <tr>
                  <td class="lbl">Tanggal Ujian</td>
                  <td class="sep">:</td>
                  <td class="val">${cardConfig.examDate || '-'}</td>
                </tr>
                <tr>
                  <td class="lbl">NISN / Username</td>
                  <td class="sep">:</td>
                  <td class="val"><span class="cred">${stu.username}</span></td>
                </tr>
                <tr>
                  <td class="lbl">Password Ujian</td>
                  <td class="sep">:</td>
                  <td class="val"><span class="cred">${stu.password}</span></td>
                </tr>
              </table>

              ${photoSection}
            </div>

            <div class="card-footer">
              <div class="note">
                <strong>Catatan:</strong><br/>
                • Kartu wajib dibawa saat ujian.<br/>
                • Jaga kerahasiaan password Anda.
              </div>
              <div class="sign-box">
                <div>Kepala Sekolah,</div>
                <div class="sign-area">
                  ${
                    cardConfig.signatureImg
                      ? `<img src="${cardConfig.signatureImg}" alt="TTD" class="sign-img" />`
                      : '<div style="height:36px;"></div>'
                  }
                </div>
                <div class="principal-name"><u>${cardConfig.principalName || '....................................'}</u></div>
                ${cardConfig.principalNip ? `<div class="principal-nip">NIP/NUPTK. ${cardConfig.principalNip}</div>` : ''}
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Kartu Peserta Ujian - ${cardConfig.selectedClass === 'ALL' ? 'Semua Kelas' : cardConfig.selectedClass}</title>
        <style>
          * { box-sizing: border-box; }
          body {
            font-family: Arial, Helvetica, sans-serif;
            margin: 0;
            padding: 12mm;
            background: #fff;
            color: #0f172a;
          }
          .grid {
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 10mm 8mm;
          }
          .card {
            border: 1.5px solid #1e293b;
            border-radius: 8px;
            padding: 10px 12px;
            page-break-inside: avoid;
            break-inside: avoid;
            background: #ffffff;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
          }
          .card-header {
            display: flex;
            align-items: center;
            gap: 10px;
            border-bottom: 2px solid #1e293b;
            padding-bottom: 7px;
            margin-bottom: 8px;
          }
          .logo {
            width: 42px;
            height: 42px;
            object-fit: contain;
            flex-shrink: 0;
          }
          .header-text {
            flex: 1;
            text-align: center;
          }
          .school-name {
            font-size: 12px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.4px;
            color: #0f172a;
          }
          .exam-name {
            font-size: 10px;
            font-weight: 700;
            color: #334155;
            margin-top: 1px;
            text-transform: uppercase;
          }
          .card-badge {
            display: inline-block;
            margin-top: 3px;
            padding: 2px 8px;
            background: #e0e7ff;
            color: #1e1b4b;
            font-size: 9px;
            font-weight: 800;
            border-radius: 4px;
            letter-spacing: 0.3px;
          }
          .card-body {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
          }
          .photo-box {
            width: 21mm;
            height: 28mm;
            border: 1.5px dashed #475569;
            border-radius: 4px;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            text-align: center;
            font-size: 8px;
            font-weight: 700;
            color: #475569;
            background: #f8fafc;
            flex-shrink: 0;
          }
          .photo-filled {
            width: 21mm;
            height: 28mm;
            border: 1px solid #334155;
            border-radius: 4px;
            overflow: hidden;
            flex-shrink: 0;
            background: #f1f5f9;
          }
          .photo-filled img {
            width: 100%;
            height: 100%;
            object-fit: cover;
          }
          .info-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 10.5px;
          }
          .info-table td {
            padding: 2px 2px;
            vertical-align: top;
          }
          .lbl { width: 88px; color: #334155; }
          .sep { width: 8px; text-align: center; }
          .val { color: #0f172a; }
          .cred {
            font-family: 'Courier New', Courier, monospace;
            font-weight: 800;
            font-size: 11px;
            background: #f1f5f9;
            padding: 1px 5px;
            border: 1px solid #cbd5e1;
            border-radius: 3px;
          }
          .card-footer {
            margin-top: 8px;
            padding-top: 6px;
            border-top: 1px dashed #94a3b8;
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            font-size: 9.5px;
          }
          .note {
            color: #475569;
            line-height: 1.35;
            max-width: 52%;
          }
          .sign-box {
            text-align: center;
            min-width: 135px;
            line-height: 1.25;
          }
          .sign-area {
            height: 36px;
            display: flex;
            align-items: center;
            justify-content: center;
            margin: 2px 0;
          }
          .sign-img {
            max-height: 36px;
            max-width: 110px;
            object-fit: contain;
          }
          .principal-name {
            font-weight: 700;
            font-size: 10px;
          }
          .principal-nip {
            font-size: 8.5px;
            color: #475569;
          }
          @media print {
            @page { size: A4 portrait; margin: 10mm; }
            body { padding: 0; }
          }
        </style>
      </head>
      <body>
        <div class="grid">
          ${cardsHtml}
        </div>
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard icon={<Users className="w-5 h-5 text-indigo-600" />} label="Total Siswa" value={students.length} bg="bg-indigo-50" />
        <StatCard icon={<BookOpen className="w-5 h-5 text-emerald-600" />} label="Total Guru" value={teachers.length} bg="bg-emerald-50" />
        <StatCard icon={<Key className="w-5 h-5 text-amber-600" />} label="Paket Ujian" value={exams.length} bg="bg-amber-50" />
        <StatCard
          icon={<ShieldAlert className="w-5 h-5 text-rose-600" />}
          label="Ujian Dihentikan"
          value={terminatedSubs.length}
          bg="bg-rose-50"
        />
      </div>

      <div className="flex overflow-x-auto gap-2 pb-1">
        <TabButton active={tab === 'users'} onClick={() => setTab('users')} icon={<Users className="w-4 h-4" />} label="Kelola Akun" />
        <TabButton active={tab === 'cards'} onClick={() => setTab('cards')} icon={<CreditCard className="w-4 h-4" />} label="Cetak Kartu Peserta" />
        <TabButton active={tab === 'schedules'} onClick={() => setTab('schedules')} icon={<Calendar className="w-4 h-4" />} label="Jadwal Ujian" />
        <TabButton active={tab === 'live'} onClick={() => setTab('live')} icon={<Activity className="w-4 h-4" />} label="Live Monitoring" />
        <TabButton active={tab === 'exams'} onClick={() => setTab('exams')} icon={<Key className="w-4 h-4" />} label="Token & Paket Soal" />
        <TabButton active={tab === 'berita_acara'} onClick={() => setTab('berita_acara')} icon={<FileText className="w-4 h-4" />} label="Berita Acara & Absensi" />
        <TabButton
          active={tab === 'retakes'}
          onClick={() => setTab('retakes')}
          icon={<ShieldAlert className="w-4 h-4" />}
          label={`Izin Ujian Ulang (${terminatedSubs.length})`}
        />
      </div>

      {/* TAB 1: KELOLA AKUN & IMPORT/EXPORT EXCEL */}
      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-6">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center gap-2 text-emerald-700 font-bold">
                <FileSpreadsheet className="w-5 h-5" />
                <h2>Import Massal Siswa (Excel)</h2>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Unggah data hingga 500+ siswa sekaligus menggunakan file Excel (<code>.xlsx</code>). Kolom wajib:{' '}
                <b>username, password, nama, kelas</b>.
              </p>
              <div className="flex flex-col gap-2.5">
                <button
                  onClick={downloadStudentTemplate}
                  className="w-full py-2.5 px-4 rounded-xl border border-emerald-600 text-emerald-700 hover:bg-emerald-50 text-xs font-bold flex items-center justify-center gap-2 transition"
                >
                  <Download className="w-4 h-4" />
                  <span>1. Unduh Template Excel Siswa</span>
                </button>
                <label className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition">
                  <Upload className="w-4 h-4" />
                  <span>2. Upload File Excel (.xlsx)</span>
                  <input type="file" accept=".xlsx, .xls" onChange={handleExcelUserUpload} className="hidden" />
                </label>
              </div>
            </div>

            <form onSubmit={handleCreateUser} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center gap-2 text-indigo-700 font-bold">
                <UserPlus className="w-5 h-5" />
                <h2>Tambah Akun Satuan</h2>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Peran (Role)</label>
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                >
                  <option value="siswa">Siswa</option>
                  <option value="guru">Guru</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={newUser.name}
                  onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                  placeholder="Contoh: Ahmad Fauzi"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Username / NISN</label>
                  <input
                    type="text"
                    required
                    value={newUser.username}
                    onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                    placeholder="1001"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Password</label>
                  <input
                    type="text"
                    required
                    value={newUser.password}
                    onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                    placeholder="123456"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              {newUser.role === 'siswa' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Kelas (Harus sama dengan target ujian)</label>
                  <input
                    type="text"
                    required
                    value={newUser.class_name}
                    onChange={(e) => setNewUser({ ...newUser, class_name: e.target.value })}
                    placeholder="Contoh: VII-A"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm uppercase"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-600">
                  {newUser.role === 'siswa'
                    ? 'Pas Foto Siswa 3×4 (Opsional — Tampil di Kartu & Top Bar)'
                    : 'Foto Profil Akun (Opsional — Tampil di Top Bar)'}
                </label>
                <div className="flex items-center gap-3">
                  <label className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer inline-flex items-center gap-1.5 transition">
                    <Camera className="w-4 h-4 text-indigo-600" />
                    <span>{newUser.photo_url ? 'Ganti Foto' : 'Pilih Foto'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleNewUserPhotoUpload(e.target.files[0])}
                      className="hidden"
                    />
                  </label>
                  {newUser.photo_url && (
                    <div className="flex items-center gap-2">
                      <img
                        src={newUser.photo_url}
                        alt="Preview Foto"
                        className={`w-10 h-10 object-cover border border-slate-300 ${
                          newUser.role === 'siswa' ? 'rounded' : 'rounded-full'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setNewUser({ ...newUser, photo_url: null })}
                        className="text-xs font-bold text-rose-600 hover:underline"
                      >
                        Hapus
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-xl transition"
              >
                {submitting ? 'Menyimpan...' : 'Simpan Akun'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5 justify-between">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Cari nama, username, atau kelas..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 bg-white"
                >
                  <option value="all">Semua Data ({users.length})</option>
                  <option value="guru">Khusus Guru ({teachers.length})</option>
                  <option value="siswa">Semua Siswa ({students.length})</option>
                  <option value="admin">Khusus Admin ({users.filter((u) => u.role === 'admin').length})</option>
                  {uniqueClasses.length > 0 && (
                    <optgroup label="Siswa Per Kelas">
                      {uniqueClasses.map((cls) => (
                        <option key={cls} value={`CLASS:${cls}`}>
                          Kelas {cls} ({students.filter((s) => s.class_name === cls).length} Siswa)
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-200">
                <span className="text-xs text-slate-600">
                  Menampilkan <b className="text-slate-900">{filteredUsers.length}</b> akun sesuai kategori terpilih
                </span>
                <button
                  onClick={handleExportUsersExcel}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 shadow-sm transition"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Download Excel Kategori Ini</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto max-h-[540px]">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase sticky top-0 z-10">
                  <tr>
                    <th className="px-4 py-3">Nama & Foto</th>
                    <th className="px-4 py-3">Username / Pass</th>
                    <th className="px-4 py-3">Role / Kelas</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          {u.photo_url ? (
                            <img
                              src={u.photo_url}
                              alt={u.name}
                              className={`object-cover border border-slate-300 shrink-0 ${
                                u.role === 'siswa' ? 'w-7 h-9 rounded' : 'w-8 h-8 rounded-full'
                              }`}
                            />
                          ) : (
                            <div
                              className={`border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-[9px] font-bold text-slate-400 shrink-0 uppercase ${
                                u.role === 'siswa' ? 'w-7 h-9 rounded' : 'w-8 h-8 rounded-full'
                              }`}
                            >
                              {u.role === 'siswa' ? '3×4' : u.name?.charAt(0)}
                            </div>
                          )}
                          <span className="font-medium text-slate-800">{u.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs font-mono">
                        <span className="font-bold text-indigo-700">{u.username}</span> /{' '}
                        <span className="text-slate-500">{u.password}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                            u.role === 'admin'
                              ? 'bg-purple-100 text-purple-700'
                              : u.role === 'guru'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-blue-100 text-blue-700'
                          }`}
                        >
                          {u.role}
                        </span>
                        {u.class_name && <span className="ml-1.5 text-xs font-semibold text-slate-600">{u.class_name}</span>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <label
                            title={u.photo_url ? 'Ganti Foto Profil' : 'Upload Foto Profil'}
                            className="px-2 py-1 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg cursor-pointer inline-flex items-center gap-1 transition"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            <span>{u.photo_url ? 'Ganti' : '+ Foto'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleQuickUserPhotoUpdate(u.id, u.name, e.target.files[0])}
                              className="hidden"
                            />
                          </label>
                          {u.username !== 'admin' && (
                            <button
                              onClick={() => handleDeleteUser(u.id, u.name)}
                              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition"
                              title="Hapus Akun"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan="4" className="text-center py-8 text-slate-400 text-sm">
                        Tidak ada data pengguna ditemukan.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CETAK KARTU PESERTA UJIAN */}
      {tab === 'cards' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center gap-2 text-indigo-700 font-bold border-b border-slate-100 pb-3">
              <CreditCard className="w-5 h-5" />
              <h2>Pengaturan Kartu Peserta Ujian</h2>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Pilih Target Peserta</label>
              <select
                value={cardConfig.selectedClass}
                onChange={(e) => setCardConfig({ ...cardConfig, selectedClass: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-bold text-slate-700"
              >
                <option value="ALL">Semua Siswa ({students.length} Peserta)</option>
                {uniqueClasses.map((cls) => (
                  <option key={cls} value={cls}>
                    Kelas {cls} ({students.filter((s) => s.class_name === cls).length} Peserta)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Nama Sekolah / Madrasah</label>
              <input
                type="text"
                value={cardConfig.schoolName}
                onChange={(e) => setCardConfig({ ...cardConfig, schoolName: e.target.value })}
                placeholder="MTs SUBANUL YAUM"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nama Ujian</label>
                <input
                  type="text"
                  value={cardConfig.examTitle}
                  onChange={(e) => setCardConfig({ ...cardConfig, examTitle: e.target.value })}
                  placeholder="PAS Ganjil 2026"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Tanggal Ujian</label>
                <input
                  type="text"
                  value={cardConfig.examDate}
                  onChange={(e) => setCardConfig({ ...cardConfig, examDate: e.target.value })}
                  placeholder="16 - 21 November 2026"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nama Kepala Sekolah</label>
                <input
                  type="text"
                  value={cardConfig.principalName}
                  onChange={(e) => setCardConfig({ ...cardConfig, principalName: e.target.value })}
                  placeholder="H. Ahmad Fauzi, S.Pd.I"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">NIP / NUPTK (Opsional)</label>
                <input
                  type="text"
                  value={cardConfig.principalNip}
                  onChange={(e) => setCardConfig({ ...cardConfig, principalNip: e.target.value })}
                  placeholder="197801012005011002"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-600">
                Upload Tanda Tangan Kepala Sekolah (Disarankan PNG transparan / latar putih)
              </label>
              <div className="flex items-center gap-3">
                <label className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer inline-flex items-center gap-1.5 transition">
                  <ImageIcon className="w-4 h-4 text-indigo-600" />
                  <span>{cardConfig.signatureImg ? 'Ganti Gambar TTD' : 'Pilih Gambar TTD'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleSignatureUpload(e.target.files[0])}
                    className="hidden"
                  />
                </label>
                {cardConfig.signatureImg && (
                  <button
                    type="button"
                    onClick={() => setCardConfig({ ...cardConfig, signatureImg: null })}
                    className="text-xs font-bold text-rose-600 hover:underline"
                  >
                    Hapus TTD
                  </button>
                )}
              </div>
              {cardConfig.signatureImg && (
                <div className="p-2 bg-slate-50 border border-slate-200 rounded-xl inline-block">
                  <img src={cardConfig.signatureImg} alt="Preview TTD" className="h-12 object-contain" />
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handlePrintParticipantCards}
              className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-xl shadow-lg shadow-indigo-200 flex items-center justify-center gap-2 transition"
            >
              <Printer className="w-4 h-4" />
              <span>Print / Simpan PDF ({cardTargetStudents.length} Kartu)</span>
            </button>
          </div>

          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-sm">
                Pratinjau Desain Kartu Peserta ({cardTargetStudents.length} Siswa Siap Cetak)
              </h3>
              <span className="text-xs text-slate-500">Format Cetak: A4 (2 Kartu / Baris)</span>
            </div>

            {cardTargetStudents.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[600px] overflow-y-auto p-1">
                {cardTargetStudents.slice(0, 6).map((stu, idx) => (
                  <div
                    key={stu.id}
                    className="bg-white border-2 border-slate-800 rounded-xl p-3.5 shadow-sm flex flex-col justify-between text-xs"
                  >
                    <div className="flex items-center gap-2.5 border-b-2 border-slate-800 pb-2 mb-2.5">
                      <img src="/logo.png" alt="Logo" className="w-10 h-10 object-contain shrink-0" />
                      <div className="flex-1 text-center">
                        <p className="font-extrabold text-xs uppercase text-slate-900 leading-tight">
                          {cardConfig.schoolName || 'MTs SUBANUL YAUM'}
                        </p>
                        <p className="font-bold text-[10px] uppercase text-slate-600 mt-0.5">
                          {cardConfig.examTitle || 'KARTU PESERTA UJIAN'}
                        </p>
                        <span className="inline-block mt-1 px-2 py-0.5 bg-indigo-100 text-indigo-950 font-extrabold text-[9px] rounded">
                          KARTU PESERTA • NO. {String(idx + 1).padStart(4, '0')}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <table className="w-full text-[11px]">
                        <tbody>
                          <tr>
                            <td className="py-0.5 text-slate-500 w-24">Nama Peserta</td>
                            <td className="py-0.5 w-3 text-center">:</td>
                            <td className="py-0.5 font-bold text-slate-900">{stu.name}</td>
                          </tr>
                          <tr>
                            <td className="py-0.5 text-slate-500">Kelas</td>
                            <td className="py-0.5 text-center">:</td>
                            <td className="py-0.5 font-semibold text-slate-800">{stu.class_name || '-'}</td>
                          </tr>
                          <tr>
                            <td className="py-0.5 text-slate-500">Tanggal Ujian</td>
                            <td className="py-0.5 text-center">:</td>
                            <td className="py-0.5 text-slate-800">{cardConfig.examDate || '-'}</td>
                          </tr>
                          <tr>
                            <td className="py-0.5 text-slate-500">NISN / User</td>
                            <td className="py-0.5 text-center">:</td>
                            <td className="py-0.5">
                              <span className="font-mono font-bold bg-slate-100 border border-slate-300 px-1.5 py-0.5 rounded text-slate-900">
                                {stu.username}
                              </span>
                            </td>
                          </tr>
                          <tr>
                            <td className="py-0.5 text-slate-500">Password</td>
                            <td className="py-0.5 text-center">:</td>
                            <td className="py-0.5">
                              <span className="font-mono font-bold bg-slate-100 border border-slate-300 px-1.5 py-0.5 rounded text-slate-900">
                                {stu.password}
                              </span>
                            </td>
                          </tr>
                        </tbody>
                      </table>

                      {stu.photo_url ? (
                        <div className="w-16 h-20 border border-slate-400 rounded-md overflow-hidden bg-slate-100 shrink-0">
                          <img src={stu.photo_url} alt={stu.name} className="w-full h-full object-cover" />
                        </div>
                      ) : (
                        <div className="w-16 h-20 border-2 border-dashed border-slate-400 rounded-md bg-slate-50 flex flex-col items-center justify-center text-center text-[9px] font-bold text-slate-500 shrink-0">
                          <span>FOTO</span>
                          <span>3 × 4</span>
                        </div>
                      )}
                    </div>

                    <div className="mt-2.5 pt-2 border-t border-dashed border-slate-400 flex items-end justify-between text-[9.5px]">
                      <div className="text-slate-500 leading-snug max-w-[50%]">
                        <b className="text-slate-700">Catatan:</b>
                        <br />• Wajib dibawa saat ujian.
                        <br />• Jaga kerahasiaan akun.
                      </div>
                      <div className="text-center min-w-[120px]">
                        <p className="text-slate-700">Kepala Sekolah,</p>
                        <div className="h-9 flex items-center justify-center my-0.5">
                          {cardConfig.signatureImg && (
                            <img src={cardConfig.signatureImg} alt="TTD" className="max-h-9 object-contain" />
                          )}
                        </div>
                        <p className="font-bold underline text-slate-900">
                          {cardConfig.principalName || '................................'}
                        </p>
                        {cardConfig.principalNip && (
                          <p className="text-[8.5px] text-slate-500">NIP. {cardConfig.principalNip}</p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 text-sm">
                Belum ada data siswa untuk dicetak kartunya. Silakan upload atau tambahkan akun siswa di tab Kelola Akun.
              </div>
            )}
            {cardTargetStudents.length > 6 && (
              <p className="text-xs text-slate-500 text-center">
                Menampilkan 6 contoh pratinjau pertama. Klik tombol <b>Print / Simpan PDF</b> untuk mencetak seluruh{' '}
                <b>{cardTargetStudents.length} kartu peserta</b>.
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PENJADWALAN UJIAN & CETAK PDF JADWAL + TOKEN */}
      {tab === 'schedules' && (
        <AdminScheduleManager
          exams={exams}
          users={users}
          schedules={schedules}
          refreshData={refreshData}
          showToast={showToast}
        />
      )}

      {/* TAB 4: LIVE MONITORING & TAMBAHAN WAKTU */}
      {tab === 'live' && (
        <LiveMonitoringPanel
          exams={exams}
          users={users}
          submissions={submissions}
          refreshData={refreshData}
          showToast={showToast}
        />
      )}

      {/* TAB 5: PANTAU GURU & TOKEN UJIAN */}
      {tab === 'exams' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <h2 className="font-bold text-slate-800">Daftar Paket Soal & Token Ujian Aktif</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pantau guru yang telah mengumpulkan soal dan bagikan Token 6 digit kepada pengawas ruang.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Judul Ujian & Mapel</th>
                  <th className="px-4 py-3">Guru Pembuat</th>
                  <th className="px-4 py-3">Target Kelas</th>
                  <th className="px-4 py-3">Jumlah Soal</th>
                  <th className="px-4 py-3">Token Ujian</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {exams.map((ex) => {
                  const teacher = users.find((u) => u.id === ex.teacher_id);
                  return (
                    <tr key={ex.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3.5">
                        <p className="font-bold text-slate-800">{ex.title}</p>
                        <p className="text-xs text-slate-500">
                          {ex.subject} • {ex.duration_minutes} Menit
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700 font-medium">{teacher?.name || 'Guru'}</td>
                      <td className="px-4 py-3.5">
                        <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 font-bold rounded-lg text-xs">
                          {ex.target_class}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">{ex.questions?.length || 0} Butir</td>
                      <td className="px-4 py-3.5">
                        <span className="px-3 py-1.5 bg-amber-100 border border-amber-300 text-amber-900 font-mono font-extrabold tracking-widest rounded-xl text-sm">
                          {ex.token}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => setCloningExam(ex)}
                          className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white rounded-xl text-xs font-bold inline-flex items-center gap-1 transition"
                          title="Duplikat Paket Ujian ke Kelas Lain / Susulan"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Duplikat</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {exams.length === 0 && (
                  <tr>
                    <td colSpan="6" className="text-center py-8 text-slate-400">
                      Belum ada guru yang mengunggah paket soal.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB BERITA ACARA & ABSENSI OTOMATIS */}
      {tab === 'berita_acara' && (
        <BeritaAcaraAttendancePanel
          exams={exams}
          users={users}
          submissions={submissions}
          schedules={schedules}
          showToast={showToast}
        />
      )}

      {/* TAB 6: IZIN UJIAN ULANG BAGI PELANGGAR (AUTO-TERMINATED) */}
      {tab === 'retakes' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <h2 className="font-bold text-slate-800">Kontrol Ujian Dihentikan Paksa (Pelanggaran 3x)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Siswa di bawah ini ujiannya dihentikan otomatis oleh sistem. Jika tidak diberi izin, nilai mereka bersifat permanen.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Siswa & Kelas</th>
                  <th className="px-4 py-3">Ujian</th>
                  <th className="px-4 py-3">Alasan Penghentian</th>
                  <th className="px-4 py-3">Nilai Saat Ini</th>
                  <th className="px-4 py-3 text-right">Kewenangan Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {terminatedSubs.map((sub) => {
                  const student = users.find((u) => u.id === sub.student_id);
                  const exam = exams.find((e) => e.id === sub.exam_id);
                  return (
                    <tr key={sub.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3.5">
                        <p className="font-bold text-slate-800">{student?.name || 'Siswa'}</p>
                        <p className="text-xs text-slate-500">{student?.class_name}</p>
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-700">{exam?.title || '-'}</td>
                      <td className="px-4 py-3.5">
                        <span className="text-xs text-rose-700 bg-rose-50 px-2.5 py-1 rounded-lg font-medium block max-w-xs">
                          {sub.termination_reason}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-bold text-slate-800">{sub.total_score}</td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          onClick={() => toggleRetakePermission(sub)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                            sub.allow_retake
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'bg-slate-200 hover:bg-indigo-600 hover:text-white text-slate-700'
                          }`}
                        >
                          {sub.allow_retake ? '✓ Diizinkan Ujian Ulang' : 'Beri Izin Ujian Ulang'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {terminatedSubs.length === 0 && (
                  <tr>
                    <td colSpan="5" className="text-center py-8 text-slate-400">
                      Belum ada siswa yang dihentikan paksa ujiannya.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {cloningExam && (
        <CloneExamModal
          sourceExam={cloningExam}
          onClose={() => setCloningExam(null)}
          refreshData={refreshData}
          showToast={showToast}
        />
      )}
    </div>
  );
}

// ============================================================================
// 3. DASHBOARD GURU (Paket Soal, Live Monitoring, Nilai, Log Pelanggaran, Jadwal)
// ============================================================================
function TeacherDashboard({ currentUser, users, exams, submissions, schedules = [], refreshData, showToast }) {
  const [tab, setTab] = useState('exams'); // exams | create | live | results | berita_acara | violations | proctor
  const [cloningExam, setCloningExam] = useState(null);
  const [selectedExamId, setSelectedExamId] = useState('');
  const [gradingSub, setGradingSub] = useState(null);
  const [reportSub, setReportSub] = useState(null);
  const [editingExam, setEditingExam] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [essayScoresInput, setEssayScoresInput] = useState({});

  const [examForm, setExamForm] = useState({
    title: '',
    subject: '',
    target_class: '',
    duration_minutes: 60,
    token: generateToken(),
  });
  const [questions, setQuestions] = useState([]);

  const myExams = exams.filter((e) => e.teacher_id === currentUser.id);
  const activeFilterExamId = selectedExamId || myExams[0]?.id || '';
  const activeExamObj = myExams.find((e) => e.id === activeFilterExamId);
  const examSubmissions = submissions.filter((s) => s.exam_id === activeFilterExamId);

  // Filter jadwal mengawas khusus guru yang sedang login
  const myProctorDays = (schedules || [])
    .map((sched) => {
      const matchedSlots = (sched.slots || []).filter(
        (sl) =>
          sl.proctor_id === currentUser.id ||
          sl.proctor_name?.trim().toLowerCase() === currentUser.name?.trim().toLowerCase()
      );
      return { ...sched, mySlots: matchedSlots };
    })
    .filter((sched) => sched.mySlots.length > 0);

  const totalMyProctorSessions = myProctorDays.reduce((acc, d) => acc + d.mySlots.length, 0);

  // Gabungan ujian milik guru + ujian yang diawasi guru agar bisa dipantau saat mengawas
  const proctoredExamIds = new Set(
    myProctorDays.flatMap((d) => d.mySlots.map((sl) => sl.exam_id)).filter(Boolean)
  );
  const monitorableExams = exams.filter(
    (ex) => ex.teacher_id === currentUser.id || proctoredExamIds.has(ex.id)
  );

  const printMyProctorSchedulePDF = (targetDays, titleSuffix = 'Semua Hari') => {
    if (!targetDays || targetDays.length === 0) {
      showToast('Anda belum memiliki jadwal mengawas untuk dicetak.', 'error');
      return;
    }

    const printWindow = window.open('', '_blank', 'width=900,height=700');
    if (!printWindow) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const formatDateID = (dateStr) =>
      new Date(`${dateStr}T00:00:00`).toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });

    const daysHtml = targetDays
      .map((day) => {
        const rows = day.mySlots
          .map((sl, idx) => {
            const liveExam = exams.find((ex) => ex.id === sl.exam_id);
            return `
              <tr>
                <td style="text-align:center;">${idx + 1}</td>
                <td style="text-align:center; font-weight:bold;">${sl.start_time} - ${sl.end_time} WIB</td>
                <td>
                  <strong>${liveExam?.subject || sl.subject}</strong><br/>
                  <span style="font-size:10.5px; color:#475569;">${liveExam?.title || sl.exam_title}</span>
                </td>
                <td style="text-align:center; font-weight:bold;">${liveExam?.target_class || sl.target_class}</td>
                <td style="text-align:center;">
                  <span class="token-box">${liveExam?.token || sl.token}</span>
                </td>
              </tr>
            `;
          })
          .join('');

        return `
          <div class="day-box">
            <div class="day-title">
              <span>Hari / Tanggal: <strong>${formatDateID(day.exam_date)}</strong></span>
              <span>Tugas Mengawas: ${day.mySlots.length} Sesi</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th style="width:45px;">No</th>
                  <th style="width:130px;">Jam Mengawas</th>
                  <th>Mata Pelajaran & Paket Soal</th>
                  <th style="width:85px;">Kelas</th>
                  <th style="width:115px;">Token Ujian</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        `;
      })
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Jadwal Mengawas - ${currentUser.name}</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; padding: 24px; color: #0f172a; }
          .kop { text-align: center; border-bottom: 3px double #0f172a; padding-bottom: 10px; margin-bottom: 16px; }
          .kop h1 { margin: 0 0 4px 0; font-size: 16px; text-transform: uppercase; }
          .kop h2 { margin: 0 0 4px 0; font-size: 14px; text-transform: uppercase; }
          .kop p { margin: 0; font-size: 11.5px; color: #475569; }
          .meta { margin-bottom: 14px; font-size: 12px; line-height: 1.6; }
          .day-box { margin-bottom: 18px; page-break-inside: avoid; break-inside: avoid; }
          .day-title {
            background: #e0e7ff;
            border: 1px solid #475569;
            border-bottom: none;
            padding: 6px 12px;
            display: flex;
            justify-content: space-between;
            font-size: 12px;
          }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th, td { border: 1px solid #475569; padding: 7px 9px; }
          th { background: #f8fafc; text-align: center; }
          .token-box {
            font-family: 'Courier New', monospace;
            font-weight: 800;
            font-size: 13px;
            letter-spacing: 1.5px;
            background: #fef3c7;
            border: 1px solid #f59e0b;
            padding: 2px 7px;
            border-radius: 4px;
            color: #78350f;
          }
          @media print { @page { size: A4 portrait; margin: 12mm; } body { padding: 0; } }
        </style>
      </head>
      <body>
        <div class="kop">
          <h1>MTs Subanul Yaum</h1>
          <h2>Kartu Tugas & Jadwal Mengawas Ujian Online</h2>
          <p>Cakupan: ${titleSuffix}</p>
        </div>
        <div class="meta">
          <strong>Nama Guru Pengawas:</strong> ${currentUser.name} (@${currentUser.username})<br/>
          <strong>Total Hari Mengawas:</strong> ${targetDays.length} Hari
        </div>
        ${daysHtml}
        <script>
          window.onload = function() { setTimeout(function() { window.print(); }, 300); };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  // Unduh Template Excel 3-Sheet
  const downloadQuestionTemplate = () => {
    const sheet1PgEsai = [
      {
        tipe: 'PG',
        pertanyaan: 'Ibu kota negara Indonesia yang baru adalah...',
        opsi_a: 'Jakarta',
        opsi_b: 'Nusantara',
        opsi_c: 'Surabaya',
        opsi_d: 'Bandung',
        kunci: 'B',
        bobot: 10,
      },
      {
        tipe: 'ESAI',
        pertanyaan: 'Jelaskan secara singkat proses terjadinya fotosintesis pada tumbuhan!',
        opsi_a: '',
        opsi_b: '',
        opsi_c: '',
        opsi_d: '',
        kunci: '',
        bobot: 20,
      },
    ];

    const sheet2BS = [
      {
        pernyataan: 'Matahari terbit dari arah timur dan terbenam di arah barat.',
        kunci: 'BENAR',
        bobot: 10,
      },
      {
        pernyataan: 'Planet Merkurius adalah planet terbesar di tata surya.',
        kunci: 'SALAH',
        bobot: 10,
      },
      {
        pernyataan: 'Bumi mengelilingi Matahari selama kurang lebih 365 hari.',
        kunci: 'BENAR',
        bobot: 10,
      },
      {
        pernyataan: 'Air mendidih pada suhu 100 derajat Celcius di tekanan normal.',
        kunci: 'BENAR',
        bobot: 10,
      },
      {
        pernyataan: 'Bulan memancarkan cahaya sendiri seperti bintang.',
        kunci: 'SALAH',
        bobot: 10,
      },
    ];

    const sheet3Matching = [
      {
        nomor_soal: 1,
        instruksi_soal: 'Tarik garis untuk menjodohkan pernyataan di kiri dengan jawaban di kanan!',
        pernyataan_kiri: 'Ibu kota negara Indonesia yang baru',
        jawaban_kanan: 'Nusantara',
        bobot_total: 20,
      },
      {
        nomor_soal: 1,
        instruksi_soal: 'Tarik garis untuk menjodohkan pernyataan di kiri dengan jawaban di kanan!',
        pernyataan_kiri: 'Ibu kota negara Jepang',
        jawaban_kanan: 'Tokyo',
        bobot_total: 20,
      },
      {
        nomor_soal: 1,
        instruksi_soal: 'Tarik garis untuk menjodohkan pernyataan di kiri dengan jawaban di kanan!',
        pernyataan_kiri: 'Ibu kota negara Mesir',
        jawaban_kanan: 'Kairo',
        bobot_total: 20,
      },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet1PgEsai), 'PG_ESAI');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet2BS), 'BENAR_SALAH');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet3Matching), 'MENJODOHKAN');
    XLSX.writeFile(wb, 'Template_Soal_AKM_Lengkap.xlsx');
  };

  // Upload Excel Multi-Sheet
  const handleExcelQuestionsUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'binary' });
        const parsedAll = [];

        const firstSheetName = wb.SheetNames[0];
        if (firstSheetName) {
          const rows1 = XLSX.utils.sheet_to_json(wb.Sheets[firstSheetName]);
          rows1
            .filter((r) => r.pertanyaan)
            .forEach((r, idx) => {
              const rawType = String(r.tipe || 'PG').trim().toUpperCase();
              const rawKey = String(r.kunci || r.kunci_pg || '').trim().toUpperCase();

              if (rawType.includes('ESAI')) {
                parsedAll.push({
                  id: `q_${Date.now()}_1_${idx}`,
                  type: 'ESAI',
                  question: String(r.pertanyaan).trim(),
                  image: null,
                  options: null,
                  correctAnswer: '',
                  points: Number(r.bobot) || 20,
                });
              } else if (rawType === 'BS' || rawType.includes('BENAR')) {
                const normalizedBS = rawKey.startsWith('S') || rawKey === 'FALSE' ? 'SALAH' : 'BENAR';
                parsedAll.push({
                  id: `q_${Date.now()}_1_${idx}`,
                  type: 'BS',
                  question: String(r.pertanyaan).trim(),
                  image: null,
                  correctAnswer: normalizedBS,
                  points: Number(r.bobot) || 10,
                });
              } else {
                parsedAll.push({
                  id: `q_${Date.now()}_1_${idx}`,
                  type: 'PG',
                  question: String(r.pertanyaan).trim(),
                  image: null,
                  options: {
                    A: String(r.opsi_a || '').trim(),
                    B: String(r.opsi_b || '').trim(),
                    C: String(r.opsi_c || '').trim(),
                    D: String(r.opsi_d || '').trim(),
                  },
                  correctAnswer: ['A', 'B', 'C', 'D'].includes(rawKey) ? rawKey : 'A',
                  points: Number(r.bobot) || 10,
                });
              }
            });
        }

        const bsSheetName = wb.SheetNames.find((name) =>
          name.toUpperCase().includes('BENAR') || name.toUpperCase().includes('BS')
        );
        if (bsSheetName) {
          const rowsBS = XLSX.utils.sheet_to_json(wb.Sheets[bsSheetName]);
          rowsBS
            .filter((r) => r.pernyataan)
            .forEach((r, idx) => {
              const rawKey = String(r.kunci || 'BENAR').trim().toUpperCase();
              const normalizedBS = rawKey.startsWith('S') || rawKey === 'FALSE' ? 'SALAH' : 'BENAR';
              parsedAll.push({
                id: `q_${Date.now()}_bs_${idx}`,
                type: 'BS',
                question: String(r.pernyataan).trim(),
                image: null,
                correctAnswer: normalizedBS,
                points: Number(r.bobot || r.bobot_total) || 10,
              });
            });
        }

        const matchingSheetName = wb.SheetNames.find((name) =>
          name.toUpperCase().includes('JODOH') || name.toUpperCase().includes('MATCH')
        );
        if (matchingSheetName) {
          const rowsMatch = XLSX.utils.sheet_to_json(wb.Sheets[matchingSheetName]);
          const groups = {};
          rowsMatch
            .filter((r) => (r.pernyataan_kiri || r.pernyataan_kanan) && (r.jawaban_kanan || r.jawaban_kiri || r.pasangan_kanan))
            .forEach((r, idx) => {
              const groupKey = String(r.nomor_soal || `auto_${idx}`).trim();
              if (!groups[groupKey]) {
                groups[groupKey] = {
                  id: `q_${Date.now()}_m_${groupKey}_${idx}`,
                  type: 'MENJODOHKAN',
                  question: String(r.instruksi_soal || 'Tarik garis untuk menjodohkan pernyataan di kiri dengan jawaban yang tepat di kanan!').trim(),
                  image: null,
                  pairs: [],
                  points: Number(r.bobot_total || r.bobot) || 20,
                };
              }
              groups[groupKey].pairs.push({
                left: String(r.pernyataan_kiri || r.pernyataan_kanan).trim(),
                right: String(r.jawaban_kanan || r.jawaban_kiri || r.pasangan_kanan).trim(),
              });
            });

          Object.values(groups).forEach((g) => {
            if (g.pairs.length > 0) parsedAll.push(g);
          });
        }

        if (parsedAll.length === 0) {
          showToast('File Excel tidak berisi soal yang valid.', 'error');
          return;
        }
        setQuestions((prev) => [...prev, ...parsedAll]);
        showToast(`${parsedAll.length} butir soal berhasil dimuat dari Excel!`);
      } catch (err) {
        showToast('Gagal membaca file Excel soal.', 'error');
      }
      e.target.value = '';
    };
    reader.readAsBinaryString(file);
  };

  const createDefaultQuestionObject = (type) => {
    if (type === 'BS') {
      return {
        id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'BS',
        question: '',
        image: null,
        correctAnswer: 'BENAR',
        points: 10,
      };
    }
    if (type === 'MENJODOHKAN') {
      return {
        id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'MENJODOHKAN',
        question: 'Tarik garis dari pernyataan di sebelah kiri menuju jawaban yang tepat di sebelah kanan!',
        image: null,
        pairs: [
          { left: '', right: '' },
          { left: '', right: '' },
          { left: '', right: '' },
        ],
        points: 20,
      };
    }
    if (type === 'ESAI') {
      return {
        id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'ESAI',
        question: '',
        image: null,
        options: null,
        correctAnswer: '',
        points: 20,
      };
    }
    return {
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'PG',
      question: '',
      image: null,
      options: { A: '', B: '', C: '', D: '' },
      correctAnswer: 'A',
      points: 10,
    };
  };

  const addManualQuestion = (type) => {
    setQuestions([...questions, createDefaultQuestionObject(type)]);
  };

  const addFiveBSQuestions = () => {
    const batch = Array.from({ length: 5 }, () => createDefaultQuestionObject('BS'));
    setQuestions((prev) => [...prev, ...batch]);
    showToast('5 nomor soal Benar/Salah ditambahkan (otomatis tergabung dalam 1 tabel saat dikerjakan siswa).');
  };

  const handleNewQuestionImageUpload = async (index, file) => {
    if (!file) return;
    try {
      const compressedBase64 = await compressQuestionImage(file);
      const updated = [...questions];
      updated[index].image = compressedBase64;
      setQuestions(updated);
      showToast('Gambar berhasil dilampirkan ke soal.');
    } catch (err) {
      showToast('Gagal memproses gambar.', 'error');
    }
  };

  const handleNewQuestionAudioUpload = async (index, file) => {
    if (!file) return;
    try {
      const audioDataUrl = await readQuestionAudioFile(file);
      const updated = [...questions];
      updated[index].audio = audioDataUrl;
      if (updated[index].audioMaxPlays === undefined) updated[index].audioMaxPlays = 0;
      setQuestions(updated);
      showToast('File audio berhasil dilampirkan ke soal.');
    } catch (err) {
      showToast(err.message || 'Gagal mengunggah audio.', 'error');
    }
  };

  const handleNewQuestionAudioUrl = (index) => {
    const currentUrl = questions[index]?.audio?.startsWith('http') ? questions[index].audio : '';
    const url = window.prompt('Tempel tautan langsung (URL) file audio MP3 / WAV / OGG:', currentUrl);
    if (url === null) return;
    const trimmed = url.trim();
    if (!trimmed) return;
    const updated = [...questions];
    updated[index].audio = trimmed;
    if (updated[index].audioMaxPlays === undefined) updated[index].audioMaxPlays = 0;
    setQuestions(updated);
    showToast('Tautan audio berhasil dipasang ke soal.');
  };

  const handleSaveExam = async (e) => {
    e.preventDefault();
    if (questions.length === 0) {
      showToast('Tambahkan minimal 1 soal (manual atau upload Excel).', 'error');
      return;
    }

    const payload = {
      title: examForm.title.trim(),
      subject: examForm.subject.trim(),
      target_class: examForm.target_class.trim().toUpperCase(),
      duration_minutes: Number(examForm.duration_minutes) || 60,
      token: examForm.token,
      teacher_id: currentUser.id,
      questions,
    };

    const { error } = await supabase.from('exams').insert([payload]);
    if (error) {
      showToast(`Gagal menyimpan ujian: ${error.message}`, 'error');
    } else {
      showToast(`Ujian berhasil diterbitkan! Token: ${examForm.token}`);
      setExamForm({ title: '', subject: '', target_class: '', duration_minutes: 60, token: generateToken() });
      setQuestions([]);
      setTab('exams');
      refreshData();
    }
  };

  const handleDeleteExam = async (examId, examTitle) => {
    if (
      !window.confirm(
        `Yakin ingin menghapus paket ujian "${examTitle}"?\nSemua data nilai siswa pada ujian ini juga akan terhapus permanen.`
      )
    ) {
      return;
    }

    await supabase.from('submissions').delete().eq('exam_id', examId);
    await supabase.from('exam_sessions').delete().eq('exam_id', examId);
    const { error } = await supabase.from('exams').delete().eq('id', examId);

    if (error) {
      showToast(`Gagal menghapus paket ujian: ${error.message}`, 'error');
    } else {
      showToast('Paket ujian berhasil dihapus.');
      if (selectedExamId === examId) setSelectedExamId('');
      refreshData();
    }
  };

  const openEditExamModal = (examObj) => {
    const cloned = JSON.parse(JSON.stringify(examObj));
    setEditingExam(cloned);
  };

  const handleEditQuestionImageUpload = async (index, file) => {
    if (!file || !editingExam) return;
    try {
      const compressedBase64 = await compressQuestionImage(file);
      const updatedQuestions = [...editingExam.questions];
      updatedQuestions[index].image = compressedBase64;
      setEditingExam({ ...editingExam, questions: updatedQuestions });
      showToast('Gambar berhasil diperbarui.');
    } catch (err) {
      showToast('Gagal memproses gambar.', 'error');
    }
  };

  const handleEditQuestionAudioUpload = async (index, file) => {
    if (!file || !editingExam) return;
    try {
      const audioDataUrl = await readQuestionAudioFile(file);
      const updatedQuestions = [...editingExam.questions];
      updatedQuestions[index].audio = audioDataUrl;
      if (updatedQuestions[index].audioMaxPlays === undefined) updatedQuestions[index].audioMaxPlays = 0;
      setEditingExam({ ...editingExam, questions: updatedQuestions });
      showToast('Audio soal berhasil diperbarui.');
    } catch (err) {
      showToast(err.message || 'Gagal mengunggah audio.', 'error');
    }
  };

  const handleEditQuestionAudioUrl = (index) => {
    if (!editingExam) return;
    const currentUrl = editingExam.questions[index]?.audio?.startsWith('http')
      ? editingExam.questions[index].audio
      : '';
    const url = window.prompt('Tempel tautan langsung (URL) file audio MP3 / WAV / OGG:', currentUrl);
    if (url === null) return;
    const trimmed = url.trim();
    if (!trimmed) return;
    const updatedQuestions = [...editingExam.questions];
    updatedQuestions[index].audio = trimmed;
    if (updatedQuestions[index].audioMaxPlays === undefined) updatedQuestions[index].audioMaxPlays = 0;
    setEditingExam({ ...editingExam, questions: updatedQuestions });
    showToast('Tautan audio soal berhasil diperbarui.');
  };

  const addQuestionInEditModal = (type) => {
    if (!editingExam) return;
    setEditingExam({
      ...editingExam,
      questions: [...editingExam.questions, createDefaultQuestionObject(type)],
    });
  };

  const handleUpdateExam = async (e) => {
    e.preventDefault();
    if (!editingExam) return;
    if (!editingExam.questions || editingExam.questions.length === 0) {
      showToast('Paket ujian minimal harus memiliki 1 soal.', 'error');
      return;
    }

    setSavingEdit(true);
    const { error } = await supabase
      .from('exams')
      .update({
        title: editingExam.title.trim(),
        subject: editingExam.subject.trim(),
        target_class: editingExam.target_class.trim().toUpperCase(),
        duration_minutes: Number(editingExam.duration_minutes) || 60,
        questions: editingExam.questions,
      })
      .eq('id', editingExam.id);

    setSavingEdit(false);

    if (error) {
      showToast(`Gagal memperbarui soal: ${error.message}`, 'error');
    } else {
      showToast('Perubahan paket & butir soal berhasil disimpan!');
      setEditingExam(null);
      refreshData();
    }
  };

  const openGradingModal = (sub) => {
    setGradingSub(sub);
    const existingScores = {};
    if (activeExamObj?.questions) {
      activeExamObj.questions.forEach((q) => {
        if (q.type === 'ESAI') {
          existingScores[q.id] = sub.answers?.[`score_${q.id}`] ?? 0;
        }
      });
    }
    setEssayScoresInput(existingScores);
  };

  const saveEssayGrades = async () => {
    if (!gradingSub || !activeExamObj) return;

    let essayTotal = 0;
    const updatedAnswers = { ...gradingSub.answers };

    activeExamObj.questions.forEach((q) => {
      if (q.type === 'ESAI') {
        const val = Math.min(Number(essayScoresInput[q.id] || 0), q.points);
        essayTotal += val;
        updatedAnswers[`score_${q.id}`] = val;
      }
    });

    const maxPossiblePoints = activeExamObj.questions.reduce((acc, q) => acc + (Number(q.points) || 0), 0);
    const rawTotal = Number(gradingSub.pg_score || 0) + essayTotal;
    const finalPercentage = maxPossiblePoints > 0 ? Math.round((rawTotal / maxPossiblePoints) * 100) : 0;

    const { error } = await supabase
      .from('submissions')
      .update({
        answers: updatedAnswers,
        essay_score: essayTotal,
        total_score: finalPercentage,
        is_essay_graded: true,
      })
      .eq('id', gradingSub.id);

    if (!error) {
      showToast('Nilai esai berhasil disimpan!');
      setGradingSub(null);
      refreshData();
    }
  };

  const exportResultsExcel = () => {
    if (!activeExamObj) return;
    const rows = examSubmissions.map((sub, idx) => {
      const stu = users.find((u) => u.id === sub.student_id);
      return {
        No: idx + 1,
        NISN_Username: stu?.username || '-',
        Nama_Siswa: stu?.name || '-',
        Kelas: stu?.class_name || '-',
        Status_Ujian: sub.status === 'terminated' ? 'DIHENTIKAN PAKSA' : 'SELESAI',
        Jumlah_Pelanggaran: sub.violations?.length || 0,
        Status_Esai: sub.is_essay_graded ? 'Sudah Diperiksa' : 'Belum Diperiksa',
        Nilai_Akhir: sub.total_score,
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap_Nilai');
    XLSX.writeFile(wb, `Nilai_${activeExamObj.title.replace(/\s+/g, '_')}.xlsx`);
  };

  const exportResultsPDF = () => {
    if (!activeExamObj) return;
    const printWindow = window.open('', '_blank', 'width=900,height=700');
    if (!printWindow) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const rowsHtml = examSubmissions
      .map((sub, idx) => {
        const stu = users.find((u) => u.id === sub.student_id);
        const nilai = sub.total_score ?? 0;
        const statusUjian = sub.status === 'terminated' ? 'Dihentikan Paksa' : 'Selesai';
        const predikat = nilai >= 75 ? 'Tuntas' : 'Belum Tuntas';
        return `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td style="text-align:center;">${stu?.username || '-'}</td>
            <td>${stu?.name || 'Siswa'}</td>
            <td style="text-align:center;">${stu?.class_name || '-'}</td>
            <td style="text-align:center;">${statusUjian}</td>
            <td style="text-align:center; font-weight:bold;">${nilai}</td>
            <td style="text-align:center;">${predikat}</td>
          </tr>
        `;
      })
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Daftar Nilai - ${activeExamObj.title}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 28px; color: #0f172a; }
          .kop { text-align: center; border-bottom: 3px double #0f172a; padding-bottom: 12px; margin-bottom: 18px; }
          .kop h1 { margin: 0 0 4px 0; font-size: 16px; text-transform: uppercase; letter-spacing: 0.5px; }
          .kop h2 { margin: 0 0 4px 0; font-size: 15px; text-transform: uppercase; }
          .kop p { margin: 0; font-size: 12px; color: #475569; }
          .meta { display: flex; justify-content: space-between; margin-bottom: 14px; font-size: 12px; line-height: 1.7; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th, td { border: 1px solid #475569; padding: 7px 9px; }
          th { background-color: #f1f5f9; font-weight: bold; text-align: center; }
          .ttd { margin-top: 36px; display: flex; justify-content: flex-end; font-size: 12px; }
          .ttd-box { width: 230px; text-align: center; }
          @media print { @page { margin: 15mm; } }
        </style>
      </head>
      <body>
        <div class="kop">
          <h1>MTs Subanul Yaum</h1>
          <h2>Laporan Rekapitulasi Hasil Ujian Online</h2>
          <p>${activeExamObj.title} • Mata Pelajaran: ${activeExamObj.subject}</p>
        </div>
        <div class="meta">
          <div>
            <strong>Target Kelas:</strong> ${activeExamObj.target_class}<br/>
            <strong>Guru Pengampu:</strong> ${currentUser.name}
          </div>
          <div style="text-align:right;">
            <strong>Tanggal Cetak:</strong> ${new Date().toLocaleDateString('id-ID', { dateStyle: 'long' })}<br/>
            <strong>Total Peserta:</strong> ${examSubmissions.length} Siswa
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width: 35px;">No</th>
              <th style="width: 100px;">NISN / User</th>
              <th>Nama Lengkap Siswa</th>
              <th style="width: 85px;">Kelas</th>
              <th style="width: 110px;">Status</th>
              <th style="width: 65px;">Nilai</th>
              <th style="width: 95px;">Keterangan</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || '<tr><td colspan="7" style="text-align:center;">Belum ada data siswa yang mengumpulkan ujian.</td></tr>'}
          </tbody>
        </table>
        <div class="ttd">
          <div class="ttd-box">
            <p>Mengetahui,<br/>Guru Mata Pelajaran</p>
            <br/><br/><br/>
            <p><strong><u>${currentUser.name}</u></strong></p>
          </div>
        </div>
        <script>
          window.onload = function() {
            window.print();
            window.onafterprint = function() { window.close(); };
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const formatAnswerSummary = (q, ans) => {
    if (q.type === 'PG') {
      return ans ? `${ans}${q.options?.[ans] ? `. ${q.options[ans]}` : ''}` : '(Kosong)';
    }
    if (q.type === 'BS') {
      if (Array.isArray(q.statements) && q.statements.length > 0) {
        if (!ans || typeof ans !== 'object') return '(Belum dicentang)';
        return q.statements
          .map((st, i) => `(${i + 1}) ${st.text}: ${ans[i] || '?'} ${ans[i] === st.answer ? '✓' : '✗'}`)
          .join(' | ');
      }
      return ans ? `${ans} ${ans === q.correctAnswer ? '✓' : `(Kunci: ${q.correctAnswer})`}` : '(Kosong)';
    }
    if (q.type === 'MENJODOHKAN') {
      const pairs = q.pairs || [];
      if (!ans || typeof ans !== 'object') return '(Belum dihubungkan)';
      return pairs
        .map((p, i) => `${p.left} → ${ans[i] || '?'} ${ans[i] === p.right ? '✓' : '✗'}`)
        .join(' | ');
    }
    return ans || '(Kosong)';
  };

  const printSingleStudentReport = (sub) => {
    if (!activeExamObj || !sub) return;
    const stu = users.find((u) => u.id === sub.student_id);
    const maxPoints = activeExamObj.questions.reduce((acc, q) => acc + (Number(q.points) || 0), 0);
    const printWindow = window.open('', '_blank', 'width=800,height=700');
    if (!printWindow) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak rapor.', 'error');
      return;
    }

    const detailRows = activeExamObj.questions
      .map((q, idx) => {
        const ans = sub.answers?.[q.id];
        let statusText = '';
        if (q.type === 'PG' || (q.type === 'BS' && !Array.isArray(q.statements))) {
          const isCorrect = ans === q.correctAnswer;
          statusText = isCorrect ? `Benar (+${q.points})` : `Salah (Kunci: ${q.correctAnswer})`;
        } else if (q.type === 'BS' || q.type === 'MENJODOHKAN') {
          const earned = calculateAutoQuestionScore(q, ans);
          statusText = `Skor: ${earned} / ${q.points}`;
        } else {
          statusText = `Skor Esai: ${sub.answers?.[`score_${q.id}`] ?? 0} / ${q.points}`;
        }
        return `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>${q.question}</td>
            <td style="text-align:center;">${q.type}</td>
            <td>${formatAnswerSummary(q, ans)}</td>
            <td style="text-align:center;">${statusText}</td>
          </tr>
        `;
      })
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Rapor Ujian - ${stu?.name || 'Siswa'}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 26px; color: #0f172a; }
          .kop { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 16px; }
          .kop h1 { margin: 0; font-size: 16px; text-transform: uppercase; }
          .kop p { margin: 4px 0 0 0; font-size: 12px; color: #475569; }
          .box { border: 1px solid #94a3b8; border-radius: 8px; padding: 12px 16px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
          th, td { border: 1px solid #64748b; padding: 6px 8px; }
          th { background-color: #f1f5f9; }
          @media print { @page { margin: 14mm; } }
        </style>
      </head>
      <body>
        <div class="kop">
          <h1>Rapor Capaian Hasil Ujian Siswa • MTs Subanul Yaum</h1>
          <p>${activeExamObj.title} (${activeExamObj.subject})</p>
        </div>
        <div class="box">
          <div style="font-size:12px; line-height:1.6;">
            <strong>Nama Siswa:</strong> ${stu?.name || '-'}<br/>
            <strong>NISN / Username:</strong> ${stu?.username || '-'} • <strong>Kelas:</strong> ${stu?.class_name || '-'}<br/>
            <strong>Status Ujian:</strong> ${sub.status === 'terminated' ? 'Dihentikan Paksa' : 'Selesai Normal'} (${sub.violations?.length || 0} Pelanggaran)
          </div>
          <div style="text-align:right;">
            <span style="font-size:11px; color:#475569;">NILAI AKHIR</span><br/>
            <strong style="font-size:28px; color:#3730a3;">${sub.total_score}</strong>
            <div style="font-size:11px; color:#475569;">Poin: ${Number(((sub.pg_score || 0) + (sub.essay_score || 0)).toFixed(2))} / ${maxPoints}</div>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width:30px;">No</th>
              <th>Pertanyaan</th>
              <th style="width:75px;">Tipe</th>
              <th>Jawaban Siswa</th>
              <th style="width:120px;">Capaian</th>
            </tr>
          </thead>
          <tbody>${detailRows}</tbody>
        </table>
        <script>
          window.onload = function() { window.print(); window.onafterprint = function() { window.close(); }; };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  // Komponen Renderer Form Editor Butir Soal
  const renderQuestionEditorFields = (q, index, list, setList) => {
    const updateQuestion = (updater) => {
      const updated = [...list];
      updater(updated[index]);
      setList(updated);
    };

    return (
      <>
        <textarea
          rows="2"
          required
          value={q.question}
          onChange={(e) => updateQuestion((item) => (item.question = e.target.value))}
          placeholder={
            q.type === 'BS'
              ? 'Tulis teks pernyataan untuk nomor soal ini (akan digabung otomatis dalam 1 tabel bersama soal BS berurutan lainnya)...'
              : q.type === 'MENJODOHKAN'
              ? 'Tulis instruksi soal menjodohkan (Contoh: Tarik garis untuk menghubungkan pernyataan di kiri dengan jawaban di kanan)...'
              : 'Tulis teks pertanyaan di sini...'
          }
          className="w-full p-3 rounded-xl border border-slate-300 text-sm bg-white"
        />

        {/* PILIHAN GANDA (PG) */}
        {q.type === 'PG' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {['A', 'B', 'C', 'D'].map((opt) => (
              <div key={opt} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => updateQuestion((item) => (item.correctAnswer = opt))}
                  className={`w-8 h-8 rounded-lg font-bold text-xs shrink-0 ${
                    q.correctAnswer === opt
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white border border-slate-300 text-slate-600'
                  }`}
                  title="Klik untuk jadikan Kunci Jawaban"
                >
                  {opt}
                </button>
                <input
                  type="text"
                  required
                  value={q.options?.[opt] || ''}
                  onChange={(e) =>
                    updateQuestion((item) => {
                      item.options = { ...item.options, [opt]: e.target.value };
                    })
                  }
                  placeholder={`Pilihan ${opt}`}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                />
              </div>
            ))}
          </div>
        )}

        {/* BENAR / SALAH PER NOMOR */}
        {q.type === 'BS' && !Array.isArray(q.statements) && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-3.5 py-2.5 rounded-xl border border-sky-200">
            <span className="text-xs font-bold text-sky-900">Kunci Jawaban Nomor #{index + 1}:</span>
            <div className="flex items-center gap-2">
              {['BENAR', 'SALAH'].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => updateQuestion((item) => (item.correctAnswer = val))}
                  className={`px-4 py-1.5 rounded-lg text-xs font-extrabold transition ${
                    q.correctAnswer === val
                      ? val === 'BENAR'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-rose-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {val === 'BENAR' ? '✓ BENAR' : '✗ SALAH'}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Kompatibilitas mundur jika ada soal BS lama berbentuk array statements */}
        {q.type === 'BS' && Array.isArray(q.statements) && (
          <div className="bg-white rounded-xl border border-sky-200 overflow-hidden">
            <div className="px-3 py-2 bg-sky-50 border-b border-sky-200 flex items-center justify-between">
              <span className="text-xs font-bold text-sky-900">Sub-Pernyataan Tabel BS</span>
              <button
                type="button"
                onClick={() =>
                  updateQuestion((item) => {
                    item.statements = [...item.statements, { text: '', answer: 'BENAR' }];
                  })
                }
                className="px-2.5 py-1 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-bold"
              >
                + Baris
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {q.statements.map((st, sIdx) => (
                <div key={sIdx} className="p-2 flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-400 w-5">{sIdx + 1}.</span>
                  <input
                    type="text"
                    required
                    value={st.text}
                    onChange={(e) =>
                      updateQuestion((item) => {
                        item.statements[sIdx].text = e.target.value;
                      })
                    }
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateQuestion((item) => {
                        item.statements[sIdx].answer = st.answer === 'BENAR' ? 'SALAH' : 'BENAR';
                      })
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold text-white ${
                      st.answer === 'BENAR' ? 'bg-emerald-600' : 'bg-rose-600'
                    }`}
                  >
                    {st.answer}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* MENJODOHKAN TARIK GARIS (KIRI = PERNYATAAN, KANAN = JAWABAN) */}
        {q.type === 'MENJODOHKAN' && (
          <div className="space-y-2 bg-white p-3 rounded-xl border border-teal-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-teal-800">
                Pasangan Menjodohkan (Kiri = Pernyataan/Soal, Kanan = Jawaban Kunci yang diacak ke siswa)
              </span>
              <button
                type="button"
                onClick={() =>
                  updateQuestion((item) => {
                    item.pairs = [...(item.pairs || []), { left: '', right: '' }];
                  })
                }
                className="px-2.5 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-bold"
              >
                + Tambah Pasangan
              </button>
            </div>
            {(q.pairs || []).map((pair, pIdx) => (
              <div key={pIdx} className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-400 w-5">{pIdx + 1}.</span>
                <input
                  type="text"
                  required
                  value={pair.left}
                  onChange={(e) =>
                    updateQuestion((item) => {
                      item.pairs[pIdx].left = e.target.value;
                    })
                  }
                  placeholder="Kolom Kiri (Pernyataan / Soal)"
                  className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
                <span className="text-teal-600 font-extrabold text-xs">⟵ garis ⟶</span>
                <input
                  type="text"
                  required
                  value={pair.right}
                  onChange={(e) =>
                    updateQuestion((item) => {
                      item.pairs[pIdx].right = e.target.value;
                    })
                  }
                  placeholder="Kolom Kanan (Jawaban Kunci)"
                  className="flex-1 px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50/40 text-xs"
                />
                {(q.pairs || []).length > 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      updateQuestion((item) => {
                        item.pairs = item.pairs.filter((_, idxP) => idxP !== pIdx);
                      })
                    }
                    className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                    title="Hapus Baris Pasangan"
                  >
                    <XCircle className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </>
    );
  };

  const getQuestionTypeBadge = (type) => {
    if (type === 'BS') return { label: 'Benar / Salah (Tabel)', cls: 'bg-sky-100 text-sky-700' };
    if (type === 'MENJODOHKAN') return { label: 'Menjodohkan Tarik Garis', cls: 'bg-teal-100 text-teal-700' };
    if (type === 'ESAI') return { label: 'Esai / Uraian', cls: 'bg-purple-100 text-purple-700' };
    return { label: 'Pilihan Ganda', cls: 'bg-indigo-100 text-indigo-700' };
  };

  return (
    <div className="space-y-6">
      <div className="flex overflow-x-auto gap-2 pb-1">
        <TabButton active={tab === 'exams'} onClick={() => setTab('exams')} icon={<BookOpen className="w-4 h-4" />} label={`Paket Soal Saya (${myExams.length})`} />
        <TabButton active={tab === 'create'} onClick={() => setTab('create')} icon={<Plus className="w-4 h-4" />} label="Buat / Upload Soal" />
        <TabButton active={tab === 'live'} onClick={() => setTab('live')} icon={<Activity className="w-4 h-4" />} label="Live Monitoring" />
        <TabButton active={tab === 'results'} onClick={() => setTab('results')} icon={<Award className="w-4 h-4" />} label="Nilai & Rapor Siswa" />
        <TabButton active={tab === 'berita_acara'} onClick={() => setTab('berita_acara')} icon={<FileText className="w-4 h-4" />} label="Berita Acara & Absensi" />
        <TabButton active={tab === 'violations'} onClick={() => setTab('violations')} icon={<ShieldAlert className="w-4 h-4" />} label="Log Pelanggaran" />
        <TabButton
          active={tab === 'proctor'}
          onClick={() => setTab('proctor')}
          icon={<Calendar className="w-4 h-4" />}
          label={`Jadwal Mengawas (${totalMyProctorSessions})`}
        />
      </div>

      {/* TAB 1: DAFTAR UJIAN GURU */}
      {tab === 'exams' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {myExams.map((ex) => {
            const countSubs = submissions.filter((s) => s.exam_id === ex.id).length;
            const imageCount = ex.questions?.filter((q) => Boolean(q.image)).length || 0;
            const audioCount = ex.questions?.filter((q) => Boolean(q.audio)).length || 0;
            return (
              <div key={ex.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 text-xs font-bold rounded-lg">{ex.target_class}</span>
                      {imageCount > 0 && (
                        <span className="px-2 py-1 bg-emerald-50 text-emerald-700 text-[11px] font-bold rounded-lg inline-flex items-center gap-1">
                          <ImageIcon className="w-3 h-3" /> {imageCount} Gambar
                        </span>
                      )}
                      {audioCount > 0 && (
                        <span className="px-2 py-1 bg-purple-50 text-purple-700 text-[11px] font-bold rounded-lg inline-flex items-center gap-1">
                          <Volume2 className="w-3 h-3" /> {audioCount} Audio
                        </span>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Token Ujian</span>
                      <span className="px-2.5 py-1 bg-amber-100 text-amber-900 font-mono font-extrabold rounded-lg text-sm tracking-widest">
                        {ex.token}
                      </span>
                    </div>
                  </div>
                  <h3 className="font-bold text-lg text-slate-800 mt-3">{ex.title}</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    {ex.subject} • {ex.duration_minutes} Menit • {ex.questions?.length || 0} Soal
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600">{countSubs} Siswa Mengerjakan</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => openEditExamModal(ex)}
                      title="Detail & Edit Butir Soal"
                      className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Detail / Edit</span>
                    </button>
                    <button
                      onClick={() => setCloningExam(ex)}
                      title="Duplikat Paket Ujian ke Kelas Paralel / Susulan"
                      className="px-2.5 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-800 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Duplikat</span>
                    </button>
                    <button
                      onClick={() => {
                        setSelectedExamId(ex.id);
                        setTab('results');
                      }}
                      className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-xs font-bold transition"
                    >
                      Nilai →
                    </button>
                    <button
                      onClick={() => handleDeleteExam(ex.id, ex.title)}
                      title="Hapus Paket Ujian"
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          {myExams.length === 0 && (
            <div className="col-span-full bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center space-y-3">
              <p className="text-slate-500 text-sm">Anda belum membuat paket soal ujian.</p>
              <button
                onClick={() => setTab('create')}
                className="px-4 py-2 bg-indigo-600 text-white text-sm font-bold rounded-xl"
              >
                + Buat Paket Soal Pertama
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BUAT & UPLOAD EXCEL SOAL */}
      {tab === 'create' && (
        <form onSubmit={handleSaveExam} className="space-y-6">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <h2 className="font-bold text-slate-800 text-base">1. Informasi Paket Ujian</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Judul Ujian</label>
                <input
                  type="text"
                  required
                  value={examForm.title}
                  onChange={(e) => setExamForm({ ...examForm, title: e.target.value })}
                  placeholder="UTS Matematika Ganjil"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Mata Pelajaran</label>
                <input
                  type="text"
                  required
                  value={examForm.subject}
                  onChange={(e) => setExamForm({ ...examForm, subject: e.target.value })}
                  placeholder="Matematika"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Target Kelas</label>
                <input
                  type="text"
                  required
                  value={examForm.target_class}
                  onChange={(e) => setExamForm({ ...examForm, target_class: e.target.value })}
                  placeholder="VII-A"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Durasi (Menit) & Token Otomatis</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="5"
                    required
                    value={examForm.duration_minutes}
                    onChange={(e) => setExamForm({ ...examForm, duration_minutes: e.target.value })}
                    className="w-24 px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                  <div className="flex-1 bg-amber-50 border border-amber-300 rounded-xl px-3 flex items-center justify-between">
                    <span className="font-mono font-bold text-amber-900 text-sm">{examForm.token}</span>
                    <button
                      type="button"
                      onClick={() => setExamForm({ ...examForm, token: generateToken() })}
                      className="text-amber-700 hover:text-amber-900"
                      title="Acak Ulang Token"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-800 text-base">2. Daftar Butir Soal ({questions.length} Soal)</h2>
                <p className="text-xs text-slate-500">
                  Soal <b>Benar/Salah</b> yang dibuat berurutan otomatis digabungkan menjadi <b>1 Tabel</b> di layar siswa.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={downloadQuestionTemplate}
                  className="px-3 py-2 rounded-xl border border-emerald-600 text-emerald-700 text-xs font-bold flex items-center gap-1.5 hover:bg-emerald-50"
                >
                  <Download className="w-4 h-4" />
                  <span>Template Excel</span>
                </button>
                <label className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:bg-emerald-700">
                  <Upload className="w-4 h-4" />
                  <span>Upload Excel Soal</span>
                  <input type="file" accept=".xlsx, .xls" onChange={handleExcelQuestionsUpload} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={() => addManualQuestion('PG')}
                  className="px-3 py-2 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-bold hover:bg-indigo-100"
                >
                  + PG
                </button>
                <button
                  type="button"
                  onClick={() => addManualQuestion('BS')}
                  className="px-3 py-2 rounded-xl bg-sky-50 text-sky-700 text-xs font-bold hover:bg-sky-100"
                >
                  + 1 Benar/Salah
                </button>
                <button
                  type="button"
                  onClick={addFiveBSQuestions}
                  className="px-3 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold hover:bg-sky-700"
                >
                  + 5 Benar/Salah (1 Tabel)
                </button>
                <button
                  type="button"
                  onClick={() => addManualQuestion('MENJODOHKAN')}
                  className="px-3 py-2 rounded-xl bg-teal-50 text-teal-700 text-xs font-bold hover:bg-teal-100"
                >
                  + Menjodohkan
                </button>
                <button
                  type="button"
                  onClick={() => addManualQuestion('ESAI')}
                  className="px-3 py-2 rounded-xl bg-purple-50 text-purple-700 text-xs font-bold hover:bg-purple-100"
                >
                  + Esai
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {questions.map((q, index) => {
                const badge = getQuestionTypeBadge(q.type);
                return (
                  <div key={q.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${badge.cls}`}>
                        Soal #{index + 1} • {badge.label}
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer inline-flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
                          <span>{q.image ? 'Ganti Gambar' : '+ Gambar'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleNewQuestionImageUpload(index, e.target.files[0])}
                            className="hidden"
                          />
                        </label>
                        <label className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer inline-flex items-center gap-1.5">
                          <Volume2 className="w-3.5 h-3.5 text-purple-600" />
                          <span>{q.audio ? 'Ganti Audio' : '+ Audio'}</span>
                          <input
                            type="file"
                            accept="audio/*"
                            onChange={(e) => handleNewQuestionAudioUpload(index, e.target.files[0])}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => handleNewQuestionAudioUrl(index)}
                          title="Tempel Link URL Audio Eksternal"
                          className="px-2 py-1 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                        >
                          <LinkIcon className="w-3.5 h-3.5 text-purple-600" />
                          <span>URL Audio</span>
                        </button>
                        <label className="text-xs text-slate-500">Bobot:</label>
                        <input
                          type="number"
                          value={q.points}
                          onChange={(e) => {
                            const updated = [...questions];
                            updated[index].points = Number(e.target.value);
                            setQuestions(updated);
                          }}
                          className="w-16 px-2 py-1 rounded-lg border border-slate-300 text-xs font-bold"
                        />
                        <button
                          type="button"
                          onClick={() => setQuestions(questions.filter((_, i) => i !== index))}
                          className="text-rose-600 p-1 hover:bg-rose-50 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {q.image && (
                      <div className="relative inline-block bg-white p-2 rounded-xl border border-slate-200">
                        <img src={q.image} alt={`Lampiran Soal ${index + 1}`} className="max-h-44 rounded-lg object-contain" />
                        <button
                          type="button"
                          onClick={() => {
                            const updated = [...questions];
                            updated[index].image = null;
                            setQuestions(updated);
                          }}
                          className="absolute -top-2 -right-2 bg-rose-600 text-white rounded-full p-1 shadow hover:bg-rose-700"
                          title="Hapus Gambar"
                        >
                          <XCircle className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    {q.audio && (
                      <div className="bg-purple-50/70 border border-purple-200 p-3 rounded-xl flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                          <Volume2 className="w-4 h-4 text-purple-700 shrink-0" />
                          <audio controls src={q.audio} className="h-8 w-full max-w-xs" />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="text-[11px] font-bold text-purple-900">Batas Putar:</label>
                          <select
                            value={q.audioMaxPlays || 0}
                            onChange={(e) => {
                              const updated = [...questions];
                              updated[index].audioMaxPlays = Number(e.target.value);
                              setQuestions(updated);
                            }}
                            className="px-2 py-1 rounded-lg border border-purple-300 bg-white text-xs font-bold text-purple-950"
                          >
                            <option value={0}>Bebas (Unlimited)</option>
                            <option value={1}>Maks 1x Putar</option>
                            <option value={2}>Maks 2x Putar</option>
                            <option value={3}>Maks 3x Putar</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              const updated = [...questions];
                              updated[index].audio = null;
                              setQuestions(updated);
                            }}
                            className="p-1 text-rose-600 hover:bg-rose-100 rounded-lg"
                            title="Hapus Audio"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}

                    {renderQuestionEditorFields(q, index, questions, setQuestions)}
                  </div>
                );
              })}
            </div>

            {questions.length > 0 && (
              <button
                type="submit"
                className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-lg transition"
              >
                Terbitkan Paket Ujian Sekarang
              </button>
            )}
          </div>
        </form>
      )}

      {/* TAB LIVE MONITORING & TAMBAH WAKTU */}
      {tab === 'live' && (
        <LiveMonitoringPanel
          exams={monitorableExams}
          users={users}
          submissions={submissions}
          refreshData={refreshData}
          showToast={showToast}
        />
      )}

      {/* TAB 3: REKAP NILAI, RAPOR SISWA & KOREKSI ESAI */}
      {tab === 'results' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <select
              value={activeFilterExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-bold text-slate-700"
            >
              {myExams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title} ({ex.target_class})
                </option>
              ))}
            </select>

            <div className="flex gap-2">
              <button
                onClick={exportResultsExcel}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Download Excel</span>
              </button>
              <button
                onClick={exportResultsPDF}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-xl flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                <span>Download PDF</span>
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3">Siswa</th>
                    <th className="px-4 py-3">Status Ujian</th>
                    <th className="px-4 py-3">Koreksi Esai</th>
                    <th className="px-4 py-3">Nilai Akhir</th>
                    <th className="px-4 py-3 text-right">Rapor & Koreksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {examSubmissions.map((sub) => {
                    const stu = users.find((u) => u.id === sub.student_id);
                    const hasEssay = activeExamObj?.questions?.some((q) => q.type === 'ESAI');
                    return (
                      <tr key={sub.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3.5">
                          <p className="font-bold text-slate-800">{stu?.name || 'Siswa'}</p>
                          <p className="text-xs text-slate-500">
                            {stu?.username} • {stu?.class_name}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          {sub.status === 'terminated' ? (
                            <span className="px-2.5 py-1 bg-rose-100 text-rose-700 text-xs font-bold rounded-full">
                              Dihentikan Paksa ({sub.violations?.length || 3}x)
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 bg-emerald-100 text-emerald-700 text-xs font-bold rounded-full">
                              Selesai Normal
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          {!hasEssay ? (
                            <span className="text-xs text-slate-400">Otomatis</span>
                          ) : sub.is_essay_graded ? (
                            <span className="text-xs font-bold text-emerald-600">✓ Sudah Diperiksa</span>
                          ) : (
                            <span className="text-xs font-bold text-amber-600">⏳ Menunggu Koreksi</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="text-base font-extrabold text-indigo-700">{sub.total_score}</span>
                          {hasEssay && !sub.is_essay_graded && (
                            <span className="block text-[10px] text-amber-600 font-semibold">(Nilai Sementara)</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              onClick={() => setReportSub(sub)}
                              className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-xs font-bold rounded-xl transition inline-flex items-center gap-1.5"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Rapor</span>
                            </button>
                            {hasEssay && (
                              <button
                                onClick={() => openGradingModal(sub)}
                                className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white text-xs font-bold rounded-xl transition inline-flex items-center gap-1.5"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Nilai Esai</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {examSubmissions.length === 0 && (
                    <tr>
                      <td colSpan="5" className="text-center py-8 text-slate-400">
                        Belum ada siswa yang mengumpulkan ujian ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB BERITA ACARA & ABSENSI OTOMATIS */}
      {tab === 'berita_acara' && (
        <BeritaAcaraAttendancePanel
          exams={monitorableExams}
          users={users}
          submissions={submissions}
          schedules={schedules}
          defaultProctorName={currentUser.name}
          showToast={showToast}
        />
      )}

      {/* TAB 4: LOG PELANGGARAN SISWA */}
      {tab === 'violations' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
          <h2 className="font-bold text-slate-800">Catatan Pelanggaran Ketertiban Ujian</h2>
          <div className="space-y-3">
            {submissions
              .filter((s) => myExams.some((e) => e.id === s.exam_id) && s.violations?.length > 0)
              .map((sub) => {
                const stu = users.find((u) => u.id === sub.student_id);
                const ex = myExams.find((e) => e.id === sub.exam_id);
                return (
                  <div key={sub.id} className="p-4 rounded-xl border border-rose-200 bg-rose-50/40 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-slate-800">{stu?.name}</span>{' '}
                        <span className="text-xs text-slate-500">({stu?.class_name})</span>
                        <p className="text-xs text-indigo-700 font-semibold">{ex?.title}</p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                          sub.status === 'terminated' ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {sub.violations.length}x Pelanggaran • {sub.status === 'terminated' ? 'DIHENTIKAN' : 'LANJUT'}
                      </span>
                    </div>
                    <ul className="text-xs text-rose-800 space-y-1 pl-4 list-disc">
                      {sub.violations.map((v, i) => (
                        <li key={i}>
                          <b>[{v.time}]</b> {v.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* TAB 5: JADWAL MENGAWAS PRIBADI GURU + CETAK PDF */}
      {tab === 'proctor' && (
        <div className="space-y-4">
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-slate-800 text-base">
                Jadwal Mengawas Ujian — {currentUser.name}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Anda terjadwal mengawas pada <b>{myProctorDays.length} hari</b> ({totalMyProctorSessions} sesi mata pelajaran).
              </p>
            </div>
            <button
              type="button"
              onClick={() => printMyProctorSchedulePDF(myProctorDays, 'Seluruh Jadwal Mengawas')}
              disabled={myProctorDays.length === 0}
              className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-bold rounded-xl inline-flex items-center gap-2 transition"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak PDF Semua Hari</span>
            </button>
          </div>

          {myProctorDays.map((day) => {
            const indoDate = new Date(`${day.exam_date}T00:00:00`).toLocaleDateString('id-ID', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            });

            return (
              <div key={day.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 bg-indigo-50 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-extrabold text-indigo-950 text-sm">{indoDate}</h3>
                    <span className="text-[11px] font-semibold text-indigo-700">
                      Mengawas {day.mySlots.length} Sesi Mapel pada hari ini
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => printMyProctorSchedulePDF([day], indoDate)}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 transition"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak PDF Hari Ini</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3 w-14 text-center">No</th>
                        <th className="px-4 py-3">Jam Mengawas</th>
                        <th className="px-4 py-3">Mata Pelajaran & Paket Soal</th>
                        <th className="px-4 py-3">Kelas</th>
                        <th className="px-4 py-3">Token Ruang Ujian</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {day.mySlots.map((sl, idx) => {
                        const liveExam = exams.find((ex) => ex.id === sl.exam_id);
                        return (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="px-4 py-3 text-center font-bold text-slate-500">{idx + 1}</td>
                            <td className="px-4 py-3 font-bold text-slate-800 whitespace-nowrap">
                              {sl.start_time} - {sl.end_time} WIB
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-bold text-slate-800">{liveExam?.subject || sl.subject}</p>
                              <p className="text-xs text-slate-500">{liveExam?.title || sl.exam_title}</p>
                            </td>
                            <td className="px-4 py-3">
                              <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 font-bold rounded-lg text-xs">
                                {liveExam?.target_class || sl.target_class}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <span className="px-3 py-1 bg-amber-100 border border-amber-300 text-amber-900 font-mono font-extrabold tracking-widest rounded-xl text-sm">
                                {liveExam?.token || sl.token}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}

          {myProctorDays.length === 0 && (
            <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 text-sm">
              Anda belum memiliki jadwal mengawas ujian yang ditetapkan oleh Admin.
            </div>
          )}
        </div>
      )}

      {/* MODAL DETAIL & EDIT SOAL */}
      {editingExam && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-6">
          <form
            onSubmit={handleUpdateExam}
            className="bg-white w-full max-w-3xl max-h-[92vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="p-5 bg-indigo-950 text-white flex items-center justify-between">
              <div>
                <span className="text-[11px] uppercase tracking-wider font-bold text-indigo-300">
                  Detail & Editor Paket Soal • Token: {editingExam.token}
                </span>
                <h3 className="font-bold text-lg">{editingExam.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingExam(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Judul Ujian</label>
                  <input
                    type="text"
                    required
                    value={editingExam.title}
                    onChange={(e) => setEditingExam({ ...editingExam, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Mata Pelajaran</label>
                  <input
                    type="text"
                    required
                    value={editingExam.subject}
                    onChange={(e) => setEditingExam({ ...editingExam, subject: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">Kelas</label>
                    <input
                      type="text"
                      required
                      value={editingExam.target_class}
                      onChange={(e) => setEditingExam({ ...editingExam, target_class: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold uppercase bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">Menit</label>
                    <input
                      type="number"
                      min="5"
                      required
                      value={editingExam.duration_minutes}
                      onChange={(e) => setEditingExam({ ...editingExam, duration_minutes: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-bold text-sm text-slate-800">
                  Daftar Butir Soal ({editingExam.questions?.length || 0} Soal)
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => addQuestionInEditModal('PG')}
                    className="px-2.5 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-bold hover:bg-indigo-100"
                  >
                    + PG
                  </button>
                  <button
                    type="button"
                    onClick={() => addQuestionInEditModal('BS')}
                    className="px-2.5 py-1.5 rounded-xl bg-sky-50 text-sky-700 text-xs font-bold hover:bg-sky-100"
                  >
                    + Benar/Salah
                  </button>
                  <button
                    type="button"
                    onClick={() => addQuestionInEditModal('MENJODOHKAN')}
                    className="px-2.5 py-1.5 rounded-xl bg-teal-50 text-teal-700 text-xs font-bold hover:bg-teal-100"
                  >
                    + Menjodohkan
                  </button>
                  <button
                    type="button"
                    onClick={() => addQuestionInEditModal('ESAI')}
                    className="px-2.5 py-1.5 rounded-xl bg-purple-50 text-purple-700 text-xs font-bold hover:bg-purple-100"
                  >
                    + Esai
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                {editingExam.questions.map((q, idx) => {
                  const badge = getQuestionTypeBadge(q.type);
                  return (
                    <div key={q.id || idx} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${badge.cls}`}>
                          Soal #{idx + 1} • {badge.label}
                        </span>

                        <div className="flex items-center gap-2">
                          <label className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer inline-flex items-center gap-1.5">
                            <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
                            <span>{q.image ? 'Ganti Gambar' : '+ Upload Gambar'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleEditQuestionImageUpload(idx, e.target.files[0])}
                              className="hidden"
                            />
                          </label>

                          <label className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer inline-flex items-center gap-1.5">
                            <Volume2 className="w-3.5 h-3.5 text-purple-600" />
                            <span>{q.audio ? 'Ganti Audio' : '+ Audio'}</span>
                            <input
                              type="file"
                              accept="audio/*"
                              onChange={(e) => handleEditQuestionAudioUpload(idx, e.target.files[0])}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => handleEditQuestionAudioUrl(idx)}
                            title="Tempel Link URL Audio Eksternal"
                            className="px-2 py-1 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                          >
                            <LinkIcon className="w-3.5 h-3.5 text-purple-600" />
                            <span>URL Audio</span>
                          </button>

                          <label className="text-xs text-slate-500">Bobot:</label>
                          <input
                            type="number"
                            value={q.points}
                            onChange={(e) => {
                              const updated = [...editingExam.questions];
                              updated[idx].points = Number(e.target.value);
                              setEditingExam({ ...editingExam, questions: updated });
                            }}
                            className="w-14 px-2 py-1 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                          />

                          <button
                            type="button"
                            onClick={() => {
                              const filtered = editingExam.questions.filter((_, i) => i !== idx);
                              setEditingExam({ ...editingExam, questions: filtered });
                            }}
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg"
                            title="Hapus Soal Ini"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {q.image && (
                        <div className="relative inline-block bg-white p-2 rounded-xl border border-slate-200">
                          <img
                            src={q.image}
                            alt={`Gambar Soal ${idx + 1}`}
                            className="max-h-48 rounded-lg object-contain"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const updated = [...editingExam.questions];
                              updated[idx].image = null;
                              setEditingExam({ ...editingExam, questions: updated });
                            }}
                            className="absolute -top-2 -right-2 bg-rose-600 text-white rounded-full p-1 shadow hover:bg-rose-700"
                            title="Hapus Gambar"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      {q.audio && (
                        <div className="bg-purple-50/70 border border-purple-200 p-3 rounded-xl flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                            <Volume2 className="w-4 h-4 text-purple-700 shrink-0" />
                            <audio controls src={q.audio} className="h-8 w-full max-w-xs" />
                          </div>
                          <div className="flex items-center gap-2">
                            <label className="text-[11px] font-bold text-purple-900">Batas Putar:</label>
                            <select
                              value={q.audioMaxPlays || 0}
                              onChange={(e) => {
                                const updated = [...editingExam.questions];
                                updated[idx].audioMaxPlays = Number(e.target.value);
                                setEditingExam({ ...editingExam, questions: updated });
                              }}
                              className="px-2 py-1 rounded-lg border border-purple-300 bg-white text-xs font-bold text-purple-950"
                            >
                              <option value={0}>Bebas (Unlimited)</option>
                              <option value={1}>Maks 1x Putar</option>
                              <option value={2}>Maks 2x Putar</option>
                              <option value={3}>Maks 3x Putar</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                const updated = [...editingExam.questions];
                                updated[idx].audio = null;
                                setEditingExam({ ...editingExam, questions: updated });
                              }}
                              className="p-1 text-rose-600 hover:bg-rose-100 rounded-lg"
                              title="Hapus Audio"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      )}

                      {renderQuestionEditorFields(q, idx, editingExam.questions, (newQs) =>
                        setEditingExam({ ...editingExam, questions: newQs })
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingExam(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm font-semibold text-slate-600"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs sm:text-sm font-bold"
              >
                {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan Soal'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL RAPOR CAPAIAN UJIAN PER SISWA */}
      {reportSub && activeExamObj && (() => {
        const stu = users.find((u) => u.id === reportSub.student_id);
        const autoQuestions = activeExamObj.questions.filter((q) => q.type !== 'ESAI');
        const essayQuestions = activeExamObj.questions.filter((q) => q.type === 'ESAI');
        const fullCorrectAutoCount = autoQuestions.filter(
          (q) => calculateAutoQuestionScore(q, reportSub.answers?.[q.id]) === (Number(q.points) || 10)
        ).length;
        const isPassed = (reportSub.total_score ?? 0) >= 75;

        return (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-6">
            <div className="bg-white w-full max-w-2xl max-h-[90vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden">
              <div className="p-5 bg-indigo-950 text-white flex items-center justify-between">
                <div>
                  <span className="text-[11px] uppercase tracking-wider font-bold text-indigo-300">
                    Rapor Capaian Hasil Ujian
                  </span>
                  <h3 className="font-bold text-lg">{stu?.name || 'Siswa'}</h3>
                  <p className="text-xs text-indigo-200">
                    {stu?.username} • Kelas {stu?.class_name || '-'} • {activeExamObj.title}
                  </p>
                </div>
                <button
                  onClick={() => setReportSub(null)}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
                >
                  <XCircle className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-4 flex-1">
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase">Status Capaian</p>
                    <span
                      className={`inline-block mt-1 px-3 py-1 rounded-full text-xs font-extrabold ${
                        isPassed ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {isPassed ? '✓ TUNTAS (MEMENUHI KKM)' : '✗ BELUM TUNTAS / REMEDIAL'}
                    </span>
                    <p className="text-xs text-slate-500 mt-2">
                      Dikumpulkan: {reportSub.submitted_at ? new Date(reportSub.submitted_at).toLocaleString('id-ID') : '-'}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-bold text-slate-500 uppercase">Nilai Akhir</span>
                    <p className="text-4xl font-extrabold text-indigo-700">{reportSub.total_score ?? 0}</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100">
                    <p className="text-[11px] font-semibold text-emerald-700">Soal Otomatis Sempurna</p>
                    <p className="text-lg font-extrabold text-emerald-800">
                      {fullCorrectAutoCount} / {autoQuestions.length}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-100">
                    <p className="text-[11px] font-semibold text-indigo-700">Poin Otomatis / Esai</p>
                    <p className="text-sm font-extrabold text-indigo-800 mt-1">
                      {Number((reportSub.pg_score || 0).toFixed(2))} / {reportSub.essay_score || 0}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-100">
                    <p className="text-[11px] font-semibold text-amber-700">Pelanggaran</p>
                    <p className="text-lg font-extrabold text-amber-800">{reportSub.violations?.length || 0}x</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase text-slate-500">Analisis Jawaban Per Butir Soal</h4>
                  <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                    {activeExamObj.questions.map((q, idx) => {
                      const ans = reportSub.answers?.[q.id];
                      const earned = calculateAutoQuestionScore(q, ans);
                      const isFullCorrect = earned === (Number(q.points) || 10);

                      return (
                        <div key={q.id} className="p-3 text-xs flex items-start justify-between gap-3 bg-white">
                          <div className="space-y-1.5">
                            <p className="font-semibold text-slate-800">
                              <span className="text-indigo-600 font-bold mr-1">#{idx + 1}</span> {q.question}
                            </p>
                            {q.image && (
                              <img src={q.image} alt={`Soal ${idx + 1}`} className="max-h-28 rounded-lg border border-slate-200" />
                            )}
                            <p className="text-slate-500">
                              Jawaban Siswa: <b className="text-slate-700">{formatAnswerSummary(q, ans)}</b>
                            </p>
                          </div>
                          {q.type === 'ESAI' ? (
                            <span className="px-2.5 py-1 rounded-lg font-bold shrink-0 bg-purple-100 text-purple-700">
                              Skor: {reportSub.answers?.[`score_${q.id}`] ?? 0}/{q.points}
                            </span>
                          ) : q.type === 'MENJODOHKAN' ? (
                            <span
                              className={`px-2.5 py-1 rounded-lg font-bold shrink-0 ${
                                isFullCorrect ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {earned} / {q.points} Poin
                            </span>
                          ) : (
                            <span
                              className={`px-2.5 py-1 rounded-lg font-bold shrink-0 ${
                                isFullCorrect ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {isFullCorrect ? 'Benar' : `Salah (${q.correctAnswer})`}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap justify-between gap-2">
                <button
                  onClick={() => printSingleStudentReport(reportSub)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  <span>Cetak Rapor Siswa (PDF)</span>
                </button>
                <div className="flex gap-2">
                  {essayQuestions.length > 0 && (
                    <button
                      onClick={() => {
                        const target = reportSub;
                        setReportSub(null);
                        openGradingModal(target);
                      }}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                    >
                      Koreksi Esai
                    </button>
                  )}
                  <button
                    onClick={() => setReportSub(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-600 hover:bg-slate-100"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL DETAIL PER SISWA & INPUT NILAI ESAI */}
      {gradingSub && activeExamObj && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white w-full max-w-2xl max-h-[90vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden">
            <div className="p-5 bg-indigo-950 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">
                  Lembar Jawaban: {users.find((u) => u.id === gradingSub.student_id)?.name}
                </h3>
                <p className="text-xs text-indigo-300">{activeExamObj.title}</p>
              </div>
              <button onClick={() => setGradingSub(null)} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {activeExamObj.questions.map((q, idx) => {
                const rawAns = gradingSub.answers?.[q.id];
                const earned = calculateAutoQuestionScore(q, rawAns);
                const isFullCorrect = earned === (Number(q.points) || 10);

                return (
                  <div key={q.id} className="p-4 rounded-2xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-500">
                        Soal #{idx + 1} ({q.type}) • Bobot {q.points} Poin
                      </span>
                      {q.type !== 'ESAI' && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                            isFullCorrect ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          Skor Otomatis: {earned}/{q.points}
                        </span>
                      )}
                    </div>
                    {q.image && (
                      <img src={q.image} alt={`Soal ${idx + 1}`} className="max-h-36 rounded-xl border border-slate-200" />
                    )}
                    <p className="text-sm font-medium text-slate-800">{q.question}</p>

                    <div className="bg-slate-50 p-3 rounded-xl text-xs text-slate-700">
                      <span className="font-bold block text-slate-500 mb-1">Jawaban Siswa:</span>
                      {formatAnswerSummary(q, rawAns)}
                    </div>

                    {q.type === 'ESAI' && (
                      <div className="pt-2 flex items-center justify-between gap-3 border-t border-slate-100">
                        <label className="text-xs font-bold text-indigo-700">
                          Beri Skor Esai (Maksimal {q.points} Poin):
                        </label>
                        <input
                          type="number"
                          min="0"
                          max={q.points}
                          value={essayScoresInput[q.id] ?? 0}
                          onChange={(e) =>
                            setEssayScoresInput({ ...essayScoresInput, [q.id]: Number(e.target.value) })
                          }
                          className="w-24 px-3 py-1.5 rounded-xl border-2 border-indigo-300 font-bold text-sm text-center"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-3">
              <button
                onClick={() => setGradingSub(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600"
              >
                Tutup
              </button>
              <button
                onClick={saveEssayGrades}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold"
              >
                Simpan Nilai Akhir
              </button>
            </div>
          </div>
        </div>
      )}

      {cloningExam && (
        <CloneExamModal
          sourceExam={cloningExam}
          onClose={() => setCloningExam(null)}
          refreshData={refreshData}
          showToast={showToast}
        />
      )}
    </div>
  );
}

// ============================================================================
// 4. DASHBOARD SISWA (Daftar Ujian Sesuai Kelas, Input Token, Riwayat & Laporan)
// ============================================================================
function StudentDashboard({ currentUser, exams, submissions, onStartExam, showToast }) {
  const [tokenModalExam, setTokenModalExam] = useState(null);
  const [inputToken, setInputToken] = useState('');
  const [activeSessionsMap, setActiveSessionsMap] = useState({});

  const classExams = exams.filter(
    (e) => e.target_class?.toUpperCase() === currentUser.class_name?.toUpperCase()
  );

  // Cek apakah siswa memiliki sesi auto-save yang sedang berjalan (terputus sinyal/browser tertutup)
  useEffect(() => {
    const checkSavedSessions = async () => {
      if (!currentUser?.id) return;
      const { data } = await supabase
        .from('exam_sessions')
        .select('*')
        .eq('student_id', currentUser.id)
        .eq('status', 'working');

      if (data) {
        const map = {};
        data.forEach((s) => {
          map[s.exam_id] = s;
        });
        setActiveSessionsMap(map);
      }
    };
    checkSavedSessions();
  }, [currentUser?.id, exams]);

  const handleVerifyToken = (e) => {
    e.preventDefault();
    if (!tokenModalExam) return;

    if (inputToken.trim().toUpperCase() !== tokenModalExam.token.toUpperCase()) {
      showToast('Token ujian salah! Periksa kembali kode dari pengawas.', 'error');
      return;
    }

    try {
      const elem = document.documentElement;
      if (elem.requestFullscreen) elem.requestFullscreen();
      else if (elem.webkitRequestFullscreen) elem.webkitRequestFullscreen();
    } catch (err) {}

    const examToStart = tokenModalExam;
    setTokenModalExam(null);
    setInputToken('');
    onStartExam(examToStart);
  };

  return (
    <div className="space-y-6">
      <div className="bg-indigo-900 text-white p-5 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="px-3 py-1 bg-indigo-700 rounded-full text-xs font-bold">
            Kelas {currentUser.class_name || 'Umum'}
          </span>
          <h2 className="text-xl font-bold mt-2">Halo, {currentUser.name}</h2>
          <p className="text-xs text-indigo-200 mt-1">
            Jawaban Anda tersimpan otomatis ke server setiap saat. Tetap tenang jika koneksi sempat terganggu.
          </p>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="font-bold text-slate-800 text-base">Daftar Ujian Kelas Anda</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {classExams.map((ex) => {
            const mySub = submissions.find((s) => s.exam_id === ex.id && s.student_id === currentUser.id);
            const savedSess = activeSessionsMap[ex.id];
            const hasEssay = ex.questions?.some((q) => q.type === 'ESAI');
            const canTakeExam = !mySub || (mySub.status === 'terminated' && mySub.allow_retake);

            return (
              <div key={ex.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-600 uppercase">{ex.subject}</span>
                    <span className="text-xs text-slate-500 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> {ex.duration_minutes} Menit
                    </span>
                  </div>
                  <h4 className="font-bold text-lg text-slate-800 mt-1">{ex.title}</h4>
                  <p className="text-xs text-slate-500 mt-1">{ex.questions?.length || 0} Butir Soal</p>
                </div>

                {canTakeExam && savedSess && savedSess.answered_count > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold">☁️ Sesi Auto-Save Ditemukan</p>
                      <p className="text-[11px]">
                        {savedSess.answered_count} dari {ex.questions?.length || 0} soal terjawab siap dilanjutkan.
                      </p>
                    </div>
                  </div>
                )}

                {mySub && (
                  <div
                    className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                      mySub.status === 'terminated'
                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                        : 'bg-slate-50 border-slate-200 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold">
                        {mySub.status === 'terminated' ? '⛔ Ujian Dihentikan Paksa' : '✅ Ujian Selesai'}
                      </span>
                      <span className="text-base font-extrabold text-indigo-700">Nilai: {mySub.total_score}</span>
                    </div>

                    {mySub.status === 'terminated' && (
                      <p className="text-[11px] text-rose-700 font-medium">
                        Alasan: {mySub.termination_reason}
                      </p>
                    )}

                    <div className="pt-1 flex items-center justify-between text-[11px]">
                      {!hasEssay ? (
                        <span className="text-emerald-700 font-semibold">Nilai Final (Koreksi Otomatis)</span>
                      ) : mySub.is_essay_graded ? (
                        <span className="text-emerald-700 font-semibold">✓ Esai Sudah Diperiksa Guru</span>
                      ) : (
                        <span className="text-amber-700 font-bold">⏳ Nilai Sementara (Esai Belum Diperiksa)</span>
                      )}
                    </div>
                  </div>
                )}

                {canTakeExam ? (
                  <button
                    onClick={() => setTokenModalExam(ex)}
                    className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-xl flex items-center justify-center gap-2 transition"
                  >
                    <Play className="w-4 h-4" />
                    <span>
                      {mySub?.allow_retake
                        ? 'Kerjakan Ujian Ulang (Diizinkan Admin)'
                        : savedSess && savedSess.answered_count > 0
                        ? 'Lanjutkan Ujian (Auto-Save)'
                        : 'Mulai Kerjakan Ujian'}
                    </span>
                  </button>
                ) : (
                  <div className="w-full py-2.5 bg-slate-100 text-slate-500 text-xs font-bold rounded-xl text-center">
                    {mySub?.status === 'terminated'
                      ? 'Terkunci Permanen (Hubungi Admin untuk Izin Ulang)'
                      : 'Anda Sudah Menyelesaikan Ujian Ini'}
                  </div>
                )}
              </div>
            );
          })}

          {classExams.length === 0 && (
            <div className="col-span-full bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-500 text-sm">
              Belum ada jadwal ujian untuk kelas <b>{currentUser.class_name}</b>.
            </div>
          )}
        </div>
      </div>

      {/* Modal Input Token Ujian */}
      {tokenModalExam && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleVerifyToken} className="bg-white w-full max-w-sm rounded-3xl p-6 space-y-4 shadow-2xl">
            <div className="text-center">
              <div className="w-12 h-12 bg-amber-100 text-amber-700 rounded-2xl flex items-center justify-center mx-auto mb-3">
                <Key className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-lg text-slate-800">Masukkan Token Ujian</h3>
              <p className="text-xs text-slate-500 mt-1">{tokenModalExam.title}</p>
            </div>

            <input
              type="text"
              maxLength={6}
              required
              autoFocus
              value={inputToken}
              onChange={(e) => setInputToken(e.target.value.toUpperCase())}
              placeholder="XXXXXX"
              className="w-full py-3 text-center font-mono text-2xl font-extrabold tracking-[0.4em] uppercase rounded-2xl border-2 border-indigo-300 focus:border-indigo-600 outline-none"
            />

            <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl text-[11px] text-amber-900 space-y-1">
              <p className="font-bold">⚠️ Aturan Ketertiban Ujian:</p>
              <p>• Layar otomatis masuk mode <b>Fullscreen</b>.</p>
              <p>• Dilarang pindah tab, keluar aplikasi, split-screen, atau copy-paste.</p>
              <p>• <b>3x Peringatan = Ujian Dihentikan Paksa!</b></p>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setTokenModalExam(null);
                  setInputToken('');
                }}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-600"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
              >
                Masuk Ruang Ujian
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// KOMPONEN KHUSUS: SOAL MENJODOHKAN TARIK GARIS (KIRI = SOAL, KANAN = JAWABAN)
// ============================================================================
function LineMatchingCanvas({ question, leftAnswerPool, valueObj = {}, onChange }) {
  const containerRef = useRef(null);
  const leftDotRefs = useRef([]);
  const rightDotRefs = useRef([]);

  const [lines, setLines] = useState([]);
  const [draggingLeftIdx, setDraggingLeftIdx] = useState(null);
  const [pointerPos, setPointerPos] = useState(null);
  const [selectedLeftIdx, setSelectedLeftIdx] = useState(null);

  const pairs = question.pairs || [];
  const rightAnswerPool = leftAnswerPool;
  const LINE_COLORS = ['#0d9488', '#4f46e5', '#d97706', '#db2777', '#059669', '#7c3aed', '#2563eb', '#e11d48'];

  const recalculateLines = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    const newLines = [];

    pairs.forEach((_, leftIdx) => {
      const chosenRightText = valueObj[leftIdx];
      if (!chosenRightText) return;
      const rightIdx = rightAnswerPool.findIndex((txt) => txt === chosenRightText);
      if (rightIdx === -1) return;

      const leftEl = leftDotRefs.current[leftIdx];
      const rightEl = rightDotRefs.current[rightIdx];
      if (leftEl && rightEl) {
        const lRect = leftEl.getBoundingClientRect();
        const rRect = rightEl.getBoundingClientRect();
        newLines.push({
          leftIdx,
          rightIdx,
          x1: lRect.left + lRect.width / 2 - cRect.left,
          y1: lRect.top + lRect.height / 2 - cRect.top,
          x2: rRect.left + rRect.width / 2 - cRect.left,
          y2: rRect.top + rRect.height / 2 - cRect.top,
          color: LINE_COLORS[leftIdx % LINE_COLORS.length],
        });
      }
    });

    setLines(newLines);
  }, [pairs, valueObj, rightAnswerPool]);

  useEffect(() => {
    recalculateLines();
    window.addEventListener('resize', recalculateLines);
    return () => window.removeEventListener('resize', recalculateLines);
  }, [recalculateLines]);

  useEffect(() => {
    if (draggingLeftIdx === null) return;

    const handleGlobalMove = (e) => {
      if (!containerRef.current) return;
      const cRect = containerRef.current.getBoundingClientRect();
      setPointerPos({
        x: e.clientX - cRect.left,
        y: e.clientY - cRect.top,
      });
    };

    const handleGlobalUp = (e) => {
      const hitEl = document.elementFromPoint(e.clientX, e.clientY);
      const rightCard = hitEl?.closest('[data-right-idx]');
      if (rightCard) {
        const rightIdx = Number(rightCard.getAttribute('data-right-idx'));
        const chosenText = rightAnswerPool[rightIdx];
        if (chosenText) {
          onChange({ ...valueObj, [draggingLeftIdx]: chosenText });
          setSelectedLeftIdx(null);
        }
      }
      setDraggingLeftIdx(null);
      setPointerPos(null);
    };

    window.addEventListener('pointermove', handleGlobalMove);
    window.addEventListener('pointerup', handleGlobalUp);
    window.addEventListener('pointercancel', handleGlobalUp);

    return () => {
      window.removeEventListener('pointermove', handleGlobalMove);
      window.removeEventListener('pointerup', handleGlobalUp);
      window.removeEventListener('pointercancel', handleGlobalUp);
    };
  }, [draggingLeftIdx, rightAnswerPool, onChange, valueObj]);

  const startDragFromLeftDot = (e, leftIdx) => {
    e.stopPropagation();
    const container = containerRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    setDraggingLeftIdx(leftIdx);
    setSelectedLeftIdx(leftIdx);
    setPointerPos({
      x: e.clientX - cRect.left,
      y: e.clientY - cRect.top,
    });
  };

  const handleLeftItemClick = (leftIdx) => {
    setSelectedLeftIdx((prev) => (prev === leftIdx ? null : leftIdx));
  };

  const handleRightItemClick = (rightIdx) => {
    if (selectedLeftIdx === null) return;
    const chosenText = rightAnswerPool[rightIdx];
    onChange({ ...valueObj, [selectedLeftIdx]: chosenText });
    setSelectedLeftIdx(null);
  };

  const removeConnection = (leftIdx) => {
    const updated = { ...valueObj };
    delete updated[leftIdx];
    onChange(updated);
  };

  let activeDragStart = null;
  if (draggingLeftIdx !== null && containerRef.current && leftDotRefs.current[draggingLeftIdx]) {
    const cRect = containerRef.current.getBoundingClientRect();
    const lRect = leftDotRefs.current[draggingLeftIdx].getBoundingClientRect();
    activeDragStart = {
      x: lRect.left + lRect.width / 2 - cRect.left,
      y: lRect.top + lRect.height / 2 - cRect.top,
    };
  }

  return (
    <div className="space-y-3 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-teal-50/80 border border-teal-200 px-3.5 py-2.5 rounded-xl text-xs text-teal-900">
        <span>
          💡 <b>Cara Menjawab:</b> Seret <b>titik bulat</b> dari Pernyataan (Kiri) ke Jawaban (Kanan), atau cukup <b>ketuk kotak Pernyataan lalu ketuk kotak Jawaban</b>.
        </span>
        {Object.keys(valueObj).length > 0 && (
          <button
            type="button"
            onClick={() => onChange({})}
            className="px-2.5 py-1 bg-white border border-teal-300 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 rounded-lg font-bold inline-flex items-center gap-1 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Garis</span>
          </button>
        )}
      </div>

      <div
        ref={containerRef}
        className="relative grid grid-cols-2 gap-10 sm:gap-24 py-2 px-1"
      >
        <svg className="absolute inset-0 w-full h-full pointer-events-none z-10 overflow-visible">
          {lines.map((ln) => (
            <g
              key={ln.leftIdx}
              onClick={() => removeConnection(ln.leftIdx)}
              className="pointer-events-auto cursor-pointer group"
            >
              <line x1={ln.x1} y1={ln.y1} x2={ln.x2} y2={ln.y2} stroke="transparent" strokeWidth="18" />
              <line
                x1={ln.x1}
                y1={ln.y1}
                x2={ln.x2}
                y2={ln.y2}
                stroke={ln.color}
                strokeWidth="3.5"
                strokeLinecap="round"
                className="group-hover:stroke-rose-600 transition-colors"
              />
            </g>
          ))}

          {activeDragStart && pointerPos && (
            <line
              x1={activeDragStart.x}
              y1={activeDragStart.y}
              x2={pointerPos.x}
              y2={pointerPos.y}
              stroke="#0d9488"
              strokeWidth="3"
              strokeDasharray="6 4"
              strokeLinecap="round"
            />
          )}
        </svg>

        {/* KOLOM KIRI: PERNYATAAN / SOAL */}
        <div className="space-y-3 z-20">
          <div className="text-center text-[11px] font-extrabold uppercase tracking-wider text-teal-700 bg-teal-50 py-1.5 rounded-lg border border-teal-100">
            Pernyataan / Soal
          </div>
          {pairs.map((pair, lIdx) => {
            const isConnected = Boolean(valueObj[lIdx]);
            const isSelected = selectedLeftIdx === lIdx || draggingLeftIdx === lIdx;
            const color = LINE_COLORS[lIdx % LINE_COLORS.length];

            return (
              <div
                key={lIdx}
                onClick={() => handleLeftItemClick(lIdx)}
                style={isConnected ? { borderColor: color } : undefined}
                className={`relative p-3 sm:p-3.5 pr-5 rounded-2xl border-2 bg-white shadow-sm transition cursor-pointer flex items-center min-h-[56px] ${
                  isSelected
                    ? 'border-teal-600 bg-teal-50 ring-2 ring-teal-200'
                    : isConnected
                    ? 'bg-slate-50/90'
                    : 'border-slate-200 hover:border-teal-400'
                }`}
              >
                <span className="text-xs sm:text-sm font-semibold text-slate-800 leading-snug">{pair.left}</span>

                <div
                  onPointerDown={(e) => startDragFromLeftDot(e, lIdx)}
                  className="absolute -right-[22px] top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing z-30"
                  title="Tarik garis dari titik ini"
                >
                  <span
                    ref={(el) => (leftDotRefs.current[lIdx] = el)}
                    style={isConnected ? { backgroundColor: color, borderColor: color } : undefined}
                    className={`w-4 h-4 rounded-full border-2 bg-white shadow-sm transition ${
                      isSelected ? 'border-teal-600 bg-teal-600 scale-125' : !isConnected ? 'border-teal-600' : ''
                    }`}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* KOLOM KANAN: PILIHAN JAWABAN */}
        <div className="space-y-3 z-20">
          <div className="text-center text-[11px] font-extrabold uppercase tracking-wider text-indigo-700 bg-indigo-50 py-1.5 rounded-lg border border-indigo-100">
            Pilihan Jawaban
          </div>
          {rightAnswerPool.map((ansText, rIdx) => {
            const matchedLine = lines.find((l) => l.rightIdx === rIdx);
            const isTargetHint = selectedLeftIdx !== null || draggingLeftIdx !== null;

            return (
              <div
                key={rIdx}
                data-right-idx={rIdx}
                onClick={() => handleRightItemClick(rIdx)}
                style={matchedLine ? { borderColor: matchedLine.color } : undefined}
                className={`relative p-3 sm:p-3.5 pl-5 rounded-2xl border-2 bg-white shadow-sm transition cursor-pointer flex items-center min-h-[56px] ${
                  matchedLine
                    ? 'bg-slate-50/90'
                    : isTargetHint
                    ? 'border-dashed border-indigo-400 hover:bg-indigo-50/60'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <span
                  ref={(el) => (rightDotRefs.current[rIdx] = el)}
                  style={matchedLine ? { backgroundColor: matchedLine.color, borderColor: matchedLine.color } : undefined}
                  className={`absolute -left-[9px] top-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 bg-white shadow-sm transition z-30 ${
                    matchedLine ? 'scale-110' : 'border-indigo-500'
                  }`}
                />

                <span className="text-xs sm:text-sm font-semibold text-slate-800 leading-snug">{ansText}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 5. RUANG UJIAN ANTI-NYONTEK FULLSCREEN + AUTO-SAVE + SINKRON TAMBAHAN WAKTU
// ============================================================================
function StudentExamRoom({ exam, student, onFinish, showToast }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [timeLeft, setTimeLeft] = useState((exam.duration_minutes || 60) * 60);
  const [violations, setViolations] = useState([]);
  const [warningModal, setWarningModal] = useState(null);
  const [finalReport, setFinalReport] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // State khusus Auto-Save & Extra Time
  const [saveStatus, setSaveStatus] = useState('saved'); // 'saving' | 'saved' | 'error'
  const [sessionReady, setSessionReady] = useState(false);
  const [failedSubmitPayload, setFailedSubmitPayload] = useState(null);
  const extraMinutesRef = useRef(0);

  const [shuffledMatchingOptions] = useState(() => {
    const map = {};
    (exam.questions || []).forEach((q) => {
      if (q.type === 'MENJODOHKAN' && Array.isArray(q.pairs)) {
        const rights = q.pairs.map((p) => p.right);
        for (let i = rights.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [rights[i], rights[j]] = [rights[j], rights[i]];
        }
        map[q.id] = rights;
      }
    });
    return map;
  });

  const isFinishedRef = useRef(false);
  const violationsRef = useRef([]);
  const answersRef = useRef({});
  const timeLeftRef = useRef((exam.duration_minutes || 60) * 60);
  const lastViolationTimeRef = useRef(0);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    timeLeftRef.current = timeLeft;
  }, [timeLeft]);

  const countAnswered = useCallback(
    (ansObj) => {
      return (exam.questions || []).filter((q) => {
        const ans = ansObj[q.id];
        if (!ans) return false;
        if (q.type === 'MENJODOHKAN' || (q.type === 'BS' && typeof ans === 'object')) {
          return Object.values(ans).some((v) => Boolean(v));
        }
        return String(ans).trim().length > 0;
      }).length;
    },
    [exam.questions]
  );

  // Simpan progres ke tabel exam_sessions (Auto-Save)
  // Simpan progres jawaban ke tabel exam_sessions (HANYA dipanggil saat jawaban berubah, TANPA menimpa extra_minutes)
  const syncAutoSave = useCallback(
    async (latestAnswers = answersRef.current, latestSeconds = timeLeftRef.current) => {
      if (isFinishedRef.current) return;
      setSaveStatus('saving');
      try {
        const answeredCount = countAnswered(latestAnswers);
        // Backup lokal instan di perangkat siswa
        localStorage.setItem(
          `ujianguard_backup_${exam.id}_${student.id}`,
          JSON.stringify({ answers: latestAnswers, remaining_seconds: latestSeconds })
        );

        const { error } = await supabase
          .from('exam_sessions')
          .update({
            answers: latestAnswers,
            answered_count: answeredCount,
            remaining_seconds: latestSeconds,
            status: 'working',
            last_active: new Date().toISOString(),
          })
          .eq('exam_id', exam.id)
          .eq('student_id', student.id);

        if (error) {
          setSaveStatus('error');
        } else {
          setSaveStatus('saved');
        }
      } catch (err) {
        setSaveStatus('error');
      }
    },
    [countAnswered, exam.id, student.id]
  );

  // Heartbeat ringan (16–22 detik acak agar 500 siswa tidak menembak DB di detik yang sama)
  // Hanya cek extra_minutes & update timer/last_active tanpa mengirim ulang JSONB answers
  useEffect(() => {
    if (!sessionReady) return;
    const jitterMs = 16000 + Math.floor(Math.random() * 6000);

    const heartbeat = setInterval(async () => {
      if (isFinishedRef.current) return;

      try {
        const { data } = await supabase
          .from('exam_sessions')
          .select('extra_minutes')
          .eq('exam_id', exam.id)
          .eq('student_id', student.id)
          .maybeSingle();

        let currentSecs = timeLeftRef.current;
        if (data && Number(data.extra_minutes) > extraMinutesRef.current) {
          const addedMins = Number(data.extra_minutes) - extraMinutesRef.current;
          extraMinutesRef.current = Number(data.extra_minutes);
          currentSecs = timeLeftRef.current + addedMins * 60;
          setTimeLeft(currentSecs);
          timeLeftRef.current = currentSecs;
          showToast(`Pengawas menambahkan waktu ujian +${addedMins} menit!`);
        }

        await supabase
          .from('exam_sessions')
          .update({
            remaining_seconds: currentSecs,
            last_active: new Date().toISOString(),
          })
          .eq('exam_id', exam.id)
          .eq('student_id', student.id);
      } catch (e) {}
    }, jitterMs);

    return () => clearInterval(heartbeat);
  }, [sessionReady, exam.id, student.id]);

  // Helper update jawaban + langsung auto-save (debounced 1.5 detik)
  const saveDebounceRef = useRef(null);
  const handleAnswerChange = (newAnswersObj) => {
    setAnswers(newAnswersObj);
    answersRef.current = newAnswersObj;
    setSaveStatus('saving');

    if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current);
    saveDebounceRef.current = setTimeout(() => {
      syncAutoSave(newAnswersObj, timeLeftRef.current);
    }, 1500);
  };

  const retrySubmitPayload = async (payloadToSend) => {
    setSubmitting(true);
    try {
      await supabase
        .from('submissions')
        .delete()
        .eq('exam_id', exam.id)
        .eq('student_id', student.id);

      const { error } = await supabase.from('submissions').insert([payloadToSend]);
      if (error) throw error;

      await supabase
        .from('exam_sessions')
        .update({
          answers: payloadToSend.answers,
          answered_count: countAnswered(payloadToSend.answers),
          remaining_seconds: 0,
          status: payloadToSend.status === 'terminated' ? 'kicked' : 'submitted',
          last_active: new Date().toISOString(),
        })
        .eq('exam_id', exam.id)
        .eq('student_id', student.id);

      localStorage.removeItem(`ujianguard_backup_${exam.id}_${student.id}`);
      setFailedSubmitPayload(null);
      setSubmitting(false);
      setFinalReport({
        ...payloadToSend,
        hasEssay: exam.questions.some((q) => q.type === 'ESAI'),
      });
    } catch (err) {
      setSubmitting(false);
      setFailedSubmitPayload(payloadToSend);
      showToast('Koneksi terputus! Jawaban aman tersimpan di HP/Laptop. Klik Kirim Ulang.', 'error');
    }
  };

  const submitExamToDatabase = async (forcedReason = null, latestViolations = violationsRef.current) => {
    if (isFinishedRef.current) return;
    isFinishedRef.current = true;
    setSubmitting(true);

    try {
      if (document.fullscreenElement) await document.exitFullscreen();
    } catch (e) {}

    let autoEarned = 0;
    let totalMaxPoints = 0;
    let hasEssay = false;

    exam.questions.forEach((q) => {
      const pts = Number(q.points) || 10;
      totalMaxPoints += pts;
      if (q.type === 'ESAI') {
        hasEssay = true;
      } else {
        autoEarned += calculateAutoQuestionScore(q, answersRef.current[q.id]);
      }
    });

    const initialPercentage = totalMaxPoints > 0 ? Math.round((autoEarned / totalMaxPoints) * 100) : 0;

    const payload = {
      exam_id: exam.id,
      student_id: student.id,
      answers: answersRef.current,
      pg_score: Number(autoEarned.toFixed(2)),
      essay_score: 0,
      total_score: initialPercentage,
      is_essay_graded: !hasEssay,
      status: forcedReason ? 'terminated' : 'completed',
      termination_reason: forcedReason,
      violations: latestViolations,
      allow_retake: false,
      submitted_at: new Date().toISOString(),
    };

    localStorage.setItem(`ujianguard_final_${exam.id}_${student.id}`, JSON.stringify(payload));
    await retrySubmitPayload(payload);
  };


  const triggerViolation = (reason) => {
    if (isFinishedRef.current) return;
    const now = Date.now();
    if (now - lastViolationTimeRef.current < 1500) return;
    lastViolationTimeRef.current = now;

    const timeStr = new Date().toLocaleTimeString('id-ID');
    const updatedViolations = [...violationsRef.current, { time: timeStr, reason }];
    violationsRef.current = updatedViolations;
    setViolations(updatedViolations);

    if (updatedViolations.length >= 3) {
      const stopMsg = `Ujian dihentikan paksa setelah 3x pelanggaran. Pelanggaran terakhir: ${reason}`;
      submitExamToDatabase(stopMsg, updatedViolations);
    } else {
      setWarningModal({
        count: updatedViolations.length,
        reason,
      });
    }
  };

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        triggerViolation('Meninggalkan halaman/tab ujian atau membuka aplikasi lain');
      }
    };
    const handleWindowBlur = () => {
      triggerViolation('Layar ujian kehilangan fokus (membuka jendela/notifikasi lain)');
    };
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement && !isFinishedRef.current) {
        triggerViolation('Keluar dari mode layar penuh (Fullscreen)');
      }
    };
    const handlePaste = (e) => {
      e.preventDefault();
      triggerViolation('Mencoba melakukan Tempel (Paste) teks');
    };
    const handleCopyCut = (e) => {
      e.preventDefault();
      triggerViolation('Mencoba menyalin (Copy/Cut) soal ujian');
    };
    const handleContextMenu = (e) => {
      e.preventDefault();
    };
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'a', 'p', 's', 'u'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        triggerViolation(`Menekan tombol pintasan terlarang (Ctrl+${e.key.toUpperCase()})`);
      }
      if (e.key === 'PrintScreen' || e.key === 'F12') {
        e.preventDefault();
        triggerViolation('Mencoba mengambil tangkapan layar / membuka DevTools');
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('paste', handlePaste);
    document.addEventListener('copy', handleCopyCut);
    document.addEventListener('cut', handleCopyCut);
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('paste', handlePaste);
      document.removeEventListener('copy', handleCopyCut);
      document.removeEventListener('cut', handleCopyCut);
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      if (isFinishedRef.current) return;
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          submitExamToDatabase(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTimer = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const reEnterFullscreen = () => {
    try {
      const elem = document.documentElement;
      if (elem.requestFullscreen) elem.requestFullscreen();
      else if (elem.webkitRequestFullscreen) elem.webkitRequestFullscreen();
    } catch (e) {}
    setWarningModal(null);
  };

  const isQuestionAnswered = (q) => {
    const ans = answers[q.id];
    if (!ans) return false;
    if (q.type === 'MENJODOHKAN' || (q.type === 'BS' && typeof ans === 'object')) {
      return Object.values(ans).some((v) => Boolean(v));
    }
    return String(ans).trim().length > 0;
  };

if (failedSubmitPayload) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white w-full max-w-md rounded-3xl p-6 text-center space-y-4 shadow-2xl border-4 border-amber-500">
          <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto">
            <WifiOff className="w-9 h-9" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-900">Koneksi Internet Terputus!</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Jangan tutup halaman ini. Seluruh jawaban Anda sudah diamankan di perangkat ini dan siap dikirim begitu sinyal kembali stabil.
          </p>
          <button
            type="button"
            disabled={submitting}
            onClick={() => retrySubmitPayload(failedSubmitPayload)}
            className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white font-bold rounded-xl text-sm shadow-lg"
          >
            {submitting ? 'Mencoba Mengirim...' : '🔄 Kirim Ulang Jawaban Sekarang'}
          </button>
        </div>
      </div>
    );
  }

  if (finalReport) {
    const isTerminated = finalReport.status === 'terminated';
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl">
          <div className={`p-6 text-center text-white ${isTerminated ? 'bg-rose-600' : 'bg-emerald-600'}`}>
            {isTerminated ? (
              <ShieldAlert className="w-14 h-14 mx-auto mb-2" />
            ) : (
              <CheckCircle2 className="w-14 h-14 mx-auto mb-2" />
            )}
            <h2 className="text-xl font-extrabold">
              {isTerminated ? 'UJIAN DIHENTIKAN PAKSA!' : 'UJIAN TELAH SELESAI'}
            </h2>
            <p className="text-xs opacity-90 mt-1">{exam.title}</p>
          </div>

          <div className="p-6 space-y-4">
            {isTerminated && (
              <div className="bg-rose-50 border border-rose-200 p-3.5 rounded-2xl text-xs text-rose-900 space-y-1">
                <p className="font-bold">Alasan Penghentian:</p>
                <p>{finalReport.termination_reason}</p>
              </div>
            )}

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-center">
              <span className="text-xs font-bold uppercase text-slate-500">
                {finalReport.hasEssay ? 'Nilai Sementara (Koreksi Otomatis)' : 'Nilai Akhir Anda'}
              </span>
              <p className="text-4xl font-extrabold text-indigo-700 mt-1">{finalReport.total_score}</p>
              {finalReport.hasEssay && (
                <p className="text-[11px] text-amber-700 font-semibold mt-1">
                  *Soal esai akan diperiksa manual oleh Guru.
                </p>
              )}
            </div>

            {finalReport.violations.length > 0 && (
              <div className="text-xs text-slate-600 space-y-1">
                <p className="font-bold text-slate-700">Catatan Pelanggaran ({finalReport.violations.length}x):</p>
                <ul className="list-disc pl-4 space-y-0.5 text-rose-700">
                  {finalReport.violations.map((v, i) => (
                    <li key={i}>
                      [{v.time}] {v.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <button
              onClick={onFinish}
              className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-sm transition"
            >
              Kembali ke Halaman Utama
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentQuestion = exam.questions[currentIndex];
  const answeredCount = exam.questions.filter((q) => isQuestionAnswered(q)).length;

  let bsGroupStart = currentIndex;
  let bsGroupEnd = currentIndex;
  if (currentQuestion.type === 'BS' && !Array.isArray(currentQuestion.statements)) {
    while (
      bsGroupStart > 0 &&
      exam.questions[bsGroupStart - 1].type === 'BS' &&
      !Array.isArray(exam.questions[bsGroupStart - 1].statements)
    ) {
      bsGroupStart -= 1;
    }
    while (
      bsGroupEnd < exam.questions.length - 1 &&
      exam.questions[bsGroupEnd + 1].type === 'BS' &&
      !Array.isArray(exam.questions[bsGroupEnd + 1].statements)
    ) {
      bsGroupEnd += 1;
    }
  }
  const isGroupedBSTable =
    currentQuestion.type === 'BS' && !Array.isArray(currentQuestion.statements);

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col select-none">
      <header className="bg-slate-900 text-white px-4 py-3 sticky top-0 z-30 shadow-md">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <div>
              <h1 className="font-bold text-sm sm:text-base line-clamp-1">{exam.title}</h1>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span>
                  Pelanggaran: <b className="text-rose-400">{violations.length}/3</b>
                </span>
                <span>•</span>
                {saveStatus === 'saving' ? (
                  <span className="text-amber-300 inline-flex items-center gap-1">
                    <RefreshCw className="w-3 h-3 animate-spin" /> Menyimpan...
                  </span>
                ) : saveStatus === 'error' ? (
                  <span className="text-rose-400 inline-flex items-center gap-1">
                    <WifiOff className="w-3 h-3" /> Offline (Menunggu sinyal)
                  </span>
                ) : (
                  <span className="text-emerald-400 inline-flex items-center gap-1">
                    <Cloud className="w-3 h-3" /> Tersimpan Otomatis
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={reEnterFullscreen}
              title="Aktifkan Layar Penuh"
              className="p-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-slate-300"
            >
              <Maximize className="w-4 h-4" />
            </button>
            <div
              className={`px-3 py-1.5 rounded-xl font-mono font-extrabold text-sm sm:text-base flex items-center gap-1.5 ${
                timeLeft < 300 ? 'bg-rose-600 text-white animate-pulse' : 'bg-indigo-600 text-white'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>{formatTimer(timeLeft)}</span>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto p-3 sm:p-6 space-y-4">
        <div className="bg-white p-3 rounded-2xl border border-slate-200 flex gap-2 overflow-x-auto">
          {exam.questions.map((q, idx) => {
            const answered = isQuestionAnswered(q);
            const isCurrent = isGroupedBSTable
              ? idx >= bsGroupStart && idx <= bsGroupEnd
              : idx === currentIndex;
            return (
              <button
                key={q.id}
                onClick={() => setCurrentIndex(idx)}
                className={`w-9 h-9 rounded-xl font-bold text-xs shrink-0 transition ${
                  isCurrent
                    ? 'bg-indigo-600 text-white ring-2 ring-indigo-300'
                    : answered
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>

        <div className="bg-white p-5 sm:p-7 rounded-3xl border border-slate-200 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <span className="px-3 py-1 bg-indigo-50 text-indigo-700 text-xs font-bold rounded-full">
              {isGroupedBSTable && bsGroupStart !== bsGroupEnd
                ? `Soal Nomor ${bsGroupStart + 1} – ${bsGroupEnd + 1} dari ${exam.questions.length}`
                : `Soal ${currentIndex + 1} dari ${exam.questions.length}`}
            </span>
            <span className="text-xs font-semibold text-slate-400">
              {currentQuestion.type === 'PG'
                ? 'Pilihan Ganda'
                : currentQuestion.type === 'BS'
                ? 'Tabel Benar / Salah'
                : currentQuestion.type === 'MENJODOHKAN'
                ? 'Menjodohkan Tarik Garis'
                : 'Jawaban Uraian / Esai'}
            </span>
          </div>

          {currentQuestion.type === 'PG' && (
            <>
              {currentQuestion.audio && (
                <StudentQuestionAudioPlayer
                  audioSrc={currentQuestion.audio}
                  maxPlays={currentQuestion.audioMaxPlays}
                  playCount={audioPlaysMap[currentQuestion.id] || 0}
                  onPlayIncrement={() =>
                    setAudioPlaysMap((prev) => ({
                      ...prev,
                      [currentQuestion.id]: (prev[currentQuestion.id] || 0) + 1,
                    }))
                  }
                />
              )}
              {currentQuestion.image && (
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 flex justify-center">
                  <img
                    src={currentQuestion.image}
                    alt={`Gambar Soal ${currentIndex + 1}`}
                    className="max-h-72 w-auto rounded-xl object-contain"
                  />
                </div>
              )}
              <p className="text-base sm:text-lg font-medium text-slate-800 leading-relaxed whitespace-pre-line">
                {currentQuestion.question}
              </p>
              <div className="space-y-2.5 pt-2">
                {['A', 'B', 'C', 'D'].map((opt) => {
                  const selected = answers[currentQuestion.id] === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => handleAnswerChange({ ...answers, [currentQuestion.id]: opt })}
                      className={`w-full text-left p-3.5 sm:p-4 rounded-2xl border-2 transition flex items-start gap-3 ${
                        selected
                          ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950'
                          : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                          selected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {opt}
                      </span>
                      <span className="text-sm sm:text-base pt-0.5">{currentQuestion.options?.[opt]}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {isGroupedBSTable && (
            <div className="space-y-3">
              <p className="text-sm sm:text-base font-semibold text-slate-700">
                Berilah tanda centang (✓) pada kolom <b>Benar</b> atau <b>Salah</b> untuk setiap nomor pernyataan berikut!
              </p>

              <div className="overflow-hidden rounded-2xl border-2 border-slate-200">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 text-xs sm:text-sm uppercase border-b-2 border-slate-200">
                      <th className="py-3 px-2.5 w-14 text-center border-r border-slate-200">No. Soal</th>
                      <th className="py-3 px-4 border-r border-slate-200">Pernyataan</th>
                      <th className="py-3 px-2.5 w-20 sm:w-24 text-center border-r border-slate-200 text-emerald-700">
                        Benar
                      </th>
                      <th className="py-3 px-2.5 w-20 sm:w-24 text-center text-rose-700">Salah</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm sm:text-base">
                    {exam.questions.slice(bsGroupStart, bsGroupEnd + 1).map((bsQ, offset) => {
                      const realIdx = bsGroupStart + offset;
                      const picked = answers[bsQ.id];
                      const isRowFocused = realIdx === currentIndex;

                      return (
                        <tr
                          key={bsQ.id}
                          onClick={() => setCurrentIndex(realIdx)}
                          className={`transition ${isRowFocused ? 'bg-indigo-50/40' : 'hover:bg-slate-50/80'}`}
                        >
                          <td className="py-3.5 px-2.5 text-center font-extrabold text-indigo-700 border-r border-slate-200">
                            {realIdx + 1}
                          </td>
                          <td className="py-3.5 px-4 font-medium text-slate-800 border-r border-slate-200 leading-snug space-y-2">
                            {bsQ.audio && (
                              <StudentQuestionAudioPlayer
                                audioSrc={bsQ.audio}
                                maxPlays={bsQ.audioMaxPlays}
                                playCount={audioPlaysMap[bsQ.id] || 0}
                                onPlayIncrement={() =>
                                  setAudioPlaysMap((prev) => ({
                                    ...prev,
                                    [bsQ.id]: (prev[bsQ.id] || 0) + 1,
                                  }))
                                }
                              />
                            )}
                            {bsQ.image && (
                              <img
                                src={bsQ.image}
                                alt={`Gambar Soal ${realIdx + 1}`}
                                className="max-h-40 rounded-lg border border-slate-200 object-contain"
                              />
                            )}
                            <div>{bsQ.question}</div>
                          </td>
                          <td className="py-3 px-2 text-center border-r border-slate-200">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAnswerChange({ ...answers, [bsQ.id]: 'BENAR' });
                              }}
                              className={`w-9 h-9 rounded-xl border-2 mx-auto flex items-center justify-center font-extrabold text-base transition ${
                                picked === 'BENAR'
                                  ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm scale-105'
                                  : 'border-slate-300 bg-white text-transparent hover:border-emerald-400'
                              }`}
                              aria-label={`Nomor ${realIdx + 1} Benar`}
                            >
                              ✓
                            </button>
                          </td>
                          <td className="py-3 px-2 text-center">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAnswerChange({ ...answers, [bsQ.id]: 'SALAH' });
                              }}
                              className={`w-9 h-9 rounded-xl border-2 mx-auto flex items-center justify-center font-extrabold text-base transition ${
                                picked === 'SALAH'
                                  ? 'border-rose-600 bg-rose-600 text-white shadow-sm scale-105'
                                  : 'border-slate-300 bg-white text-transparent hover:border-rose-400'
                              }`}
                              aria-label={`Nomor ${realIdx + 1} Salah`}
                            >
                              ✓
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {currentQuestion.type === 'BS' && Array.isArray(currentQuestion.statements) && (() => {
            const currentTableAns =
              typeof answers[currentQuestion.id] === 'object' && answers[currentQuestion.id] !== null
                ? answers[currentQuestion.id]
                : {};
            return (
              <>
                <p className="text-base sm:text-lg font-medium text-slate-800">{currentQuestion.question}</p>
                <div className="pt-2 overflow-hidden rounded-2xl border-2 border-slate-200">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 text-xs uppercase border-b-2 border-slate-200">
                        <th className="py-3 px-3 w-12 text-center border-r border-slate-200">No</th>
                        <th className="py-3 px-4 border-r border-slate-200">Pernyataan</th>
                        <th className="py-3 px-3 w-20 text-center border-r border-slate-200 text-emerald-700">Benar</th>
                        <th className="py-3 px-3 w-20 text-center text-rose-700">Salah</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {currentQuestion.statements.map((st, sIdx) => (
                        <tr key={sIdx}>
                          <td className="py-3 px-3 text-center font-bold text-slate-500 border-r border-slate-200">{sIdx + 1}</td>
                          <td className="py-3 px-4 font-medium text-slate-800 border-r border-slate-200">{st.text}</td>
                          <td className="py-3 px-2 text-center border-r border-slate-200">
                            <button
                              type="button"
                              onClick={() =>
                                handleAnswerChange({
                                  ...answers,
                                  [currentQuestion.id]: { ...currentTableAns, [sIdx]: 'BENAR' },
                                })
                              }
                              className={`w-9 h-9 rounded-xl border-2 mx-auto flex items-center justify-center font-extrabold ${
                                currentTableAns[sIdx] === 'BENAR'
                                  ? 'border-emerald-600 bg-emerald-600 text-white'
                                  : 'border-slate-300 bg-white text-transparent'
                              }`}
                            >
                              ✓
                            </button>
                          </td>
                          <td className="py-3 px-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                handleAnswerChange({
                                  ...answers,
                                  [currentQuestion.id]: { ...currentTableAns, [sIdx]: 'SALAH' },
                                })
                              }
                              className={`w-9 h-9 rounded-xl border-2 mx-auto flex items-center justify-center font-extrabold ${
                                currentTableAns[sIdx] === 'SALAH'
                                  ? 'border-rose-600 bg-rose-600 text-white'
                                  : 'border-slate-300 bg-white text-transparent'
                              }`}
                            >
                              ✓
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            );
          })()}

          {currentQuestion.type === 'MENJODOHKAN' && (
            <>
              {currentQuestion.audio && (
                <StudentQuestionAudioPlayer
                  audioSrc={currentQuestion.audio}
                  maxPlays={currentQuestion.audioMaxPlays}
                  playCount={audioPlaysMap[currentQuestion.id] || 0}
                  onPlayIncrement={() =>
                    setAudioPlaysMap((prev) => ({
                      ...prev,
                      [currentQuestion.id]: (prev[currentQuestion.id] || 0) + 1,
                    }))
                  }
                />
              )}
              {currentQuestion.image && (
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 flex justify-center">
                  <img
                    src={currentQuestion.image}
                    alt={`Gambar Soal ${currentIndex + 1}`}
                    className="max-h-72 w-auto rounded-xl object-contain"
                  />
                </div>
              )}
              <p className="text-base sm:text-lg font-medium text-slate-800 leading-relaxed whitespace-pre-line">
                {currentQuestion.question}
              </p>
              <LineMatchingCanvas
                question={currentQuestion}
                leftAnswerPool={
                  shuffledMatchingOptions[currentQuestion.id] ||
                  (currentQuestion.pairs || []).map((p) => p.right)
                }
                valueObj={answers[currentQuestion.id] || {}}
                onChange={(updatedMap) => handleAnswerChange({ ...answers, [currentQuestion.id]: updatedMap })}
              />
            </>
          )}

          {currentQuestion.type === 'ESAI' && (
            <>
              {currentQuestion.audio && (
                <StudentQuestionAudioPlayer
                  audioSrc={currentQuestion.audio}
                  maxPlays={currentQuestion.audioMaxPlays}
                  playCount={audioPlaysMap[currentQuestion.id] || 0}
                  onPlayIncrement={() =>
                    setAudioPlaysMap((prev) => ({
                      ...prev,
                      [currentQuestion.id]: (prev[currentQuestion.id] || 0) + 1,
                    }))
                  }
                />
              )}
              {currentQuestion.image && (
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 flex justify-center">
                  <img
                    src={currentQuestion.image}
                    alt={`Gambar Soal ${currentIndex + 1}`}
                    className="max-h-72 w-auto rounded-xl object-contain"
                  />
                </div>
              )}
              <p className="text-base sm:text-lg font-medium text-slate-800 leading-relaxed whitespace-pre-line">
                {currentQuestion.question}
              </p>
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-500">
                  Ketik jawaban esai Anda di bawah ini (Paste dinonaktifkan):
                </label>
                <textarea
                  rows="6"
                  value={answers[currentQuestion.id] || ''}
                  onChange={(e) => handleAnswerChange({ ...answers, [currentQuestion.id]: e.target.value })}
                  onPaste={(e) => {
                    e.preventDefault();
                    triggerViolation('Mencoba melakukan Paste pada kolom esai');
                  }}
                  placeholder="Tuliskan jawaban lengkap Anda di sini..."
                  className="w-full p-4 rounded-2xl border-2 border-slate-300 focus:border-indigo-600 outline-none text-sm sm:text-base"
                />
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 pt-2">
          <button
            type="button"
            disabled={isGroupedBSTable ? bsGroupStart === 0 : currentIndex === 0}
            onClick={() =>
              setCurrentIndex((prev) =>
                isGroupedBSTable ? Math.max(0, bsGroupStart - 1) : Math.max(0, prev - 1)
              )
            }
            className="px-5 py-3 rounded-2xl bg-white border border-slate-300 disabled:opacity-40 text-sm font-bold text-slate-700"
          >
            ← Sebelumnya
          </button>

          {(isGroupedBSTable ? bsGroupEnd < exam.questions.length - 1 : currentIndex < exam.questions.length - 1) ? (
            <button
              type="button"
              onClick={() =>
                setCurrentIndex((prev) =>
                  isGroupedBSTable
                    ? Math.min(exam.questions.length - 1, bsGroupEnd + 1)
                    : Math.min(exam.questions.length - 1, prev + 1)
                )
              }
              className="px-5 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold"
            >
              Selanjutnya →
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                if (
                  window.confirm(
                    `Anda telah menjawab ${answeredCount} dari ${exam.questions.length} soal. Kumpulkan ujian sekarang?`
                  )
                ) {
                  submitExamToDatabase(null);
                }
              }}
              className="px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold shadow-lg shadow-emerald-200 flex items-center gap-2"
            >
              <CheckSquare className="w-4 h-4" />
              <span>{submitting ? 'Mengirim...' : 'Kumpulkan Ujian'}</span>
            </button>
          )}
        </div>
      </main>

      {warningModal && (
        <div className="fixed inset-0 bg-rose-950/90 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 text-center space-y-4 shadow-2xl border-4 border-rose-600">
            <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto animate-bounce">
              <AlertTriangle className="w-9 h-9" />
            </div>
            <span className="px-3 py-1 bg-rose-600 text-white text-xs font-extrabold rounded-full uppercase">
              Peringatan Pelanggaran Ke-{warningModal.count} dari 3
            </span>
            <h3 className="text-xl font-extrabold text-slate-900">Pelanggaran Terdeteksi!</h3>
            <p className="text-sm text-slate-600 bg-rose-50 p-3 rounded-xl border border-rose-200">
              <b>Penyebab:</b> {warningModal.reason}
            </p>
            <p className="text-xs text-slate-500">
              Jika pelanggaran mencapai <b>3 kali</b>, sistem akan otomatis menghentikan ujian Anda dan mengunci nilai saat ini!
            </p>
            <button
              onClick={reEnterFullscreen}
              className="w-full py-3.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-sm shadow-lg"
            >
              Saya Mengerti & Kembali ke Layar Penuh
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// KOMPONEN PENJADWALAN UJIAN ADMIN (PER HARI, PER JAM, PENGAWAS & CETAK PDF)
// ============================================================================
function AdminScheduleManager({ exams, users, schedules, refreshData, showToast }) {
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [slots, setSlots] = useState([]);
  const [saving, setSaving] = useState(false);

  const [newSlot, setNewSlot] = useState({
    start_time: '07:30',
    end_time: '09:00',
    exam_id: '',
    proctor_id: '',
  });

  const teachers = users.filter((u) => u.role === 'guru' || u.role === 'admin');
  const currentSchedule = schedules.find((s) => s.exam_date === selectedDate);

  useEffect(() => {
    if (currentSchedule && Array.isArray(currentSchedule.slots)) {
      setSlots(currentSchedule.slots);
    } else {
      setSlots([]);
    }
  }, [selectedDate, currentSchedule]);

  const handleAddSlot = () => {
    if (!newSlot.exam_id) {
      showToast('Pilih paket mata pelajaran / kelas terlebih dahulu!', 'error');
      return;
    }
    if (!newSlot.proctor_id) {
      showToast('Pilih guru pengawas terlebih dahulu!', 'error');
      return;
    }

    const examObj = exams.find((e) => e.id === newSlot.exam_id);
    const proctorObj = teachers.find((t) => t.id === newSlot.proctor_id);

    const created = {
      id: `slot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      start_time: newSlot.start_time,
      end_time: newSlot.end_time,
      exam_id: examObj.id,
      exam_title: examObj.title,
      subject: examObj.subject,
      target_class: examObj.target_class,
      token: examObj.token,
      proctor_id: proctorObj.id,
      proctor_name: proctorObj.name,
    };

    const updated = [...slots, created].sort((a, b) => a.start_time.localeCompare(b.start_time));
    setSlots(updated);
    setNewSlot((prev) => ({ ...prev, exam_id: '' }));
  };

  const handleRemoveSlot = (slotId) => {
    setSlots(slots.filter((s) => s.id !== slotId));
  };

  const handleSaveDaySchedule = async () => {
    setSaving(true);
    try {
      if (currentSchedule) {
        const { error } = await supabase
          .from('exam_schedules')
          .update({ slots })
          .eq('id', currentSchedule.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('exam_schedules')
          .insert([{ exam_date: selectedDate, slots }]);
        if (error) throw error;
      }
      showToast(`Jadwal ujian tanggal ${selectedDate} berhasil disimpan!`);
      refreshData();
    } catch (err) {
      showToast(`Gagal menyimpan jadwal: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDaySchedule = async (schedId, dateLabel) => {
    if (!window.confirm(`Hapus seluruh jadwal pada tanggal ${dateLabel}?`)) return;
    const { error } = await supabase.from('exam_schedules').delete().eq('id', schedId);
    if (!error) {
      showToast('Jadwal hari tersebut telah dihapus.');
      refreshData();
    }
  };

  const printSchedulePDF = (targetSchedules, titleSuffix = 'Semua Hari') => {
    if (!targetSchedules || targetSchedules.length === 0) {
      showToast('Belum ada jadwal tersimpan untuk dicetak.', 'error');
      return;
    }

    const printWindow = window.open('', '_blank', 'width=950,height=720');
    if (!printWindow) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const formatDateID = (dateStr) =>
      new Date(`${dateStr}T00:00:00`).toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });

    const daysHtml = targetSchedules
      .map((sched) => {
        const rows = (sched.slots || [])
          .map((sl, idx) => {
            const liveExam = exams.find((ex) => ex.id === sl.exam_id);
            const liveToken = liveExam?.token || sl.token || '-';
            const liveSubject = liveExam?.subject || sl.subject || '-';
            const liveTitle = liveExam?.title || sl.exam_title || '-';
            const liveClass = liveExam?.target_class || sl.target_class || '-';

            return `
              <tr>
                <td style="text-align:center;">${idx + 1}</td>
                <td style="text-align:center; font-weight:bold;">${sl.start_time} - ${sl.end_time} WIB</td>
                <td>
                  <strong>${liveSubject}</strong><br/>
                  <span style="font-size:10.5px; color:#475569;">${liveTitle}</span>
                </td>
                <td style="text-align:center; font-weight:bold;">${liveClass}</td>
                <td>${sl.proctor_name}</td>
                <td style="text-align:center;">
                  <span class="token-box">${liveToken}</span>
                </td>
              </tr>
            `;
          })
          .join('');

        return `
          <div class="day-section">
            <div class="day-header">
              <span>Hari / Tanggal: <strong>${formatDateID(sched.exam_date)}</strong></span>
              <span>Jumlah Sesi: ${(sched.slots || []).length} Jadwal</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th style="width:40px;">No</th>
                  <th style="width:125px;">Waktu / Jam</th>
                  <th>Mata Pelajaran & Paket Soal</th>
                  <th style="width:80px;">Kelas</th>
                  <th style="width:165px;">Guru Pengawas</th>
                  <th style="width:110px;">Token Ujian</th>
                </tr>
              </thead>
              <tbody>
                ${rows || '<tr><td colspan="6" style="text-align:center;">Tidak ada sesi ujian</td></tr>'}
              </tbody>
            </table>
          </div>
        `;
      })
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Jadwal Ujian & Token - ${titleSuffix}</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; padding: 24px; color: #0f172a; }
          .kop { text-align: center; border-bottom: 3px double #0f172a; padding-bottom: 10px; margin-bottom: 18px; }
          .kop h1 { margin: 0 0 4px 0; font-size: 16px; text-transform: uppercase; letter-spacing: 0.5px; }
          .kop h2 { margin: 0 0 4px 0; font-size: 14px; text-transform: uppercase; }
          .kop p { margin: 0; font-size: 11.5px; color: #475569; }
          .day-section { margin-bottom: 20px; page-break-inside: avoid; break-inside: avoid; }
          .day-header {
            background: #e0e7ff;
            border: 1px solid #475569;
            border-bottom: none;
            padding: 7px 12px;
            display: flex;
            justify-content: space-between;
            font-size: 12px;
          }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th, td { border: 1px solid #475569; padding: 7px 9px; vertical-align: middle; }
          th { background-color: #f8fafc; font-weight: bold; text-align: center; }
          .token-box {
            font-family: 'Courier New', monospace;
            font-weight: 800;
            font-size: 13px;
            letter-spacing: 1.5px;
            background: #fef3c7;
            border: 1px solid #f59e0b;
            padding: 2px 7px;
            border-radius: 4px;
            color: #78350f;
          }
          @media print {
            @page { size: A4 portrait; margin: 12mm; }
            body { padding: 0; }
          }
        </style>
      </head>
      <body>
        <div class="kop">
          <h1>MTs Subanul Yaum</h1>
          <h2>Jadwal Pelaksanaan Ujian, Pengawas & Token Ruang</h2>
          <p>Periode Cetak: ${titleSuffix} • Dicetak pada ${new Date().toLocaleDateString('id-ID', { dateStyle: 'long' })}</p>
        </div>
        ${daysHtml}
        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 300);
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-6 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2 text-indigo-700 font-bold">
            <Calendar className="w-5 h-5" />
            <h2>Atur Jadwal Ujian Per Hari</h2>
          </div>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-indigo-300 bg-indigo-50/50 text-xs font-bold text-indigo-950"
          />
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <p className="text-xs font-bold text-slate-700">
            + Tambah Sesi Mata Pelajaran ({new Date(`${selectedDate}T00:00:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })})
          </p>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Jam Mulai</label>
              <input
                type="time"
                value={newSlot.start_time}
                onChange={(e) => setNewSlot({ ...newSlot, start_time: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Jam Selesai</label>
              <input
                type="time"
                value={newSlot.end_time}
                onChange={(e) => setNewSlot({ ...newSlot, end_time: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Pilih Mata Pelajaran & Kelas (Otomatis Ambil Token)
            </label>
            <select
              value={newSlot.exam_id}
              onChange={(e) => setNewSlot({ ...newSlot, exam_id: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
            >
              <option value="">-- Pilih Paket Ujian --</option>
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  [{ex.target_class}] {ex.subject} — {ex.title} (Token: {ex.token})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Pilih Guru Pengawas</label>
            <select
              value={newSlot.proctor_id}
              onChange={(e) => setNewSlot({ ...newSlot, proctor_id: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
            >
              <option value="">-- Pilih Guru Pengawas --</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} (@{t.username})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleAddSlot}
            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition"
          >
            <Plus className="w-4 h-4" />
            <span>Masukkan ke Daftar Hari Ini</span>
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase text-slate-500">
              Susunan Sesi Tanggal Ini ({slots.length} Sesi)
            </h3>
          </div>

          {slots.length > 0 ? (
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
              {slots.map((sl) => (
                <div key={sl.id} className="p-3 bg-white flex items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 font-bold rounded">
                        {sl.start_time} - {sl.end_time}
                      </span>
                      <span className="px-2 py-0.5 bg-slate-100 text-slate-700 font-bold rounded">
                        Kelas {sl.target_class}
                      </span>
                      <span className="px-2 py-0.5 bg-amber-100 text-amber-900 font-mono font-extrabold rounded">
                        Token: {sl.token}
                      </span>
                    </div>
                    <p className="font-bold text-slate-800 pt-0.5">
                      {sl.subject} — {sl.exam_title}
                    </p>
                    <p className="text-slate-500">Pengawas: <b>{sl.proctor_name}</b></p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveSlot(sl.id)}
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                    title="Hapus Sesi"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6 border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-400">
              Belum ada sesi mapel ditambahkan untuk tanggal ini.
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={handleSaveDaySchedule}
          className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-sm font-bold rounded-xl shadow-md transition"
        >
          {saving ? 'Menyimpan Jadwal...' : 'Simpan Jadwal Tanggal Ini'}
        </button>
      </div>

      <div className="lg:col-span-6 space-y-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-800 text-sm">Arsip Jadwal Ujian Tersimpan ({schedules.length} Hari)</h3>
            <p className="text-xs text-slate-500">Cetak PDF per hari atau seluruh hari sekaligus beserta Token Ujian.</p>
          </div>
          <button
            type="button"
            onClick={() => printSchedulePDF(schedules, 'Seluruh Hari Ujian')}
            disabled={schedules.length === 0}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 transition"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak PDF Semua Hari</span>
          </button>
        </div>

        <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
          {schedules.map((sched) => {
            const indoDate = new Date(`${sched.exam_date}T00:00:00`).toLocaleDateString('id-ID', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            });

            return (
              <div key={sched.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 bg-indigo-50 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-extrabold text-indigo-950 text-xs sm:text-sm">{indoDate}</h4>
                    <span className="text-[11px] font-semibold text-indigo-700">
                      {(sched.slots || []).length} Sesi Ujian Terjadwal
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedDate(sched.exam_date)}
                      className="px-2.5 py-1 bg-white border border-indigo-200 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold rounded-lg"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => printSchedulePDF([sched], indoDate)}
                      className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold rounded-lg inline-flex items-center gap-1"
                    >
                      <Printer className="w-3 h-3" />
                      <span>PDF Hari Ini</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDaySchedule(sched.id, sched.exam_date)}
                      className="p-1 text-rose-600 hover:bg-rose-100 rounded-lg"
                      title="Hapus Jadwal Hari Ini"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-slate-100">
                  {(sched.slots || []).map((sl, idx) => {
                    const liveExam = exams.find((ex) => ex.id === sl.exam_id);
                    return (
                      <div key={idx} className="px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-slate-800">
                            {sl.start_time} - {sl.end_time}
                          </span>{' '}
                          • <span className="font-semibold text-indigo-700">[{liveExam?.target_class || sl.target_class}]</span>{' '}
                          <span className="font-bold text-slate-700">{liveExam?.subject || sl.subject}</span>
                          <p className="text-[11px] text-slate-500">Pengawas: {sl.proctor_name}</p>
                        </div>
                        <span className="px-2.5 py-1 bg-amber-100 border border-amber-300 text-amber-900 font-mono font-extrabold rounded-lg text-xs">
                          {liveExam?.token || sl.token}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {schedules.length === 0 && (
            <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 text-xs">
              Belum ada jadwal ujian yang tersimpan. Silakan pilih tanggal di sebelah kiri lalu tambahkan sesi mapel & pengawas.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// KOMPONEN UI PENDUKUNG
// ============================================================================
function StatCard({ icon, label, value, bg }) {
  return (
    <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3.5">
      <div className={`w-11 h-11 rounded-2xl ${bg} flex items-center justify-center shrink-0`}>{icon}</div>
      <div>
        <p className="text-xs text-slate-500 font-medium">{label}</p>
        <p className="text-xl font-extrabold text-slate-800">{value}</p>
      </div>
    </div>
  );
}

function TabButton({ active, onClick, icon, label }) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 shrink-0 transition ${
        active
          ? 'bg-indigo-600 text-white shadow-md shadow-indigo-200'
          : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
