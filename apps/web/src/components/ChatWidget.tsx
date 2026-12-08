// Chatbox AI nhúng vào trang, kiểu các shop thương mại điện tử hiện nay:
// nút tròn nổi ở góc phải dưới (có vòng sóng + nhãn gợi ý), bấm vào thì
// panel chat bật lên với hiệu ứng nảy, có avatar, trạng thái "đang hoạt
// động", bong bóng tin nhắn, ba chấm "đang gõ", chip câu hỏi gợi ý và
// ô nhập bo tròn. Component nằm ở layout gốc nên cuộc trò chuyện được
// giữ nguyên khi chuyển trang.
"use client";

import { useEffect, useRef, useState } from "react";

import { api, getStoredUser, notifyCartChanged } from "../lib/api";
import { toast } from "./Feedback";

type Message = {
  id: number;
  role: "user" | "bot";
  text: string;
  time: string;
  needsApproval?: boolean;
  // Hành động AI đề xuất (đặt đơn/hủy đơn/thêm giỏ) đang chờ xác nhận.
  pendingAction?: { id: string; summary: string };
  actionState?: "pending" | "working" | "done" | "rejected";
};

const SUGGESTIONS = [
  "Chính sách đổi trả thế nào?",
  "áo thun giá bao nhiêu",
  "đơn hàng của tôi",
  "mua áo thun cotton",
];

function nowTime() {
  return new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [everOpened, setEverOpened] = useState(false);
  const [showLabel, setShowLabel] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const nextId = useRef(1);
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
    if (!everOpened) {
      setEverOpened(true);
      const user = getStoredUser();
      const greeting = user
        ? `Xin chào ${user.name}! 👋 Mình là trợ lý AI của shop. Bạn cần tư vấn sản phẩm, đổi trả, phí ship hay kiểm tra đơn hàng?`
        : "Xin chào! 👋 Mình là trợ lý AI của shop. Bạn cần tư vấn sản phẩm, đổi trả hay phí ship? Đăng nhập xong mình còn kiểm tra được đơn hàng của bạn nữa.";
      setMessages([{ id: nextId.current++, role: "bot", text: greeting, time: nowTime() }]);
    }
    setTimeout(() => inputRef.current?.focus(), 380);
  };
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;

  const send = async (raw?: string) => {
    const question = (raw ?? input).trim();
    if (!question || sending) return;

    setMessages((prev) => [
      ...prev,
      { id: nextId.current++, role: "user", text: question, time: nowTime() },
    ]);
    setInput("");
    setSending(true);

    try {
      const d = await api("/agent/chat", {
        method: "POST",
        body: JSON.stringify({ message: question }),
      });
      setMessages((prev) => [
        ...prev,
        {
          id: nextId.current++,
          role: "bot",
          text: d.response,
          time: nowTime(),
          needsApproval: !!d.requiresApproval && !d.pendingAction,
          pendingAction: d.pendingAction
            ? { id: d.pendingAction.id, summary: d.pendingAction.summary }
            : undefined,
          actionState: d.pendingAction ? "pending" : undefined,
        },
      ]);
    } catch (e: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: nextId.current++,
          role: "bot",
          text: `Xin lỗi, mình chưa xử lý được yêu cầu này (${e.message}). Bạn thử lại giúp mình nhé.`,
          time: nowTime(),
        },
      ]);
    } finally {
      setSending(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  };

  // Người dùng bấm Xác nhận/Hủy bỏ trên đề xuất của AI. Backend kiểm
  // tra lại toàn bộ điều kiện rồi mới thực thi; kết quả hiện thành
  // tin nhắn mới của trợ lý.
  const decideAction = async (message: Message, confirm: boolean) => {
    if (!message.pendingAction || message.actionState !== "pending") return;
    setMessages((prev) =>
      prev.map((m) => (m.id === message.id ? { ...m, actionState: "working" } : m)),
    );
    try {
      const d = await api(`/agent/actions/${confirm ? "confirm" : "reject"}`, {
        method: "POST",
        body: JSON.stringify({ action_id: message.pendingAction.id }),
      });
      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === message.id
            ? { ...m, actionState: confirm ? ("done" as const) : ("rejected" as const) }
            : m,
        ),
        { id: nextId.current++, role: "bot" as const, text: d.message, time: nowTime() },
      ]);
      if (confirm) {
        notifyCartChanged();
        toast(d.message);
      }
    } catch (e: any) {
      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === message.id ? { ...m, actionState: "rejected" as const } : m,
        ),
        {
          id: nextId.current++,
          role: "bot" as const,
          text: e.message || "Không thực hiện được, bạn thử lại giúp mình nhé.",
          time: nowTime(),
        },
      ]);
    }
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
