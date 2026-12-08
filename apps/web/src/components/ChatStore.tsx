// Kho hội thoại AI dùng chung cho chatbox nhỏ (góc phải mọi trang) và
// trang Chat AI (/chat). Provider nằm ở layout gốc nên đoạn chat được
// giữ nguyên khi chuyển trang, mở/đóng chatbox hay qua lại giữa hai
// nơi — chỉ mất khi tải lại trang (reload), đúng kiểu các shop hiện nay.
//
// Cả hai giao diện dùng chung một session_id gửi lên API nên phía
// server cũng ghi thành một cuộc trò chuyện duy nhất.
"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";

import { api, getStoredUser, notifyCartChanged } from "../lib/api";
import { toast } from "./Feedback";

export type ChatMessage = {
  id: number;
  role: "user" | "bot";
  text: string;
  time: string;
  needsApproval?: boolean;
  // Hành động AI đề xuất (đặt đơn/hủy đơn/thêm giỏ) đang chờ xác nhận.
  pendingAction?: { id: string; summary: string };
  actionState?: "pending" | "working" | "done" | "rejected";
};

type ChatStore = {
  messages: ChatMessage[];
  sending: boolean;
  /** Thêm lời chào nếu chưa có tin nhắn nào (mở chat lần đầu). */
  ensureGreeting: () => void;
  send: (text: string) => Promise<void>;
  decideAction: (message: ChatMessage, confirm: boolean) => Promise<void>;
};

const ChatContext = createContext<ChatStore | null>(null);

function nowTime() {
  return new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

export function ChatProvider({ children }: { children: React.ReactNode }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const nextId = useRef(1);
  // Một session cho cả lần tải trang: chat ở widget hay trang /chat
  // đều thuộc cùng một cuộc trò chuyện phía server.
  const sessionId = useRef(
    `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
  );

  const ensureGreeting = useCallback(() => {
    setMessages((prev) => {
      if (prev.length > 0) return prev;
      const user = getStoredUser();
      const greeting = user
        ? `Xin chào ${user.name}! 👋 Mình là trợ lý AI của shop. Bạn cần tư vấn sản phẩm, đổi trả, phí ship hay kiểm tra đơn hàng?`
        : "Xin chào! 👋 Mình là trợ lý AI của shop. Bạn cần tư vấn sản phẩm, đổi trả hay phí ship? Đăng nhập xong mình còn kiểm tra được đơn hàng của bạn nữa.";
      return [{ id: nextId.current++, role: "bot", text: greeting, time: nowTime() }];
    });
  }, []);

  const send = useCallback(
    async (raw: string) => {
      const question = raw.trim();
      if (!question || sending) return;

      setMessages((prev) => [
        ...prev,
        { id: nextId.current++, role: "user", text: question, time: nowTime() },
      ]);
      setSending(true);

      try {
        const d = await api("/agent/chat", {
          method: "POST",
          body: JSON.stringify({ message: question, session_id: sessionId.current }),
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
      }
    },
    [sending],
  );

  // Người dùng bấm Xác nhận/Hủy bỏ trên đề xuất của AI. Backend kiểm
  // tra lại toàn bộ điều kiện rồi mới thực thi; kết quả hiện thành
  // tin nhắn mới của trợ lý ở cả hai giao diện.
  const decideAction = useCallback(async (message: ChatMessage, confirm: boolean) => {
    if (!message.pendingAction || message.actionState !== "pending") return;
    setMessages((prev) =>
      prev.map((m) => (m.id === message.id ? { ...m, actionState: "working" as const } : m)),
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
  }, []);

  return (
    <ChatContext.Provider value={{ messages, sending, ensureGreeting, send, decideAction }}>
      {children}
    </ChatContext.Provider>
  );
}

export function useChat(): ChatStore {
  const store = useContext(ChatContext);
  if (!store) throw new Error("useChat phải nằm trong ChatProvider");
  return store;
}
