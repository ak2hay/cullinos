/** Seed corpus for AI Guide RAG (product docs only — never tenant ops data). */
export const CURATED_KNOWLEDGE: Array<{
  module: string;
  title: string;
  sourceUri: string;
  chunks: string[];
}> = [
  {
    module: "menu",
    title: "Menu basics",
    sourceUri: "docs/PRODUCT.md#menu",
    chunks: [
      "In Cullinos, menu items belong to categories. Each item has a name, base price, optional variants, and optional modifiers. Create a category before adding items.",
      "To add a menu item: open Menu, choose a category, enter name and price, set veg/non-veg if needed, then save. Availability can be toggled per channel.",
      "Prices are stored in INR rupees. Tax groups can be assigned per item unless the item is marked tax-exempt.",
    ],
  },
  {
    module: "pos",
    title: "POS and billing",
    sourceUri: "docs/PRODUCT.md#pos",
    chunks: [
      "The POS creates tickets (orders) for dine-in, takeaway, or delivery. Add items, apply coupons when allowed, then collect payment.",
      "Kitchen tickets (KOT) are sent to the kitchen display or printers based on station routing from category or item kitchen station codes.",
    ],
  },
  {
    module: "inventory",
    title: "Inventory and wastage",
    sourceUri: "docs/PRODUCT.md#inventory",
    chunks: [
      "Inventory items track stock per outlet. Low-stock alerts appear when quantity falls below the reorder level.",
      "Record wastage separately from sales. Recipe-linked items can deduct stock when orders complete.",
    ],
  },
  {
    module: "reports",
    title: "Sales reports",
    sourceUri: "docs/PRODUCT.md#reports",
    chunks: [
      "Daily sales summaries count completed orders only. Open tickets and cancellations are excluded from revenue.",
      "Use Reports to review revenue, average order value, top items, and peak hours for a selected day.",
    ],
  },
  {
    module: "staff",
    title: "Staff and roles",
    sourceUri: "docs/PRODUCT.md#staff",
    chunks: [
      "Staff members are assigned roles with permissions such as menu:read or menu:create. Only grant permissions the person needs.",
      "Owners and managers can invite staff. Cashiers and kitchen staff should only receive POS or KDS permissions.",
    ],
  },
  {
    module: "support",
    title: "Getting help",
    sourceUri: "support",
    chunks: [
      "If the AI Guide cannot verify an answer from Cullinos documentation, raise a support ticket from Help & Support in the admin portal.",
      "Never share passwords, payment secrets, or another restaurant's data in chat.",
    ],
  },
  {
    module: "security",
    title: "AI Guide safety",
    sourceUri: "ai-guide",
    chunks: [
      "The AI Guide never runs SQL and never changes data without an explicit Approve step for write actions.",
      "Tenant identity always comes from your signed-in session. Asking to access another restaurant is refused.",
      "Payment capture, refunds, and credential changes are not available through the AI Guide.",
    ],
  },
];
