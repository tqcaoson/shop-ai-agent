// Định nghĩa 9 tool của shop dùng chung cho 2 cách chạy MCP:
//
// 1. stdio (server.ts): mỗi lần gọi tool phải truyền JWT của người dùng.
// 2. HTTP remote (http-server.ts): Claude.ai gọi qua Cloudflare Tunnel,
//    không truyền token. MCP tự đăng nhập một tài khoản shop cố định
//    ở phía máy local rồi dùng JWT của tài khoản đó gọi Backend API.
//
// MCP không chạm trực tiếp vào database. Giá, tồn kho và đơn hàng luôn
// lấy từ Backend API tại thời điểm gọi tool.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

type JsonObject = Record<string, unknown>;

export interface FixedAccount {
  email: string;
  password: string;
}

/**
 * Client gọi Shop Backend API.
 *
 * - Nếu tool truyền token (stdio) thì dùng đúng token đó.
 * - Nếu không truyền token (HTTP remote) thì tự đăng nhập tài khoản
 *   cố định, cache JWT trong bộ nhớ và đăng nhập lại khi API trả 401.
 */
export class ShopApiClient {
  private cachedToken = "";
  private loginPromise: Promise<string> | null = null;

  constructor(
    private readonly apiBaseUrl: string,
    private readonly fixedAccount?: FixedAccount,
  ) {}

  /** Đăng nhập tài khoản cố định và cache JWT để dùng cho các tool sau. */
  async loginFixedAccount(forceRefresh = false): Promise<string> {
    if (!this.fixedAccount) {
      throw new Error("MCP remote chưa cấu hình tài khoản shop cố định.");
    }

    if (this.cachedToken && !forceRefresh) {
      return this.cachedToken;
    }

    if (!this.loginPromise || forceRefresh) {
      this.loginPromise = (async () => {
        const res = await fetch(`${this.apiBaseUrl}/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(this.fixedAccount),
        });
        const text = await res.text();

        if (!res.ok) {
          throw new Error(
            `Không đăng nhập được tài khoản MCP ${this.fixedAccount!.email}. ` +
              `API trả ${res.status}: ${text}`,
          );
        }

        const data = JSON.parse(text) as { token?: string };

        if (!data.token) {
          throw new Error("API đăng nhập không trả JWT cho tài khoản MCP.");
        }

        this.cachedToken = data.token;
        return data.token;
      })().finally(() => {
        this.loginPromise = null;
      });
    }

    return this.loginPromise;
  }

  /**
   * Chờ API sẵn sàng rồi đăng nhập thử tài khoản cố định.
   * Dùng lúc khởi động HTTP server để lỗi sai API/tài khoản lộ ngay,
   * thay vì Claude kết nối được nhưng mọi tool đều lỗi.
   */
  async waitUntilReady(timeoutSeconds: number): Promise<void> {
    const deadline = Date.now() + Math.max(0, timeoutSeconds) * 1000;
    let lastError: unknown;

    do {
      try {
        await this.loginFixedAccount(true);
        return;
      } catch (error) {
        lastError = error;

        if (Date.now() >= deadline) {
          break;
        }

        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    } while (Date.now() <= deadline);

    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  /** Gọi một endpoint của Backend API và trả JSON đã parse. */
  async request(path: string, init: RequestInit = {}, suppliedToken?: string): Promise<unknown> {
    const token = suppliedToken || (await this.loginFixedAccount());
    const response = await this.fetchWithToken(path, init, token);

    // JWT của tài khoản cố định có thể hết hạn khi MCP chạy lâu.
    // Đăng nhập lại đúng 1 lần rồi thử lại; token do stdio truyền vào
    // thì không tự thay bằng tài khoản khác.
    if (response.status === 401 && !suppliedToken && this.fixedAccount) {
      const freshToken = await this.loginFixedAccount(true);
      return this.readResponse(await this.fetchWithToken(path, init, freshToken));
    }

    return this.readResponse(response);
  }

  private fetchWithToken(path: string, init: RequestInit, token: string): Promise<Response> {
    return fetch(`${this.apiBaseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(init.headers || {}),
      },
    });
  }

  private async readResponse(res: Response): Promise<unknown> {
    const text = await res.text();

    if (!res.ok) {
      throw new Error(`API ${res.status}: ${text}`);
    }

    return text ? JSON.parse(text) : null;
  }
}

export interface ShopMcpServerOptions {
  api: ShopApiClient;
  /** true: schema mỗi tool có thêm trường token (stdio). */
  requireTokenInTools: boolean;
  /** Email tài khoản cố định của bản HTTP remote, chỉ để mô tả cho LLM. */
  fixedAccountEmail?: string;
}

function textResult(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

/**
 * Tạo MCP server chứa đủ 9 tool của shop.
 *
 * Bản HTTP remote cố ý không có trường token trong schema: Claude.ai
 * không cần đăng nhập OAuth và không cần biết mật khẩu/JWT. Đổi lại,
 * bất kỳ ai có URL tunnel đều gọi được tool dưới tài khoản cố định,
 * nên bản này chỉ dùng để test trên máy local.
 */
export function createShopMcpServer(options: ShopMcpServerOptions): McpServer {
  const { api, requireTokenInTools, fixedAccountEmail } = options;

  const server = new McpServer(
    { name: "shop-mcp-server", version: "1.1.0" },
    {
      instructions: fixedAccountEmail
        ? [
            `Mọi tool chạy dưới tài khoản shop cố định ${fixedAccountEmail}.`,
            "Không hỏi người dùng token, mật khẩu hay đăng nhập.",
            "Trước khi đặt đơn, hãy tìm sản phẩm để lấy variant_id và kiểm tra tồn kho.",
            "Chỉ đặt/hủy/đổi địa chỉ khi người dùng đã xác nhận rõ ràng; khi đó truyền confirm=true.",
            "Nếu thiếu địa chỉ giao hàng hoặc chưa rõ biến thể/số lượng, hỏi lại trước khi gọi tool ghi.",
            "get_order, get_shipping_status, cancel_order và update_shipping_address nhận cả id lẫn mã đơn dạng DH-YYYYMMDD-XXXX.",
          ].join(" ")
        : "Mỗi tool cần JWT của người dùng. Chỉ gọi tool ghi khi người dùng đã xác nhận và truyền confirm=true.",
    },
  );

  const tokenField: Record<string, z.ZodTypeAny> = requireTokenInTools
    ? {
        token: z.string().describe("JWT của người dùng, backend dùng để xác thực và phân quyền"),
      }
    : {};

  /**
   * Đăng ký tool với schema tùy chế độ chạy.
   * Handler luôn nhận token riêng (nếu có) và phần tham số còn lại.
   */
  function registerTool(
    name: string,
    title: string,
    description: string,
    schema: Record<string, z.ZodTypeAny>,
    annotations: { readOnlyHint: boolean; destructiveHint?: boolean },
    handler: (token: string | undefined, args: JsonObject) => Promise<unknown>,
  ) {
    server.registerTool(
      name,
      {
        title,
        description,
        inputSchema: { ...tokenField, ...schema },
        annotations: {
          ...annotations,
          idempotentHint: annotations.readOnlyHint,
          openWorldHint: false,
        },
      },
      async (args: JsonObject) => {
        const { token, ...rest } = args;
        return textResult(await handler(token as string | undefined, rest));
      },
    );
  }

  /**
   * Người dùng thường chỉ biết mã đơn DH-..., trong khi API nhận id.
   * Nếu nhận mã đơn, tra trong danh sách đơn của tài khoản hiện tại
   * để đổi sang id trước khi gọi các endpoint theo id.
   */
  async function resolveOrderId(token: string | undefined, identifier: string): Promise<string> {
    if (!/^DH-/i.test(identifier)) {
      return identifier;
    }

    const orders = (await api.request("/orders", {}, token)) as JsonObject[];
    const order = orders.find(
      (item) => String(item.order_number).toLowerCase() === identifier.toLowerCase(),
    );

    if (!order) {
      throw new Error(`Không tìm thấy đơn ${identifier} của tài khoản MCP hiện tại.`);
    }

    return String(order.id);
  }

  registerTool(
    "search_products",
    "Tìm sản phẩm",
    "Tìm sản phẩm theo từ khóa; bỏ trống q để liệt kê sản phẩm. Kết quả gồm giá, biến thể, variant_id và tồn kho hiện tại.",
    {
      q: z
        .string()
        .optional()
        .describe("Từ khóa như 'áo thun', 'giày', 'hoodie'; bỏ trống để xem tất cả"),
    },
    { readOnlyHint: true },
    async (token, args) => {
      const q = String(args.q || "");
      return api.request(`/products?q=${encodeURIComponent(q)}`, {}, token);
    },
  );

  registerTool(
    "get_product",
    "Xem chi tiết sản phẩm",
    "Xem chi tiết một sản phẩm kèm biến thể và tồn kho",
    { id: z.string().describe("ID sản phẩm lấy từ search_products") },
    { readOnlyHint: true },
    async (token, args) =>
      api.request(`/products/${encodeURIComponent(String(args.id))}`, {}, token),
  );

  registerTool(
    "check_inventory",
    "Kiểm tra tồn kho",
    "Kiểm tra tồn kho theo thời gian thực của một biến thể",
    {
      product_id: z.string().describe("ID sản phẩm"),
      variant_id: z.string().describe("ID biến thể lấy từ search_products hoặc get_product"),
    },
    { readOnlyHint: true },
    async (token, args) => {
      const product = (await api.request(
        `/products/${encodeURIComponent(String(args.product_id))}`,
        {},
        token,
      )) as { variants: JsonObject[] };
      const variant = product.variants.find((item) => item.id === args.variant_id);

      return variant || { error: "Không tìm thấy biến thể" };
    },
  );

  registerTool(
    "get_order",
    "Tra cứu đơn hàng",
    "Tra cứu một đơn hàng theo id hoặc mã đơn DH-... của tài khoản MCP hiện tại",
    { id: z.string().describe("ID đơn hàng hoặc mã đơn dạng DH-YYYYMMDD-XXXX") },
    { readOnlyHint: true },
    async (token, args) => {
      const orderId = await resolveOrderId(token, String(args.id));
      return api.request(`/orders/${encodeURIComponent(orderId)}`, {}, token);
    },
  );

  registerTool(
    "list_my_orders",
    "Danh sách đơn hàng",
    fixedAccountEmail
      ? `Danh sách đơn hàng của tài khoản cố định ${fixedAccountEmail}`
      : "Danh sách đơn hàng của người dùng đang đăng nhập",
    {},
    { readOnlyHint: true },
    async (token) => api.request("/orders", {}, token),
  );

  registerTool(
    "get_shipping_status",
    "Trạng thái giao hàng",
    "Xem trạng thái vận chuyển của một đơn theo id hoặc mã đơn DH-...",
    { id: z.string().describe("ID đơn hàng hoặc mã đơn dạng DH-YYYYMMDD-XXXX") },
    { readOnlyHint: true },
    async (token, args) => {
      const orderId = await resolveOrderId(token, String(args.id));
      const order = (await api.request(`/orders/${encodeURIComponent(orderId)}`, {}, token)) as {
        status: string;
        order_number: string;
      };
      const statusText: Record<string, string> = {
        PENDING: "Chờ xử lý",
        CONFIRMED: "Đã xác nhận",
        SHIPPING: "Đang giao",
        DELIVERED: "Đã giao",
        CANCELLED: "Đã hủy",
      };

      return {
        order_number: order.order_number,
        status: order.status,
        shipping_text: statusText[order.status] || order.status,
      };
    },
  );

  registerTool(
    "create_order",
    "Đặt hàng",
    "Tạo đơn hàng cho tài khoản MCP hiện tại. Chỉ gọi sau khi người dùng xác nhận sản phẩm, số lượng, địa chỉ và tổng tiền; khi đó confirm=true. Hãy tìm sản phẩm trước để lấy variant_id và kiểm tra tồn kho.",
    {
      shipping_address: z.string().min(3).describe("Địa chỉ giao hàng đầy đủ"),
      confirm: z.boolean().describe("Chỉ đặt true khi người dùng đã xác nhận rõ ràng việc đặt đơn"),
      items: z
        .array(
          z.object({
            variant_id: z.string().describe("ID biến thể lấy từ search_products"),
            quantity: z.number().int().positive().describe("Số lượng mua"),
          }),
        )
        .optional()
        .describe("Danh sách hàng đặt trực tiếp; bỏ trống nếu dùng giỏ hàng"),
      use_cart: z.boolean().optional().describe("true để đặt hàng từ giỏ hiện tại của tài khoản"),
      idempotencyKey: z
        .string()
        .optional()
        .describe(
          "Khóa duy nhất cho đúng một ý định đặt đơn; nếu phải retry cùng đơn thì dùng lại đúng khóa này để không tạo trùng",
        ),
    },
    { readOnlyHint: false, destructiveHint: false },
    async (token, args) => {
      if (!args.confirm) {
        throw new Error("Chưa đặt đơn: cần người dùng xác nhận rồi mới truyền confirm=true.");
      }

      return api.request(
        "/orders",
        {
          method: "POST",
          headers: args.idempotencyKey ? { "X-Idempotency-Key": String(args.idempotencyKey) } : {},
          body: JSON.stringify({
            shipping_address: args.shipping_address,
            confirm: true,
            items: args.items,
            use_cart: args.use_cart,
          }),
        },
        token,
      );
    },
  );

  registerTool(
    "cancel_order",
    "Hủy đơn hàng",
    "Hủy đơn đang chờ xử lý (PENDING) theo id hoặc mã đơn DH-... Chỉ gọi sau khi người dùng xác nhận; khi đó confirm=true.",
    {
      id: z.string().describe("ID đơn hàng hoặc mã đơn dạng DH-YYYYMMDD-XXXX"),
      confirm: z.boolean().describe("Chỉ đặt true khi người dùng đã xác nhận rõ ràng việc hủy đơn"),
    },
    { readOnlyHint: false, destructiveHint: true },
    async (token, args) => {
      if (!args.confirm) {
        throw new Error("Chưa hủy đơn: cần người dùng xác nhận rồi mới truyền confirm=true.");
      }

      const orderId = await resolveOrderId(token, String(args.id));
      return api.request(
        `/orders/${encodeURIComponent(orderId)}/cancel`,
        { method: "POST", body: JSON.stringify({ confirm: true }) },
        token,
      );
    },
  );

  registerTool(
    "update_shipping_address",
    "Đổi địa chỉ giao hàng",
    "Đổi địa chỉ giao hàng của một đơn theo id hoặc mã đơn DH-... Chỉ gọi sau khi người dùng xác nhận; khi đó confirm=true.",
    {
      id: z.string().describe("ID đơn hàng hoặc mã đơn dạng DH-YYYYMMDD-XXXX"),
      shipping_address: z.string().min(3).describe("Địa chỉ giao hàng mới"),
      confirm: z
        .boolean()
        .describe("Chỉ đặt true khi người dùng đã xác nhận rõ ràng việc đổi địa chỉ"),
    },
    { readOnlyHint: false, destructiveHint: false },
    async (token, args) => {
      if (!args.confirm) {
        throw new Error("Chưa đổi địa chỉ: cần người dùng xác nhận rồi mới truyền confirm=true.");
      }

      const orderId = await resolveOrderId(token, String(args.id));
      return api.request(
        `/orders/${encodeURIComponent(orderId)}/address`,
        {
          method: "PATCH",
          body: JSON.stringify({
            shipping_address: args.shipping_address,
            confirm: true,
          }),
        },
        token,
      );
    },
  );

  return server;
}
