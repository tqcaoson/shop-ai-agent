// MCP remote qua Streamable HTTP cho Claude.ai Custom Connector.
//
// Luồng test trên máy local:
//   Claude.ai -> Cloudflare Tunnel (HTTPS public)
//             -> http://127.0.0.1:4100/mcp (file này)
//             -> Shop Backend API http://localhost:4000
//
// Bản test này KHÔNG có OAuth/token ở tầng MCP. MCP tự đăng nhập một
// tài khoản shop cố định (mặc định customer@shop.local) và mọi tool
// đều chạy dưới tài khoản đó. Vì vậy ai có URL tunnel cũng gọi được
// tool như tài khoản này: chỉ mở tunnel khi test, test xong tắt ngay.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

import { createShopMcpServer, ShopApiClient } from "./shop-server";

/**
 * Nạp file .env ở thư mục gốc project nếu có.
 * Biến môi trường đã set trong terminal/Docker luôn được ưu tiên,
 * process.loadEnvFile không ghi đè biến đã tồn tại.
 */
function loadRootEnvFile() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "..", "..", ".env"),
    path.resolve(here, "..", "..", "..", ".env"),
  ];
  const envFile = candidates.find((candidate) => existsSync(candidate));

  if (envFile && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envFile);
  }
}

loadRootEnvFile();

const API_BASE_URL = (process.env.API_BASE_URL || "http://localhost:4000").replace(/\/$/, "");
const HOST = process.env.MCP_HTTP_HOST || "127.0.0.1";
const PORT = Number(process.env.MCP_HTTP_PORT || 4100);
const ACCOUNT_EMAIL = process.env.MCP_REMOTE_USER_EMAIL || "customer@shop.local";
const ACCOUNT_PASSWORD = process.env.MCP_REMOTE_USER_PASSWORD || "Customer123!";
const STARTUP_WAIT_SECONDS = Number(process.env.MCP_REMOTE_STARTUP_WAIT_SECONDS || 30);
const MAX_BODY_BYTES = 1024 * 1024;

const api = new ShopApiClient(API_BASE_URL, {
  email: ACCOUNT_EMAIL,
  password: ACCOUNT_PASSWORD,
});

function sendJson(res: ServerResponse, status: number, data: unknown) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function setCorsHeaders(res: ServerResponse) {
  // Claude.ai gọi từ phía server Anthropic nên không cần CORS,
  // nhưng để MCP Inspector trên trình duyệt cũng test được endpoint này.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Accept, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID",
  );
  res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id, MCP-Protocol-Version");
}

/** Đọc body JSON của request MCP, giới hạn 1MB để tránh request quá lớn. */
async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;

    if (total > MAX_BODY_BYTES) {
      throw new Error("Request MCP quá lớn (giới hạn 1MB).");
    }

    chunks.push(buffer);
  }

  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : undefined;
}

/** Ghi log vừa đủ để biết Claude đã gọi tới máy local hay chưa. */
function logRequest(req: IncomingMessage, body: unknown) {
  const rpc = body as { method?: string; params?: { name?: string } } | undefined;
  const detail = rpc?.params?.name ? ` tool=${rpc.params.name}` : "";
  console.log(
    `[${new Date().toISOString()}] ${req.method} ${req.url} rpc=${rpc?.method || "-"}${detail}`,
  );
}

async function handleMcpRequest(req: IncomingMessage, res: ServerResponse) {
  const body = req.method === "POST" ? await readJsonBody(req) : undefined;
  logRequest(req, body);

  // Stateless: mỗi request tạo server + transport riêng, không giữ
  // session trong bộ nhớ. Cách này hợp với Cloudflare Tunnel và
  // Claude.ai Custom Connector; trạng thái thật nằm ở Backend API/DB.
  const server = createShopMcpServer({
    api,
    requireTokenInTools: false,
    fixedAccountEmail: ACCOUNT_EMAIL,
  });
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on("close", () => {
    void transport.close();
    void server.close();
  });

  await server.connect(transport);
  await transport.handleRequest(req, res, body);
}

const httpServer = createServer(async (req, res) => {
  setCorsHeaders(res);

  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (url.pathname === "/health" && (req.method === "GET" || req.method === "HEAD")) {
      sendJson(res, 200, {
        ok: true,
        service: "shop-mcp-http",
        transport: "streamable-http",
        mcp_path: "/mcp",
        account_configured: true,
      });
      return;
    }

    if (url.pathname === "/" && req.method === "GET") {
      sendJson(res, 200, {
        service: "Shop MCP remote (bản test local)",
        mcp_endpoint: "/mcp",
        health: "/health",
        note: "Dán URL public của Cloudflare Tunnel kèm /mcp vào Claude.ai Custom Connector.",
      });
      return;
    }

    if (url.pathname !== "/mcp") {
      sendJson(res, 404, { error: "Không tìm thấy đường dẫn. Endpoint MCP là /mcp." });
      return;
    }

    await handleMcpRequest(req, res);
  } catch (error) {
    console.error(error);

    if (!res.headersSent) {
      sendJson(res, 500, {
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: error instanceof Error ? error.message : "Lỗi MCP server nội bộ.",
        },
        id: null,
      });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

async function main() {
  console.log(`Đang kiểm tra Shop API tại ${API_BASE_URL} bằng tài khoản ${ACCOUNT_EMAIL}...`);
  await api.waitUntilReady(STARTUP_WAIT_SECONDS);

  httpServer.listen(PORT, HOST, () => {
    console.log(`MCP HTTP đang chạy tại http://${HOST}:${PORT}/mcp`);
    console.log(`Mọi tool chạy dưới tài khoản cố định: ${ACCOUNT_EMAIL}`);
    console.log("Mở tunnel ở terminal khác:");
    console.log(`  cloudflared tunnel --url http://localhost:${PORT}`);
    console.log("Sau đó dán URL https://...trycloudflare.com/mcp vào Claude.ai Custom Connector.");
    console.log(
      "CẢNH BÁO: bản test không có đăng nhập ở tầng MCP; ai có URL tunnel đều gọi được tool.",
    );
  });
}

main().catch((error) => {
  console.error("Không khởi động được MCP HTTP:");
  console.error(error instanceof Error ? error.message : error);
  console.error("Kiểm tra Shop API đã chạy chưa và MCP_REMOTE_USER_EMAIL/PASSWORD có đúng không.");
  process.exit(1);
});
