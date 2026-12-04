import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { buildCompetencyDescription } from '../../utils/examHelpers';

const MAX_TP_CHARS = 100;

export default function TeacherReportPage({ currentUser = null }) {
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [notice, setNotice] = useState('');

  const [homerooms, setHomerooms] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [selectedHomeroomId, setSelectedHomeroomId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');

  const [tps, setTps] = useState([]);
  const [tpForm, setTpForm] = useState({ id: null, code: '', description: '', sort_order: 1 });

  const [students, setStudents] = useState([]);
  const [gradeRows, setGradeRows] = useState({});

  const showNotice = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  useEffect(() => {
    const loadHomerooms = async () => {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from('report_homerooms')
          .select('*')
          .order('grade_level')
          .order('name');
        if (error) throw error;
        const list = data || [];
        setHomerooms(list);
        if (list.length > 0) {
          setSelectedHomeroomId((prev) => prev || list[0].id);
        }
      } catch (err) {
        showNotice(`Gagal memuat rombel: ${err.message}`);
      } finally {
        setLoading(false);
      }
    };
    loadHomerooms();
  }, []);

  useEffect(() => {
    if (!selectedHomeroomId) {
      setSubjects([]);
      setSelectedSubjectId('');
      setStudents([]);
      return;
    }

    const loadRoomData = async () => {
      setLoading(true);
      try {
        let subjectQuery = supabase
          .from('report_subjects')
          .select('*')
          .eq('homeroom_id', selectedHomeroomId)
          .order('sort_order')
          .order('name');

        if (currentUser?.id && currentUser?.role === 'teacher') {
          subjectQuery = subjectQuery.eq('teacher_id', currentUser.id);
        }

        const [{ data: subjData, error: subjErr }, { data: studData, error: studErr }] =
          await Promise.all([
            subjectQuery,
            supabase
              .from('report_student_profiles')
              .select('id, nis, nisn, full_name, gender')
              .eq('homeroom_id', selectedHomeroomId)
              .order('full_name'),
          ]);

        if (subjErr) throw subjErr;
        if (studErr) throw studErr;

        const subjList = subjData || [];
        setSubjects(subjList);
        setSelectedSubjectId(subjList[0]?.id || '');
        setStudents(studData || []);
      } catch (err) {
        showNotice(`Gagal memuat mapel/siswa: ${err.message}`);
      } finally {
        setLoading(false);
      }
    };

    loadRoomData();
  }, [selectedHomeroomId, currentUser]);

  const loadSubjectGradesAndTps = async (subjectId, studentList) => {
    if (!subjectId) {
      setTps([]);
      setGradeRows({});
      return;
    }

    setLoading(true);
    try {
      const [{ data: tpData, error: tpErr }, { data: gradeData, error: gradeErr }] =
        await Promise.all([
          supabase
            .from('report_tps')
            .select('*')
            .eq('subject_id', subjectId)
            .order('sort_order')
            .order('created_at'),
          supabase.from('report_grades').select('*').eq('subject_id', subjectId),
        ]);

      if (tpErr) throw tpErr;
      if (gradeErr) throw gradeErr;

      const tpList = tpData || [];
      setTps(tpList);
      setTpForm((prev) => ({
        ...prev,
        id: null,
        code: '',
        description: '',
        sort_order: tpList.length + 1,
      }));

      const gradeByStudent = new Map(
        (gradeData || []).map((g) => [String(g.student_profile_id), g])
      );

      const nextRows = {};
      (studentList || []).forEach((st) => {
        const existing = gradeByStudent.get(String(st.id));
        const achievedIds = Array.isArray(existing?.achieved_tp_ids)
          ? existing.achieved_tp_ids.map(String)
          : [];
        const improvementIds = Array.isArray(existing?.improvement_tp_ids)
          ? existing.improvement_tp_ids.map(String)
          : [];
        const isManual = Boolean(existing?.is_manual_description);
        const rawDesc = existing?.competency_description || '';

        const computedDesc = buildCompetencyDescription(tpList, achievedIds, improvementIds, {
          currentDescription: rawDesc,
          isManualDescription: isManual,
        });

        nextRows[st.id] = {
          id: existing?.id || null,
          student_profile_id: st.id,
          subject_id: subjectId,
          final_score:
            existing?.final_score !== null && existing?.final_score !== undefined
              ? String(existing.final_score)
              : '',
          achieved_tp_ids: achievedIds,
          improvement_tp_ids: improvementIds,
          competency_description: computedDesc || rawDesc,
          is_manual_description: isManual,
          status: existing?.status || 'draft',
        };
      });

      setGradeRows(nextRows);
    } catch (err) {
      showNotice(`Gagal memuat TP & nilai: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSubjectGradesAndTps(selectedSubjectId, students);
  }, [selectedSubjectId, students]);

  const handleSaveTp = async (e) => {
    e.preventDefault();
    if (!selectedSubjectId || !tpForm.description.trim()) return;

    setLoading(true);
    try {
      const payload = {
        subject_id: selectedSubjectId,
        code: tpForm.code.trim() || null,
        description: tpForm.description.trim(),
        sort_order: Number(tpForm.sort_order) || 1,
      };

      if (tpForm.id) {
        const { error } = await supabase.from('report_tps').update(payload).eq('id', tpForm.id);
        if (error) throw error;
        showNotice('TP berhasil diperbarui.');
      } else {
        const { error } = await supabase.from('report_tps').insert(payload);
        if (error) throw error;
        showNotice('TP berhasil ditambahkan.');
      }

      await loadSubjectGradesAndTps(selectedSubjectId, students);
    } catch (err) {
      showNotice(`Gagal menyimpan TP: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteTp = async (tpId) => {
    if (!window.confirm('Hapus Tujuan Pembelajaran ini?')) return;
    setLoading(true);
    try {
      const { error } = await supabase.from('report_tps').delete().eq('id', tpId);
      if (error) throw error;
      showNotice('TP dihapus.');
      await loadSubjectGradesAndTps(selectedSubjectId, students);
    } catch (err) {
      showNotice(`Gagal menghapus TP: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleScoreChange = (studentId, val) => {
    if (val === '') {
      setGradeRows((prev) => ({
        ...prev,
        [studentId]: { ...prev[studentId], final_score: '' },
      }));
      return;
    }
    const num = Number(val);
    if (!Number.isFinite(num)) return;
    const clamped = Math.min(100, Math.max(0, num));
    setGradeRows((prev) => ({
      ...prev,
      [studentId]: { ...prev[studentId], final_score: String(clamped) },
    }));
  };

  const handleToggleTp = (studentId, tpId, category) => {
    const key = String(tpId);
    setGradeRows((prev) => {
      const row = prev[studentId];
      if (!row) return prev;

      let achieved = [...row.achieved_tp_ids];
      let improvement = [...row.improvement_tp_ids];

      if (category === 'achieved') {
        achieved = achieved.includes(key)
          ? achieved.filter((id) => id !== key)
          : [...achieved, key];
        improvement = improvement.filter((id) => id !== key);
      } else {
        improvement = improvement.includes(key)
          ? improvement.filter((id) => id !== key)
          : [...improvement, key];
        achieved = achieved.filter((id) => id !== key);
      }

      const nextDesc = buildCompetencyDescription(tps, achieved, improvement, {
        currentDescription: row.competency_description,
        isManualDescription: row.is_manual_description,
      });

      return {
        ...prev,
        [studentId]: {
          ...row,
          achieved_tp_ids: achieved,
          improvement_tp_ids: improvement,
          competency_description: nextDesc,
        },
      };
    });
  };

  const handleManualDescriptionChange = (studentId, text) => {
    setGradeRows((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        competency_description: text,
        is_manual_description: true,
      },
    }));
  };

  const handleResetAutoDescription = (studentId) => {
    setGradeRows((prev) => {
      const row = prev[studentId];
      if (!row) return prev;
      const autoDesc = buildCompetencyDescription(
        tps,
        row.achieved_tp_ids,
        row.improvement_tp_ids,
        { isManualDescription: false }
      );
      return {
        ...prev,
        [studentId]: {
          ...row,
          is_manual_description: false,
          competency_description: autoDesc,
        },
      };
    });
  };

  const persistSingleGrade = async (studentId, targetStatus = null) => {
    const row = gradeRows[studentId];
    if (!row || !selectedSubjectId) return;

    const finalStatus = targetStatus || row.status || 'draft';
    const numericScore =
      row.final_score === '' ? null : Math.min(100, Math.max(0, Number(row.final_score)));

    const payload = {
      student_profile_id: studentId,
      subject_id: selectedSubjectId,
      final_score: numericScore,
      achieved_tp_ids: row.achieved_tp_ids,
      improvement_tp_ids: row.improvement_tp_ids,
      competency_description: row.competency_description || '',
      is_manual_description: Boolean(row.is_manual_description),
      status: finalStatus,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('report_grades')
      .upsert(payload, { onConflict: 'student_profile_id,subject_id' })
      .select()
      .single();

    if (error) throw error;

    setGradeRows((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        id: data.id,
        status: data.status,
      },
    }));
  };

  const handleSaveStudentRow = async (studentId, targetStatus) => {
    setSavingId(studentId);
    try {
      await persistSingleGrade(studentId, targetStatus);
      showNotice(
        targetStatus === 'submitted'
          ? 'Nilai berhasil dikirim ke wali kelas.'
          : 'Draf nilai tersimpan.'
      );
    } catch (err) {
      showNotice(`Gagal menyimpan nilai: ${err.message}`);
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveAllStudents = async (targetStatus) => {
    if (students.length === 0) return;
    setLoading(true);
    try {
      for (const st of students) {
        await persistSingleGrade(st.id, targetStatus);
      }
      showNotice(
        targetStatus === 'submitted'
          ? 'Semua nilai siswa pada mapel ini berhasil dikirim.'
          : 'Semua draf nilai siswa berhasil disimpan.'
      );
    } catch (err) {
      showNotice(`Gagal menyimpan massal: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const summary = useMemo(() => {
    const total = students.length;
    let submitted = 0;
    students.forEach((st) => {
      if (gradeRows[st.id]?.status === 'submitted') submitted += 1;
    });
    return { total, submitted, draft: total - submitted };
  }, [students, gradeRows]);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold">Input TP & Nilai Mapel (Rapor)</h1>
          <p className="text-sm text-gray-600">
            Siswa: <strong>{summary.total}</strong> | Terkirim: <strong>{summary.submitted}</strong>{' '}
            | Draf: <strong>{summary.draft}</strong>
          </p>
        </div>
        {notice && (
          <div className="px-3 py-2 text-sm rounded bg-blue-50 border border-blue-200 text-blue-800">
            {notice}
          </div>
        )}
      </div>

      <div className="bg-white border rounded p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium mb-1">Pilih Rombel</label>
          <select
            value={selectedHomeroomId}
            onChange={(e) => setSelectedHomeroomId(e.target.value)}
            className="w-full border rounded px-3 py-2 text-sm"
          >
            {homerooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name} ({room.academic_year} - {room.semester})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">Pilih Mata Pelajaran</label>
          <select
            value={selectedSubjectId}
            onChange={(e) => setSelectedSubjectId(e.target.value)}
            className="w-full border rounded px-3 py-2 text-sm"
            disabled={subjects.length === 0}
          >
            {subjects.length === 0 ? (
              <option value="">Belum ada mapel di rombel ini</option>
            ) : (
              subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.name}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {selectedSubjectId && (
        <section className="bg-white border rounded p-5 space-y-4">
          <h2 className="text-lg font-semibold">1. Daftar Tujuan Pembelajaran (TP)</h2>

          <form onSubmit={handleSaveTp} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium mb-1">Kode TP</label>
              <input
                placeholder="TP-1"
                value={tpForm.code}
                onChange={(e) => setTpForm({ ...tpForm, code: e.target.value })}
                className="w-full border rounded px-3 py-2 text-sm"
              />
            </div>
            <div className="md:col-span-7">
              <div className="flex justify-between text-xs mb-1">
                <label className="font-medium">Deskripsi TP *</label>
                <span
                  className={
                    tpForm.description.length > MAX_TP_CHARS
                      ? 'text-amber-600 font-semibold'
                      : 'text-gray-500'
                  }
                >
                  {tpForm.description.length}/{MAX_TP_CHARS} karakter
                </span>
              </div>
              <input
                required
                placeholder="Contoh: menganalisis konsep stoikiometri dan hukum dasar kimia"
                value={tpForm.description}
                onChange={(e) => setTpForm({ ...tpForm, description: e.target.value })}
                className="w-full border rounded px-3 py-2 text-sm"
              />
            </div>
            <div className="md:col-span-1">
              <label className="block text-xs font-medium mb-1">Urut</label>
              <input
                type="number"
                min={1}
                value={tpForm.sort_order}
                onChange={(e) => setTpForm({ ...tpForm, sort_order: e.target.value })}
                className="w-full border rounded px-3 py-2 text-sm"
              />
            </div>
            <div className="md:col-span-2 flex items-end gap-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full px-3 py-2 rounded bg-slate-900 text-white text-sm font-medium"
              >
                {tpForm.id ? 'Update' : '+ Tambah'}
              </button>
              {tpForm.id && (
                <button
                  type="button"
                  onClick={() =>
                    setTpForm({ id: null, code: '', description: '', sort_order: tps.length + 1 })
                  }
                  className="px-2 py-2 rounded border text-xs"
                >
                  Batal
                </button>
              )}
            </div>
          </form>

          {tps.length > 0 ? (
            <div className="divide-y border rounded">
              {tps.map((tp, idx) => (
                <div
                  key={tp.id}
                  className="p-3 flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <div>
                    <span className="font-semibold mr-2">
                      {tp.code || `TP-${idx + 1}`}:
                    </span>
                    <span>{tp.description}</span>
                  </div>
                  <div className="space-x-3 text-xs">
                    <button
                      type="button"
                      onClick={() => setTpForm(tp)}
                      className="text-blue-600 hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTp(tp.id)}
                      className="text-red-600 hover:underline"
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-500">
              Belum ada TP untuk mata pelajaran ini. Tambahkan TP di atas agar deskripsi rapor bisa
              disusun otomatis.
            </p>
          )}
        </section>
      )}

      {selectedSubjectId && (
        <section className="bg-white border rounded p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">2. Nilai Akhir & Capaian Kompetensi Siswa</h2>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={loading || students.length === 0}
                onClick={() => handleSaveAllStudents('draft')}
                className="px-4 py-2 rounded border text-sm font-medium hover:bg-slate-50"
              >
                Simpan Semua Draf
              </button>
              <button
                type="button"
                disabled={loading || students.length === 0}
                onClick={() => handleSaveAllStudents('submitted')}
                className="px-4 py-2 rounded bg-slate-900 text-white text-sm font-medium"
              >
                Kirim Semua Nilai
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {students.map((st, index) => {
              const row = gradeRows[st.id] || {
                final_score: '',
                achieved_tp_ids: [],
                improvement_tp_ids: [],
                competency_description: '',
                is_manual_description: false,
                status: 'draft',
              };

              return (
                <div key={st.id} className="border rounded p-4 space-y-3 bg-slate-50/40">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-gray-500 mr-2">
                        #{index + 1}
                      </span>
                      <span className="font-semibold text-base">{st.full_name}</span>
                      <span className="text-xs text-gray-500 ml-2">
                        (NIS: {st.nis || '-'} | NISN: {st.nisn || '-'})
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`text-xs px-2.5 py-1 rounded-full font-medium ${
                          row.status === 'submitted'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {row.status === 'submitted' ? 'Terkirim' : 'Draf'}
                      </span>

                      <label className="text-xs font-medium flex items-center gap-1.5">
                        <span>Nilai Akhir (0–100):</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          value={row.final_score}
                          onChange={(e) => handleScoreChange(st.id, e.target.value)}
                          className="w-24 border rounded px-2.5 py-1.5 text-sm bg-white font-semibold"
                        />
                      </label>
                    </div>
                  </div>

                  {tps.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="bg-white border rounded p-3 space-y-1.5">
                        <div className="font-semibold text-emerald-700">
                          Tercapai Optimal (Penguasaan Baik)
                        </div>
                        {tps.map((tp, tIdx) => {
                          const key = String(tp.id);
                          const checked = row.achieved_tp_ids.includes(key);
                          return (
                            <label key={tp.id} className="flex items-start gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleTp(st.id, tp.id, 'achieved')}
                                className="mt-0.5"
                              />
                              <span>
                                <strong>{tp.code || `TP-${tIdx + 1}`}:</strong> {tp.description}
                              </span>
                            </label>
                          );
                        })}
                      </div>

                      <div className="bg-white border rounded p-3 space-y-1.5">
                        <div className="font-semibold text-amber-700">
                          Perlu Bimbingan / Peningkatan
                        </div>
                        {tps.map((tp, tIdx) => {
                          const key = String(tp.id);
                          const checked = row.improvement_tp_ids.includes(key);
                          return (
                            <label key={tp.id} className="flex items-start gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleTp(st.id, tp.id, 'improvement')}
                                className="mt-0.5"
                              />
                              <span>
                                <strong>{tp.code || `TP-${tIdx + 1}`}:</strong> {tp.description}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label className="font-medium">
                        Deskripsi Capaian Kompetensi{' '}
                        {row.is_manual_description ? (
                          <span className="text-blue-700">(Diedit Manual)</span>
                        ) : (
                          <span className="text-gray-500">(Otomatis dari TP)</span>
                        )}
                      </label>
                      {row.is_manual_description && (
                        <button
                          type="button"
                          onClick={() => handleResetAutoDescription(st.id)}
                          className="text-blue-600 hover:underline"
                        >
                          Reset ke Otomatis
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      value={row.competency_description}
                      onChange={(e) => handleManualDescriptionChange(st.id, e.target.value)}
                      placeholder="Centang TP di atas untuk menyusun deskripsi otomatis, atau ketik manual di sini."
                      className="w-full border rounded px-3 py-2 text-sm bg-white"
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={savingId === st.id}
                      onClick={() => handleSaveStudentRow(st.id, 'draft')}
                      className="px-3 py-1.5 rounded border text-xs font-medium bg-white hover:bg-slate-50"
                    >
                      Simpan Draf
                    </button>
                    <button
                      type="button"
                      disabled={savingId === st.id}
                      onClick={() => handleSaveStudentRow(st.id, 'submitted')}
                      className="px-3 py-1.5 rounded bg-slate-900 text-white text-xs font-medium"
                    >
                      {savingId === st.id ? 'Menyimpan...' : 'Kirim Nilai'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
