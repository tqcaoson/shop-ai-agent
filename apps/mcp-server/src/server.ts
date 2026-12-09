// MCP Server qua stdio cho client chạy trên cùng máy
// (Claude Desktop, Cursor, MCP Inspector...).
//
// Mỗi tool đều phải truyền JWT của người dùng; Backend API kiểm tra
// quyền và quyền sở hữu trước khi chạy. Muốn export cho Claude.ai qua
// Cloudflare Tunnel thì dùng http-server.ts (npm run dev:http), vì
// Claude.ai không gọi được stdio/localhost.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { createShopMcpServer, ShopApiClient } from "./shop-server";

const API_BASE_URL = (process.env.API_BASE_URL || "http://localhost:4000").replace(/\/$/, "");

async function main() {
  const server = createShopMcpServer({
    api: new ShopApiClient(API_BASE_URL),
    requireTokenInTools: true,
  });
  const transport = new StdioServerTransport();

  await server.connect(transport);

  // stdout dành cho giao thức MCP nên log phải đi ra stderr.
  console.error("MCP Server đang chạy qua stdio, gọi API ở " + API_BASE_URL);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
