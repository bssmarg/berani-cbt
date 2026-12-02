import React, { useState, useRef } from 'react';
import {
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  CheckCircle2,
  AlertCircle,
  Save,
  ArrowUp,
  ListChecks,
} from 'lucide-react';

const QUESTION_TYPES = [
  { type: 'PG', label: '+ Pilihan Ganda', badge: 'PG', color: 'bg-[#4b42e8] hover:bg-[#3f37d1]' },
  { type: 'BS', label: '+ Benar / Salah', badge: 'B/S', color: 'bg-[#0277bd] hover:bg-[#0265a1]' },
  { type: 'MATCH', label: '+ Menjodohkan', badge: 'Jodohkan', color: 'bg-[#0f8a7a] hover:bg-[#0c7366]' },
  { type: 'ESAI', label: '+ Esai / Uraian', badge: 'Esai', color: 'bg-[#d97706] hover:bg-[#b45309]' },
];

const OPTIONS_LIST = ['A', 'B', 'C', 'D', 'E'];

function createEmptyQuestion(type = 'PG', index = 0) {
  const uid = `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${index}`;
  if (type === 'BS') {
    return {
      id: uid,
      type: 'BS',
      question_text: '',
      correct_answer: 'BENAR',
      points: 1,
    };
  }
  if (type === 'MATCH') {
    return {
      id: uid,
      type: 'MATCH',
      question_text: '',
      pairs: [
        { left: '', right: '' },
        { left: '', right: '' },
      ],
      points: 1,
    };
  }
  if (type === 'ESAI') {
    return {
      id: uid,
      type: 'ESAI',
      question_text: '',
      rubric_key: '',
      points: 1,
    };
  }
  return {
    id: uid,
    type: 'PG',
    question_text: '',
    options: { A: '', B: '', C: '', D: '' },
    correct_answer: 'A',
    points: 1,
  };
}

function isQuestionComplete(q) {
  if (!q || !String(q.question_text || '').trim()) return false;
  if (q.type === 'PG') {
    const opts = q.options || {};
    const key = String(q.correct_answer || '').trim().toUpperCase();
    return Boolean(key && String(opts[key] || '').trim());
  }
  if (q.type === 'BS') {
    return q.correct_answer === 'BENAR' || q.correct_answer === 'SALAH';
  }
  if (q.type === 'MATCH') {
    const pairs = Array.isArray(q.pairs) ? q.pairs : [];
    return pairs.some((p) => String(p.left || '').trim() && String(p.right || '').trim());
  }
  if (q.type === 'ESAI') {
    return true;
  }
  return false;
}

function getTypeBadgeStyle(type) {
  switch (type) {
    case 'BS':
      return 'bg-sky-100 text-sky-800 border-sky-200';
    case 'MATCH':
      return 'bg-teal-100 text-teal-800 border-teal-200';
    case 'ESAI':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    default:
      return 'bg-indigo-100 text-indigo-800 border-indigo-200';
  }
}

function getTypeLabel(type) {
  switch (type) {
    case 'BS':
      return 'Benar / Salah';
    case 'MATCH':
      return 'Menjodohkan';
    case 'ESAI':
      return 'Esai / Uraian';
    default:
      return 'Pilihan Ganda';
  }
}

export default function QuestionEditorPanel({
  questions = [],
  onChangeQuestions,
  onSaveAndPublish,
  saving = false,
  saveButtonLabel = 'Simpan & Terbitkan Paket Ujian (Skala 100)',
  isActiveEditor = true,
}) {
  const [expandedId, setExpandedId] = useState(() =>
    questions.length > 0 ? questions[questions.length - 1].id : null
  );
  const cardRefs = useRef({});
  const topAnchorRef = useRef(null);

  const updateQuestions = (updater) => {
    if (typeof onChangeQuestions !== 'function') return;
    const nextList = typeof updater === 'function' ? updater(questions) : updater;
    onChangeQuestions(nextList);
  };

  const handleAddQuestion = (type) => {
    const newQ = createEmptyQuestion(type, questions.length);
    updateQuestions((prev) => [...prev, newQ]);
    setExpandedId(newQ.id);

    setTimeout(() => {
      const el = cardRefs.current[newQ.id];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
  };

  const handleJumpToQuestion = (qId) => {
    setExpandedId(qId);
    setTimeout(() => {
      const el = cardRefs.current[qId];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 50);
  };

  const handleScrollToTop = () => {
    if (topAnchorRef.current) {
      topAnchorRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleQuestionFieldChange = (qId, field, value) => {
    updateQuestions((prev) =>
      prev.map((q) => (q.id === qId ? { ...q, [field]: value } : q))
    );
  };

  const handleOptionTextChange = (qId, optKey, value) => {
    updateQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        return {
          ...q,
          options: {
            ...(q.options || {}),
            [optKey]: value,
          },
        };
      })
    );
  };

  const handleToggleOptionE = (qId) => {
    updateQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const currentOpts = { ...(q.options || {}) };
        if (Object.prototype.hasOwnProperty.call(currentOpts, 'E')) {
          delete currentOpts.E;
          const nextCorrect = q.correct_answer === 'E' ? 'A' : q.correct_answer;
          return { ...q, options: currentOpts, correct_answer: nextCorrect };
        }
        currentOpts.E = '';
        return { ...q, options: currentOpts };
      })
    );
  };

  const handlePairChange = (qId, pairIdx, side, value) => {
    updateQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const nextPairs = (q.pairs || []).map((p, idx) =>
          idx === pairIdx ? { ...p, [side]: value } : p
        );
        return { ...q, pairs: nextPairs };
      })
    );
  };

  const handleAddPair = (qId) => {
    updateQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        return {
          ...q,
          pairs: [...(q.pairs || []), { left: '', right: '' }],
        };
      })
    );
  };

  const handleRemovePair = (qId, pairIdx) => {
    updateQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const nextPairs = (q.pairs || []).filter((_, idx) => idx !== pairIdx);
        return {
          ...q,
          pairs: nextPairs.length > 0 ? nextPairs : [{ left: '', right: '' }],
        };
      })
    );
  };

  const handleDeleteQuestion = (qId) => {
    updateQuestions((prev) => {
      const filtered = prev.filter((q) => q.id !== qId);
      if (expandedId === qId) {
        setExpandedId(filtered.length > 0 ? filtered[filtered.length - 1].id : null);
      }
      return filtered;
    });
  };

  const handleMoveQuestion = (index, direction) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= questions.length) return;
    const movedId = questions[index].id;
    updateQuestions((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[targetIdx];
      copy[targetIdx] = temp;
      return copy;
    });
    setExpandedId(movedId);
    setTimeout(() => {
      const el = cardRefs.current[movedId];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);
  };

  const completeCount = questions.filter(isQuestionComplete).length;

  return (
    <div ref={topAnchorRef} className="space-y-4 pb-36">
      {/* Peta Nomor Soal Sticky di Atas */}
      <div className="sticky top-16 z-20 bg-white/95 backdrop-blur border border-slate-200 rounded-2xl p-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <ListChecks className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>
              Daftar Soal: {questions.length} Butir ({completeCount} Lengkap)
            </span>
          </div>

          <div className="flex items-center gap-2">
            {questions.length > 0 && (
              <button
                type="button"
                onClick={() => setExpandedId(null)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
              >
                Ciutkan Semua
              </button>
            )}
            <button
              type="button"
              onClick={handleScrollToTop}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 inline-flex items-center gap-1 transition"
            >
              <ArrowUp className="w-3 h-3" />
              <span>Ke Atas</span>
            </button>
          </div>
        </div>

        {questions.length === 0 ? (
          <p className="text-xs text-slate-400">
            Belum ada butir soal. Gunakan tombol tipe soal di bar bawah untuk mulai menambahkan.
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
            {questions.map((q, idx) => {
              const isExpanded = expandedId === q.id;
              const ready = isQuestionComplete(q);
              return (
                <button
                  key={q.id || idx}
                  type="button"
                  onClick={() => handleJumpToQuestion(q.id)}
                  className={`w-8 h-8 rounded-lg text-xs font-extrabold transition flex items-center justify-center ${
                    isExpanded
                      ? 'ring-2 ring-amber-400 bg-slate-900 text-white'
                      : ready
                      ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Daftar Butir Soal */}
      {questions.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-8 text-center text-slate-500 text-sm">
          Klik tombol <strong>+ Pilihan Ganda</strong>, <strong>+ Benar / Salah</strong>,{' '}
          <strong>+ Menjodohkan</strong>, atau <strong>+ Esai / Uraian</strong> di bagian bawah layar untuk membuat soal pertama.
        </div>
      ) : (
        <div className="space-y-3">
          {questions.map((q, idx) => {
            const isOpen = expandedId === q.id;
            const ready = isQuestionComplete(q);
            const activeOptionKeys = OPTIONS_LIST.filter((k) =>
              Object.prototype.hasOwnProperty.call(q.options || {}, k)
            );

            return (
              <div
                key={q.id || idx}
                ref={(el) => {
                  cardRefs.current[q.id] = el;
                }}
                className={`bg-white rounded-2xl border transition shadow-xs ${
                  isOpen ? 'border-indigo-400 ring-2 ring-indigo-100' : 'border-slate-200'
                }`}
              >
                {/* Header Kartu Soal (Bisa Diklik untuk Buka/Tutup) */}
                <div className="px-4 py-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : q.id)}
                    className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                  >
                    <span className="w-7 h-7 rounded-lg bg-slate-900 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold border shrink-0 ${getTypeBadgeStyle(
                        q.type
                      )}`}
                    >
                      {getTypeLabel(q.type)}
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-slate-700 truncate">
                      {String(q.question_text || '').trim() || 'Teks soal belum diisi...'}
                    </span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {ready ? (
                      <span
                        className="p-1 text-emerald-600"
                        title="Soal siap"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </span>
                    ) : (
                      <span
                        className="p-1 text-amber-500"
                        title="Perlu dilengkapi"
                      >
                        <AlertCircle className="w-4 h-4" />
                      </span>
                    )}

                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveQuestion(idx, -1)}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 transition"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === questions.length - 1}
                      onClick={() => handleMoveQuestion(idx, 1)}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 transition"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteQuestion(q.id)}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Isi Form Editor Soal Saat Terbuka */}
                {isOpen && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Pertanyaan Soal #{idx + 1}
                      </label>
                      <textarea
                        rows={3}
                        value={q.question_text || ''}
                        onChange={(e) =>
                          handleQuestionFieldChange(q.id, 'question_text', e.target.value)
                        }
                        placeholder="Tulis isi pertanyaan soal di sini..."
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm text-slate-800 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none"
                      />
                    </div>

                    {q.type === 'PG' && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-700">
                            Pilihan Jawaban & Kunci
                          </span>
                          <button
                            type="button"
                            onClick={() => handleToggleOptionE(q.id)}
                            className="text-[11px] font-bold text-indigo-600 hover:underline"
                          >
                            {activeOptionKeys.includes('E') ? '- Hapus Opsi E' : '+ Tambah Opsi E'}
                          </button>
                        </div>

                        <div className="space-y-2">
                          {activeOptionKeys.map((optKey) => {
                            const isCorrect = q.correct_answer === optKey;
                            return (
                              <div key={optKey} className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleQuestionFieldChange(q.id, 'correct_answer', optKey)
                                  }
                                  className={`w-8 h-8 rounded-lg text-xs font-extrabold shrink-0 border transition ${
                                    isCorrect
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                                  }`}
                                >
                                  {optKey}
                                </button>
                                <input
                                  type="text"
                                  value={q.options?.[optKey] || ''}
                                  onChange={(e) =>
                                    handleOptionTextChange(q.id, optKey, e.target.value)
                                  }
                                  placeholder={`Teks pilihan ${optKey}...`}
                                  className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs sm:text-sm text-slate-800 focus:border-indigo-500 outline-none"
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {q.type === 'BS' && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-700">Kunci Jawaban:</span>
                        {['BENAR', 'SALAH'].map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => handleQuestionFieldChange(q.id, 'correct_answer', val)}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${
                              q.correct_answer === val
                                ? 'bg-sky-600 text-white border-sky-600'
                                : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                            }`}
                          >
                            {val}
                          </button>
                        ))}
                      </div>
                    )}

                    {q.type === 'MATCH' && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-700">
                            Pasangan Menjodohkan
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAddPair(q.id)}
                            className="text-xs font-bold text-teal-700 hover:underline inline-flex items-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Tambah Pasangan</span>
                          </button>
                        </div>

                        <div className="space-y-2">
                          {(q.pairs || []).map((pair, pIdx) => (
                            <div key={pIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                              <input
                                type="text"
                                value={pair.left || ''}
                                onChange={(e) =>
                                  handlePairChange(q.id, pIdx, 'left', e.target.value)
                                }
                                placeholder={`Pernyataan ${pIdx + 1}`}
                                className="sm:col-span-5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs sm:text-sm outline-none focus:border-teal-500"
                              />
                              <input
                                type="text"
                                value={pair.right || ''}
                                onChange={(e) =>
                                  handlePairChange(q.id, pIdx, 'right', e.target.value)
                                }
                                placeholder={`Pasangan ${pIdx + 1}`}
                                className="sm:col-span-5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs sm:text-sm outline-none focus:border-teal-500"
                              />
                              <button
                                type="button"
                                onClick={() => handleRemovePair(q.id, pIdx)}
                                className="sm:col-span-2 py-1.5 px-2 rounded-xl text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 transition"
                              >
                                Hapus
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {q.type === 'ESAI' && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Pedoman / Kunci Jawaban Esai (Opsional)
                        </label>
                        <textarea
                          rows={2}
                          value={q.rubric_key || ''}
                          onChange={(e) =>
                            handleQuestionFieldChange(q.id, 'rubric_key', e.target.value)
                          }
                          placeholder="Catatan atau poin penting jawaban uraian..."
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm text-slate-800 focus:border-amber-500 outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Floating Glass Pill Dock Minimalis: Selalu Tampil Saat Buat/Edit Soal */}
      {isActiveEditor && (
        <div className="fixed bottom-4 inset-x-0 z-30 flex justify-center px-3 pointer-events-none">
          <div className="pointer-events-auto max-w-full bg-white/90 backdrop-blur-md border border-slate-200/90 shadow-xl shadow-slate-900/10 rounded-2xl px-2.5 py-2 flex items-center gap-1.5 overflow-x-auto">
            <div className="flex items-center gap-1 shrink-0">
              {QUESTION_TYPES.map((qt) => (
                <button
                  key={qt.type}
                  type="button"
                  onClick={() => handleAddQuestion(qt.type)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-white transition shrink-0 ${qt.color}`}
                >
                  {qt.label}
                </button>
              ))}
            </div>

            <div className="h-5 w-px bg-slate-200 shrink-0 mx-0.5" />

            <button
              type="button"
              disabled={saving || typeof onSaveAndPublish !== 'function'}
              onClick={onSaveAndPublish}
              className="px-3.5 py-1.5 rounded-xl text-xs font-extrabold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 inline-flex items-center gap-1.5 transition shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Paket'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
