// Chatbox AI nhúng vào trang, kiểu các shop thương mại điện tử hiện nay:
// nút tròn nổi ở góc phải dưới (có vòng sóng + nhãn gợi ý), bấm vào thì
// panel chat bật lên với hiệu ứng nảy, có avatar, trạng thái "đang hoạt
// động", bong bóng tin nhắn, ba chấm "đang gõ", chip câu hỏi gợi ý và
// ô nhập bo tròn. Hội thoại nằm ở kho dùng chung (ChatStore) nên đoạn
// chat được giữ nguyên khi chuyển trang và đồng bộ với trang /chat,
// chỉ mất khi tải lại trang.
"use client";

import { useEffect, useRef, useState } from "react";

import { useChat } from "./ChatStore";

const SUGGESTIONS = [
  "Chính sách đổi trả thế nào?",
  "áo thun giá bao nhiêu",
  "đơn hàng của tôi",
  "mua áo thun cotton",
];

export default function ChatWidget() {
  const { messages, sending, ensureGreeting, send: sendToStore, decideAction } = useChat();
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [everOpened, setEverOpened] = useState(false);
  const [showLabel, setShowLabel] = useState(false);
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sau vài giây, hiện nhãn "Cần tư vấn?" cạnh nút chat để gợi ý,
  // chỉ khi người dùng chưa từng mở chat.
  useEffect(() => {
    if (everOpened) return;
    const show = setTimeout(() => setShowLabel(true), 2500);
    const hide = setTimeout(() => setShowLabel(false), 11000);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [everOpened]);

  // Tự cuộn xuống tin nhắn mới nhất.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Chờ trình duyệt vẽ xong tin nhắn mới (kèm hộp xác nhận) rồi mới
    // cuộn, nếu không hộp nút bấm bị khuất dưới khung chat.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => el.scrollTo({ top: el.scrollHeight, behavior: "smooth" })),
    );
  }, [messages, sending, open]);

  // Nơi khác trong trang (ví dụ nút ở hero) có thể mở chatbox
  // bằng sự kiện "open-chat".
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    const onOpenChat = () => {
      if (!openRef.current) toggleRef.current();
    };
    window.addEventListener("open-chat", onOpenChat);
    return () => window.removeEventListener("open-chat", onOpenChat);
  }, []);

  const toggle = () => {
    if (open) {
      setClosing(true);
      setTimeout(() => {
        setOpen(false);
        setClosing(false);
      }, 250);
      return;
    }
    setOpen(true);
    setShowLabel(false);
    if (!everOpened) setEverOpened(true);
    ensureGreeting();
    setTimeout(() => inputRef.current?.focus(), 380);
  };
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;

  const send = async (raw?: string) => {
    const question = (raw ?? input).trim();
    if (!question || sending) return;
    setInput("");
    await sendToStore(question);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  return (
    <>
      {open && (
        <section
          className={`chat-panel${closing ? " closing" : ""}`}
          aria-label="Chat với trợ lý AI"
        >
          <header className="chat-header">
            <div className="chat-avatar" aria-hidden>
              🤖
              <span className="chat-online-dot" />
            </div>
            <div className="flex-grow-1" style={{ position: "relative", zIndex: 1 }}>
              <div className="fw-bold lh-sm">Trợ lý AI của shop</div>
              <div className="small" style={{ opacity: 0.85 }}>
                ● Đang hoạt động — trả lời ngay
              </div>
            </div>
            <button className="chat-header-btn" onClick={toggle} aria-label="Thu nhỏ chat">
              ▾
            </button>
          </header>

          <div className="chat-messages" ref={scrollRef}>
            {messages.map((m) =>
              m.role === "user" ? (
                <div key={m.id} className="chat-row user">
                  <div>
                    <div className="chat-bubble user">{m.text}</div>
                    <div className="chat-time">{m.time}</div>
                  </div>
                </div>
              ) : (
                <div key={m.id} className="chat-row">
                  <div className="chat-mini-avatar" aria-hidden>
                    🤖
                  </div>
                  <div>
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
                    <div className="chat-time">{m.time}</div>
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
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Nhập câu hỏi của bạn..."
              aria-label="Nhập câu hỏi"
              maxLength={500}
            />
            <button
              type="submit"
              className="chat-send-btn"
              disabled={sending || !input.trim()}
              aria-label="Gửi tin nhắn"
            >
              <span aria-hidden>➤</span>
            </button>
          </form>
          <div className="chat-powered">Được hỗ trợ bởi AI · Có thể kiểm tra đơn hàng của bạn</div>
        </section>
      )}

      <button
        className={`chat-fab${open ? " open" : ""}${!everOpened && !open ? " pulse" : ""}${
          showLabel && !open ? " show-label" : ""
        }`}
        onClick={toggle}
        aria-label={open ? "Đóng chat AI" : "Mở chat AI"}
        aria-expanded={open}
      >
        <span className="chat-fab-label">Cần tư vấn? Chat với AI nhé 👋</span>
        <span className="fab-icon" aria-hidden>
          {open ? "✕" : "💬"}
        </span>
        {!everOpened && !open && <span className="chat-fab-badge">1</span>}
      </button>
    </>
  );
}
