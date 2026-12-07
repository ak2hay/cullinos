import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { outletUsesTables } from "@cullinos/shared";
import {
  computeOpenNow,
  normalizeOpeningHours,
  OPENING_HOUR_DAYS,
  type DayHours,
} from "../../common/opening-hours.util";
import { PrismaService } from "../../prisma/prisma.service";
import { guestOrderModes } from "../guest/marketplace.service";
import { MenuService } from "../menu/menu.service";

const POPULAR_WINDOW_DAYS = 30;
const POPULAR_LIMIT = 6;
/** A "Bestseller" badge needs real volume, not one early order. */
const BESTSELLER_MIN_QTY = 5;
const BESTSELLER_LIMIT = 3;

/** Today's opening window in the org timezone (null when hours are not configured). */
export function todayHours(
  openingHours: unknown,
  now: Date = new Date(),
  timeZone = "Asia/Kolkata",
): DayHours | null {
  const hours = normalizeOpeningHours(openingHours);
  if (!hours) return null;
  let weekday: string;
  try {
    weekday = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" })
      .format(now)
      .toLowerCase()
      .slice(0, 3);
  } catch {
    weekday = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"][now.getUTCDay()]!;
  }
  const day = OPENING_HOUR_DAYS.find((d) => d === weekday);
  return day ? (hours[day] ?? null) : null;
}

/** Best sellers first; specials fill the gap when there is little order history. */
export function pickPopularItemIds(
  rankedIds: string[],
  menuItems: Array<{ id: string; isSpecial?: boolean | null }>,
  limit = POPULAR_LIMIT,
): string[] {
  const onMenu = new Set(menuItems.map((i) => i.id));
  const out = rankedIds.filter((id) => onMenu.has(id)).slice(0, limit);
  for (const item of menuItems) {
    if (out.length >= limit) break;
    if (item.isSpecial && !out.includes(item.id)) out.push(item.id);
  }
  return out;
}

export function pickBestsellerIds(
  ranked: Array<{ id: string; qty: number }>,
  menuItems: Array<{ id: string }>,
): string[] {
  const onMenu = new Set(menuItems.map((i) => i.id));
  return ranked
    .filter((r) => r.qty >= BESTSELLER_MIN_QTY && onMenu.has(r.id))
    .slice(0, BESTSELLER_LIMIT)
    .map((r) => r.id);
}

@Injectable()
export class StorefrontService {
  constructor(
    private prisma: PrismaService,
    private menuService: MenuService,
  ) {}

  async resolveActiveOutlet(orgSlug: string, outletSlug: string) {
    const organization = await this.prisma.organization.findFirst({
      where: { slug: orgSlug, deletedAt: null },
      include: { settings: { select: { settings: true } } },
    });
    if (!organization) throw new NotFoundException("Organization not found");
    if (organization.status === "suspended" || organization.status === "cancelled") {
      throw new BadRequestException({
        code: "organization_suspended",
        message: "This restaurant is not accepting orders right now",
      });
    }
    if (organization.status !== "active" && organization.status !== "trial") {
      throw new NotFoundException("Organization not found");
    }

    const outlet = await this.prisma.outlet.findFirst({
      where: {
        organizationId: organization.id,
        slug: outletSlug,
        status: "active",
      },
      include: {
        brand: { include: { settings: true } },
        settings: true,
        photos: {
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          select: { url: true },
        },
      },
    });
    if (!outlet) throw new NotFoundException("Outlet not found");

    return { organization, outlet };
  }

  private async rankedItems(orgId: string, outletId: string): Promise<Array<{ id: string; qty: number }>> {
    const since = new Date(Date.now() - POPULAR_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const rows = await this.prisma.orderItem.groupBy({
      by: ["menuItemId"],
      where: {
        menuItemId: { not: null },
        order: {
          organizationId: orgId,
          outletId,
          createdAt: { gte: since },
          status: { notIn: ["draft", "cancelled", "voided"] },
        },
      },
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: "desc" } },
      take: POPULAR_LIMIT * 3,
    });
    return rows
      .filter((r): r is typeof r & { menuItemId: string } => Boolean(r.menuItemId))
      .map((r) => ({ id: r.menuItemId, qty: r._sum.quantity ?? 0 }));
  }

  async bootstrap(orgSlug: string, outletSlug: string) {
    const { organization, outlet } = await this.resolveActiveOutlet(orgSlug, outletSlug);
    const [menu, ranked] = await Promise.all([
      this.menuService.getOutletMenu(organization.id, outlet.id),
      this.rankedItems(organization.id, outlet.id).catch(() => [] as Array<{ id: string; qty: number }>),
    ]);

    const brandSettings =
      outlet.brand.settings?.settings &&
      typeof outlet.brand.settings.settings === "object" &&
      !Array.isArray(outlet.brand.settings.settings)
        ? (outlet.brand.settings.settings as Record<string, unknown>)
        : {};
    const accentRaw = brandSettings.accentColor ?? brandSettings.primaryColor;
    const accentColor =
      typeof accentRaw === "string" && /^#[0-9A-Fa-f]{6}$/.test(accentRaw)
        ? accentRaw
        : null;

    const outletSettings =
      outlet.settings?.settings &&
      typeof outlet.settings.settings === "object" &&
      !Array.isArray(outlet.settings.settings)
        ? (outlet.settings.settings as Record<string, unknown>)
        : {};
    const rawOrgSettings = organization.settings?.settings;
    const orgSettings =
      rawOrgSettings && typeof rawOrgSettings === "object" && !Array.isArray(rawOrgSettings)
        ? (rawOrgSettings as Record<string, unknown>)
        : {};
    const timeZone =
      typeof organization.timezone === "string" && organization.timezone
        ? organization.timezone
        : "Asia/Kolkata";
    const now = new Date();

    return {
      organizationId: organization.id,
      organizationName: organization.name,
      organizationSlug: organization.slug,
      outletId: outlet.id,
      outletName: outlet.name,
      outletSlug: outlet.slug,
      brandName: outlet.brand.name,
      logoUrl: outlet.brand.logoUrl ?? organization.logoUrl ?? null,
      coverImageUrl: outlet.coverImageUrl ?? null,
      photoUrls: (outlet.photos ?? []).map((p) => p.url),
      accentColor,
      openNow: computeOpenNow(outletSettings.openingHours, now, timeZone),
      todayHours: todayHours(outletSettings.openingHours, now, timeZone),
      popularItemIds: pickPopularItemIds(ranked.map((r) => r.id), menu.items),
      bestsellerItemIds: pickBestsellerIds(ranked, menu.items),
      orderModes: guestOrderModes(organization.businessType, orgSettings, outletSettings),
      tablesEnabled: outletUsesTables(organization.businessType, outletSettings),
      menu,
    };
  }
}
