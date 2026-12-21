import { z } from "zod";
import { feedbackImageLimit, redactFeedback } from "../shared/feedback";

const draft = z.object({
  id: z.uuid(), kind: z.enum(["bug", "feature"]), title: z.string().trim().min(4).max(120),
  description: z.string().trim().min(10).max(2000), step: z.string().max(100), diagnostics: z.string().max(1500),
  accessCode: z.string().trim().max(200),
  image: z.object({ type: z.enum(["image/png", "image/jpeg"]),
    data: z.base64().max(4 * Math.ceil(feedbackImageLimit / 3)) }).optional(),
});

export function feedbackEndpoint(value: string): URL | undefined {
  try {
    const url = new URL(value);
    const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
    if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
        url.username || url.password || url.search || url.hash) return;
    return new URL("reports", url.href.replace(/\/?$/, "/"));
  } catch { return; }
}

export async function sendFeedback(raw: unknown, endpoint: URL | undefined, storedCode: string, version: string) {
  const parsed = draft.safeParse(raw);
  if (!parsed.success) throw new Error("Kiểm tra tiêu đề, mô tả và ảnh đính kèm trước khi gửi.");
  if (!endpoint) throw new Error("Dịch vụ báo cáo chưa được cấu hình trên bản cài này.");
  const { accessCode, title, description, diagnostics, step, ...report } = parsed.data;
  const code = storedCode || accessCode;
  if (!/^[A-Za-z0-9_-]{24,200}$/.test(code)) throw new Error("Cần mã gửi báo cáo do quản trị viên cung cấp.");
  if (report.image && Buffer.from(report.image.data, "base64").length > feedbackImageLimit)
    throw new Error("Ảnh đính kèm tối đa 2 MB.");

  let response: Response;
  try {
    response = await fetch(endpoint, { method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${code}` },
      body: JSON.stringify({ ...report, version, title: redactFeedback(title), description: redactFeedback(description),
        step: redactFeedback(step), diagnostics: redactFeedback(diagnostics) }),
    });
  } catch { throw new Error("Không kết nối được dịch vụ báo cáo. Hãy thử gửi lại."); }
  if (response.status === 401) throw new Error("Mã gửi báo cáo không hợp lệ.");
  if (response.status === 429) throw new Error("Đã gửi nhiều báo cáo liên tiếp. Vui lòng thử lại sau.");
  if (!response.ok) throw new Error("Dịch vụ chưa nhận được báo cáo. Hãy thử gửi lại.");
  const receipt = z.object({ id: z.literal(report.id) }).safeParse(await response.json().catch(() => null));
  if (!receipt.success) throw new Error("Chưa nhận được xác nhận. Hãy thử gửi lại.");
  return receipt.data;
}
