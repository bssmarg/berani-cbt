import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Settings,
  Users,
  BookOpen,
  UserCheck,
  Save,
  Plus,
  RefreshCw,
  Download,
  Upload,
  Info,
  Sparkles,
  FileSpreadsheet,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

const TABS = [
  { id: 'settings', label: 'Pengaturan Rapor', icon: Settings },
  { id: 'students', label: 'Master Siswa', icon: Users },
  { id: 'homerooms', label: 'Wali Kelas', icon: UserCheck },
  { id: 'subjects', label: 'Mapel & Mapping', icon: BookOpen },
];

export default function ReportAdminModule() {
  const [activeTab, setActiveTab] = useState('settings');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importingExcel, setImportingExcel] = useState(false);
  const [notice, setNotice] = useState({ text: '', type: 'info' });

  // 1. Pengaturan Rapor (report_settings)
  const [settings, setSettings] = useState({
    id: 1,
    school_name: '',
    npsn: '',
    school_address: '',
    city_name: '',
    province_name: '',
    principal_name: '',
    principal_nip: '',
    academic_year: '2026/2027',
    semester: 'Ganjil',
    report_date: '',
    midterm_report_date: '',
    weight_slm: 40,
    weight_sts: 30,
    weight_sas: 30,
    cocurricular_mode: 'kokurikuler_2025',
    allow_teacher_input: true,
    allow_homeroom_input: true,
    allow_student_download: false,
  });

  // 2. Master Siswa (users role siswa + report_student_profiles)
  const [students, setStudents] = useState([]);
  const [studentForm, setStudentForm] = useState({
    id: null,
    name: '',
    username: '',
    password: '',
    class_name: '',
    nis: '',
    nisn: '',
    gender: 'L',
    birth_place: '',
    birth_date: '',
    father_name: '',
    mother_name: '',
  });

  // 3. Wali Kelas (report_homerooms + daftar guru dari users)
  const [teachers, setTeachers] = useState([]);
  const [homerooms, setHomerooms] = useState([]);
  const [homeroomForm, setHomeroomForm] = useState({
    id: null,
    class_name: '',
    phase: 'Fase E',
    teacher_id: '',
    teacher_name: '',
    teacher_nip: '',
  });

  // 4. Mapel & Mapping / Gabung Mapel (report_subjects)
  const [subjects, setSubjects] = useState([]);
  const [subjectForm, setSubjectForm] = useState({
    id: null,
    code: '',
    name: '',
    report_label: '',
    subject_group: 'Umum',
    report_group: 'Umum',
    report_sort_order: 1,
    target_grades: 'X,XI,XII',
    kktp: 75,
    merged_into_subject_id: '',
    is_active: true,
  });

  const showNotice = (text, type = 'info') => {
    setNotice({ text, type });
    setTimeout(() => setNotice({ text: '', type: 'info' }), 4000);
  };

  const loadTabData = async (tab = activeTab) => {
    setLoading(true);
    try {
      if (tab === 'settings') {
        const { data, error } = await supabase
          .from('report_settings')
          .select('*')
          .order('id', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (error) throw error;
        if (data) setSettings((prev) => ({ ...prev, ...data }));
      }

      if (tab === 'students') {
        const [{ data: usersData, error: uErr }, { data: profilesData, error: pErr }] =
          await Promise.all([
            supabase
              .from('users')
              .select('id, name, username, class_name, photo_url')
              .eq('role', 'siswa')
              .order('class_name', { ascending: true })
              .order('name', { ascending: true }),
            supabase
              .from('report_student_profiles')
              .select('student_id, nis, nisn, gender, birth_place, birth_date, father_name, mother_name'),
          ]);
        if (uErr) throw uErr;
        if (pErr) throw pErr;

        const profileMap = new Map(
          (profilesData || []).map((p) => [String(p.student_id), p])
        );
        const merged = (usersData || []).map((u) => ({
          ...u,
          profile: profileMap.get(String(u.id)) || {},
        }));
        setStudents(merged);
      }

      if (tab === 'homerooms') {
        const [{ data: hrData, error: hrErr }, { data: guruData, error: gErr }] =
          await Promise.all([
            supabase
              .from('report_homerooms')
              .select('id, class_name, phase, teacher_id, teacher_name, teacher_nip')
              .order('class_name', { ascending: true }),
            supabase
              .from('users')
              .select('id, name, username')
              .eq('role', 'guru')
              .order('name', { ascending: true }),
          ]);
        if (hrErr) throw hrErr;
        if (gErr) throw gErr;
        setHomerooms(hrData || []);
        setTeachers(guruData || []);
      }

      if (tab === 'subjects') {
        const { data, error } = await supabase
          .from('report_subjects')
          .select(
            'id, code, name, report_label, subject_group, report_group, report_sort_order, target_grades, kktp, merged_into_subject_id, is_active'
          )
          .order('report_sort_order', { ascending: true, nullsFirst: false })
          .order('name', { ascending: true });
        if (error) throw error;
        setSubjects(data || []);
      }
    } catch (err) {
      showNotice(`Gagal memuat data: ${err.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTabData(activeTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // --- TEMPLATE & IMPORT EXCEL MASTER SISWA ---
  const handleDownloadStudentTemplate = () => {
    const sampleRows = [
      {
        nama: 'Ahmad Fauzi',
        username: '0091234561',
        password: '123',
        kelas: 'X-A',
        nis: '252610001',
        nisn: '0091234561',
        jenis_kelamin: 'L',
        tempat_lahir: 'Bandung',
        tanggal_lahir: '2010-05-14',
        nama_ayah: 'Hendra Saputra',
        nama_ibu: 'Siti Nurhaliza',
      },
      {
        nama: 'Aisyah Putri',
        username: '0091234562',
        password: '123',
        kelas: 'X-A',
        nis: '252610002',
        nisn: '0091234562',
        jenis_kelamin: 'P',
        tempat_lahir: 'Garut',
        tanggal_lahir: '2010-08-21',
        nama_ayah: 'Dedi Kurniawan',
        nama_ibu: 'Rina Marlina',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template_Master_Siswa');
    XLSX.writeFile(wb, 'Template_Master_Siswa_eRapor.xlsx');
  };

  const handleImportStudentExcel = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportingExcel(true);
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'binary' });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });

        const validRows = rows.filter(
          (r) => String(r.nama || '').trim() && String(r.username || '').trim()
        );

        if (validRows.length === 0) {
          showNotice('Baris data kosong atau kolom nama & username belum diisi.', 'error');
          return;
        }

        const userPayloads = validRows.map((r) => ({
          name: String(r.nama).trim(),
          username: String(r.username).trim(),
          password: String(r.password || '123').trim(),
          role: 'siswa',
          class_name: String(r.kelas || '').trim().toUpperCase() || null,
        }));

        const { data: upsertedUsers, error: uErr } = await supabase
          .from('users')
          .upsert(userPayloads, { onConflict: 'username' })
          .select('id, username');

        if (uErr) throw uErr;

        const idByUsername = new Map(
          (upsertedUsers || []).map((u) => [String(u.username).trim().toLowerCase(), u.id])
        );

        const profilePayloads = validRows
          .map((r) => {
            const uname = String(r.username).trim().toLowerCase();
            const uid = idByUsername.get(uname);
            if (!uid) return null;
            const rawGender = String(r.jenis_kelamin || 'L').trim().toUpperCase();
            return {
              student_id: String(uid),
              nis: String(r.nis || '').trim() || null,
              nisn: String(r.nisn || '').trim() || null,
              gender: rawGender === 'P' ? 'P' : 'L',
              birth_place: String(r.tempat_lahir || '').trim() || null,
              birth_date: String(r.tanggal_lahir || '').trim() || null,
              father_name: String(r.nama_ayah || '').trim() || null,
              mother_name: String(r.nama_ibu || '').trim() || null,
              updated_at: new Date().toISOString(),
            };
          })
          .filter(Boolean);

        if (profilePayloads.length > 0) {
          const { error: pErr } = await supabase
            .from('report_student_profiles')
            .upsert(profilePayloads, { onConflict: 'student_id' });
          if (pErr) throw pErr;
        }

        await loadTabData('students');
        showNotice(`Berhasil mengimpor ${validRows.length} data Master Siswa & biodata rapor!`);
      } catch (err) {
        showNotice(`Gagal import Excel siswa: ${err.message}`, 'error');
      } finally {
        setImportingExcel(false);
        e.target.value = '';
      }
    };
    reader.onerror = () => {
      setImportingExcel(false);
      showNotice('Gagal membaca file Excel dari perangkat.', 'error');
    };
    reader.readAsBinaryString(file);
  };

  // Simpan Pengaturan Rapor
  const handleSaveSettings = async (e) => {
    e.preventDefault();
    const totalWeight =
      Number(settings.weight_slm || 0) +
      Number(settings.weight_sts || 0) +
      Number(settings.weight_sas || 0);

    if (totalWeight !== 100) {
      showNotice(`Total bobot nilai harus 100% (saat ini ${totalWeight}%).`, 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...settings,
        weight_slm: Number(settings.weight_slm),
        weight_sts: Number(settings.weight_sts),
        weight_sas: Number(settings.weight_sas),
        report_date: settings.report_date || null,
        midterm_report_date: settings.midterm_report_date || null,
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase
        .from('report_settings')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;
      showNotice('Pengaturan rapor berhasil disimpan.');
    } catch (err) {
      showNotice(`Gagal menyimpan pengaturan: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Simpan Siswa Manual (users + report_student_profiles)
  const handleSaveStudent = async (e) => {
    e.preventDefault();
    if (!studentForm.name.trim() || !studentForm.username.trim()) {
      showNotice('Nama dan username/NIS siswa wajib diisi.', 'error');
      return;
    }
    if (!studentForm.id && !studentForm.password.trim()) {
      showNotice('Password awal wajib diisi untuk siswa baru.', 'error');
      return;
    }

    setSaving(true);
    try {
      let studentUserId = studentForm.id;

      if (!studentUserId) {
        const { data: createdUser, error: uErr } = await supabase
          .from('users')
          .insert({
            name: studentForm.name.trim(),
            username: studentForm.username.trim(),
            password: studentForm.password.trim(),
            role: 'siswa',
            class_name: studentForm.class_name.trim().toUpperCase() || null,
          })
          .select('id')
          .single();
        if (uErr) throw uErr;
        studentUserId = createdUser.id;
      } else {
        const userUpdate = {
          name: studentForm.name.trim(),
          username: studentForm.username.trim(),
          class_name: studentForm.class_name.trim().toUpperCase() || null,
        };
        if (studentForm.password.trim()) {
          userUpdate.password = studentForm.password.trim();
        }
        const { error: uErr } = await supabase
          .from('users')
          .update(userUpdate)
          .eq('id', studentUserId);
        if (uErr) throw uErr;
      }

      const { error: pErr } = await supabase
        .from('report_student_profiles')
        .upsert(
          {
            student_id: String(studentUserId),
            nis: studentForm.nis.trim() || null,
            nisn: studentForm.nisn.trim() || null,
            gender: studentForm.gender || null,
            birth_place: studentForm.birth_place.trim() || null,
            birth_date: studentForm.birth_date || null,
            father_name: studentForm.father_name.trim() || null,
            mother_name: studentForm.mother_name.trim() || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'student_id' }
        );
      if (pErr) throw pErr;

      setStudentForm({
        id: null,
        name: '',
        username: '',
        password: '',
        class_name: studentForm.class_name,
        nis: '',
        nisn: '',
        gender: 'L',
        birth_place: '',
        birth_date: '',
        father_name: '',
        mother_name: '',
      });
      await loadTabData('students');
      showNotice('Data siswa & profil rapor berhasil disimpan.');
    } catch (err) {
      showNotice(`Gagal menyimpan siswa: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Simpan Wali Kelas
  const handleSaveHomeroom = async (e) => {
    e.preventDefault();
    if (!homeroomForm.class_name.trim() || !homeroomForm.teacher_name.trim()) {
      showNotice('Nama kelas dan nama wali kelas wajib diisi.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        class_name: homeroomForm.class_name.trim().toUpperCase(),
        phase: homeroomForm.phase.trim() || null,
        teacher_id: homeroomForm.teacher_id || homeroomForm.teacher_name.trim(),
        teacher_name: homeroomForm.teacher_name.trim(),
        teacher_nip: homeroomForm.teacher_nip.trim() || null,
        updated_at: new Date().toISOString(),
      };
      if (homeroomForm.id) payload.id = homeroomForm.id;

      const { error } = await supabase
        .from('report_homerooms')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;

      setHomeroomForm({
        id: null,
        class_name: '',
        phase: 'Fase E',
        teacher_id: '',
        teacher_name: '',
        teacher_nip: '',
      });
      await loadTabData('homerooms');
      showNotice('Data wali kelas berhasil disimpan.');
    } catch (err) {
      showNotice(`Gagal menyimpan wali kelas: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Simpan Mapel & Mapping Rapor
  const handleSaveSubject = async (e) => {
    e.preventDefault();
    if (!subjectForm.code.trim() || !subjectForm.name.trim()) {
      showNotice('Kode dan nama mapel wajib diisi.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        code: subjectForm.code.trim().toUpperCase(),
        name: subjectForm.name.trim(),
        report_label: subjectForm.report_label.trim() || subjectForm.name.trim(),
        subject_group: subjectForm.subject_group.trim() || 'Umum',
        report_group: subjectForm.report_group.trim() || subjectForm.subject_group.trim() || 'Umum',
        report_sort_order: Number(subjectForm.report_sort_order) || 1,
        target_grades: subjectForm.target_grades.trim() || 'X,XI,XII',
        kktp: Number(subjectForm.kktp) || 75,
        merged_into_subject_id: subjectForm.merged_into_subject_id || null,
        is_active: Boolean(subjectForm.is_active),
      };
      if (subjectForm.id) payload.id = subjectForm.id;

      const { error } = await supabase
        .from('report_subjects')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;

      setSubjectForm({
        id: null,
        code: '',
        name: '',
        report_label: '',
        subject_group: 'Umum',
        report_group: 'Umum',
        report_sort_order: (subjects.length || 0) + 1,
        target_grades: 'X,XI,XII',
        kktp: 75,
        merged_into_subject_id: '',
        is_active: true,
      });
      await loadTabData('subjects');
      showNotice('Mapel & mapping rapor berhasil disimpan.');
    } catch (err) {
      showNotice(`Gagal menyimpan mapel: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 outline-none transition';

  return (
    <div className="space-y-5 p-5 sm:p-6 bg-slate-50/40">
      {/* HEADER MODERN */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-800 tracking-tight">
                Manajemen e-Rapor Kurikulum Merdeka
              </h2>
              <span className="hidden sm:inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-100">
                Panel Admin
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Kelola identitas sekolah, bobot penilaian, master biodata siswa, wali kelas, dan pemetaan mata pelajaran.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => loadTabData(activeTab)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 hover:border-slate-300 shadow-2xs transition"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-indigo-600 ${loading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
      </div>

      {notice.text && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold flex items-center gap-2 shadow-2xs ${
            notice.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-indigo-200 bg-indigo-50/90 text-indigo-900'
          }`}
        >
          <Info className="w-4 h-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* NAVIGASI PILL SUB-TAB */}
      <div className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-slate-200/70 border border-slate-200/80">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-white text-indigo-700 shadow-xs ring-1 ring-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? 'text-indigo-600' : 'text-slate-500'}`} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PENGATURAN RAPOR */}
      {activeTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-5"
        >
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-extrabold text-slate-800">Identitas Satuan Pendidikan & Periode Aktif</h3>
            <p className="text-xs text-slate-500">Data ini otomatis dicetak pada sampul dan halaman pengesahan e-Rapor siswa.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Nama Sekolah</label>
              <input
                className={inputClass}
                placeholder="Contoh: SMA IT Rijalul God"
                value={settings.school_name || ''}
                onChange={(e) => setSettings({ ...settings, school_name: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">NPSN</label>
              <input
                className={inputClass}
                placeholder="8 digit NPSN sekolah"
                value={settings.npsn || ''}
                onChange={(e) => setSettings({ ...settings, npsn: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Tahun Ajaran & Semester</label>
              <div className="flex gap-2">
                <input
                  className={inputClass}
                  placeholder="2026/2027"
                  value={settings.academic_year || ''}
                  onChange={(e) => setSettings({ ...settings, academic_year: e.target.value })}
                />
                <select
                  className={inputClass}
                  value={settings.semester || 'Ganjil'}
                  onChange={(e) => setSettings({ ...settings, semester: e.target.value })}
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Nama Kepala Sekolah</label>
              <input
                className={inputClass}
                placeholder="Nama lengkap beserta gelar"
                value={settings.principal_name || ''}
                onChange={(e) => setSettings({ ...settings, principal_name: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">NIP / NUPTK Kepala Sekolah</label>
              <input
                className={inputClass}
                placeholder="Kosongkan jika tidak ada"
                value={settings.principal_nip || ''}
                onChange={(e) => setSettings({ ...settings, principal_nip: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Kota/Kabupaten & Tanggal Rapor</label>
              <div className="flex gap-2">
                <input
                  className={inputClass}
                  placeholder="Contoh: Garut"
                  value={settings.city_name || ''}
                  onChange={(e) => setSettings({ ...settings, city_name: e.target.value })}
                />
                <input
                  type="date"
                  className={inputClass}
                  value={settings.report_date || ''}
                  onChange={(e) => setSettings({ ...settings, report_date: e.target.value })}
                />
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-100">
              <label className="block text-xs font-bold text-indigo-950 mb-1">
                Proporsi Bobot Nilai (Total = 100%)
              </label>
              <div className="grid grid-cols-3 gap-2 mt-1.5">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 block mb-0.5">SLM (%)</span>
                  <input
                    type="number"
                    className={inputClass}
                    value={settings.weight_slm ?? 40}
                    onChange={(e) => setSettings({ ...settings, weight_slm: e.target.value })}
                  />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-500 block mb-0.5">STS (%)</span>
                  <input
                    type="number"
                    className={inputClass}
                    value={settings.weight_sts ?? 30}
                    onChange={(e) => setSettings({ ...settings, weight_sts: e.target.value })}
                  />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-500 block mb-0.5">SAS (%)</span>
                  <input
                    type="number"
                    className={inputClass}
                    value={settings.weight_sas ?? 30}
                    onChange={(e) => setSettings({ ...settings, weight_sas: e.target.value })}
                  />
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Format Kegiatan Kokurikuler</label>
              <select
                className={inputClass}
                value={settings.cocurricular_mode || 'kokurikuler_2025'}
                onChange={(e) => setSettings({ ...settings, cocurricular_mode: e.target.value })}
              >
                <option value="kokurikuler_2025">Kokurikuler (Mulai TA 2025/2026)</option>
                <option value="p5">Projek P5</option>
              </select>
              <p className="text-[11px] text-slate-500 mt-1.5">Menentukan format lembar kokurikuler/P5 pada cetak rapor.</p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col justify-center gap-2 text-xs font-semibold text-slate-700">
              <label className="inline-flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  className="rounded text-indigo-600"
                  checked={Boolean(settings.allow_teacher_input)}
                  onChange={(e) => setSettings({ ...settings, allow_teacher_input: e.target.checked })}
                />
                <span>Buka akses input nilai Guru Mapel</span>
              </label>
              <label className="inline-flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  className="rounded text-indigo-600"
                  checked={Boolean(settings.allow_homeroom_input)}
                  onChange={(e) => setSettings({ ...settings, allow_homeroom_input: e.target.checked })}
                />
                <span>Buka akses input Wali Kelas</span>
              </label>
              <label className="inline-flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  className="rounded text-indigo-600"
                  checked={Boolean(settings.allow_student_download)}
                  onChange={(e) => setSettings({ ...settings, allow_student_download: e.target.checked })}
                />
                <span>Izinkan Siswa melihat/unduh rapor</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 shadow-sm transition"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan Rapor'}</span>
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: MASTER SISWA (MANUAL + IMPORT EXCEL + TEMPLATE) */}
      {activeTab === 'students' && (
        <div className="space-y-4">
          {/* Banner Import Massal Excel */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-800">
                  Import Massal Master Siswa & Biodata Rapor (.xlsx)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kolom template: <b>nama</b>, <b>username</b>, <b>password</b>, <b>kelas</b>, <b>nis</b>, <b>nisn</b>, <b>jenis_kelamin</b> (L/P), <b>tempat_lahir</b>, <b>tanggal_lahir</b>, <b>nama_ayah</b>, <b>nama_ibu</b>.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadStudentTemplate}
                className="px-3.5 py-2 rounded-xl border border-emerald-600 text-emerald-700 hover:bg-emerald-50 text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Template</span>
              </button>
              <label
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition ${
                  importingExcel
                    ? 'bg-emerald-400 cursor-wait'
                    : 'bg-emerald-600 hover:bg-emerald-700 cursor-pointer'
                }`}
              >
                {importingExcel ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{importingExcel ? 'Mengimpor...' : 'Upload Excel Siswa'}</span>
                <input
                  type="file"
                  accept=".xlsx, .xls"
                  disabled={importingExcel}
                  onChange={handleImportStudentExcel}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Form Input / Edit Manual */}
          <form
            onSubmit={handleSaveStudent}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs sm:text-sm font-extrabold text-slate-800">
                {studentForm.id ? 'Edit Biodata Siswa Terpilih' : 'Input Satuan Master Siswa'}
              </h3>
              {studentForm.id && (
                <button
                  type="button"
                  onClick={() =>
                    setStudentForm({
                      id: null,
                      name: '',
                      username: '',
                      password: '',
                      class_name: '',
                      nis: '',
                      nisn: '',
                      gender: 'L',
                      birth_place: '',
                      birth_date: '',
                      father_name: '',
                      mother_name: '',
                    })
                  }
                  className="text-xs font-bold text-rose-600 hover:underline"
                >
                  Batal Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <input
                className={inputClass}
                placeholder="Nama Lengkap Siswa *"
                value={studentForm.name}
                onChange={(e) => setStudentForm({ ...studentForm, name: e.target.value })}
              />
              <input
                className={inputClass}
                placeholder="Username Login *"
                value={studentForm.username}
                onChange={(e) => setStudentForm({ ...studentForm, username: e.target.value })}
              />
              <input
                type="password"
                className={inputClass}
                placeholder={studentForm.id ? 'Password baru (opsional)' : 'Password Awal *'}
                value={studentForm.password}
                onChange={(e) => setStudentForm({ ...studentForm, password: e.target.value })}
              />
              <input
                className={inputClass}
                placeholder="Kelas (misal: X-A)"
                value={studentForm.class_name}
                onChange={(e) => setStudentForm({ ...studentForm, class_name: e.target.value })}
              />
              <input
                className={inputClass}
                placeholder="NIS Sekolah"
                value={studentForm.nis}
                onChange={(e) => setStudentForm({ ...studentForm, nis: e.target.value })}
              />
              <input
                className={inputClass}
                placeholder="NISN Nasional"
                value={studentForm.nisn}
                onChange={(e) => setStudentForm({ ...studentForm, nisn: e.target.value })}
              />
              <select
                className={inputClass}
                value={studentForm.gender}
                onChange={(e) => setStudentForm({ ...studentForm, gender: e.target.value })}
              >
                <option value="L">Laki-laki (L)</option>
                <option value="P">Perempuan (P)</option>
              </select>
              <input
                className={inputClass}
                placeholder="Nama Ayah"
                value={studentForm.father_name}
                onChange={(e) => setStudentForm({ ...studentForm, father_name: e.target.value })}
              />
              <input
                className={inputClass}
                placeholder="Nama Ibu"
                value={studentForm.mother_name}
                onChange={(e) => setStudentForm({ ...studentForm, mother_name: e.target.value })}
              />
              <input
                className={inputClass}
                placeholder="Tempat Lahir"
                value={studentForm.birth_place}
                onChange={(e) => setStudentForm({ ...studentForm, birth_place: e.target.value })}
              />
              <input
                type="date"
                className={inputClass}
                value={studentForm.birth_date}
                onChange={(e) => setStudentForm({ ...studentForm, birth_date: e.target.value })}
              />
              <div className="flex items-center">
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 shadow-xs transition"
                >
                  <Plus className="h-4 w-4" />
                  <span>{studentForm.id ? 'Simpan Perubahan' : 'Tambah Siswa'}</span>
                </button>
              </div>
            </div>
          </form>

          {/* Tabel Daftar Siswa */}
          <div className="bg-white overflow-x-auto rounded-2xl border border-slate-200/80 shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Nama Lengkap</th>
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3">NIS / NISN</th>
                  <th className="px-4 py-3">L/P</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-bold text-slate-800">{s.name}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">{s.username}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-bold">
                        {s.class_name || '-'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {s.profile?.nis || '-'} / {s.profile?.nisn || '-'}
                    </td>
                    <td className="px-4 py-3 font-semibold">{s.profile?.gender || '-'}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setStudentForm({
                            id: s.id,
                            name: s.name || '',
                            username: s.username || '',
                            password: '',
                            class_name: s.class_name || '',
                            nis: s.profile?.nis || '',
                            nisn: s.profile?.nisn || '',
                            gender: s.profile?.gender || 'L',
                            birth_place: s.profile?.birth_place || '',
                            birth_date: s.profile?.birth_date || '',
                            father_name: s.profile?.father_name || '',
                            mother_name: s.profile?.mother_name || '',
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white font-bold transition"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
                {!students.length && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-400">
                      Belum ada data master siswa. Silakan upload template Excel atau tambahkan secara manual di atas.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: WALI KELAS */}
      {activeTab === 'homerooms' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSaveHomeroom}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4"
          >
            <div>
              <h3 className="text-sm font-extrabold text-slate-800">Penugasan Wali Kelas per Rombel</h3>
              <p className="text-xs text-slate-500">Hubungkan kelas dengan akun guru agar guru dapat mengakses menu Wali Kelas & P5.</p>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Nama Kelas *</label>
                <input
                  className={inputClass}
                  placeholder="Contoh: X-A"
                  value={homeroomForm.class_name}
                  onChange={(e) => setHomeroomForm({ ...homeroomForm, class_name: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Fase Kurikulum</label>
                <input
                  className={inputClass}
                  placeholder="Fase E / Fase F"
                  value={homeroomForm.phase}
                  onChange={(e) => setHomeroomForm({ ...homeroomForm, phase: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Pilih Akun Guru</label>
                <select
                  className={inputClass}
                  value={homeroomForm.teacher_id}
                  onChange={(e) => {
                    const selected = teachers.find((t) => String(t.id) === e.target.value);
                    setHomeroomForm({
                      ...homeroomForm,
                      teacher_id: e.target.value,
                      teacher_name: selected ? selected.name : homeroomForm.teacher_name,
                    });
                  }}
                >
                  <option value="">-- Pilih Akun Guru --</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Nama Tercetak di Rapor *</label>
                <input
                  className={inputClass}
                  placeholder="Nama lengkap & gelar"
                  value={homeroomForm.teacher_name}
                  onChange={(e) => setHomeroomForm({ ...homeroomForm, teacher_name: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">NIP / NIY & Simpan</label>
                <div className="flex gap-2">
                  <input
                    className={inputClass}
                    placeholder="NIP/NIY (opsional)"
                    value={homeroomForm.teacher_nip}
                    onChange={(e) => setHomeroomForm({ ...homeroomForm, teacher_nip: e.target.value })}
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 shrink-0 shadow-xs transition"
                  >
                    Simpan
                  </button>
                </div>
              </div>
            </div>
          </form>

          <div className="bg-white overflow-x-auto rounded-2xl border border-slate-200/80 shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3">Fase</th>
                  <th className="px-4 py-3">Wali Kelas</th>
                  <th className="px-4 py-3">NIP/NIY</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {homerooms.map((hr) => (
                  <tr key={hr.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-bold text-indigo-700">{hr.class_name}</td>
                    <td className="px-4 py-3">{hr.phase || '-'}</td>
                    <td className="px-4 py-3 font-semibold text-slate-800">{hr.teacher_name}</td>
                    <td className="px-4 py-3 text-slate-600">{hr.teacher_nip || '-'}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setHomeroomForm(hr)}
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white font-bold transition"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
                {!homerooms.length && (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400">
                      Belum ada data wali kelas terdaftar.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: MAPEL & MAPPING RAPOR (DILENGKAPI LABEL & PETUNJUK TIAP KOLOM) */}
      {activeTab === 'subjects' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSaveSubject}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-800">
                  {subjectForm.id ? 'Edit Pengaturan Mata Pelajaran' : 'Tambah & Pemetaan Mata Pelajaran Rapor'}
                </h3>
                <p className="text-xs text-slate-500">
                  Setiap kolom memiliki keterangan fungsi agar urutan, pengelompokan, KKTP, dan penggabungan nilai di e-Rapor sesuai standar dinas.
                </p>
              </div>
              {subjectForm.id && (
                <button
                  type="button"
                  onClick={() =>
                    setSubjectForm({
                      id: null,
                      code: '',
                      name: '',
                      report_label: '',
                      subject_group: 'Umum',
                      report_group: 'Umum',
                      report_sort_order: (subjects.length || 0) + 1,
                      target_grades: 'X,XI,XII',
                      kktp: 75,
                      merged_into_subject_id: '',
                      is_active: true,
                    })
                  }
                  className="text-xs font-bold text-rose-600 hover:underline"
                >
                  Batal Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              {/* 1. Kode Mapel */}
              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  1. Kode Mapel <span className="text-rose-500">*</span>
                </label>
                <input
                  className={inputClass}
                  placeholder="Contoh: KIM-X atau MTK"
                  value={subjectForm.code}
                  onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value })}
                />
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  Kode unik singkat identitas mata pelajaran di database & template Excel.
                </p>
              </div>

              {/* 2. Nama Mapel Sistem */}
              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  2. Nama Mapel (Input Guru) <span className="text-rose-500">*</span>
                </label>
                <input
                  className={inputClass}
                  placeholder="Contoh: Kimia"
                  value={subjectForm.name}
                  onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })}
                />
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  Nama mapel yang dipilih guru pada halaman <b>Input Rapor & TP</b>.
                </p>
              </div>

              {/* 3. Label Cetak di Rapor */}
              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  3. Nama Tercetak di Rapor
                </label>
                <input
                  className={inputClass}
                  placeholder="Kosongkan jika sama dengan Nama Mapel"
                  value={subjectForm.report_label}
                  onChange={(e) => setSubjectForm({ ...subjectForm, report_label: e.target.value })}
                />
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  Nama resmi yang dicetak pada tabel nilai PDF e-Rapor Dinas siswa.
                </p>
              </div>

              {/* 4. Kelompok Mapel Rapor */}
              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  4. Kelompok Rapor
                </label>
                <select
                  className={inputClass}
                  value={subjectForm.report_group}
                  onChange={(e) =>
                    setSubjectForm({
                      ...subjectForm,
                      report_group: e.target.value,
                      subject_group: e.target.value,
                    })
                  }
                >
                  <option value="Umum">A. Kelompok Mata Pelajaran Umum</option>
                  <option value="Pilihan">B. Kelompok Mata Pelajaran Pilihan</option>
                  <option value="Muatan Lokal">C. Muatan Lokal</option>
                </select>
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  Menentukan bagian pengelompokan mapel di lembaran cetak rapor & leger.
                </p>
              </div>

              {/* 5. Nomor Urut Tampil */}
              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  5. Nomor Urut di Rapor
                </label>
                <input
                  type="number"
                  min="1"
                  className={inputClass}
                  placeholder="1, 2, 3..."
                  value={subjectForm.report_sort_order}
                  onChange={(e) => setSubjectForm({ ...subjectForm, report_sort_order: e.target.value })}
                />
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  Angka urutan baris mapel saat dicetak (angka kecil tampil lebih atas).
                </p>
              </div>

              {/* 6. KKTP / KKM */}
              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  6. Nilai KKTP (Ketuntasan)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  className={inputClass}
                  placeholder="75"
                  value={subjectForm.kktp}
                  onChange={(e) => setSubjectForm({ ...subjectForm, kktp: e.target.value })}
                />
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  Batas minimal ketercapaian tujuan pembelajaran (nilai di bawah KKTP ditandai merah).
                </p>
              </div>

              {/* 7. Gabung Mapel (Mapping) */}
              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  7. Mapping Penggabungan Nilai
                </label>
                <select
                  className={inputClass}
                  value={subjectForm.merged_into_subject_id || ''}
                  onChange={(e) =>
                    setSubjectForm({ ...subjectForm, merged_into_subject_id: e.target.value })
                  }
                >
                  <option value="">Tampil Mandiri (Tidak Digabung)</option>
                  {subjects
                    .filter((s) => s.id !== subjectForm.id)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        Gabung ke: {s.report_label || s.name}
                      </option>
                    ))}
                </select>
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  Pilih mapel induk jika nilai mapel ini dirata-rata ke 1 mapel rapor (misal: Fisika/Kimia/Biologi ke IPA).
                </p>
              </div>

              {/* 8. Tombol Simpan */}
              <div className="p-3 rounded-xl bg-indigo-50/50 border border-indigo-100 flex flex-col justify-between">
                <div>
                  <span className="block text-xs font-bold text-indigo-950 mb-1">8. Simpan Konfigurasi</span>
                  <p className="text-[11px] leading-snug text-slate-600">
                    Pastikan kode, kelompok, dan urutan sudah benar sebelum menyimpan.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="mt-3 w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 shadow-xs transition"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{subjectForm.id ? 'Update Mapel' : 'Simpan Mapel'}</span>
                </button>
              </div>
            </div>
          </form>

          <div className="bg-white overflow-x-auto rounded-2xl border border-slate-200/80 shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 w-14 text-center">Urut</th>
                  <th className="px-4 py-3">Kode</th>
                  <th className="px-4 py-3">Mapel Input</th>
                  <th className="px-4 py-3">Label Cetak Rapor</th>
                  <th className="px-4 py-3">Kelompok</th>
                  <th className="px-4 py-3 text-center">KKTP</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjects.map((subj) => (
                  <tr key={subj.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 text-center font-bold text-slate-500">
                      {subj.report_sort_order ?? '-'}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-indigo-700">{subj.code}</td>
                    <td className="px-4 py-3 font-semibold text-slate-800">{subj.name}</td>
                    <td className="px-4 py-3 text-slate-700">{subj.report_label || subj.name}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                        {subj.report_group || subj.subject_group}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center font-bold">{subj.kktp ?? 75}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSubjectForm(subj)}
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white font-bold transition"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
                {!subjects.length && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-400">
                      Belum ada mata pelajaran terdaftar.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
