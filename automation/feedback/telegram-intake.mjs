const imageTypes = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

export function telegramImage(message) {
  const photo = message?.photo?.at(-1);
  const document = message?.document;
  if (typeof photo?.file_id === "string") return { fileId: photo.file_id, type: "image/jpeg" };
  if (typeof document?.file_id === "string" && imageTypes.has(document.mime_type)) {
    return { fileId: document.file_id, type: document.mime_type };
  }
}

export function parseTelegramIntake(message, username) {
  const image = telegramImage(message);
  const body = message.text ?? (image ? message.caption : undefined);
  if (typeof body !== "string") return;
  const mention = `@${username.toLowerCase()}`;
  const entities = message.text !== undefined ? message.entities : message.caption_entities;
  const tags = (entities ?? []).filter(({ type, offset, length }) => {
    const value = body.slice(offset, offset + length).toLowerCase();
    return type === "mention" && value === mention || type === "bot_command" && offset === 0 &&
      [`/baoloi${mention}`, `/dexuat${mention}`].includes(value);
  });
  if (!tags.length) return;

  let description = body;
  for (const { offset, length } of tags.sort((a, b) => b.offset - a.offset)) {
    description = description.slice(0, offset) + description.slice(offset + length);
  }
  description = description.trim().slice(0, 4096);
  const replied = message.reply_to_message;
  const context = (replied?.text ?? replied?.caption ?? "").trim().slice(0, 1500);
  const images = [image, telegramImage(replied)].filter(Boolean);
  return {
    kind: body.toLowerCase().startsWith(`/baoloi${mention}`) ? "bug" : "feature",
    title: description.split(/\r?\n/, 1)[0].slice(0, 120) || (images.length ? "Ảnh gửi từ Telegram" : "Yêu cầu từ Telegram"),
    description: description || "Yêu cầu được gửi bằng cách gắn thẻ bot trong Telegram.",
    context, images,
  };
}
