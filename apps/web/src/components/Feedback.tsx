// Thông báo toast + hộp xác nhận dùng chung, thay cho alert()/confirm()
// mặc định của trình duyệt để giao diện trông như một shop thật.
//
// Cách dùng ở mọi trang:
//   toast("Đã thêm vào giỏ!", "success");
//   if (await confirmDialog("Bạn có chắc muốn hủy đơn này không?")) { ... }
//
// FeedbackHost được gắn một lần ở layout gốc và lắng nghe sự kiện.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type ToastKind = "success" | "error" | "info";
type ToastItem = { id: number; message: string; kind: ToastKind; leaving: boolean };
type ConfirmState = { message: string; resolve: (ok: boolean) => void } | null;

/** Hiện một thông báo nhỏ ở góc phải màn hình, tự tắt sau ~3 giây. */
export function toast(message: string, kind: ToastKind = "success") {
  window.dispatchEvent(new CustomEvent("shop-toast", { detail: { message, kind } }));
}

/** Hộp xác nhận đẹp, trả về Promise<boolean> (true = đồng ý). */
export function confirmDialog(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent("shop-confirm", { detail: { message, resolve } }));
  });
}

const TOAST_ICON: Record<ToastKind, string> = {
  success: "✅",
  error: "⚠️",
  info: "ℹ️",
};

export default function FeedbackHost() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 300);
  }, []);

  useEffect(() => {
    const onToast = (e: Event) => {
      const { message, kind } = (e as CustomEvent).detail as { message: string; kind: ToastKind };
      const id = nextId.current++;
      setToasts((prev) => [...prev.slice(-3), { id, message, kind, leaving: false }]);
      setTimeout(() => dismiss(id), 3200);
    };
    const onConfirm = (e: Event) => {
      const { message, resolve } = (e as CustomEvent).detail as {
        message: string;
        resolve: (ok: boolean) => void;
      };
      setConfirm({ message, resolve });
    };
    window.addEventListener("shop-toast", onToast);
    window.addEventListener("shop-confirm", onConfirm);
    return () => {
      window.removeEventListener("shop-toast", onToast);
      window.removeEventListener("shop-confirm", onConfirm);
    };
  }, [dismiss]);

  const answerConfirm = (ok: boolean) => {
    confirm?.resolve(ok);
    setConfirm(null);
  };

  return (
    <>
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast-item ${t.kind}${t.leaving ? " leaving" : ""}`}>
            <span aria-hidden>{TOAST_ICON[t.kind]}</span>
            <span>{t.message}</span>
          </div>
        ))}
      </div>

      {confirm && (
        <div className="confirm-backdrop" onClick={() => answerConfirm(false)}>
          <div
            className="confirm-box"
            role="alertdialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: "2.6rem", lineHeight: 1 }}>🤔</div>
            <h2 className="h5 fw-bold mt-3 mb-2">Xác nhận</h2>
            <p className="text-muted mb-4">{confirm.message}</p>
            <div className="d-flex gap-2 justify-content-center">
              <button className="btn btn-ghost px-4" onClick={() => answerConfirm(false)}>
                Không
              </button>
              <button className="btn btn-accent px-4" onClick={() => answerConfirm(true)}>
                Đồng ý
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
