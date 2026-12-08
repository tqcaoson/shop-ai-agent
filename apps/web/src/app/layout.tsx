// Layout gốc: font Be Vietnam Pro, Bootstrap + design system riêng,
// header/footer của shop, chatbox AI nhúng và host thông báo toast.
import "bootstrap/dist/css/bootstrap.min.css";
import "./globals.css";

import type { Metadata } from "next";

import { ChatProvider } from "../components/ChatStore";
import ChatWidget from "../components/ChatWidget";
import FeedbackHost from "../components/Feedback";
import Footer from "../components/Footer";
import Header from "../components/Header";

export const metadata: Metadata = {
  title: "ShopAI — Thời trang & trợ lý AI",
  description:
    "Mua sắm thời trang cơ bản với trợ lý AI tư vấn sản phẩm, đổi trả, vận chuyển và theo dõi đơn hàng.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: một số tiện ích trình duyệt (Grammarly,
    // Dark Reader, dịch trang...) tự gắn thuộc tính vào html/body trước
    // khi React chạy, làm React báo lỗi hydration dù code không sai.
    // Thuộc tính này chỉ bỏ qua cảnh báo ở chính html/body, không che
    // lỗi thật trong các component bên trong.
    <html lang="vi" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body suppressHydrationWarning>
        {/* ChatProvider giữ hội thoại AI dùng chung cho chatbox nhỏ và
            trang /chat trong suốt lần tải trang (reload mới mất). */}
        <ChatProvider>
          <Header />
          <main className="container py-4 py-lg-5">{children}</main>
          <Footer />
          <ChatWidget />
          <FeedbackHost />
        </ChatProvider>
      </body>
    </html>
  );
}
