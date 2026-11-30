import React, { useState, useEffect, useMemo } from 'react';
import {
  Settings, Save, RefreshCw, Plus, Trash2, BookOpen, UserCheck, CheckCircle2
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

const DEFAULT_SMA_SUBJECTS = [
  { code: 'PAI', name: 'Pendidikan Agama Islam dan Budi Pekerti', subject_group: 'UMUM', target_grades: 'X,XI,XII', kktp: 75, sort_order: 1 },
  { code: 'PPKN', name: 'Pendidikan Pancasila', subject_group: 'UMUM', target_grades: 'X,XI,XII', kktp: 75, sort_order: 2 },
  { code: 'BIND', name: 'Bahasa Indonesia', subject_group: 'UMUM', target_grades: 'X,XI,XII', kktp: 75, sort_order: 3 },
  { code: 'MTK', name: 'Matematika (Umum)', subject_group: 'UMUM', target_grades: 'X,XI,XII', kktp: 75, sort_order: 4 },
  { code: 'SEJ', name: 'Sejarah', subject_group: 'UMUM', target_grades: 'X,XI,XII', kktp: 75, sort_order: 5 },
  { code: 'BING', name: 'Bahasa Inggris', subject_group: 'UMUM', target_grades: 'X,XI,XII', kktp: 75, sort_order: 6 },
  { code: 'PJOK', name: 'Pendidikan Jasmani, Olahraga, dan Kesehatan', subject_group: 'UMUM', target_grades: 'X,XI,XII', kktp: 75, sort_order: 7 },
  { code: 'INF', name: 'Informatika', subject_group: 'UMUM', target_grades: 'X', kktp: 75, sort_order: 8 },
  { code: 'SENI', name: 'Seni dan Prakarya', subject_group: 'UMUM', target_grades: 'X,XI,XII', kktp: 75, sort_order: 9 },
  { code: 'FIS', name: 'Fisika', subject_group: 'PILIHAN', target_grades: 'X,XI,XII', kktp: 75, sort_order: 10 },
  { code: 'KIM', name: 'Kimia', subject_group: 'PILIHAN', target_grades: 'X,XI,XII', kktp: 75, sort_order: 11 },
  { code: 'BIO', name: 'Biologi', subject_group: 'PILIHAN', target_grades: 'X,XI,XII', kktp: 75, sort_order: 12 },
  { code: 'EKO', name: 'Ekonomi', subject_group: 'PILIHAN', target_grades: 'X,XI,XII', kktp: 75, sort_order: 13 },
  { code: 'SOS', name: 'Sosiologi', subject_group: 'PILIHAN', target_grades: 'X,XI,XII', kktp: 75, sort_order: 14 },
  { code: 'GEO', name: 'Geografi', subject_group: 'PILIHAN', target_grades: 'X,XI,XII', kktp: 75, sort_order: 15 },
  { code: 'BSUN', name: 'Bahasa Sunda', subject_group: 'MULOK', target_grades: 'X,XI,XII', kktp: 75, sort_order: 16 },
];

export default function ReportSettingsPanel({ users = [], showToast }) {
  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  const [config, setConfig] = useState({
    id: 1,
    school_name: 'SMA IT RIJALUL GOD',
    npsn: '',
    school_address: '',
    city_name: 'Garut',
    academic_year: '2026/2027',
    semester: '1',
    report_date: new Date().toISOString().slice(0, 10),
    midterm_report_date: new Date().toISOString().slice(0, 10),
    principal_name: '',
    principal_nip: '',
    weight_slm: 50,
    weight_sts: 25,
    weight_sas: 25,
  });

  // Wali Kelas
  const [homerooms, setHomerooms] = useState([]);
  const [hrClass, setHrClass] = useState('');
  const [hrTeacherId, setHrTeacherId] = useState('');
  const [hrTeacherNip, setHrTeacherNip] = useState('');
  const [hrPhase, setHrPhase] = useState('E');
  const [savingHr, setSavingHr] = useState(false);

  // Mata Pelajaran & Ubah KKTP Massal
  const [subjects, setSubjects] = useState([]);
  const [bulkKktp, setBulkKktp] = useState(75);
  const [savingBulkKktp, setSavingBulkKktp] = useState(false);
  const [newSubj, setNewSubj] = useState({
    code: '',
    name: '',
    subject_group: 'UMUM',
    target_grades: 'X,XI,XII',
    kktp: 75,
  });
  const [addingSubj, setAddingSubj] = useState(false);

  const teachers = useMemo(
    () =>
      users
        .filter((u) => u.role === 'guru' || u.role === 'admin')
        .sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    [users]
  );

  const detectedClasses = useMemo(() => {
    const set = new Set();
    users.forEach((u) => {
      if (u.role === 'siswa' && u.class_name) {
        set.add(String(u.class_name).trim().toUpperCase());
      }
    });
    return Array.from(set).sort();
  }, [users]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [cfgRes, hrRes, subjRes] = await Promise.all([
        supabase.from('report_settings').select('*').eq('id', 1).maybeSingle(),
        supabase.from('report_homerooms').select('*').order('class_name', { ascending: true }),
        supabase.from('report_subjects').select('*').order('sort_order', { ascending: true }),
      ]);

      if (cfgRes.data) setConfig((prev) => ({ ...prev, ...cfgRes.data }));
      if (hrRes.data) setHomerooms(hrRes.data);
      if (subjRes.data) setSubjects(subjRes.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    const totalW = Number(config.weight_slm) + Number(config.weight_sts) + Number(config.weight_sas);
    if (totalW !== 100) {
      showToast(`Total bobot SLM + STS + SAS harus 100% (saat ini ${totalW}%).`, 'error');
      return;
    }

    setSavingConfig(true);
    try {
      const payload = {
        ...config,
        id: 1,
        weight_slm: Number(config.weight_slm),
        weight_sts: Number(config.weight_sts),
        weight_sas: Number(config.weight_sas),
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('report_settings').upsert(payload, { onConflict: 'id' });
      if (error) {
        showToast(`Gagal menyimpan pengaturan: ${error.message}`, 'error');
      } else {
        showToast('Pengaturan identitas & bobot rapor SMA berhasil disimpan!');
      }
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveHomeroom = async (e) => {
    e.preventDefault();
    if (!hrClass || !hrTeacherId) {
      showToast('Pilih kelas dan guru wali kelas terlebih dahulu.', 'error');
      return;
    }
    const teacher = teachers.find((t) => String(t.id) === String(hrTeacherId));
    setSavingHr(true);
    try {
      const payload = {
        class_name: hrClass.trim().toUpperCase(),
        teacher_id: String(hrTeacherId),
        teacher_name: teacher?.name || '',
        teacher_nip: hrTeacherNip.trim(),
        phase: hrPhase,
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await supabase
        .from('report_homerooms')
        .upsert(payload, { onConflict: 'class_name' })
        .select()
        .single();

      if (error) {
        showToast(`Gagal menetapkan wali kelas: ${error.message}`, 'error');
      } else if (data) {
        setHomerooms((prev) => {
          const filtered = prev.filter((item) => item.class_name !== data.class_name);
          return [...filtered, data].sort((a, b) => a.class_name.localeCompare(b.class_name));
        });
        setHrClass('');
        setHrTeacherId('');
        setHrTeacherNip('');
        showToast(`Wali kelas ${data.class_name} berhasil ditetapkan!`);
      }
    } finally {
      setSavingHr(false);
    }
  };

  const handleDeleteHomeroom = async (className) => {
    const { error } = await supabase.from('report_homerooms').delete().eq('class_name', className);
    if (!error) {
      setHomerooms((prev) => prev.filter((h) => h.class_name !== className));
      showToast(`Penugasan wali kelas ${className} dihapus.`);
    }
  };

  const handleSeedDefaultSubjects = async () => {
    setAddingSubj(true);
    try {
      const { data, error } = await supabase
        .from('report_subjects')
        .insert(DEFAULT_SMA_SUBJECTS)
        .select();
      if (error) {
        showToast(`Gagal mengisi mapel standar: ${error.message}`, 'error');
      } else if (data) {
        setSubjects(data.sort((a, b) => a.sort_order - b.sort_order));
        showToast('Daftar mata pelajaran standar Kurikulum Merdeka SMA berhasil dimuat!');
      }
    } finally {
      setAddingSubj(false);
    }
  };

  const handleAddSubject = async (e) => {
    e.preventDefault();
    if (!newSubj.name.trim()) return;
    setAddingSubj(true);
    try {
      const payload = {
        code: newSubj.code.trim().toUpperCase() || newSubj.name.slice(0, 4).toUpperCase(),
        name: newSubj.name.trim(),
        subject_group: newSubj.subject_group,
        target_grades: newSubj.target_grades.trim().toUpperCase() || 'X,XI,XII',
        kktp: Number(newSubj.kktp) || 75,
        sort_order: subjects.length + 1,
        is_active: true,
      };
      const { data, error } = await supabase.from('report_subjects').insert([payload]).select().single();
      if (error) {
        showToast(`Gagal menambah mapel: ${error.message}`, 'error');
      } else if (data) {
        setSubjects((prev) => [...prev, data]);
        setNewSubj({ code: '', name: '', subject_group: 'UMUM', target_grades: 'X,XI,XII', kktp: bulkKktp });
        showToast(`Mata pelajaran ${data.name} ditambahkan.`);
      }
    } finally {
      setAddingSubj(false);
    }
  };

  // UBAH KKTP SEMUA MAPEL SEKALIGUS
  const handleApplyBulkKktp = async () => {
    const val = Number(bulkKktp);
    if (!Number.isFinite(val) || val < 0 || val > 100) {
      showToast('Masukkan angka KKTP yang valid (0–100).', 'error');
      return;
    }
    if (subjects.length === 0) return;

    setSavingBulkKktp(true);
    try {
      const ids = subjects.map((s) => s.id);
      const { error } = await supabase
        .from('report_subjects')
        .update({ kktp: val })
        .in('id', ids);

      if (error) {
        showToast(`Gagal mengubah KKTP massal: ${error.message}`, 'error');
      } else {
        setSubjects((prev) => prev.map((s) => ({ ...s, kktp: val })));
        showToast(`Seluruh (${subjects.length}) mata pelajaran berhasil diubah KKTP-nya menjadi ${val}!`);
      }
    } finally {
      setSavingBulkKktp(false);
    }
  };

  const handleUpdateSingleKktp = async (subjId, newKktpVal) => {
    const val = Number(newKktpVal);
    if (!Number.isFinite(val)) return;
    setSubjects((prev) => prev.map((s) => (s.id === subjId ? { ...s, kktp: val } : s)));
    await supabase.from('report_subjects').update({ kktp: val }).eq('id', subjId);
  };

  const handleDeleteSubject = async (id) => {
    const { error } = await supabase.from('report_subjects').delete().eq('id', id);
    if (!error) {
      setSubjects((prev) => prev.filter((s) => s.id !== id));
      showToast('Mata pelajaran dihapus.');
    }
  };

  if (loading) {
    return (
      <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
        <RefreshCw className="w-4 h-4 animate-spin text-indigo-600" />
        <span>Memuat Pengaturan Rapor SMA...</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* BAGIAN 1: IDENTITAS SEKOLAH & BOBOT PENILAIAN */}
      <form onSubmit={handleSaveConfig} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-indigo-600" />
            <div>
              <h2 className="font-bold text-slate-800 text-sm sm:text-base">
                Pengaturan Identitas & Bobot Rapor Kurikulum Merdeka SMA
              </h2>
              <p className="text-xs text-slate-500">
                Data ini digunakan pada kop rapor, halaman sampul, dan perhitungan otomatis nilai akhir rapor.
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={savingConfig}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" />
            <span>{savingConfig ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-600 mb-1">Nama Sekolah</label>
            <input
              type="text"
              value={config.school_name || ''}
              onChange={(e) => setConfig({ ...config, school_name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">NPSN</label>
            <input
              type="text"
              value={config.npsn || ''}
              onChange={(e) => setConfig({ ...config, npsn: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Kota / Kabupaten (Titimangsa)</label>
            <input
              type="text"
              value={config.city_name || ''}
              onChange={(e) => setConfig({ ...config, city_name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>

          <div className="sm:col-span-4">
            <label className="block font-bold text-slate-600 mb-1">Alamat Lengkap Sekolah</label>
            <input
              type="text"
              value={config.school_address || ''}
              onChange={(e) => setConfig({ ...config, school_address: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-600 mb-1">Tahun Pelajaran Aktif</label>
            <input
              type="text"
              value={config.academic_year || ''}
              onChange={(e) => setConfig({ ...config, academic_year: e.target.value })}
              placeholder="2026/2027"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Semester Aktif</label>
            <select
              value={String(config.semester || '1')}
              onChange={(e) => setConfig({ ...config, semester: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold"
            >
              <option value="1">1 (Ganjil)</option>
              <option value="2">2 (Genap)</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Tanggal Rapor STS (Tengah Sem)</label>
            <input
              type="date"
              value={config.midterm_report_date || ''}
              onChange={(e) => setConfig({ ...config, midterm_report_date: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-600 mb-1">Tanggal Rapor Akhir (SAS)</label>
            <input
              type="date"
              value={config.report_date || ''}
              onChange={(e) => setConfig({ ...config, report_date: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-600 mb-1">Nama Kepala Sekolah</label>
            <input
              type="text"
              value={config.principal_name || ''}
              onChange={(e) => setConfig({ ...config, principal_name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-600 mb-1">NIP / NUPTK Kepala Sekolah</label>
            <input
              type="text"
              value={config.principal_nip || ''}
              onChange={(e) => setConfig({ ...config, principal_nip: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300"
            />
          </div>

          <div className="sm:col-span-4 bg-indigo-50/70 p-3.5 rounded-xl border border-indigo-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-indigo-900 mb-1">Bobot Rata-rata SLM / TP (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                value={config.weight_slm}
                onChange={(e) => setConfig({ ...config, weight_slm: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-white font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-indigo-900 mb-1">Bobot STS / PTS (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                value={config.weight_sts}
                onChange={(e) => setConfig({ ...config, weight_sts: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-white font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-indigo-900 mb-1">Bobot SAS / PAS (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                value={config.weight_sas}
                onChange={(e) => setConfig({ ...config, weight_sas: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-white font-bold"
              />
            </div>
          </div>
        </div>
      </form>

      {/* BAGIAN 2: PENUGASAN WALI KELAS */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <UserCheck className="w-5 h-5 text-emerald-600" />
          <div>
            <h3 className="font-bold text-slate-800 text-sm">Penetapan Wali Kelas & Fase Kurikulum Merdeka</h3>
            <p className="text-xs text-slate-500">Kelas X = Fase E, Kelas XI & XII = Fase F.</p>
          </div>
        </div>

        <form onSubmit={handleSaveHomeroom} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
          <select
            value={hrClass}
            onChange={(e) => {
              const val = e.target.value;
              setHrClass(val);
              setHrPhase(val.startsWith('10') || val.startsWith('X.') ? 'E' : 'F');
            }}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold"
          >
            <option value="">-- Pilih Kelas --</option>
            {detectedClasses.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={hrTeacherId}
            onChange={(e) => setHrTeacherId(e.target.value)}
            className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold"
          >
            <option value="">-- Pilih Guru Wali Kelas --</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>

          <input
            type="text"
            value={hrTeacherNip}
            onChange={(e) => setHrTeacherNip(e.target.value)}
            placeholder="NIP / NUPTK Wali (Opsional)"
            className="px-3 py-2 rounded-xl border border-slate-300"
          />

          <div className="flex gap-2">
            <select
              value={hrPhase}
              onChange={(e) => setHrPhase(e.target.value)}
              className="w-24 px-2 py-2 rounded-xl border border-slate-300 bg-white font-bold"
            >
              <option value="E">Fase E</option>
              <option value="F">Fase F</option>
            </select>
            <button
              type="submit"
              disabled={savingHr}
              className="flex-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              Simpan
            </button>
          </div>
        </form>

        {homerooms.length > 0 && (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5">Kelas</th>
                  <th className="px-3 py-2.5">Fase</th>
                  <th className="px-3 py-2.5">Nama Wali Kelas</th>
                  <th className="px-3 py-2.5">NIP / NUPTK</th>
                  <th className="px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {homerooms.map((h) => (
                  <tr key={h.class_name}>
                    <td className="px-3 py-2 font-bold">{h.class_name}</td>
                    <td className="px-3 py-2 font-bold text-indigo-700">Fase {h.phase}</td>
                    <td className="px-3 py-2 font-bold text-slate-800">{h.teacher_name}</td>
                    <td className="px-3 py-2 font-mono">{h.teacher_nip || '-'}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteHomeroom(h.class_name)}
                        className="text-rose-600 hover:text-rose-800 p-1"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* BAGIAN 3: MASTER MATA PELAJARAN & UBAH KKTP MASSAL */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-indigo-600" />
            <div>
              <h3 className="font-bold text-slate-800 text-sm">Master Mata Pelajaran Rapor SMA & KKTP</h3>
              <p className="text-xs text-slate-500">
                Atur daftar mapel kelompok Umum, Pilihan Fase F, dan Muatan Lokal beserta KKTP-nya.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {subjects.length === 0 && (
              <button
                type="button"
                onClick={handleSeedDefaultSubjects}
                className="px-3 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold"
              >
                + Muat Mapel Standar SMA
              </button>
            )}

            {/* KONTROL UBAH KKTP SEMUA MAPEL SEKALIGUS */}
            {subjects.length > 0 && (
              <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl text-xs">
                <span className="font-bold text-amber-900">Ubah KKTP Semua Mapel:</span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={bulkKktp}
                  onChange={(e) => setBulkKktp(e.target.value)}
                  className="w-16 px-2 py-1 rounded-lg border border-amber-300 bg-white text-center font-extrabold"
                />
                <button
                  type="button"
                  disabled={savingBulkKktp}
                  onClick={handleApplyBulkKktp}
                  className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold inline-flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{savingBulkKktp ? 'Menyimpan...' : 'Terapkan Semua'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <form onSubmit={handleAddSubject} className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs">
          <input
            type="text"
            value={newSubj.code}
            onChange={(e) => setNewSubj({ ...newSubj, code: e.target.value })}
            placeholder="Kode (MTK)"
            className="px-3 py-2 rounded-xl border border-slate-300 font-bold"
          />
          <input
            type="text"
            required
            value={newSubj.name}
            onChange={(e) => setNewSubj({ ...newSubj, name: e.target.value })}
            placeholder="Nama Mata Pelajaran"
            className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-300"
          />
          <select
            value={newSubj.subject_group}
            onChange={(e) => setNewSubj({ ...newSubj, subject_group: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold"
          >
            <option value="UMUM">Kelompok Umum</option>
            <option value="PILIHAN">Kelompok Pilihan</option>
            <option value="MULOK">Muatan Lokal</option>
          </select>
          <input
            type="text"
            value={newSubj.target_grades}
            onChange={(e) => setNewSubj({ ...newSubj, target_grades: e.target.value })}
            placeholder="Tingkat (X,XI,XII)"
            className="px-3 py-2 rounded-xl border border-slate-300"
          />
          <div className="flex gap-1.5">
            <input
              type="number"
              min="0"
              max="100"
              value={newSubj.kktp}
              onChange={(e) => setNewSubj({ ...newSubj, kktp: e.target.value })}
              className="w-16 px-2 py-2 rounded-xl border border-slate-300 text-center font-bold"
              title="Nilai KKTP"
            />
            <button
              type="submit"
              disabled={addingSubj}
              className="flex-1 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold inline-flex items-center justify-center gap-1"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah</span>
            </button>
          </div>
        </form>

        {subjects.length > 0 && (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 w-16">Kode</th>
                  <th className="px-3 py-2.5">Nama Mata Pelajaran</th>
                  <th className="px-3 py-2.5">Kelompok</th>
                  <th className="px-3 py-2.5">Tingkat</th>
                  <th className="px-3 py-2.5 w-24 text-center">KKTP</th>
                  <th className="px-3 py-2.5 text-right w-16">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjects.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono font-bold text-indigo-700">{s.code}</td>
                    <td className="px-3 py-2 font-bold text-slate-800">{s.name}</td>
                    <td className="px-3 py-2">{s.subject_group}</td>
                    <td className="px-3 py-2 font-mono">{s.target_grades}</td>
                    <td className="px-3 py-2 text-center">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={s.kktp}
                        onChange={(e) => handleUpdateSingleKktp(s.id, e.target.value)}
                        className="w-16 px-2 py-1 rounded-lg border border-slate-300 text-center font-bold"
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteSubject(s.id)}
                        className="text-rose-600 hover:text-rose-800 p-1"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
