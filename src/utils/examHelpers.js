// Helper Rapor: Susun Deskripsi Capaian Kompetensi Otomatis dari TP Tercapai & Perlu Bimbingan
export const buildCompetencyDescription = (
  allTps = [],
  achievedIds = [],
  improvementIds = [],
  options = {}
) => {
  if (options.isManualDescription && options.currentDescription?.trim()) {
    return options.currentDescription.trim();
  }

  const tpMap = new Map(
    (allTps || []).map((tp) => [String(tp.id), String(tp.description || '').trim()])
  );

  const achievedSet = new Set((achievedIds || []).map(String));
  // Cegah TP yang sama masuk ke dua kategori sekaligus; prioritaskan achieved bila bentrok
  const improvementSet = new Set(
    (improvementIds || []).map(String).filter((id) => !achievedSet.has(id))
  );

  const achievedTexts = [...achievedSet].map((id) => tpMap.get(id)).filter(Boolean);
  const improvementTexts = [...improvementSet].map((id) => tpMap.get(id)).filter(Boolean);

  const joinItems = (items) => {
    if (items.length === 0) return '';
    if (items.length === 1) return items[0];
    if (items.length === 2) return `${items[0]} dan ${items[1]}`;
    return `${items.slice(0, -1).join(', ')}, serta ${items[items.length - 1]}`;
  };

  const parts = [];

  if (achievedTexts.length > 0) {
    parts.push(`Menunjukkan penguasaan yang baik dalam ${joinItems(achievedTexts)}.`);
  }

  if (improvementTexts.length > 0) {
    parts.push(
      `Perlu bimbingan dan pendampingan lebih lanjut pada ${joinItems(improvementTexts)}.`
    );
  }

  return parts.join(' ');
};
