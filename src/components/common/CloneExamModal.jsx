import React, { useState } from 'react';
import { Copy, XCircle, RefreshCw } from 'lucide-react';
import { supabase, generateToken } from '../../lib/supabase';

// ============================================================================
// KOMPONEN MODAL DUPLIKAT PAKET UJIAN (CLONE EXAM)
// ============================================================================
export default function CloneExamModal({ sourceExam, onClose, refreshData, showToast }) {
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
