import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  Users, Save, RefreshCw, Download, Upload, Printer
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

export default function StudentReportBioPanel({
  users = [],
  allowedClasses = null, // null = Admin (semua kelas), array = Wali Kelas (kelas tertentu)
  showToast,
}) {
  const [selectedClass, setSelectedClass] = useState('');
  const [profilesMap, setProfilesMap] = useState({});
  const [reportSettings, setReportSettings] = useState(null);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [editingStudent, setEditingStudent] = useState(null);

  const availableClasses = useMemo(() => {
    const set = new Set();
    users.forEach((u) => {
      if (u.role === 'siswa' && u.class_name) {
        const cls = String(u.class_name).trim().toUpperCase();
        if (!allowedClasses || allowedClasses.includes(cls)) {
          set.add(cls);
        }
      }
    });
    return Array.from(set).sort();
  }, [users, allowedClasses]);

  useEffect(() => {
    if (availableClasses.length === 1 && !selectedClass) {
      setSelectedClass(availableClasses[0]);
    }
  }, [availableClasses, selectedClass]);

  const classStudents = useMemo(() => {
    if (!selectedClass) return [];
    return users
      .filter(
        (u) =>
          u.role === 'siswa' &&
          String(u.class_name || '').trim().toUpperCase() === selectedClass
      )
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [users, selectedClass]);

  useEffect(() => {
    supabase
      .from('report_settings')
      .select('*')
      .eq('id', 1)
      .single()
      .then(({ data }) => {
        if (data) setReportSettings(data);
      });
  }, []);

  const loadProfilesForClass = async () => {
    if (!selectedClass || classStudents.length === 0) {
      setProfilesMap({});
      return;
    }
    setLoading(true);
    try {
      const ids = classStudents.map((s) => String(s.id));
      const { data, error } = await supabase
        .from('report_student_profiles')
        .select('*')
        .in('student_id', ids);

      if (error) {
        showToast(`Gagal memuat biodata siswa: ${error.message}`, 'error');
        return;
      }

      const map = {};
      (data || []).forEach((row) => {
        map[String(row.student_id)] = row;
      });
      setProfilesMap(map);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfilesForClass();
  }, [selectedClass, classStudents.length]);

  const openEditModal = (student) => {
    const existing = profilesMap[String(student.id)] || {};
    setEditingStudent({
      student_id: String(student.id),
      student_name: student.name,
      class_name: student.class_name,
      nis: existing.nis || student.username || '',
      nisn: existing.nisn || '',
      gender: existing.gender || 'L',
      birth_place: existing.birth_place || '',
      birth_date: existing.birth_date || '',
      religion: existing.religion || 'Islam',
      family_status: existing.family_status || 'Anak Kandung',
      child_order: existing.child_order || 1,
      student_address: existing.student_address || '',
      student_phone: existing.student_phone || '',
      previous_school: existing.previous_school || '',
      accepted_grade: existing.accepted_grade || 'X',
      accepted_date: existing.accepted_date || '',
      father_name: existing.father_name || '',
      mother_name: existing.mother_name || '',
      parent_address: existing.parent_address || existing.student_address || '',
      parent_phone: existing.parent_phone || '',
      father_job: existing.father_job || '',
      mother_job: existing.mother_job || '',
      guardian_name: existing.guardian_name || '',
      guardian_address: existing.guardian_address || '',
      guardian_phone: existing.guardian_phone || '',
      guardian_job: existing.guardian_job || '',
    });
  };

  const handleSaveSingleProfile = async (e) => {
    e.preventDefault();
    if (!editingStudent) return;
    setSavingId(editingStudent.student_id);
    try {
      const { student_name, class_name, ...dbPayload } = editingStudent;
      const cleanPayload = {
        ...dbPayload,
        birth_date: dbPayload.birth_date || null,
        accepted_date: dbPayload.accepted_date || null,
        child_order: Number(dbPayload.child_order) || 1,
        updated_at: new Date().toISOString(),
      };

      const { data, error } = await supabase
        .from('report_student_profiles')
        .upsert(cleanPayload, { onConflict: 'student_id' })
        .select()
        .single();

      if (error) {
        showToast(`Gagal menyimpan biodata: ${error.message}`, 'error');
      } else if (data) {
        setProfilesMap((prev) => ({ ...prev, [String(data.student_id)]: data }));
        setEditingStudent(null);
        showToast(`Biodata rapor ${student_name} berhasil disimpan!`);
      }
    } finally {
      setSavingId(null);
    }
  };

  const handleDownloadTemplate = () => {
    if (!selectedClass || classStudents.length === 0) {
      showToast('Pilih kelas terlebih dahulu untuk mengunduh template sesuai daftar siswa kelas tersebut.', 'error');
      return;
    }

    const rows = classStudents.map((st, idx) => {
      const p = profilesMap[String(st.id)] || {};
      return {
        no: idx + 1,
        username_akun: st.username,
        nama_siswa: st.name,
        nis: p.nis || st.username || '',
        nisn: p.nisn || '',
        jenis_kelamin: p.gender || 'L',
        tempat_lahir: p.birth_place || '',
        tanggal_lahir_yyyy_mm_dd: p.birth_date || '',
        agama: p.religion || 'Islam',
        status_keluarga: p.family_status || 'Anak Kandung',
        anak_ke: p.child_order || 1,
        alamat_siswa: p.student_address || '',
        telepon_siswa: p.student_phone || '',
        sekolah_asal: p.previous_school || '',
        diterima_di_kelas: p.accepted_grade || 'X',
        tanggal_diterima_yyyy_mm_dd: p.accepted_date || '',
        nama_ayah: p.father_name || '',
        nama_ibu: p.mother_name || '',
        alamat_ortu: p.parent_address || '',
        telepon_ortu: p.parent_phone || '',
        pekerjaan_ayah: p.father_job || '',
        pekerjaan_ibu: p.mother_job || '',
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Biodata_${selectedClass}`);
    XLSX.writeFile(wb, `Template_Biodata_Rapor_Kelas_${selectedClass}.xlsx`);
  };

  const handleImportExcel = (e) => {
    const file = e.target.files[0];
    if (!file || !selectedClass) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'binary' });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);

        const upserts = [];
        rows.forEach((r) => {
          const uname = String(r.username_akun || '').trim().toLowerCase();
          const sname = String(r.nama_siswa || '').trim().toLowerCase();
          const matched = classStudents.find(
            (st) =>
              (uname && String(st.username || '').trim().toLowerCase() === uname) ||
              (sname && String(st.name || '').trim().toLowerCase() === sname)
          );
          if (!matched) return;

          upserts.push({
            student_id: String(matched.id),
            nis: String(r.nis || matched.username || '').trim(),
            nisn: String(r.nisn || '').trim(),
            gender: String(r.jenis_kelamin || 'L').trim().toUpperCase().startsWith('P') ? 'P' : 'L',
            birth_place: String(r.tempat_lahir || '').trim(),
            birth_date: r.tanggal_lahir_yyyy_mm_dd ? String(r.tanggal_lahir_yyyy_mm_dd).trim() : null,
            religion: String(r.agama || 'Islam').trim(),
            family_status: String(r.status_keluarga || 'Anak Kandung').trim(),
            child_order: Number(r.anak_ke) || 1,
            student_address: String(r.alamat_siswa || '').trim(),
            student_phone: String(r.telepon_siswa || '').trim(),
            previous_school: String(r.sekolah_asal || '').trim(),
            accepted_grade: String(r.diterima_di_kelas || 'X').trim(),
            accepted_date: r.tanggal_diterima_yyyy_mm_dd ? String(r.tanggal_diterima_yyyy_mm_dd).trim() : null,
            father_name: String(r.nama_ayah || '').trim(),
            mother_name: String(r.nama_ibu || '').trim(),
            parent_address: String(r.alamat_ortu || r.alamat_siswa || '').trim(),
            parent_phone: String(r.telepon_ortu || '').trim(),
            father_job: String(r.pekerjaan_ayah || '').trim(),
            mother_job: String(r.pekerjaan_ibu || '').trim(),
            updated_at: new Date().toISOString(),
          });
        });

        if (upserts.length === 0) {
          showToast('Tidak ada data siswa yang cocok dengan kelas ini di file Excel.', 'error');
          return;
        }

        const { error } = await supabase
          .from('report_student_profiles')
          .upsert(upserts, { onConflict: 'student_id' });

        if (error) {
          showToast(`Gagal mengimpor biodata: ${error.message}`, 'error');
        } else {
          showToast(`Berhasil mengimpor biodata ${upserts.length} siswa!`);
          await loadProfilesForClass();
        }
      } catch (err) {
        showToast('Format file Excel tidak valid.', 'error');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsBinaryString(file);
  };

  const formatIndoDate = (dStr) => {
    if (!dStr) return '-';
    const d = new Date(`${dStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return dStr;
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  };

  const handlePrintCoverAndBio = (student) => {
    const p = profilesMap[String(student.id)] || {};
    const cfg = reportSettings || {};
    const logoUrl = `${window.location.origin}/logo.png`;

    const win = window.open('', '_blank', 'width=900,height=750');
    if (!win) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Sampul & Identitas Rapor - ${student.name}</title>
        <style>
          * { box-sizing: border-box; }
          body { font-family: "Times New Roman", Times, serif; color: #000; margin: 0; padding: 0; }
          .page {
            width: 100%;
            page-break-after: always;
            position: relative;
          }
          .page:last-child { page-break-after: auto; }
          .center { text-align: center; }
          .cover-page {
            padding-top: 8mm;
            text-align: center;
          }
          .cover-title { font-size: 20pt; font-weight: bold; letter-spacing: 1px; margin-top: 6mm; }
          .cover-sub { font-size: 16pt; font-weight: bold; margin-top: 3mm; }
          .cover-school { font-size: 18pt; font-weight: bold; margin-top: 5mm; text-transform: uppercase; }
          .cover-logo { width: 42mm; height: 42mm; object-fit: contain; margin: 16mm auto; display: block; }
          .name-box {
            border: 2px solid #000;
            padding: 4.5mm 8mm;
            width: 82%;
            margin: 6mm auto;
            font-size: 14pt;
            font-weight: bold;
            text-transform: uppercase;
          }
          .nis-box {
            border: 1.5px solid #000;
            padding: 3.5mm 8mm;
            width: 82%;
            margin: 4mm auto;
            font-size: 13pt;
            font-weight: bold;
          }
          .cover-footer {
            margin-top: 28mm;
            text-align: center;
            font-size: 13pt;
            font-weight: bold;
            line-height: 1.45;
          }
          h2.bio-title {
            text-align: center;
            font-size: 13pt;
            text-transform: uppercase;
            margin: 0 0 5mm 0;
            text-decoration: underline;
          }
          table.bio-table { width: 100%; border-collapse: collapse; font-size: 10.5pt; line-height: 1.25; }
          table.bio-table td { vertical-align: top; padding: 0.9mm 1mm; }
          .sign-wrap {
            margin-top: 6mm;
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            font-size: 10.5pt;
            page-break-inside: avoid;
          }
          .photo-box {
            width: 28mm;
            height: 36mm;
            border: 1px solid #000;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 9pt;
            text-align: center;
            margin-left: 24mm;
          }
          .sign-col { width: 74mm; line-height: 1.3; }
          @media print {
            @page { size: A4 portrait; margin: 12mm 18mm; }
            body { margin: 0; }
          }
        </style>
      </head>
      <body>
        <!-- HALAMAN 1: SAMPUL DEPAN -->
        <div class="page cover-page">
          <div class="cover-title">LAPORAN HASIL BELAJAR</div>
          <div class="cover-sub">(R A P O R)</div>
          <div class="cover-school">${cfg.school_name || 'SMA IT RIJALUL GOD'}</div>

          <img src="${logoUrl}" class="cover-logo" onerror="this.style.visibility='hidden'" />

          <div style="font-size:12pt; margin-top:4mm;">Nama Peserta Didik:</div>
          <div class="name-box">${student.name}</div>

          <div style="font-size:12pt; margin-top:4mm;">NIS / NISN:</div>
          <div class="nis-box">${p.nis || student.username || '-'} / ${p.nisn || '-'}</div>

          <div class="cover-footer">
            KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH<br/>
            REPUBLIK INDONESIA
          </div>
        </div>

        <!-- HALAMAN 2: IDENTITAS PESERTA DIDIK -->
        <div class="page">
          <h2 class="bio-title">KETERANGAN TENTANG DIRI PESERTA DIDIK</h2>
          <table class="bio-table">
            <tr><td style="width:8mm;">1.</td><td style="width:58mm;">Nama Peserta Didik (Lengkap)</td><td style="width:5mm;">:</td><td><strong>${student.name}</strong></td></tr>
            <tr><td>2.</td><td>Nomor Induk / NISN</td><td>:</td><td>${p.nis || student.username || '-'} / ${p.nisn || '-'}</td></tr>
            <tr><td>3.</td><td>Tempat, Tanggal Lahir</td><td>:</td><td>${p.birth_place || '-'}, ${formatIndoDate(p.birth_date)}</td></tr>
            <tr><td>4.</td><td>Jenis Kelamin</td><td>:</td><td>${p.gender === 'P' ? 'Perempuan' : 'Laki-laki'}</td></tr>
            <tr><td>5.</td><td>Agama</td><td>:</td><td>${p.religion || 'Islam'}</td></tr>
            <tr><td>6.</td><td>Status dalam Keluarga</td><td>:</td><td>${p.family_status || 'Anak Kandung'}</td></tr>
            <tr><td>7.</td><td>Anak ke-</td><td>:</td><td>${p.child_order || 1}</td></tr>
            <tr><td>8.</td><td>Alamat Peserta Didik</td><td>:</td><td>${p.student_address || '-'}</td></tr>
            <tr><td>9.</td><td>Nomor Telepon Rumah / HP</td><td>:</td><td>${p.student_phone || '-'}</td></tr>
            <tr><td>10.</td><td>Sekolah Asal</td><td>:</td><td>${p.previous_school || '-'}</td></tr>
            <tr><td>11.</td><td>Diterima di sekolah ini</td><td></td><td></td></tr>
            <tr><td></td><td>a. Di kelas</td><td>:</td><td>${p.accepted_grade || 'X'}</td></tr>
            <tr><td></td><td>b. Pada tanggal</td><td>:</td><td>${formatIndoDate(p.accepted_date)}</td></tr>
            <tr><td>12.</td><td>Nama Orang Tua</td><td></td><td></td></tr>
            <tr><td></td><td>a. Ayah</td><td>:</td><td>${p.father_name || '-'}</td></tr>
            <tr><td></td><td>b. Ibu</td><td>:</td><td>${p.mother_name || '-'}</td></tr>
            <tr><td>13.</td><td>Alamat Orang Tua</td><td>:</td><td>${p.parent_address || p.student_address || '-'}</td></tr>
            <tr><td></td><td>Nomor Telepon Rumah / HP</td><td>:</td><td>${p.parent_phone || '-'}</td></tr>
            <tr><td>14.</td><td>Pekerjaan Orang Tua</td><td></td><td></td></tr>
            <tr><td></td><td>a. Ayah</td><td>:</td><td>${p.father_job || '-'}</td></tr>
            <tr><td></td><td>b. Ibu</td><td>:</td><td>${p.mother_job || '-'}</td></tr>
            <tr><td>15.</td><td>Nama Wali Peserta Didik</td><td>:</td><td>${p.guardian_name || '-'}</td></tr>
            <tr><td>16.</td><td>Alamat Wali Peserta Didik</td><td>:</td><td>${p.guardian_address || '-'}</td></tr>
            <tr><td>17.</td><td>Pekerjaan Wali Peserta Didik</td><td>:</td><td>${p.guardian_job || '-'}</td></tr>
          </table>

          <div class="sign-wrap">
            <div class="photo-box">Pas Foto<br/>3 x 4</div>
            <div class="sign-col">
              <div>${cfg.city_name || 'Garut'}, ${formatIndoDate(p.accepted_date || cfg.report_date)}</div>
              <div>Kepala Sekolah,</div>
              <br/><br/><br/>
              <div><strong><u>${cfg.principal_name || 'Kepala Sekolah'}</u></strong></div>
              <div>NIP/NUPTK. ${cfg.principal_nip || '-'}</div>
            </div>
          </div>
        </div>
        <script>
          window.onload = function() { setTimeout(function() { window.print(); }, 300); };
        </script>
      </body>
      </html>
    `);
    win.document.close();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-600" />
            <div>
              <h2 className="font-bold text-slate-800 text-sm sm:text-base">
                Biodata Lengkap Rapor & Cetak Sampul Peserta Didik
              </h2>
              <p className="text-xs text-slate-500">
                Lengkapi NIS, NISN, TTL, Sekolah Asal, dan Data Orang Tua untuk keperluan cetak Sampul & Halaman Identitas Rapor.
              </p>
            </div>
          </div>

          {selectedClass && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="px-3 py-2 rounded-xl border border-emerald-600 text-emerald-700 hover:bg-emerald-50 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Template Excel Kelas {selectedClass}</span>
              </button>
              <label className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Import Biodata Excel</span>
                <input type="file" accept=".xlsx, .xls" onChange={handleImportExcel} className="hidden" />
              </label>
            </div>
          )}
        </div>

        <div className="max-w-xs">
          <label className="block text-[11px] font-bold text-slate-600 mb-1">Pilih Kelas / Rombel</label>
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-bold"
          >
            <option value="">-- Pilih Kelas --</option>
            {availableClasses.map((cls) => (
              <option key={cls} value={cls}>
                Kelas {cls}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!selectedClass ? (
        <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-xs text-slate-400">
          Silakan pilih kelas terlebih dahulu untuk menampilkan daftar biodata siswa.
        </div>
      ) : loading ? (
        <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin text-indigo-600" />
          <span>Memuat biodata siswa kelas {selectedClass}...</span>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-10">No</th>
                <th className="px-4 py-3">Nama Siswa</th>
                <th className="px-4 py-3">NIS / NISN</th>
                <th className="px-4 py-3">TTL</th>
                <th className="px-4 py-3">Nama Ayah / Ibu</th>
                <th className="px-4 py-3 text-center">Status Biodata</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classStudents.map((st, idx) => {
                const p = profilesMap[String(st.id)];
                const isComplete = Boolean(p?.nisn && p?.birth_place && p?.father_name);
                return (
                  <tr key={st.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-bold text-slate-500">{idx + 1}</td>
                    <td className="px-4 py-3 font-bold text-slate-800">{st.name}</td>
                    <td className="px-4 py-3 font-mono">
                      {p?.nis || st.username || '-'} / {p?.nisn || '-'}
                    </td>
                    <td className="px-4 py-3">
                      {p?.birth_place ? `${p.birth_place}, ${formatIndoDate(p.birth_date)}` : '-'}
                    </td>
                    <td className="px-4 py-3">
                      {p?.father_name || '-'} / {p?.mother_name || '-'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {isComplete ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[11px]">
                          Lengkap
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[11px]">
                          Perlu Dilengkapi
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditModal(st)}
                        className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white rounded-lg font-bold transition"
                      >
                        Edit Biodata
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePrintCoverAndBio(st)}
                        className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg font-bold inline-flex items-center gap-1 transition"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Cetak Sampul</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* MODAL EDIT BIODATA SISWA */}
      {editingStudent && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveSingleProfile}
            className="bg-white rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">Edit Biodata Rapor: {editingStudent.student_name}</h3>
                <p className="text-xs text-slate-300">Kelas {editingStudent.class_name}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="text-xs px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20"
              >
                Tutup
              </button>
            </div>

            <div className="p-6 overflow-y-auto grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs flex-1">
              <div>
                <label className="block font-bold text-slate-600 mb-1">NIS</label>
                <input
                  type="text"
                  value={editingStudent.nis}
                  onChange={(e) => setEditingStudent({ ...editingStudent, nis: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">NISN</label>
                <input
                  type="text"
                  value={editingStudent.nisn}
                  onChange={(e) => setEditingStudent({ ...editingStudent, nisn: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Jenis Kelamin</label>
                <select
                  value={editingStudent.gender}
                  onChange={(e) => setEditingStudent({ ...editingStudent, gender: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Tempat Lahir</label>
                <input
                  type="text"
                  value={editingStudent.birth_place}
                  onChange={(e) => setEditingStudent({ ...editingStudent, birth_place: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Tanggal Lahir</label>
                <input
                  type="date"
                  value={editingStudent.birth_date}
                  onChange={(e) => setEditingStudent({ ...editingStudent, birth_date: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Agama</label>
                <input
                  type="text"
                  value={editingStudent.religion}
                  onChange={(e) => setEditingStudent({ ...editingStudent, religion: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Status dalam Keluarga</label>
                <input
                  type="text"
                  value={editingStudent.family_status}
                  onChange={(e) => setEditingStudent({ ...editingStudent, family_status: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Anak Ke-</label>
                <input
                  type="number"
                  min="1"
                  value={editingStudent.child_order}
                  onChange={(e) => setEditingStudent({ ...editingStudent, child_order: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">No. Telp / HP Siswa</label>
                <input
                  type="text"
                  value={editingStudent.student_phone}
                  onChange={(e) => setEditingStudent({ ...editingStudent, student_phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block font-bold text-slate-600 mb-1">Alamat Peserta Didik</label>
                <input
                  type="text"
                  value={editingStudent.student_address}
                  onChange={(e) => setEditingStudent({ ...editingStudent, student_address: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Sekolah Asal (SMP/MTs)</label>
                <input
                  type="text"
                  value={editingStudent.previous_school}
                  onChange={(e) => setEditingStudent({ ...editingStudent, previous_school: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Diterima di Kelas</label>
                <input
                  type="text"
                  value={editingStudent.accepted_grade}
                  onChange={(e) => setEditingStudent({ ...editingStudent, accepted_grade: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Tanggal Diterima</label>
                <input
                  type="date"
                  value={editingStudent.accepted_date}
                  onChange={(e) => setEditingStudent({ ...editingStudent, accepted_date: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Nama Ayah</label>
                <input
                  type="text"
                  value={editingStudent.father_name}
                  onChange={(e) => setEditingStudent({ ...editingStudent, father_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Nama Ibu</label>
                <input
                  type="text"
                  value={editingStudent.mother_name}
                  onChange={(e) => setEditingStudent({ ...editingStudent, mother_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">No. Telp Orang Tua</label>
                <input
                  type="text"
                  value={editingStudent.parent_phone}
                  onChange={(e) => setEditingStudent({ ...editingStudent, parent_phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Pekerjaan Ayah</label>
                <input
                  type="text"
                  value={editingStudent.father_job}
                  onChange={(e) => setEditingStudent({ ...editingStudent, father_job: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Pekerjaan Ibu</label>
                <input
                  type="text"
                  value={editingStudent.mother_job}
                  onChange={(e) => setEditingStudent({ ...editingStudent, mother_job: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Alamat Orang Tua</label>
                <input
                  type="text"
                  value={editingStudent.parent_address}
                  onChange={(e) => setEditingStudent({ ...editingStudent, parent_address: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Nama Wali (Opsional)</label>
                <input
                  type="text"
                  value={editingStudent.guardian_name}
                  onChange={(e) => setEditingStudent({ ...editingStudent, guardian_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Alamat Wali</label>
                <input
                  type="text"
                  value={editingStudent.guardian_address}
                  onChange={(e) => setEditingStudent({ ...editingStudent, guardian_address: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Pekerjaan Wali</label>
                <input
                  type="text"
                  value={editingStudent.guardian_job}
                  onChange={(e) => setEditingStudent({ ...editingStudent, guardian_job: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={Boolean(savingId)}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>{savingId ? 'Menyimpan...' : 'Simpan Biodata'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
