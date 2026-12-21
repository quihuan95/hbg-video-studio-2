import { useEffect, useRef, useState } from "react";
import { Send, X } from "lucide-react";
import { feedbackImageLimit, redactFeedback, type FeedbackDraft, type FeedbackKind } from "../shared/feedback";
import type { StudioApi } from "../shared/types";

export function FeedbackDialog({ kind: initialKind, step, error, close }: {
  kind: FeedbackKind; step: string; error: string; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [id] = useState(() => crypto.randomUUID());
  const [kind, setKind] = useState(initialKind);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [includeError, setIncludeError] = useState(!!error);
  const [file, setFile] = useState<File>();
  const [status, setStatus] = useState<Awaited<ReturnType<StudioApi["feedbackStatus"]>>>();
  const [failure, setFailure] = useState("");
  const [sending, setSending] = useState(false);
  const [receipt, setReceipt] = useState("");
  const diagnostics = redactFeedback(error).slice(0, 1500);

  useEffect(() => {
    dialog.current?.showModal();
    window.studio?.feedbackStatus?.().then(setStatus).catch(() => setFailure("Không đọc được cấu hình báo cáo."));
  }, []);

  async function send() {
    setSending(true);
    setFailure("");
    try {
      let image: FeedbackDraft["image"];
      if (file) {
        const type = file.type;
        if ((type !== "image/png" && type !== "image/jpeg") || file.size > feedbackImageLimit)
          throw new Error("Chọn ảnh PNG hoặc JPEG tối đa 2 MB.");
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.onerror = () => reject(new Error("Không đọc được ảnh đính kèm."));
          reader.readAsDataURL(file);
        });
        image = { type, data };
      }
      const api = window.studio;
      if (!api) throw new Error("Hãy mở ứng dụng desktop để gửi phản hồi.");
      const result = await api.submitFeedback({ id, kind, title, description, step, accessCode, image,
        diagnostics: kind === "bug" && includeError ? diagnostics : "" });
      setReceipt(result.id);
    } catch (error) {
      setFailure((error as Error).message);
    } finally { setSending(false); }
  }

  return <dialog ref={dialog} className="feedback-dialog" aria-labelledby="feedback-title"
    onCancel={event => { event.preventDefault(); if (!sending) close(); }}>
    <div className="modal-header">
      <h2 id="feedback-title">Gửi phản hồi</h2>
      <button type="button" className="icon-button" aria-label="Đóng" onClick={close} disabled={sending}><X size={20} /></button>
    </div>
    {receipt ? <div role="status" className="alert success">Đã tiếp nhận báo cáo. Mã phiếu <strong>{receipt.slice(0, 8)}</strong>.</div> :
      <form className="feedback-form" onSubmit={event => { event.preventDefault(); void send(); }}>
        <fieldset disabled={sending}>
          <label>Loại phản hồi<select value={kind} onChange={event => setKind(event.target.value === "feature" ? "feature" : "bug")}>
            <option value="bug">Báo lỗi</option><option value="feature">Đề xuất tính năng</option>
          </select></label>
          <label>Tiêu đề<input value={title} onChange={event => setTitle(event.target.value)} minLength={4} maxLength={120} required /></label>
          <label>Mô tả<textarea value={description} onChange={event => setDescription(event.target.value)} minLength={10} maxLength={2000} rows={4}
            placeholder={kind === "bug" ? "Bạn đã thao tác gì và lỗi xuất hiện ra sao?" : "Bạn muốn app làm gì và dùng ở bước nào?"} required /></label>
          <p className="muted">{[status?.version && `Phiên bản ${status.version}`, step].filter(Boolean).join(" · ")}</p>
          {kind === "bug" && diagnostics && <>
            <label className="feedback-check"><input type="checkbox" checked={includeError} onChange={event => setIncludeError(event.target.checked)} /> Kèm thông báo lỗi đang hiển thị</label>
            {includeError && <pre className="feedback-diagnostics">{diagnostics}</pre>}
          </>}
          <label>Ảnh đính kèm (tùy chọn, tối đa 2 MB)<input type="file" accept="image/png,image/jpeg" onChange={event => setFile(event.target.files?.[0])} /></label>
          <p className="muted">Chỉ đính kèm ảnh đã che thông tin riêng tư.</p>
          {status?.available && status.needsCode && <label>Mã gửi báo cáo<input type="password" value={accessCode} onChange={event => setAccessCode(event.target.value)} maxLength={200} required autoComplete="off" /></label>}
        </fieldset>
        {status && !status.available && <p className="alert error">Dịch vụ báo cáo chưa được cấu hình trên bản cài này.</p>}
        {failure && <p role="alert" className="alert error">{failure}</p>}
        <div className="feedback-actions"><button type="button" className="secondary" disabled={sending} onClick={close}>Đóng</button>
          <button type="submit" className="primary" disabled={sending || !status?.available}><Send size={16} />{sending ? "Đang gửi…" : "Gửi phản hồi"}</button></div>
      </form>}
  </dialog>;
}
