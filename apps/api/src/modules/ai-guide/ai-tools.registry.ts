import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { MenuService } from "../menu/menu.service";
import { ReportsService } from "../reports/reports.service";
import { InventoryService } from "../inventory/inventory.service";
import { StaffService } from "../staff/staff.service";
import { CouponsService } from "../coupons/coupons.service";
import { TablesService } from "../tables/tables.service";
import { OrdersService } from "../orders/orders.service";
import { AiRagService } from "./ai-rag.service";
import type { GroqToolDef } from "./groq.client";
import { classifyRisk } from "./ai-action-hash";

export type ToolContext = {
  organizationId: string;
  userId: string;
  permissions: string[];
  correlationId: string;
};

export type ToolResult =
  | { kind: "data"; data: unknown }
  | {
      kind: "preview";
      toolName: string;
      args: Record<string, unknown>;
      summary: string;
      before?: unknown;
      after?: unknown;
      risk: ReturnType<typeof classifyRisk>;
    };

function hasPerm(ctx: ToolContext, ...needed: string[]) {
  if (!needed.length) return true;
  if (needed.some((p) => ctx.permissions.includes(p))) return true;
  throw new ForbiddenException(`Missing permission: ${needed.join(" or ")}`);
}

@Injectable()
export class AiToolsRegistry {
  constructor(
    private readonly menu: MenuService,
    private readonly reports: ReportsService,
    private readonly inventory: InventoryService,
    private readonly staff: StaffService,
    private readonly coupons: CouponsService,
    private readonly tables: TablesService,
    private readonly orders: OrdersService,
    private readonly rag: AiRagService,
  ) {}

  toolDefinitions(): GroqToolDef[] {
    return [
      {
        type: "function",
        function: {
          name: "search_help_docs",
          description: "Search approved Cullinos help documentation.",
          parameters: {
            type: "object",
            properties: { query: { type: "string" } },
            required: ["query"],
            additionalProperties: false,
          },
        },
      },
      {
        type: "function",
        function: {
          name: "get_menu_categories",
          description: "List menu categories for the current restaurant.",
          parameters: { type: "object", properties: {}, additionalProperties: false },
        },
      },
      {
        type: "function",
        function: {
          name: "get_menu_item",
          description: "Get one menu item by id in the current restaurant.",
          parameters: {
            type: "object",
            properties: { item_id: { type: "string" } },
            required: ["item_id"],
            additionalProperties: false,
          },
        },
      },
      {
        type: "function",
        function: {
          name: "get_daily_sales_summary",
          description: "Read today's sales summary for the current restaurant.",
          parameters: {
            type: "object",
            properties: {
              outlet_id: { type: "string" },
              date: { type: "string", description: "YYYY-MM-DD optional" },
            },
            additionalProperties: false,
          },
        },
      },
      {
        type: "function",
        function: {
          name: "get_inventory_alerts",
          description: "List low-stock inventory items.",
          parameters: {
            type: "object",
            properties: { outlet_id: { type: "string" } },
            additionalProperties: false,
          },
        },
      },
      {
        type: "function",
        function: {
          name: "get_staff_list",
          description: "List staff employees for the current restaurant (names/roles only).",
          parameters: { type: "object", properties: {}, additionalProperties: false },
        },
      },
      {
        type: "function",
        function: {
          name: "get_active_coupons",
          description: "List coupon/offer definitions for the current restaurant.",
          parameters: { type: "object", properties: {}, additionalProperties: false },
        },
      },
      {
        type: "function",
        function: {
          name: "get_tables_for_outlet",
          description: "List tables for an outlet in the current restaurant.",
          parameters: {
            type: "object",
            properties: { outlet_id: { type: "string" } },
            required: ["outlet_id"],
            additionalProperties: false,
          },
        },
      },
      {
        type: "function",
        function: {
          name: "get_order",
          description: "Get one order by id in the current restaurant.",
          parameters: {
            type: "object",
            properties: { order_id: { type: "string" } },
            required: ["order_id"],
            additionalProperties: false,
          },
        },
      },
      {
        type: "function",
        function: {
          name: "preview_create_menu_item",
          description:
            "Validate a proposed menu item and return a preview without saving. Ask the user to approve before execute_create_menu_item.",
          parameters: {
            type: "object",
            properties: {
              name: { type: "string" },
              category_id: { type: "string" },
              price: { type: "number" },
              description: { type: "string" },
              is_veg: { type: "boolean" },
            },
            required: ["name", "category_id", "price"],
            additionalProperties: false,
          },
        },
      },
      {
        type: "function",
        function: {
          name: "preview_update_menu_item",
          description: "Prepare an old/new preview for updating a menu item. Does not save.",
          parameters: {
            type: "object",
            properties: {
              item_id: { type: "string" },
              name: { type: "string" },
              price: { type: "number" },
              description: { type: "string" },
              is_active: { type: "boolean" },
            },
            required: ["item_id"],
            additionalProperties: false,
          },
        },
      },
    ];
  }

  async run(toolName: string, rawArgs: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
    switch (toolName) {
      case "search_help_docs": {
        const query = String(rawArgs.query ?? "");
        const hits = await this.rag.search(query, 5);
        return { kind: "data", data: { hits, weak: hits.length === 0 } };
      }
      case "get_menu_categories": {
        hasPerm(ctx, "menu:read");
        const categories = await this.menu.listCategories(ctx.organizationId);
        return { kind: "data", data: categories };
      }
      case "get_menu_item": {
        hasPerm(ctx, "menu:read");
        const item = await this.menu.getItem(ctx.organizationId, String(rawArgs.item_id ?? ""));
        return { kind: "data", data: item };
      }
      case "get_daily_sales_summary": {
        hasPerm(ctx, "reports:read");
        const summary = await this.reports.smbSummary(
          ctx.organizationId,
          rawArgs.outlet_id ? String(rawArgs.outlet_id) : undefined,
          rawArgs.date ? String(rawArgs.date) : undefined,
        );
        return {
          kind: "data",
          data: {
            date: summary.date,
            revenue: summary.revenue,
            orderCount: summary.orderCount,
            averageOrderValue: summary.averageOrderValue,
            topItems: summary.topItems,
            peakHours: summary.peakHours,
          },
        };
      }
      case "get_inventory_alerts": {
        hasPerm(ctx, "inventory:read");
        const alerts = await this.inventory.lowStock(
          ctx.organizationId,
          rawArgs.outlet_id ? String(rawArgs.outlet_id) : undefined,
        );
        return { kind: "data", data: alerts };
      }
      case "get_staff_list": {
        hasPerm(ctx, "staff:read");
        const staff = await this.staff.list(ctx.organizationId);
        return {
          kind: "data",
          data: staff.map((e) => ({
            id: e.id,
            name: e.name,
            role: e.role,
            isActive: e.isActive,
          })),
        };
      }
      case "get_active_coupons": {
        hasPerm(ctx, "settings:read", "org:read", "pos:access");
        const coupons = await this.coupons.list(ctx.organizationId);
        return { kind: "data", data: coupons };
      }
      case "get_tables_for_outlet": {
        hasPerm(ctx, "table:read");
        const tables = await this.tables.listByOutlet(
          ctx.organizationId,
          String(rawArgs.outlet_id ?? ""),
        );
        return { kind: "data", data: tables };
      }
      case "get_order": {
        hasPerm(ctx, "order:read", "pos:access");
        const order = await this.orders.get(ctx.organizationId, String(rawArgs.order_id ?? ""));
        return { kind: "data", data: order };
      }
      case "preview_create_menu_item": {
        hasPerm(ctx, "menu:create", "menu:update");
        const name = String(rawArgs.name ?? "").trim();
        const categoryId = String(rawArgs.category_id ?? "").trim();
        const price = Number(rawArgs.price);
        if (!name || !categoryId || !Number.isFinite(price) || price < 0) {
          throw new BadRequestException("name, category_id and non-negative price are required");
        }
        const category = await this.menu.listCategories(ctx.organizationId);
        const cat = category.find((c: { id: string }) => c.id === categoryId);
        if (!cat) throw new BadRequestException("Invalid category_id for this restaurant");
        const args = {
          name,
          category_id: categoryId,
          price,
          description: rawArgs.description ? String(rawArgs.description) : undefined,
          is_veg: Boolean(rawArgs.is_veg),
        };
        return {
          kind: "preview",
          toolName: "execute_create_menu_item",
          args,
          risk: "low",
          summary: `Create menu item "${name}" in category "${(cat as { name?: string }).name ?? categoryId}" at ₹${price}${args.is_veg ? " (veg)" : ""}.`,
          after: args,
        };
      }
      case "preview_update_menu_item": {
        hasPerm(ctx, "menu:update");
        const itemId = String(rawArgs.item_id ?? "");
        const existing = await this.menu.getItem(ctx.organizationId, itemId);
        const args: Record<string, unknown> = { item_id: itemId };
        if (rawArgs.name != null) args.name = String(rawArgs.name);
        if (rawArgs.price != null) args.price = Number(rawArgs.price);
        if (rawArgs.description != null) args.description = String(rawArgs.description);
        if (rawArgs.is_active != null) args.is_active = Boolean(rawArgs.is_active);
        const before = {
          name: (existing as { name?: string }).name,
          price: (existing as { basePrice?: number }).basePrice,
          description: (existing as { description?: string }).description,
          isActive: (existing as { isActive?: boolean }).isActive,
        };
        return {
          kind: "preview",
          toolName: "execute_update_menu_item",
          args,
          risk: "medium",
          summary: `Update menu item "${before.name}" (${itemId}).`,
          before,
          after: args,
        };
      }
      default:
        throw new BadRequestException(`Unknown or disallowed tool: ${toolName}`);
    }
  }

  async executeApproved(
    toolName: string,
    args: Record<string, unknown>,
    ctx: ToolContext,
  ): Promise<unknown> {
    switch (toolName) {
      case "execute_create_menu_item": {
        hasPerm(ctx, "menu:create", "menu:update");
        const created = await this.menu.createItem(ctx.organizationId, {
          categoryId: String(args.category_id),
          name: String(args.name),
          basePrice: Number(args.price),
          description: args.description ? String(args.description) : undefined,
          isVeg: Boolean(args.is_veg),
        });
        const createdId = String((created as unknown as { id: string }).id);
        const verified = await this.menu.getItem(ctx.organizationId, createdId);
        return { created: verified };
      }
      case "execute_update_menu_item": {
        hasPerm(ctx, "menu:update");
        const id = String(args.item_id);
        const patch: Record<string, unknown> = {};
        if (args.name != null) patch.name = String(args.name);
        if (args.price != null) patch.basePrice = Number(args.price);
        if (args.description != null) patch.description = String(args.description);
        if (args.is_active != null) patch.isActive = Boolean(args.is_active);
        await this.menu.updateItem(ctx.organizationId, id, patch as never);
        const verified = await this.menu.getItem(ctx.organizationId, id).catch(() => {
          throw new NotFoundException("Could not verify menu item after update");
        });
        return { updated: verified };
      }
      default:
        throw new BadRequestException(`No execute handler for ${toolName}`);
    }
  }
}
