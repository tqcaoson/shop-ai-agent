// Ảnh minh họa sản phẩm: sản phẩm mẫu không có ảnh thật nên dùng
// nền gradient + biểu tượng lớn theo loại sản phẩm. Vẫn trông như
// một shop thật và không phụ thuộc ảnh từ bên ngoài.

// Từ khóa cụ thể đứng trước từ khóa chung ("quần short" khớp short
// trước "quần", "áo sơ mi" khớp sơ mi trước "áo").
const VISUALS: { keywords: string[]; emoji: string; bg: string }[] = [
  { keywords: ["sơ mi"], emoji: "👔", bg: "linear-gradient(135deg,#dbeafe,#93c5fd)" },
  { keywords: ["hoodie"], emoji: "🧥", bg: "linear-gradient(135deg,#ede9fe,#c4b5fd)" },
  { keywords: ["short"], emoji: "🩳", bg: "linear-gradient(135deg,#dcfce7,#86efac)" },
  { keywords: ["áo"], emoji: "👕", bg: "linear-gradient(135deg,#ffedd5,#fdba74)" },
  { keywords: ["jeans", "quần"], emoji: "👖", bg: "linear-gradient(135deg,#e0e7ff,#a5b4fc)" },
  { keywords: ["giày", "sneaker"], emoji: "👟", bg: "linear-gradient(135deg,#ffe4e6,#fda4af)" },
  { keywords: ["túi"], emoji: "👜", bg: "linear-gradient(135deg,#fef3c7,#fcd34d)" },
  { keywords: ["mũ", "nón"], emoji: "🧢", bg: "linear-gradient(135deg,#cffafe,#67e8f9)" },
];

const FALLBACK = { emoji: "🛍️", bg: "linear-gradient(135deg,#f1f5f9,#cbd5e1)" };

/** Chọn biểu tượng + nền gradient theo tên sản phẩm. */
export function productVisual(name: string): { emoji: string; bg: string } {
  const lower = name.toLowerCase();
  const found = VISUALS.find((v) => v.keywords.some((k) => lower.includes(k)));
  return found ? { emoji: found.emoji, bg: found.bg } : FALLBACK;
}
