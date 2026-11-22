import React, { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import {
  Users,
  BookOpen,
  ShieldAlert,
  UserPlus,
  Activity,
  CalendarDays,
  FileText,
  Download,
  FileSpreadsheet,
  Trash2,
  Copy,
  RefreshCw,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { StatCard, TabButton } from '../common/UIElements';
import LiveMonitoringPanel from '../common/LiveMonitoringPanel';
import BeritaAcaraAttendancePanel from '../common/BeritaAcaraAttendancePanel';
import CloneExamModal from '../common/CloneExamModal';
import AdminScheduleManager from './AdminScheduleManager';

export default function AdminDashboard({
  user,
  users,
  exams,
  submissions,
  schedules = [],
  refreshData,
  showToast,
}) {
  const [activeTab, setActiveTab] = useState('users');
  const [formData, setFormData] = useState({ name: '', username: '', password: '', role: 'siswa', class_name: '' });
  const [filterRole, setFilterRole] = useState('all');
  const [importing, setImporting] = useState(false);
  const [cloningExam, setCloningExam] = useState(null);
  const fileInputRef = useRef(null);

  const handleAddUser = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.username || !formData.password) return;

    const { error } = await supabase.from('users').insert([
      {
        name: formData.name.trim(),
        username: formData.username.trim(),
        password: formData.password.trim(),
        role: formData.role,
        class_name: formData.role === 'siswa' ? formData.class_name.trim().toUpperCase() : '-',
      },
    ]);

    if (error) {
      showToast(`Gagal menambah akun: ${error.message}`, 'error');
    } else {
      showToast(`Akun ${formData.role} (${formData.name}) berhasil dibuat!`);
      setFormData({ name: '', username: '', password: '', role: 'siswa', class_name: '' });
      refreshData();
    }
  };

  const handleDownloadTemplate = () => {
    const sampleRows = [
      { Nama_Lengkap: 'Ahmad Fauzi', Username: '2026001', Password: '123', Role: 'siswa', Kelas: 'VII-A' },
      { Nama_Lengkap: 'Siti Aminah', Username: '2026002', Password: '123', Role: 'siswa', Kelas: 'VII-B' },
      { Nama_Lengkap: 'Budi Santoso, S.Pd', Username: 'guru_budi', Password: '123', Role: 'guru', Kelas: '-' },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template_Akun');
    XLSX.writeFile(wb, 'Template_Import_Akun_Ujian.xlsx');
    showToast('Template Excel berhasil diunduh!');
  };

  const handleImportExcel = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImporting(true);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(arrayBuffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });

      if (rows.length === 0) {
        showToast('File Excel kosong!', 'error');
        setImporting(false);
        return;
      }

      const existingUsernames = new Set(users.map((u) => u.username.toLowerCase()));
      const seenInFile = new Set();
      const validPayload = [];
      let skippedCount = 0;

      rows.forEach((row) => {
        const name = String(row.Nama_Lengkap || row.nama_lengkap || row.Nama || row.nama || '').trim();
        const username = String(row.Username || row.username || row.NISN || row.nisn || '').trim();
        const password = String(row.Password || row.password || '123456').trim();
        const rawRole = String(row.Role || row.role || 'siswa').trim().toLowerCase();
        const role = ['admin', 'guru', 'siswa'].includes(rawRole) ? rawRole : 'siswa';
        const rawClass = String(row.Kelas || row.kelas || row.class_name || '').trim().toUpperCase();

        if (!name || !username) {
          skippedCount++;
          return;
        }
        if (existingUsernames.has(username.toLowerCase()) || seenInFile.has(username.toLowerCase())) {
          skippedCount++;
          return;
        }

        seenInFile.add(username.toLowerCase());
        validPayload.push({
          name,
          username,
          password,
          role,
          class_name: role === 'siswa' ? (rawClass || 'UMUM') : '-',
        });
      });

      if (validPayload.length === 0) {
        showToast(`Tidak ada akun baru untuk diimpor (${skippedCount} baris dilewati/duplikat).`, 'error');
        setImporting(false);
        return;
      }

      const { error } = await supabase.from('users').insert(validPayload);
      if (error) {
        showToast(`Gagal impor massal: ${error.message}`, 'error');
      } else {
        showToast(
          `Berhasil mengimpor ${validPayload.length} akun baru!${skippedCount > 0 ? ` (${skippedCount} duplikat dilewati)` : ''}`
        );
        refreshData();
      }
    } catch (err) {
      showToast('Format file tidak terbaca. Pastikan memakai file .xlsx / .xls / .csv', 'error');
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteUser = async (id, name) => {
    if (!window.confirm(`Hapus akun "${name}" secara permanen?`)) return;
    const { error } = await supabase.from('users').delete().eq('id', id);
    if (!error) {
      showToast('Akun berhasil dihapus.');
      refreshData();
    }
  };

  const handleAllowRetake = async (sub) => {
    const { error } = await supabase
      .from('submissions')
      .update({ allow_retake: true })
      .eq('id', sub.id);

    if (!error) {
      showToast(`Izin ujian ulang diberikan kepada ${sub.student_name}.`);
      refreshData();
    }
  };

  const handleDeleteExam = async (id) => {
    if (!window.confirm('Hapus paket ujian ini beserta seluruh soalnya?')) return;
    const { error } = await supabase.from('exams').delete().eq('id', id);
    if (!error) {
      showToast('Paket ujian dihapus.');
      refreshData();
    }
  };

  const filteredUsers = users.filter((u) => (filterRole === 'all' ? true : u.role === filterRole));
  const terminatedSubs = submissions.filter((s) => s.status === 'terminated');

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          icon={<Users className="w-5 h-5 text-indigo-600" />}
          label="Total Pengguna"
          value={users.length}
          bg="bg-indigo-50"
        />
        <StatCard
          icon={<BookOpen className="w-5 h-5 text-emerald-600" />}
          label="Total Paket Ujian"
          value={exams.length}
          bg="bg-emerald-50"
        />
        <StatCard
          icon={<ShieldAlert className="w-5 h-5 text-rose-600" />}
          label="Ujian Dihentikan"
          value={terminatedSubs.length}
          bg="bg-rose-50"
        />
        <StatCard
          icon={<UserPlus className="w-5 h-5 text-amber-600" />}
          label="Total Siswa"
          value={users.filter((u) => u.role === 'siswa').length}
          bg="bg-amber-50"
        />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        <TabButton
          active={activeTab === 'users'}
          onClick={() => setActiveTab('users')}
          icon={<Users className="w-4 h-4" />}
          label="Manajemen Akun"
        />
        <TabButton
          active={activeTab === 'live'}
          onClick={() => setActiveTab('live')}
          icon={<Activity className="w-4 h-4" />}
          label="Live Monitoring & Waktu"
        />
        <TabButton
          active={activeTab === 'schedules'}
          onClick={() => setActiveTab('schedules')}
          icon={<CalendarDays className="w-4 h-4" />}
          label={`Jadwal & Pengawas (${schedules.length})`}
        />
        <TabButton
          active={activeTab === 'berita_acara'}
          onClick={() => setActiveTab('berita_acara')}
          icon={<FileText className="w-4 h-4" />}
          label="Berita Acara & Absensi"
        />
        <TabButton
          active={activeTab === 'violations'}
          onClick={() => setActiveTab('violations')}
          icon={<ShieldAlert className="w-4 h-4" />}
          label={`Pelanggaran (${terminatedSubs.length})`}
        />
        <TabButton
          active={activeTab === 'exams'}
          onClick={() => setActiveTab('exams')}
          icon={<BookOpen className="w-4 h-4" />}
          label="Semua Ujian"
        />
      </div>

      {activeTab === 'live' && (
        <LiveMonitoringPanel
          exams={exams}
          users={users}
          submissions={submissions}
          refreshData={refreshData}
          showToast={showToast}
        />
      )}

      {activeTab === 'schedules' && (
        <AdminScheduleManager
          schedules={schedules}
          users={users}
          exams={exams}
          refreshData={refreshData}
          showToast={showToast}
        />
      )}

      {activeTab === 'berita_acara' && (
        <BeritaAcaraAttendancePanel
          exams={exams}
          users={users}
          submissions={submissions}
          schedules={schedules}
          defaultProctorName={user?.name || ''}
          showToast={showToast}
        />
      )}

      {activeTab === 'users' && (
        <div className="space-y-6">
          <div className="bg-gradient-to-r from-emerald-50 to-teal-50 p-5 rounded-2xl border border-emerald-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-emerald-800 font-bold text-base">
                <FileSpreadsheet className="w-5 h-5" />
                <span>Import Massal Akun Siswa / Guru dari Excel</span>
              </div>
              <p className="text-xs text-emerald-700 mt-1">
                Unggah file Excel (.xlsx / .xls / .csv) berisi ratusan data siswa sekaligus tanpa input satu per satu.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="px-4 py-2.5 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold text-xs rounded-xl flex items-center gap-1.5 transition"
              >
                <Download className="w-4 h-4" />
                <span>Unduh Template Excel</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleImportExcel}
                className="hidden"
              />
              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 shadow-sm transition"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>{importing ? 'Memproses File...' : 'Pilih & Import File Excel'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form onSubmit={handleAddUser} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4 h-fit">
              <h2 className="font-bold text-slate-800 flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-indigo-600" />
                <span>Tambah Akun Satuan</span>
              </h2>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Peran Akun</label>
                <select
                  value={formData.role}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                >
                  <option value="siswa">Siswa (Peserta Ujian)</option>
                  <option value="guru">Guru (Pembuat Soal)</option>
                  <option value="admin">Admin Sekolah</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Contoh: Budi Santoso"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              {formData.role === 'siswa' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Kelas</label>
                  <input
                    type="text"
                    required
                    value={formData.class_name}
                    onChange={(e) => setFormData({ ...formData, class_name: e.target.value })}
                    placeholder="Contoh: VII-A"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm uppercase"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Username / NISN</label>
                <input
                  type="text"
                  required
                  value={formData.username}
                  onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                  placeholder="Username login"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Password</label>
                <input
                  type="text"
                  required
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  placeholder="Password login"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-sm transition"
              >
                Simpan Akun Baru
              </button>
            </form>

            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold text-slate-800">Daftar Akun Terdaftar ({filteredUsers.length})</h2>
                <select
                  value={filterRole}
                  onChange={(e) => setFilterRole(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
                >
                  <option value="all">Semua Peran</option>
                  <option value="siswa">Siswa</option>
                  <option value="guru">Guru</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3">Nama</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Kelas</th>
                      <th className="px-4 py-3">Username</th>
                      <th className="px-4 py-3">Password</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-semibold text-slate-800">{u.name}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-bold uppercase ${
                              u.role === 'admin'
                                ? 'bg-purple-100 text-purple-700'
                                : u.role === 'guru'
                                ? 'bg-indigo-100 text-indigo-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{u.class_name || '-'}</td>
                        <td className="px-4 py-3 font-mono text-xs">{u.username}</td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500">{u.password}</td>
                        <td className="px-4 py-3 text-right">
                          {u.id !== user.id && (
                            <button
                              onClick={() => handleDeleteUser(u.id, u.name)}
                              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition"
                              title="Hapus Akun"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'violations' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h2 className="font-bold text-slate-800">Log Ujian Dihentikan Karena Pelanggaran</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Siswa yang melanggar 3 kali otomatis dikeluarkan. Admin dapat memberikan izin mengulang ujian.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Siswa</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3">Mata Pelajaran</th>
                  <th className="px-4 py-3">Alasan Penghentian</th>
                  <th className="px-4 py-3">Status Izin</th>
                  <th className="px-4 py-3 text-right">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {terminatedSubs.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="text-center py-8 text-slate-400">
                      Belum ada pelanggaran ujian yang tercatat.
                    </td>
                  </tr>
                ) : (
                  terminatedSubs.map((sub) => {
                    const exam = exams.find((e) => e.id === sub.exam_id);
                    return (
                      <tr key={sub.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-semibold">{sub.student_name}</td>
                        <td className="px-4 py-3">{sub.class_name}</td>
                        <td className="px-4 py-3">{exam?.title || 'Ujian Dihapus'}</td>
                        <td className="px-4 py-3 text-xs text-rose-600 font-medium">{sub.termination_reason}</td>
                        <td className="px-4 py-3">
                          {sub.allow_retake ? (
                            <span className="px-2 py-1 bg-emerald-100 text-emerald-700 rounded-lg text-xs font-bold">
                              Diizinkan Ulang
                            </span>
                          ) : (
                            <span className="px-2 py-1 bg-rose-100 text-rose-700 rounded-lg text-xs font-bold">
                              Terkunci
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {!sub.allow_retake && (
                            <button
                              onClick={() => handleAllowRetake(sub)}
                              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Izinkan Ulang</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'exams' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h2 className="font-bold text-slate-800">Daftar Semua Ujian Sekolah</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Judul Ujian</th>
                  <th className="px-4 py-3">Mapel</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3">Token</th>
                  <th className="px-4 py-3">Soal</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {exams.map((ex) => (
                  <tr key={ex.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold">{ex.title}</td>
                    <td className="px-4 py-3">{ex.subject}</td>
                    <td className="px-4 py-3 font-bold text-indigo-600">{ex.target_class}</td>
                    <td className="px-4 py-3 font-mono font-bold text-amber-600">{ex.token}</td>
                    <td className="px-4 py-3">{ex.questions?.length || 0} Butir</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => setCloningExam(ex)}
                          className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg"
                          title="Duplikat Paket Ujian ke Kelas Lain"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteExam(ex.id)}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                          title="Hapus Paket Ujian"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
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
