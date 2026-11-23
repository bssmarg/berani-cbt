// Helper: Generate Token Unik 6 Karakter
export const generateToken = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let token = '';
  for (let i = 0; i < 6; i++) {
    token += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return token;
};

// Helper: Hitung Poin Otomatis untuk 1 Butir Soal (PG, BS Tunggal/Tabel, MENJODOHKAN)
export const calculateAutoQuestionScore = (q, studentAnswer) => {
  const pts = Number(q.points) || 10;

  if (q.type === 'PG') {
    return studentAnswer === q.correctAnswer ? pts : 0;
  }

  if (q.type === 'BS') {
    if (Array.isArray(q.statements) && q.statements.length > 0) {
      if (!studentAnswer || typeof studentAnswer !== 'object') return 0;
      let correctCount = 0;
      q.statements.forEach((st, idx) => {
        if (studentAnswer[idx] && studentAnswer[idx] === st.answer) {
          correctCount += 1;
        }
      });
      return Number(((correctCount / q.statements.length) * pts).toFixed(2));
    }
    return studentAnswer === q.correctAnswer ? pts : 0;
  }

  if (q.type === 'MENJODOHKAN') {
    const pairs = q.pairs || [];
    if (pairs.length === 0 || !studentAnswer || typeof studentAnswer !== 'object') return 0;
    let correctCount = 0;
    pairs.forEach((pair, idx) => {
      if (studentAnswer[idx] && studentAnswer[idx] === pair.right) {
        correctCount += 1;
      }
    });
    return Number(((correctCount / pairs.length) * pts).toFixed(2));
  }

  return 0;
};
