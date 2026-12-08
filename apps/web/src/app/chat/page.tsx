// Trang Chat AI (bản toàn trang). Ngoài trang này, chatbox AI còn
// được nhúng ở góc phải mọi trang (xem components/ChatWidget.tsx).
"use client";

import { useEffect, useRef, useState } from "react";

import { api, notifyCartChanged } from "../../lib/api";
import { toast } from "../../components/Feedback";

const SUGGESTIONS = [
  "Chính sách đổi trả thế nào?",
  "áo thun giá bao nhiêu",
  "đơn hàng của tôi",
  "mua áo thun cotton",
];

type Message = {
  role: "user" | "bot";
  text: string;
  needsApproval?: boolean;
  pendingAction?: { id: string; summary: string };
  actionState?: "pending" | "working" | "done" | "rejected";
};

export default function Chat() {
  const [msg, setMsg] = useState("");
  const [log, setLog] = useState<Message[]>([
    {
      role: "bot",
      text: "Xin chào! 👋 Mình là trợ lý AI của shop. Bạn cần tư vấn sản phẩm, đổi trả, phí ship hay kiểm tra đơn hàng?",
    },
  ]);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => el.scrollTo({ top: el.scrollHeight, behavior: "smooth" })),
    );
  }, [log, sending]);

  const send = async (text?: string) => {
    const question = (text ?? msg).trim();
    if (!question || sending) return;

    setLog((prev) => [...prev, { role: "user", text: question }]);
    setMsg("");
    setSending(true);

    try {
      const d = await api("/agent/chat", {
        method: "POST",
        body: JSON.stringify({ message: question }),
      });
      setLog((prev) => [
        ...prev,
        {
          role: "bot",
          text: d.response,
          needsApproval: !!d.requiresApproval && !d.pendingAction,
          pendingAction: d.pendingAction
            ? { id: d.pendingAction.id, summary: d.pendingAction.summary }
            : undefined,
          actionState: d.pendingAction ? "pending" : undefined,
        },
      ]);
    } catch (e: any) {
      setLog((prev) => [
        ...prev,
        {
          role: "bot",
          text: `Xin lỗi, mình chưa xử lý được yêu cầu này (${e.message}). Bạn thử lại giúp mình nhé.`,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  // Bấm Xác nhận/Hủy bỏ trên đề xuất của AI (đặt đơn, hủy đơn, thêm giỏ).
  const decideAction = async (index: number, message: Message, confirm: boolean) => {
    if (!message.pendingAction || message.actionState !== "pending") return;
    setLog((prev) =>
      prev.map((m, i) => (i === index ? { ...m, actionState: "working" as const } : m)),
    );
    try {
      const d = await api(`/agent/actions/${confirm ? "confirm" : "reject"}`, {
        method: "POST",
        body: JSON.stringify({ action_id: message.pendingAction.id }),
      });
      setLog((prev) => [
        ...prev.map((m, i) =>
          i === index
            ? { ...m, actionState: confirm ? ("done" as const) : ("rejected" as const) }
            : m,
        ),
        { role: "bot" as const, text: d.message },
      ]);
      if (confirm) {
        notifyCartChanged();
        toast(d.message);
      }
    } catch (e: any) {
      setLog((prev) => [
        ...prev.map((m, i) =>
          i === index ? { ...m, actionState: "rejected" as const } : m,
        ),
        { role: "bot" as const, text: e.message || "Không thực hiện được, bạn thử lại giúp mình nhé." },
      ]);
    }
  };

  return (
    <div className="row justify-content-center fade-up">
      <div className="col-lg-8">
        <h1 className="section-title h3 mb-1">Chat với trợ lý AI</h1>
        <p className="text-muted mb-4">
          Hỏi về sản phẩm, đổi trả, bảo hành, vận chuyển hoặc đơn hàng của bạn. Chatbox này cũng
          luôn có ở góc phải dưới mọi trang.
        </p>

        <div className="shop-card overflow-hidden">
          <div className="chat-header">
            <div className="chat-avatar" aria-hidden>
              🤖
              <span className="chat-online-dot" />
            </div>
            <div style={{ position: "relative", zIndex: 1 }}>
              <div className="fw-bold lh-sm">Trợ lý AI của shop</div>
              <div className="small" style={{ opacity: 0.85 }}>
                ● Đang hoạt động — trả lời ngay
              </div>
            </div>
          </div>

          <div className="chat-messages" ref={scrollRef} style={{ height: 420 }}>
            {log.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="chat-row user">
                  <div className="chat-bubble user">{m.text}</div>
                </div>
              ) : (
                <div key={i} className="chat-row">
                  <div className="chat-mini-avatar" aria-hidden>
                    🤖
                  </div>
                  <div className="chat-bubble bot">
                    {m.text}
                    {m.needsApproval && (
                      <>
                        <br />
                        <span className="chat-approval-note">
                          ⚠️ Cần bạn xác nhận trước khi thực hiện
                        </span>
                      </>
                    )}
                    {m.pendingAction && (
                      <div className="chat-action-box">
                        <div className="chat-action-summary">{m.pendingAction.summary}</div>
                        {m.actionState === "pending" || m.actionState === "working" ? (
                          <div className="chat-action-buttons">
                            <button
                              className="chat-action-confirm"
                              disabled={m.actionState === "working"}
                              onClick={() => decideAction(i, m, true)}
                            >
                              {m.actionState === "working" ? "Đang xử lý..." : "✅ Xác nhận"}
                            </button>
                            <button
                              className="chat-action-reject"
                              disabled={m.actionState === "working"}
                              onClick={() => decideAction(i, m, false)}
                            >
                              Hủy bỏ
                            </button>
                          </div>
                        ) : (
                          <div className="chat-action-done">
                            {m.actionState === "done" ? "✅ Đã xác nhận" : "Đã bỏ qua đề xuất"}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ),
            )}
            {sending && (
              <div className="chat-row" aria-label="Trợ lý đang gõ">
                <div className="chat-mini-avatar" aria-hidden>
                  🤖
                </div>
                <div className="chat-bubble bot">
                  <span className="typing-dots">
                    <span />
                    <span />
                    <span />
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="chat-chips">
            {SUGGESTIONS.map((s) => (
              <button key={s} className="chat-chip" onClick={() => send(s)} disabled={sending}>
                {s}
              </button>
            ))}
          </div>

          <form
            className="chat-input-bar"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <input
              value={msg}
              onChange={(e) => setMsg(e.target.value)}
              placeholder="Nhập câu hỏi của bạn..."
              aria-label="Nhập câu hỏi"
              maxLength={500}
            />
            <button
              type="submit"
              className="chat-send-btn"
              disabled={sending || !msg.trim()}
              aria-label="Gửi tin nhắn"
            >
              <span aria-hidden>➤</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
