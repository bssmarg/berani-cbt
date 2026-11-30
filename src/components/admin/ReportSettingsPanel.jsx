import React, { useState, useEffect, useMemo } from 'react';
import {
  Settings, BookOpen, UserCheck, Plus, Trash2, Save, RefreshCw, School
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

export default function ReportSettingsPanel({ users = [], showToast }) {
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  // 1. Pengaturan Umum Rapor
  const [settings, setSettings] = useState({
    school_name: 'SMA IT RIJALUL GOD',
    npsn: '',
    school_address: 'Jalan Raya Cipari Rt 05/02',
    city_name: 'Garut',
    province_name: 'Jawa Barat',
    principal_name: 'Ridwan Aminullah, S.Pd.',
    principal_nip: '',
    academic_year: '2026/2027',
    semester: '1',
    report_date: new Date().toISOString().slice(0, 10),
    midterm_report_date: new Date().toISOString().slice(0, 10),
    weight_slm: 50,
    weight_sts: 25,
    weight_sas: 25,
  });

  // 2. Mata Pelajaran Kurikulum Merdeka SMA
  const [subjects, setSubjects] = useState([]);
  const [newSubj, setNewSubj] = useState({
    code: '',
    name: '',
    subject_group: 'UMUM',
    target_grades: 'X,XI,XII',
    kktp: 75,
  });
  const [addingSubj, setAddingSubj] = useState(false);

  // 3. Penugasan Wali Kelas
  const [homerooms, setHomerooms] = useState([]);
  const [newHomeroom, setNewHomeroom] = useState({
    class_name: '',
    phase: 'F',
    teacher_id: '',
    teacher_nip: '',
  });
  const [savingHomeroom, setSavingHomeroom] = useState(false);

  const teachers = useMemo(
    () =>
      users
        .filter((u) => u.role === 'guru' || u.role === 'admin')
        .sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    [users]
  );

  const availableClasses = useMemo(() => {
    const set = new Set();
    users.forEach((u) => {
      if (u.role === 'siswa' && u.class_name) {
        set.add(String(u.class_name).trim().toUpperCase());
      }
    });
    return Array.from(set).sort();
  }, [users]);

  const loadReportConfig = async () => {
    setLoading(true);
    try {
      const [setRes, subjRes, hrRes] = await Promise.all([
        supabase.from('report_settings').select('*').eq('id', 1).single(),
        supabase.from('report_subjects').select('*').order('sort_order', { ascending: true }),
        supabase.from('report_homerooms').select('*').order('class_name', { ascending: true }),
      ]);

      if (setRes.data) {
        setSettings((prev) => ({ ...prev, ...setRes.data }));
      }
      if (subjRes.data) setSubjects(subjRes.data);
      if (hrRes.data) setHomerooms(hrRes.data);
    } catch (err) {
      showToast(`Gagal memuat pengaturan rapor: ${err.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReportConfig();
  }, []);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    const totalWeight =
      Number(settings.weight_slm || 0) +
      Number(settings.weight_sts || 0) +
      Number(settings.weight_sas || 0);

    if (totalWeight !== 100) {
      showToast(`Total bobot penilaian (SLM + STS + SAS) harus tepat 100%. Saat ini: ${totalWeight}%.`, 'error');
      return;
    }

    setSavingSettings(true);
    try {
      const { error } = await supabase.from('report_settings').upsert({
        id: 1,
        ...settings,
        weight_slm: Number(settings.weight_slm),
        weight_sts: Number(settings.weight_sts),
        weight_sas: Number(settings.weight_sas),
        updated_at: new Date().toISOString(),
      });

      if (error) {
        showToast(`Gagal menyimpan pengaturan: ${error.message}`, 'error');
      } else {
        showToast('Pengaturan Rapor Kurikulum Merdeka SMA berhasil disimpan!');
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddSubject = async (e) => {
    e.preventDefault();
    if (!newSubj.code.trim() || !newSubj.name.trim()) return;
    setAddingSubj(true);
    try {
      const nextOrder = subjects.length > 0 ? Math.max(...subjects.map((s) => s.sort_order || 0)) + 1 : 1;
      const { data, error } = await supabase
        .from('report_subjects')
        .insert([
          {
            code: newSubj.code.trim().toUpperCase(),
            name: newSubj.name.trim(),
            subject_group: newSubj.subject_group,
            target_grades: newSubj.target_grades.trim().toUpperCase() || 'X,XI,XII',
            kktp: Number(newSubj.kktp) || 75,
            sort_order: nextOrder,
          },
        ])
        .select()
        .single();

      if (error) {
        showToast(`Gagal menambah mapel: ${error.message}`, 'error');
      } else if (data) {
        setSubjects((prev) => [...prev, data]);
        setNewSubj({ code: '', name: '', subject_group: 'UMUM', target_grades: 'X,XI,XII', kktp: 75 });
        showToast(`Mata pelajaran "${data.name}" ditambahkan.`);
      }
    } finally {
      setAddingSubj(false);
    }
  };

  const handleUpdateSubjectField = async (id, field, value) => {
    setSubjects((prev) => prev.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
    await supabase.from('report_subjects').update({ [field]: value }).eq('id', id);
  };

  const handleDeleteSubject = async (id, name) => {
    if (!window.confirm(`Hapus mata pelajaran "${name}" dari daftar rapor?`)) return;
    const { error } = await supabase.from('report_subjects').delete().eq('id', id);
    if (!error) {
      setSubjects((prev) => prev.filter((s) => s.id !== id));
      showToast('Mata pelajaran dihapus.');
    }
  };

  const handleSaveHomeroom = async (e) => {
    e.preventDefault();
    if (!newHomeroom.class_name || !newHomeroom.teacher_id) {
      showToast('Pilih kelas dan guru wali kelas terlebih dahulu.', 'error');
      return;
    }

    const teacherObj = teachers.find((t) => String(t.id) === String(newHomeroom.teacher_id));
    if (!teacherObj) return;

    setSavingHomeroom(true);
    try {
      const { data, error } = await supabase
        .from('report_homerooms')
        .upsert(
          {
            class_name: newHomeroom.class_name.trim().toUpperCase(),
            phase: newHomeroom.phase,
            teacher_id: String(teacherObj.id),
            teacher_name: teacherObj.name,
            teacher_nip: newHomeroom.teacher_nip.trim(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'class_name' }
        )
        .select()
        .single();

      if (error) {
        showToast(`Gagal menyimpan wali kelas: ${error.message}`, 'error');
      } else if (data) {
        setHomerooms((prev) => {
          const filtered = prev.filter((h) => h.class_name !== data.class_name);
          return [...filtered, data].sort((a, b) => a.class_name.localeCompare(b.class_name));
        });
        setNewHomeroom({ class_name: '', phase: 'F', teacher_id: '', teacher_nip: '' });
        showToast(`Wali Kelas ${data.class_name} berhasil ditetapkan ke ${data.teacher_name}!`);
      }
    } finally {
      setSavingHomeroom(false);
    }
  };

  const handleDeleteHomeroom = async (id, className) => {
    if (!window.confirm(`Hapus penugasan wali kelas untuk ${className}?`)) return;
    const { error } = await supabase.from('report_homerooms').delete().eq('id', id);
    if (!error) {
      setHomerooms((prev) => prev.filter((h) => h.id !== id));
      showToast('Penugasan wali kelas dihapus.');
    }
  };

  if (loading) {
    return (
      <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
        <RefreshCw className="w-4 h-4 animate-spin text-indigo-600" />
        <span>Memuat pengaturan Rapor Kurikulum Merdeka SMA...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* BAGIAN 1: IDENTITAS SEKOLAH & FORMULA BOBOT RAPOR */}
      <form onSubmit={handleSaveSettings} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <School className="w-5 h-5 text-indigo-600" />
            <div>
              <h2 className="font-bold text-slate-800 text-sm sm:text-base">
                1. Identitas Sekolah, Periode & Bobot Nilai Rapor (Kurmer SMA)
              </h2>
              <p className="text-xs text-slate-500">
                Data ini otomatis tampil di Kop Rapor, Halaman Identitas, dan menjadi acuan perhitungan nilai akhir mapel.
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={savingSettings}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-400 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shadow-sm transition"
          >
            {savingSettings ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="lg:col-span-2">
            <label className="block font-bold text-slate-600 mb-1">Nama Sekolah</label>
            <input
              type="text"
              required
              value={settings.school_name}
              onChange={(e) => setSettings({ ...settings, school_name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">NPSN</label>
            <input
              type="text"
              value={settings.npsn || ''}
              onChange={(e) => setSettings({ ...settings, npsn: e.target.value })}
              placeholder="Contoh: 2020xxxx"
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Kabupaten / Kota (Tempat TTD)</label>
            <input
              type="text"
              value={settings.city_name}
              onChange={(e) => setSettings({ ...settings, city_name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block font-bold text-slate-600 mb-1">Alamat Sekolah</label>
            <input
              type="text"
              value={settings.school_address}
              onChange={(e) => setSettings({ ...settings, school_address: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Nama Kepala Sekolah</label>
            <input
              type="text"
              value={settings.principal_name}
              onChange={(e) => setSettings({ ...settings, principal_name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">NIP / NUPTK Kepala Sekolah</label>
            <input
              type="text"
              value={settings.principal_nip || ''}
              onChange={(e) => setSettings({ ...settings, principal_nip: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-600 mb-1">Tahun Pelajaran Aktif</label>
            <input
              type="text"
              required
              value={settings.academic_year}
              onChange={(e) => setSettings({ ...settings, academic_year: e.target.value })}
              placeholder="2026/2027"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Semester Aktif</label>
            <select
              value={settings.semester}
              onChange={(e) => setSettings({ ...settings, semester: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold bg-white"
            >
              <option value="1">1 (Ganjil)</option>
              <option value="2">2 (Genap)</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Tanggal Cetak Rapor STS</label>
            <input
              type="date"
              value={settings.midterm_report_date || ''}
              onChange={(e) => setSettings({ ...settings, midterm_report_date: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Tanggal Cetak Rapor Akhir</label>
            <input
              type="date"
              value={settings.report_date || ''}
              onChange={(e) => setSettings({ ...settings, report_date: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>
        </div>

        {/* Formula Bobot Nilai Akhir */}
        <div className="bg-indigo-50/70 border border-indigo-200 p-3.5 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <span className="font-extrabold text-indigo-950 block">
              Proporsi Perhitungan Nilai Akhir Rapor (Total Harus 100%):
            </span>
            <span className="text-indigo-700">
              Mengikuti pola 2:1:1 sekolah Anda (50% Sumatif Lingkup Materi + 25% STS + 25% SAS).
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1 bg-white px-2.5 py-1.5 rounded-lg border border-indigo-200 font-bold">
              <span>SLM/Harian:</span>
              <input
                type="number"
                min="0"
                max="100"
                value={settings.weight_slm}
                onChange={(e) => setSettings({ ...settings, weight_slm: e.target.value })}
                className="w-12 text-center border border-slate-300 rounded py-0.5 text-indigo-700"
              />
              <span>%</span>
            </label>
            <label className="flex items-center gap-1 bg-white px-2.5 py-1.5 rounded-lg border border-indigo-200 font-bold">
              <span>STS/PTS:</span>
              <input
                type="number"
                min="0"
                max="100"
                value={settings.weight_sts}
                onChange={(e) => setSettings({ ...settings, weight_sts: e.target.value })}
                className="w-12 text-center border border-slate-300 rounded py-0.5 text-indigo-700"
              />
              <span>%</span>
            </label>
            <label className="flex items-center gap-1 bg-white px-2.5 py-1.5 rounded-lg border border-indigo-200 font-bold">
              <span>SAS/PAS:</span>
              <input
                type="number"
                min="0"
                max="100"
                value={settings.weight_sas}
                onChange={(e) => setSettings({ ...settings, weight_sas: e.target.value })}
                className="w-12 text-center border border-slate-300 rounded py-0.5 text-indigo-700"
              />
              <span>%</span>
            </label>
          </div>
        </div>
      </form>

      {/* BAGIAN 2: PENUGASAN WALI KELAS PER ROMBEL */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <UserCheck className="w-5 h-5 text-emerald-600" />
          <div>
            <h2 className="font-bold text-slate-800 text-sm sm:text-base">
              2. Penugasan Wali Kelas & Fase Kurikulum Merdeka
            </h2>
            <p className="text-xs text-slate-500">
              Guru yang ditetapkan di sini akan otomatis mendapatkan menu <b>Panel Wali Kelas & Cetak Rapor</b>.
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveHomeroom} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Kelas / Rombel</label>
            <input
              type="text"
              list="class-suggestions"
              required
              value={newHomeroom.class_name}
              onChange={(e) => setNewHomeroom({ ...newHomeroom, class_name: e.target.value })}
              placeholder="Contoh: 11.1"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white uppercase font-bold"
            />
            <datalist id="class-suggestions">
              {availableClasses.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Fase Kurmer</label>
            <select
              value={newHomeroom.phase}
              onChange={(e) => setNewHomeroom({ ...newHomeroom, phase: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold"
            >
              <option value="E">Fase E (Kelas X)</option>
              <option value="F">Fase F (Kelas XI / XII)</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-600 mb-1">Pilih Guru Wali Kelas</label>
            <select
              required
              value={newHomeroom.teacher_id}
              onChange={(e) => setNewHomeroom({ ...newHomeroom, teacher_id: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold"
            >
              <option value="">-- Pilih Guru --</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={savingHomeroom}
              className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Tetapkan</span>
            </button>
          </div>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Kelas</th>
                <th className="px-4 py-2.5">Fase</th>
                <th className="px-4 py-2.5">Nama Wali Kelas</th>
                <th className="px-4 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {homerooms.map((hr) => (
                <tr key={hr.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-extrabold text-indigo-700">{hr.class_name}</td>
                  <td className="px-4 py-2.5 font-bold">Fase {hr.phase}</td>
                  <td className="px-4 py-2.5 font-semibold text-slate-800">{hr.teacher_name}</td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleDeleteHomeroom(hr.id, hr.class_name)}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {homerooms.length === 0 && (
                <tr>
                  <td colSpan="4" className="text-center py-6 text-slate-400">
                    Belum ada wali kelas yang ditetapkan.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* BAGIAN 3: MASTER MATA PELAJARAN KURIKULUM MERDEKA SMA */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-sky-600" />
          <div>
            <h2 className="font-bold text-slate-800 text-sm sm:text-base">
              3. Struktur Mata Pelajaran & KKTP (Kurikulum Merdeka SMA)
            </h2>
            <p className="text-xs text-slate-500">
              Kelompok mapel sudah disesuaikan dari K13 menjadi <b>Kelompok Mata Pelajaran Umum</b>, <b>Pilihan (Fase F)</b>, dan <b>Muatan Lokal</b>.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddSubject} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200">
          <div>
            <label className="block font-bold text-slate-600 mb-1">Kode</label>
            <input
              type="text"
              required
              value={newSubj.code}
              onChange={(e) => setNewSubj({ ...newSubj, code: e.target.value })}
              placeholder="MAT-L"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white uppercase font-mono"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-600 mb-1">Nama Mata Pelajaran</label>
            <input
              type="text"
              required
              value={newSubj.name}
              onChange={(e) => setNewSubj({ ...newSubj, name: e.target.value })}
              placeholder="Matematika Tingkat Lanjut"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Kelompok</label>
            <select
              value={newSubj.subject_group}
              onChange={(e) => setNewSubj({ ...newSubj, subject_group: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold"
            >
              <option value="UMUM">Mapel Umum</option>
              <option value="PILIHAN">Mapel Pilihan (Fase F)</option>
              <option value="MULOK">Muatan Lokal</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">KKTP</label>
            <input
              type="number"
              min="0"
              max="100"
              value={newSubj.kktp}
              onChange={(e) => setNewSubj({ ...newSubj, kktp: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold text-center"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={addingSubj}
              className="w-full py-2 px-3 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-xl inline-flex items-center justify-center gap-1"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Mapel</span>
            </button>
          </div>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5 w-12">Urut</th>
                <th className="px-3 py-2.5 w-24">Kode</th>
                <th className="px-3 py-2.5">Nama Mata Pelajaran</th>
                <th className="px-3 py-2.5 w-44">Kelompok Kurmer</th>
                <th className="px-3 py-2.5 w-28">Tingkat</th>
                <th className="px-3 py-2.5 w-20 text-center">KKTP</th>
                <th className="px-3 py-2.5 w-16 text-right">Hapus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {subjects.map((subj) => (
                <tr key={subj.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      value={subj.sort_order}
                      onChange={(e) => handleUpdateSubjectField(subj.id, 'sort_order', Number(e.target.value))}
                      className="w-12 px-1.5 py-1 border border-slate-200 rounded text-center font-bold"
                    />
                  </td>
                  <td className="px-3 py-2 font-mono font-bold text-slate-600">{subj.code}</td>
                  <td className="px-3 py-2 font-bold text-slate-800">{subj.name}</td>
                  <td className="px-3 py-2">
                    <select
                      value={subj.subject_group}
                      onChange={(e) => handleUpdateSubjectField(subj.id, 'subject_group', e.target.value)}
                      className="px-2 py-1 rounded-lg border border-slate-200 bg-white font-semibold"
                    >
                      <option value="UMUM">Mapel Umum</option>
                      <option value="PILIHAN">Mapel Pilihan</option>
                      <option value="MULOK">Muatan Lokal</option>
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      value={subj.target_grades || ''}
                      onChange={(e) => handleUpdateSubjectField(subj.id, 'target_grades', e.target.value.toUpperCase())}
                      className="w-24 px-2 py-1 border border-slate-200 rounded font-mono"
                    />
                  </td>
                  <td className="px-3 py-2 text-center">
                    <input
                      type="number"
                      value={subj.kktp}
                      onChange={(e) => handleUpdateSubjectField(subj.id, 'kktp', Number(e.target.value))}
                      className="w-16 px-2 py-1 border border-slate-200 rounded text-center font-bold text-indigo-700"
                    />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => handleDeleteSubject(subj.id, subj.name)}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
