export type FeedbackKind = "bug" | "feature";

export interface FeedbackDraft {
  id: string;
  kind: FeedbackKind;
  title: string;
  description: string;
  step: string;
  diagnostics: string;
  accessCode: string;
  image?: { type: "image/png" | "image/jpeg"; data: string };
}

export const feedbackImageLimit = 2 * 1024 * 1024;

export function redactFeedback(value: string): string {
  return value
    .replace(/\b(?:https?|file|hbg-media):\/\/[^\s<>"']+/gi, "[đã ẩn liên kết]")
    .replace(/(?:[A-Z]:[\\/]|\\\\)[^\r\n<>"'|]+/gi, "[đã ẩn đường dẫn]")
    .replace(/\bBearer\s+[a-z\d._~+/=-]+/gi, "Bearer [đã ẩn]")
    .replace(/\b(?:sk[-_]|AIza|gh[pousr]_|github_pat_)[\w-]{8,}\b/g, "[đã ẩn khóa]")
    .replace(/\b\d{5,}:AA[\w-]{20,}\b/g, "[đã ẩn token]")
    .replace(/(["']?\b(?:api[_ -]?key|authorization|(?:access[_ -]?)?token|secret|password)["']?\s*[:=]\s*)["']?[^\s,;}"']+/gi, "$1[đã ẩn]");
}
