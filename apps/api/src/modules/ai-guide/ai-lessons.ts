export type AiLesson = {
  id: string;
  title: string;
  objective: string;
  roles: string[];
  routeHint?: string;
  steps: string[];
};

/** Role-aware first-session path from the AI Guide spec. */
export const AI_LESSONS: AiLesson[] = [
  {
    id: "profile-settings",
    title: "Restaurant profile and operating settings",
    objective: "Save required profile fields for your restaurant.",
    roles: ["owner", "manager"],
    routeHint: "/settings",
    steps: [
      "Open Settings.",
      "Confirm restaurant name, address, GSTIN if applicable, and timezone.",
      "Save changes.",
    ],
  },
  {
    id: "menu-basics",
    title: "Create menu categories and items",
    objective: "Add at least one category and one menu item.",
    roles: ["owner", "manager"],
    routeHint: "/menu",
    steps: [
      "Open Menu.",
      "Create a category (for example Starters).",
      "Add a menu item with name, price, and category.",
    ],
  },
  {
    id: "order-channels",
    title: "Configure order channels",
    objective: "Confirm at least one ordering channel is enabled.",
    roles: ["owner", "manager"],
    routeHint: "/settings",
    steps: ["Open channel / POS settings.", "Enable dine-in, takeaway, or delivery as needed.", "Save."],
  },
  {
    id: "staff-roles",
    title: "Add staff and assign roles",
    objective: "Invite or create a staff member with a valid role.",
    roles: ["owner", "manager"],
    routeHint: "/staff",
    steps: ["Open Staff.", "Add a teammate.", "Assign a role within your authority."],
  },
  {
    id: "test-order",
    title: "Run a test order",
    objective: "Place a test order and confirm it reaches the expected status.",
    roles: ["owner", "manager", "cashier"],
    routeHint: "/pos",
    steps: ["Open POS.", "Add an item to a ticket.", "Send to kitchen or complete payment as appropriate."],
  },
  {
    id: "daily-sales",
    title: "View daily sales report",
    objective: "Open the sales report and confirm you understand the totals.",
    roles: ["owner", "manager"],
    routeHint: "/reports",
    steps: ["Open Reports.", "Select today’s date.", "Review revenue and order count."],
  },
  {
    id: "pos-billing",
    title: "POS billing basics",
    objective: "Know how to bill a simple order on POS.",
    roles: ["cashier", "waiter"],
    routeHint: "/pos",
    steps: ["Open POS.", "Add items.", "Take payment using an allowed method."],
  },
  {
    id: "kds-queue",
    title: "Kitchen display queue",
    objective: "Mark items prepared on the KDS.",
    roles: ["kitchen"],
    routeHint: "/",
    steps: ["Open KDS.", "Find an open ticket.", "Mark items ready when cooked."],
  },
];

export function lessonsForRole(roleHint: string): AiLesson[] {
  const role = roleHint.toLowerCase();
  const matched = AI_LESSONS.filter((l) => l.roles.some((r) => role.includes(r)));
  return matched.length ? matched : AI_LESSONS.filter((l) => l.roles.includes("owner"));
}
