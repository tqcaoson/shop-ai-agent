// Trang Chat AI (bản toàn trang). Hội thoại dùng chung kho với
// chatbox nhỏ ở góc phải (ChatStore): chat ở đâu cũng thấy cùng một
// đoạn chat, giữ nguyên khi chuyển trang, reload mới mất.
"use client";

import { useEffect, useRef, useState } from "react";

import { useChat } from "../../components/ChatStore";

const SUGGESTIONS = [
  "Chính sách đổi trả thế nào?",
  "áo thun giá bao nhiêu",
  "đơn hàng của tôi",
  "mua áo thun cotton",
];

export default function Chat() {
  const { messages: log, sending, ensureGreeting, send: sendToStore, decideAction } = useChat();
  const [msg, setMsg] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  // Vào trang chat lần đầu (chưa chat ở đâu) thì hiện lời chào.
  useEffect(() => {
    ensureGreeting();
  }, [ensureGreeting]);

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
    setMsg("");
    await sendToStore(question);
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
            {log.map((m) =>
              m.role === "user" ? (
                <div key={m.id} className="chat-row user">
                  <div className="chat-bubble user">{m.text}</div>
                </div>
              ) : (
                <div key={m.id} className="chat-row">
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
                              onClick={() => decideAction(m, true)}
                            >
                              {m.actionState === "working" ? "Đang xử lý..." : "✅ Xác nhận"}
                            </button>
                            <button
                              className="chat-action-reject"
                              disabled={m.actionState === "working"}
                              onClick={() => decideAction(m, false)}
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
