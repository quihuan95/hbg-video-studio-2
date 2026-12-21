import { readFile, writeFile } from "node:fs/promises";

async function discover() {
  const destination = process.argv[2];
  const token = process.env.HBG_TELEGRAM_BOT_TOKEN?.trim();
  if (!destination || !/^\d+:[\w-]+$/.test(token || "")) throw new Error("Điền token BotFather vào file cấu hình cục bộ trước.");

  async function telegram(method, payload = {}) {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      redirect: "error", signal: AbortSignal.timeout(12_000),
    }).catch(() => { throw new Error("Không kết nối được Telegram."); });
    if (!res.ok) throw new Error(`Telegram trả HTTP ${res.status} khi gọi ${method}.`);
    const json = await res.json();
    if (!json.ok) throw new Error(`Telegram không xử lý được ${method}.`);
    return json.result;
  }

  const bot = await telegram("getMe");
  const command = `/hbg_setup@${bot.username}`;
  const updates = await telegram("getUpdates", { allowed_updates: ["message"], limit: 100, timeout: 0 });
  const messages = updates.map(update => update.message).filter(message => message &&
    ["group", "supergroup"].includes(message.chat?.type) && !message.from?.is_bot &&
    /^-\d+$/.test(String(message.chat.id)) && /^\d+$/.test(String(message.from?.id)) &&
    message.text?.trim().toLowerCase() === command.toLowerCase());
  const candidates = new Set(messages.map(message => `${message.chat.id}:${message.from.id}`));
  if (!candidates.size) throw new Error(`Thêm @${bot.username} vào nhóm riêng rồi gửi ${command} trong nhóm.`);
  if (candidates.size !== 1) throw new Error("Có nhiều người hoặc nhóm gửi lệnh cài đặt. Hãy điền ID nhóm và người quản trị trực tiếp vào file cấu hình.");
  const [chatId, adminId] = [...candidates][0].split(":");
  const file = await readFile(destination, "utf8");
  if (!/^HBG_FEEDBACK_TELEGRAM_ONLY=1\r?$/m.test(file) || !/^HBG_TELEGRAM_CHAT_ID=\r?$/m.test(file) ||
      !/^HBG_TELEGRAM_ADMINS=\r?$/m.test(file)) throw new Error("Cấu hình đã có ID hoặc không phải file cài đặt thử nghiệm trống.");
  await writeFile(destination, file.replace(/^HBG_TELEGRAM_CHAT_ID=/m, `HBG_TELEGRAM_CHAT_ID=${chatId}`)
    .replace(/^HBG_TELEGRAM_ADMINS=/m, `HBG_TELEGRAM_ADMINS=${adminId}`), "utf8");
  console.log(`Đã lưu nhóm cho @${bot.username}.`);
}

discover().catch(error => { console.error(error.message); process.exitCode = 1; });
