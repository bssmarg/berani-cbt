import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ShieldAlert, UserPlus, Upload, Download,
  FileSpreadsheet, Key, Trash2, Users, BookOpen,
  Printer, Search, Image as ImageIcon,
  CreditCard, Camera, Calendar, Activity,
  Copy, FileText
} from 'lucide-react';
import { supabase, compressQuestionImage } from '../../lib/supabase';
import { StatCard, TabButton } from '../common/UIElements';
import CloneExamModal from '../common/CloneExamModal';
import BeritaAcaraAttendancePanel from '../common/BeritaAcaraAttendancePanel';
import LiveMonitoringPanel from '../common/LiveMonitoringPanel';
import AdminScheduleManager from './AdminScheduleManager';

// ============================================================================
// 2. DASHBOARD ADMIN (Kelola Akun, Kartu Peserta, Jadwal Ujian, Live, Token, Retake)
// ============================================================================
export default function AdminDashboard({ users, exams, submissions, schedules = [], refreshData, showToast }) {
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
