import { createClient } from '@supabase/supabase-js';

// ============================================================================
// KONFIGURASI KONEKSI SUPABASE (Membaca otomatis dari file .env / Vercel)
// ============================================================================
export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
export const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Helper: Generate Token Unik 6 Karakter
export const generateToken = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let token = '';
  for (let i = 0; i < 6; i++) {
    token += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return token;
};

// ============================================================================
// HELPER UPLOAD MEDIA KE SUPABASE STORAGE (Hemat Bandwidth & Database)
// ============================================================================
export const MEDIA_BUCKET = 'exam-media';

export const uploadBlobToStorage = async (blob, folder, ext) => {
  const fileName = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(fileName, blob, {
      cacheControl: '31536000',
      upsert: false,
      contentType: blob.type || undefined,
    });

  if (error) {
    throw new Error(`Gagal upload ke Storage (${MEDIA_BUCKET}): ${error.message}`);
  }

  const { data } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(fileName);
  return data.publicUrl;
};

// Helper: Kompresi Gambar Otomatis lalu Upload ke Supabase Storage
export const compressQuestionImage = (file, maxWidth = 800, format = 'image/jpeg', folder = 'images') => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const ext = format === 'image/png' ? 'png' : 'jpg';
        const quality = format === 'image/png' ? undefined : 0.75;

        canvas.toBlob(
          async (blob) => {
            if (!blob) {
              reject(new Error('Gagal mengompresi gambar.'));
              return;
            }
            try {
              const publicUrl = await uploadBlobToStorage(blob, folder, ext);
              resolve(publicUrl);
            } catch (uploadErr) {
              // Fallback ke Data URL jika bucket Storage belum dibuat
              console.warn(uploadErr.message);
              resolve(canvas.toDataURL(format, quality));
            }
          },
          format,
          quality
        );
      };
      img.onerror = reject;
      img.src = event.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

// Helper: Upload File Audio (MP3/WAV/OGG/M4A) ke Supabase Storage (Maks 8 MB, CDN Streaming)
export const readQuestionAudioFile = async (file) => {
  const maxBytes = 8 * 1024 * 1024; // 8 MB via Storage CDN
  if (file.size > maxBytes) {
    throw new Error('Ukuran file audio maksimal 8 MB. Gunakan kompresi MP3 atau tempel URL audio eksternal.');
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || 'mp3';
  return await uploadBlobToStorage(file, 'audio', ext);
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
