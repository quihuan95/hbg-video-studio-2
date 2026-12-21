export const brandVoiceName = "Giờ Hắt Bê Gờ";
export const brandVoiceRule =
  `Trong voice tiếng Việt, tên “HBG” hoặc “The HBG” được đọc là “${brandVoiceName}”. Giữ chính tả thương hiệu trong phụ đề và chữ trên màn hình.`;

export function spokenVietnamese(text: string): string {
  return text.replace(/(?<![\p{L}\p{N}_])(?:the[ \t]+)?hbg(?![\p{L}\p{N}_])/giu, brandVoiceName);
}
