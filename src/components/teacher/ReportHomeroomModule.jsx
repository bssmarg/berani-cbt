import React, { useEffect, useMemo, useState } from 'react';
import {
  ClipboardCheck,
  Award,
  Sparkles,
  Save,
  Plus,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

const PREDICATE_OPTIONS = [
  { code: 'SB', label: 'Sangat Baik (SB)' },
  { code: 'BSH', label: 'Berkembang Sesuai Harapan (BSH)' },
  { code: 'B', label: 'Baik (B)' },
  { code: 'MB', label: 'Mulai Berkembang (MB)' },
];

const PROMOTION_OPTIONS = [
  'Naik ke Kelas XI',
  'Naik ke Kelas XII',
  'Lulus',
  'Tinggal di Kelas',
  'Belum Ditetapkan',
];

export default function ReportHomeroomModule({ currentUser, users = [], showToast }) {
  const [subTab, setSubTab] = useState('homeroom'); // 'homeroom' | 'cocurricular'
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [period, setPeriod] = useState({
    academic_year: '2026/2027',
    semester: 'Ganjil',
    cocurricular_mode: 'kokurikuler_2025',
    allow_homeroom_input: true,
  });

  const [selectedClass, setSelectedClass] = useState('');
  const [homeroomRows, setHomeroomRows] = useState([]);
  const [cocurricularRows, setCocurricularRows] = useState([]);

  // Form cepat untuk input/update Kokurikuler / P5 per siswa
  const [cucoForm, setCucoForm] = useState({
    studentId: '',
    recordType: 'kokurikuler',
    projectTheme: '',
    projectTitle: '',
    predicateCode: 'SB',
    processNote: '',
  });

  const notify = (msg, type = 'success') => {
    if (typeof showToast === 'function') {
      showToast(msg, type);
    }
  };

  const classOptions = useMemo(() => {
    const list = (users || [])
      .filter((u) => u.role === 'siswa' && u.class_name)
      .map((u) => String(u.class_name).trim().toUpperCase());
    return [...new Set(list)].sort();
  }, [users]);

  const studentsInClass = useMemo(() => {
    if (!selectedClass) return [];
    return (users || [])
      .filter(
        (u) =>
          u.role === 'siswa' &&
          String(u.class_name || '').trim().toUpperCase() === selectedClass.toUpperCase()
      )
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }, [users, selectedClass]);

  // 1. Muat pengaturan rapor (periode & mode kokurikuler/P5)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data } = await supabase
          .from('report_settings')
          .select('academic_year, semester, cocurricular_mode, allow_homeroom_input')
          .order('id', { ascending: true })
          .limit(1)
          .maybeSingle();

        if (!active || !data) return;
        setPeriod({
          academic_year: data.academic_year || '2026/2027',
          semester: data.semester || 'Ganjil',
          cocurricular_mode: data.cocurricular_mode || 'kokurikuler_2025',
          allow_homeroom_input: data.allow_homeroom_input !== false,
        });
        setCucoForm((prev) => ({
          ...prev,
          recordType: data.cocurricular_mode === 'p5' ? 'p5' : 'kokurikuler',
        }));
      } catch (err) {
        notify(`Gagal memuat pengaturan periode: ${err.message}`, 'error');
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Muat data wali kelas & kokurikuler/P5 hanya saat kelas dipilih
  const loadClassHomeroomData = async () => {
    if (!selectedClass) {
      setHomeroomRows([]);
      setCocurricularRows([]);
      return;
    }

    setLoading(true);
    try {
      const [{ data: hrRecs, error: hrErr }, { data: cuRecs, error: cuErr }] =
        await Promise.all([
          supabase
            .from('report_homeroom_records')
            .select(
              'id, student_id, sick_days, permit_days, alpha_days, extracurriculars, homeroom_note, promotion_status'
            )
            .eq('academic_year', period.academic_year)
            .eq('semester', period.semester)
            .eq('class_name', selectedClass),
          supabase
            .from('report_p5_records')
            .select(
              'id, student_id, record_type, project_theme, project_title, predicate_code, dimensions, process_note'
            )
            .eq('academic_year', period.academic_year)
            .eq('semester', period.semester)
            .eq('class_name', selectedClass),
        ]);

      if (hrErr) throw hrErr;
      if (cuErr) throw cuErr;

      const hrMap = new Map(
        (hrRecs || []).map((r) => [String(r.student_id), r])
      );

      const mergedHr = studentsInClass.map((stu) => {
        const existing = hrMap.get(String(stu.id)) || {};
        const exList = Array.isArray(existing.extracurriculars)
          ? existing.extracurriculars
          : [];

        return {
          recordId: existing.id || null,
          studentId: String(stu.id),
          studentName: stu.name,
          username: stu.username,
          sickDays: existing.sick_days ?? 0,
          permitDays: existing.permit_days ?? 0,
          alphaDays: existing.alpha_days ?? 0,
          extracurriculars: exList,
          homeroomNote: existing.homeroom_note || '',
          promotionStatus: existing.promotion_status || 'Belum Ditetapkan',
        };
      });

      setHomeroomRows(mergedHr);
      setCocurricularRows(cuRecs || []);
      if (studentsInClass[0]) {
        setCucoForm((prev) => ({
          ...prev,
          studentId: prev.studentId || String(studentsInClass[0].id),
        }));
      }
    } catch (err) {
      notify(`Gagal memuat data wali kelas: ${err.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadClassHomeroomData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClass, period.academic_year, period.semester, studentsInClass.length]);

  const updateRowField = (studentId, field, value) => {
    setHomeroomRows((prev) =>
      prev.map((r) => (r.studentId === studentId ? { ...r, [field]: value } : r))
    );
  };

  const addExtracurricular = (studentId) => {
    setHomeroomRows((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId) return r;
        const nextList = [
          ...(r.extracurriculars || []),
          { name: '', predicate: 'Baik', note: '' },
        ];
        return { ...r, extracurriculars: nextList };
      })
    );
  };

  const updateExtracurricular = (studentId, idx, key, value) => {
    setHomeroomRows((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId) return r;
        const nextList = (r.extracurriculars || []).map((item, i) =>
          i === idx ? { ...item, [key]: value } : item
        );
        return { ...r, extracurriculars: nextList };
      })
    );
  };

  const removeExtracurricular = (studentId, idx) => {
    setHomeroomRows((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId) return r;
        const nextList = (r.extracurriculars || []).filter((_, i) => i !== idx);
        return { ...r, extracurriculars: nextList };
      })
    );
  };

  // Generator catatan wali kelas otomatis yang ringan di browser
  const generateHomeroomNotes = () => {
    setHomeroomRows((prev) =>
      prev.map((r) => {
        const totalAlpha = Number(r.alphaDays || 0);
        const totalSickPermit = Number(r.sickDays || 0) + Number(r.permitDays || 0);
        const ekskulCount = (r.extracurriculars || []).filter((e) => e.name?.trim()).length;

        let note = `${r.studentName} menunjukkan perkembangan belajar yang baik selama semester ${period.semester}.`;
        if (totalAlpha === 0 && totalSickPermit <= 2) {
          note += ' Tingkat kehadiran sangat baik dan patut dipertahankan.';
        } else if (totalAlpha > 0) {
          note += ` Perlu peningkatan kedisiplinan kehadiran (alpa ${totalAlpha} hari).`;
        }
        if (ekskulCount > 0) {
          note += ` Aktif mengikuti ${ekskulCount} kegiatan ekstrakurikuler.`;
        }
        return { ...r, homeroomNote: note };
      })
    );
    notify('Catatan wali kelas berhasil disusun otomatis.');
  };

  // Simpan seluruh catatan wali kelas dalam 1 batch upsert
  const handleSaveHomeroomBatch = async () => {
    if (!period.allow_homeroom_input) {
      notify('Input wali kelas sedang ditutup oleh Admin.', 'error');
      return;
    }
    if (!selectedClass || homeroomRows.length === 0) return;

    setSaving(true);
    try {
      const payload = homeroomRows.map((r) => {
        const cleanEx = (r.extracurriculars || []).filter((e) => e.name && e.name.trim());
        const item = {
          academic_year: period.academic_year,
          semester: period.semester,
          class_name: selectedClass,
          student_id: r.studentId,
          sick_days: Number(r.sickDays) || 0,
          permit_days: Number(r.permitDays) || 0,
          alpha_days: Number(r.alphaDays) || 0,
          extracurriculars: cleanEx,
          homeroom_note: r.homeroomNote || null,
          promotion_status: r.promotionStatus || null,
          updated_at: new Date().toISOString(),
        };
        if (r.recordId) item.id = r.recordId;
        return item;
      });

      const { error } = await supabase
        .from('report_homeroom_records')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;

      await loadClassHomeroomData();
      notify(`Data wali kelas untuk ${payload.length} siswa berhasil disimpan.`);
    } catch (err) {
      notify(`Gagal menyimpan data wali kelas: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Simpan catatan Kokurikuler / P5 ke report_p5_records
  const handleSaveCocurricular = async (e) => {
    e.preventDefault();
    if (!selectedClass || !cucoForm.studentId) {
      notify('Pilih siswa terlebih dahulu.', 'error');
      return;
    }
    if (!cucoForm.projectTitle.trim()) {
      notify('Judul kegiatan / projek wajib diisi.', 'error');
      return;
    }

    setSaving(true);
    try {
      const existing = cocurricularRows.find(
        (c) =>
          String(c.student_id) === String(cucoForm.studentId) &&
          (c.record_type || 'p5') === cucoForm.recordType
      );

      const payload = {
        academic_year: period.academic_year,
        semester: period.semester,
        class_name: selectedClass,
        student_id: String(cucoForm.studentId),
        record_type: cucoForm.recordType,
        project_theme: cucoForm.projectTheme.trim() || null,
        project_title: cucoForm.projectTitle.trim(),
        predicate_code: cucoForm.predicateCode || 'SB',
        process_note: cucoForm.processNote.trim() || null,
      };
      if (existing?.id) payload.id = existing.id;

      const { error } = await supabase
        .from('report_p5_records')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;

      setCucoForm((prev) => ({
        ...prev,
        projectTitle: '',
        processNote: '',
      }));
      await loadClassHomeroomData();
      notify('Catatan kokurikuler / P5 berhasil disimpan.');
    } catch (err) {
      notify(`Gagal menyimpan kokurikuler / P5: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCocurricular = async (id) => {
    if (!window.confirm('Hapus catatan kokurikuler / P5 ini?')) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('report_p5_records').delete().eq('id', id);
      if (error) throw error;
      await loadClassHomeroomData();
      notify('Catatan berhasil dihapus.');
    } catch (err) {
      notify(`Gagal menghapus catatan: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const studentNameMap = useMemo(() => {
    const map = new Map();
    studentsInClass.forEach((s) => map.set(String(s.id), s.name));
    return map;
  }, [studentsInClass]);

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-800">
            e-Rapor Wali Kelas, Ekskul & Kokurikuler / P5
          </h2>
          <p className="text-xs text-slate-500">
            Periode aktif: <b>{period.academic_year}</b> ({period.semester}) • Mode:{' '}
            <b>
              {period.cocurricular_mode === 'p5'
                ? 'Projek P5'
                : 'Kokurikuler (TA 2025/2026+)'}
            </b>
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSubTab('homeroom')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
              subTab === 'homeroom'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            Absensi, Ekskul & Catatan
          </button>
          <button
            type="button"
            onClick={() => setSubTab('cocurricular')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
              subTab === 'cocurricular'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Award className="h-3.5 w-3.5" />
            Kokurikuler / P5 ({cocurricularRows.length})
          </button>
        </div>
      </div>

      {/* Filter Kelas */}
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
        <div className="w-full sm:w-64">
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            Pilih Kelas Binaan
          </label>
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800"
          >
            <option value="">-- Pilih Kelas --</option>
            {classOptions.map((cls) => (
              <option key={cls} value={cls}>
                Kelas {cls}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={loadClassHomeroomData}
          disabled={loading || !selectedClass}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Muat Ulang
        </button>
      </div>

      {!selectedClass ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
          Pilih <b>Kelas Binaan</b> terlebih dahulu untuk menginput absensi, ekstrakurikuler, catatan wali kelas, atau kokurikuler/P5.
        </div>
      ) : subTab === 'homeroom' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="text-xs text-slate-600">
              Siswa Kelas <b>{selectedClass}</b>: <b>{homeroomRows.length}</b>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={generateHomeroomNotes}
                disabled={homeroomRows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-600 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Susun Catatan Otomatis
              </button>
              <button
                type="button"
                onClick={handleSaveHomeroomBatch}
                disabled={saving || homeroomRows.length === 0 || !period.allow_homeroom_input}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan Data Wali Kelas'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase">
                <tr>
                  <th className="p-2.5 min-w-[150px]">Siswa</th>
                  <th className="p-2 w-16 text-center">Sakit</th>
                  <th className="p-2 w-16 text-center">Izin</th>
                  <th className="p-2 w-16 text-center">Alpa</th>
                  <th className="p-2.5 min-w-[230px]">Ekstrakurikuler</th>
                  <th className="p-2.5 min-w-[220px]">Catatan Wali Kelas</th>
                  <th className="p-2.5 min-w-[150px]">Kenaikan / Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {homeroomRows.map((row) => (
                  <tr key={row.studentId} className="align-top hover:bg-slate-50/60">
                    <td className="p-2.5 font-bold text-slate-800">
                      <div>{row.studentName}</div>
                      <div className="text-[10px] font-mono text-slate-400">{row.username}</div>
                    </td>
                    <td className="p-1.5 text-center">
                      <input
                        type="number"
                        min="0"
                        className="w-12 rounded border border-slate-300 px-1 py-1 text-center text-xs"
                        value={row.sickDays}
                        onChange={(e) => updateRowField(row.studentId, 'sickDays', e.target.value)}
                      />
                    </td>
                    <td className="p-1.5 text-center">
                      <input
                        type="number"
                        min="0"
                        className="w-12 rounded border border-slate-300 px-1 py-1 text-center text-xs"
                        value={row.permitDays}
                        onChange={(e) => updateRowField(row.studentId, 'permitDays', e.target.value)}
                      />
                    </td>
                    <td className="p-1.5 text-center">
                      <input
                        type="number"
                        min="0"
                        className="w-12 rounded border border-slate-300 px-1 py-1 text-center text-xs"
                        value={row.alphaDays}
                        onChange={(e) => updateRowField(row.studentId, 'alphaDays', e.target.value)}
                      />
                    </td>
                    <td className="p-2 space-y-1.5">
                      {(row.extracurriculars || []).map((ex, idx) => (
                        <div key={idx} className="flex items-center gap-1">
                          <input
                            className="w-28 rounded border border-slate-300 px-1.5 py-1 text-[11px]"
                            placeholder="Nama ekskul"
                            value={ex.name || ''}
                            onChange={(e) =>
                              updateExtracurricular(row.studentId, idx, 'name', e.target.value)
                            }
                          />
                          <input
                            className="w-20 rounded border border-slate-300 px-1.5 py-1 text-[11px]"
                            placeholder="Predikat"
                            value={ex.predicate || ''}
                            onChange={(e) =>
                              updateExtracurricular(row.studentId, idx, 'predicate', e.target.value)
                            }
                          />
                          <button
                            type="button"
                            onClick={() => removeExtracurricular(row.studentId, idx)}
                            className="text-rose-600 hover:underline text-[11px]"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => addExtracurricular(row.studentId)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline"
                      >
                        <Plus className="h-3 w-3" />
                        Tambah Ekskul
                      </button>
                    </td>
                    <td className="p-1.5">
                      <textarea
                        rows={2}
                        className="w-full rounded border border-slate-300 px-2 py-1 text-[11px]"
                        placeholder="Catatan wali kelas..."
                        value={row.homeroomNote}
                        onChange={(e) => updateRowField(row.studentId, 'homeroomNote', e.target.value)}
                      />
                    </td>
                    <td className="p-1.5">
                      <select
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold"
                        value={row.promotionStatus}
                        onChange={(e) =>
                          updateRowField(row.studentId, 'promotionStatus', e.target.value)
                        }
                      >
                        {PROMOTION_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <form
            onSubmit={handleSaveCocurricular}
            className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 p-4 md:grid-cols-6"
          >
            <select
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
              value={cucoForm.studentId}
              onChange={(e) => setCucoForm({ ...cucoForm, studentId: e.target.value })}
            >
              {studentsInClass.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
              value={cucoForm.recordType}
              onChange={(e) => setCucoForm({ ...cucoForm, recordType: e.target.value })}
            >
              <option value="kokurikuler">Kokurikuler (TA 2025/2026+)</option>
              <option value="p5">Projek P5</option>
            </select>

            <input
              className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
              placeholder="Tema / Dimensi"
              value={cucoForm.projectTheme}
              onChange={(e) => setCucoForm({ ...cucoForm, projectTheme: e.target.value })}
            />

            <input
              className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
              placeholder="Judul Kegiatan / Projek *"
              value={cucoForm.projectTitle}
              onChange={(e) => setCucoForm({ ...cucoForm, projectTitle: e.target.value })}
            />

            <select
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
              value={cucoForm.predicateCode}
              onChange={(e) => setCucoForm({ ...cucoForm, predicateCode: e.target.value })}
            >
              {PREDICATE_OPTIONS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              Simpan
            </button>

            <input
              className="md:col-span-6 rounded-xl border border-slate-300 px-3 py-2 text-xs"
              placeholder="Catatan capaian / proses kegiatan siswa..."
              value={cucoForm.processNote}
              onChange={(e) => setCucoForm({ ...cucoForm, processNote: e.target.value })}
            />
          </form>

          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase">
                <tr>
                  <th className="p-2.5">Siswa</th>
                  <th className="p-2.5">Jenis</th>
                  <th className="p-2.5">Tema & Judul Kegiatan</th>
                  <th className="p-2.5">Predikat</th>
                  <th className="p-2.5">Catatan</th>
                  <th className="p-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cocurricularRows.map((c) => (
                  <tr key={c.id}>
                    <td className="p-2.5 font-bold">
                      {studentNameMap.get(String(c.student_id)) || c.student_id}
                    </td>
                    <td className="p-2.5 uppercase font-semibold">{c.record_type || 'p5'}</td>
                    <td className="p-2.5">
                      <div className="font-bold text-slate-800">{c.project_title}</div>
                      <div className="text-[11px] text-slate-500">{c.project_theme || '-'}</div>
                    </td>
                    <td className="p-2.5 font-bold text-indigo-700">{c.predicate_code || '-'}</td>
                    <td className="p-2.5 text-slate-600">{c.process_note || '-'}</td>
                    <td className="p-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteCocurricular(c.id)}
                        className="text-rose-600 font-bold hover:underline inline-flex items-center gap-0.5"
                      >
                        <Trash2 className="h-3 w-3" />
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))}
                {cocurricularRows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-400">
                      Belum ada catatan kokurikuler / P5 untuk kelas {selectedClass}.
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
