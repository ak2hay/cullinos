import {
  BadRequestException,
  Injectable,
  Logger,
  InternalServerErrorException,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { LoyaltyService } from "../loyalty/loyalty.service";
import { CashfreeClient } from "./cashfree.client";
import { PaymentCredentialsService } from "./payment-credentials.service";
import type {
  PaymentGatewayProvider,
  ResolvedPaymentCredentials,
} from "./payment-gateway.types";
import { isPaymentGatewayProvider } from "./payment-gateway.types";
import {
  createTenantRazorpayOrder,
  refundTenantRazorpayPayment,
  verifyTenantRazorpayPaymentSignature,
  verifyTenantRazorpayWebhookSignature,
} from "./tenant-razorpay";
import {
  EXTERNAL_REFUND_CODE,
  externalRefundBody,
  isDuplicateGatewayRefund,
  planPaymentRefund,
  type PaymentRefundPlan,
} from "./payments-refund.util";

type PaymentMetadata = {
  kind?: string;
  tender?: string;
  provider?: PaymentGatewayProvider;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  cashfreeOrderId?: string;
  paymentSessionId?: string;
  signature?: string;
  method?: string;
  outletId?: string;
  refundClaim?: string;
  refundSource?: "cash" | "gateway" | "external_dashboard";
  gatewayRefundId?: string;
};

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  constructor(
    private prisma: PrismaService,
    private credentials: PaymentCredentialsService,
    private cashfree: CashfreeClient,
    @Optional() private loyalty?: LoyaltyService,
    @Optional() private moduleRef?: ModuleRef,
  ) {}

  /** Paying after the food was served finishes the order, so it counts in reports.
   *  OrdersService is resolved lazily: Orders → Guest → Payments would otherwise be a cycle. */
  private async completeIfServed(orderId: string) {
    if (!this.moduleRef) return;
    try {
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        select: { organizationId: true, status: true },
      });
      if (order?.status !== "served") return;
      const { OrdersService } = await import("../orders/orders.service");
      const orders = this.moduleRef.get(OrdersService, { strict: false });
      await orders.completeIfServedAndPaid(order.organizationId, orderId);
    } catch (err) {
      this.logger.error(`Auto-complete after payment failed for order ${orderId}`, err as Error);
    }
  }

  list(orgId: string) {
    return this.prisma.payment.findMany({
      where: { organizationId: orgId },
      include: { paymentMethod: true },
      take: 200,
      orderBy: { createdAt: "desc" },
    });
  }

  async recordCash(
    orgId: string,
    orderId: string,
    amount?: number,
    userId?: string,
  ) {
    const order = await this.requirePayableOrder(orgId, orderId);
    if (amount != null && Number.isFinite(amount) && amount <= 0) {
      throw new BadRequestException("Amount must be positive");
    }
    const method = await this.ensureMethod("cash", "Cash");

    // Lock the order row so two tills can't both take the same remaining balance.
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${order.id} FOR UPDATE`;
      const paid = await tx.payment.aggregate({
        where: { orderId: order.id, status: "completed" },
        _sum: { amount: true },
      });
      const remaining = Math.max(
        0,
        Math.round((Number(order.total) - Number(paid._sum.amount ?? 0)) * 100) / 100,
      );
      if (remaining <= 0) return null;

      const payAmount =
        amount != null && Number.isFinite(amount)
          ? Math.min(remaining, Math.round(amount * 100) / 100)
          : remaining;
      const payment = await tx.payment.create({
        data: {
          organizationId: orgId,
          orderId: order.id,
          paymentMethodId: method.id,
          amount: payAmount,
          status: "completed",
          processedAt: new Date(),
          metadata: { kind: "diner", tender: "cash" } satisfies PaymentMetadata,
        },
      });

      if (userId) {
        const shift = await tx.cashierShift.findFirst({
          where: { outletId: order.outletId, userId, status: "open" },
        });
        if (shift) {
          await tx.cashMovement.create({
            data: {
              shiftId: shift.id,
              type: "sale",
              amount: payAmount,
              reason: `POS cash · order ${order.orderNumber}`,
            },
          });
        }
      }
      return { payment, payAmount };
    });

    if (!result) {
      await this.loyalty?.earnIfOrderSettled(order.id, { organizationId: orgId });
      return {
        success: true,
        orderId: order.id,
        alreadyPaid: true,
        remaining: 0,
      };
    }
    const { payment, payAmount } = result;

    // Payment settled ≠ kitchen/order completed — leave status for Orders/KDS.
    const left = await this.remainingUnpaid(order.id, Number(order.total));
    if (left <= 0) {
      await this.loyalty?.earnIfOrderSettled(order.id, { organizationId: orgId });
      await this.completeIfServed(order.id);
    }

    return {
      success: true,
      orderId: order.id,
      paymentId: payment.id,
      alreadyPaid: false,
      paidAmount: payAmount,
      remaining: left,
    };
  }

  async getBalance(orgId: string, orderId: string) {
    const order = await this.requireOrder(orgId, orderId);
    const remaining = await this.remainingUnpaid(order.id, Number(order.total));
    return {
      orderId: order.id,
      total: Number(order.total),
      remaining,
      paid: Math.round((Number(order.total) - remaining) * 100) / 100,
    };
  }

  async createOnlineIntent(
    orgId: string,
    orderId: string,
    amount?: number,
    preferredProvider?: string,
  ) {
    const order = await this.requirePayableOrder(orgId, orderId);
    let remaining = await this.remainingUnpaid(order.id, Number(order.total));
    if (remaining <= 0) {
      throw new BadRequestException("Order is already paid");
    }
    if (amount != null && Number.isFinite(amount)) {
      if (amount <= 0) throw new BadRequestException("Amount must be positive");
      remaining = Math.min(remaining, Math.round(amount * 100) / 100);
    }

    const creds = await this.credentials.resolve(
      orgId,
      order.outletId,
      preferredProvider,
    );

    const existing = await this.prisma.payment.findFirst({
      where: { organizationId: orgId, orderId: order.id, status: "pending" },
      orderBy: { createdAt: "desc" },
    });
    const existingMeta = (existing?.metadata ?? {}) as PaymentMetadata;
    // A gateway order is fixed to the amount it was created for; only reuse it for the same amount.
    const sameAmount =
      existing != null && Math.round(Number(existing.amount) * 100) === Math.round(remaining * 100);

    if (
      existing?.id &&
      sameAmount &&
      existingMeta.provider === creds.provider &&
      ((creds.provider === "razorpay" && existingMeta.razorpayOrderId) ||
        (creds.provider === "cashfree" && existingMeta.paymentSessionId))
    ) {
      if (creds.provider === "razorpay") {
        return {
          provider: "razorpay" as const,
          orderId: order.id,
          paymentId: existing.id,
          keyId: creds.keyId,
          razorpayOrderId: existingMeta.razorpayOrderId!,
          amount: remaining,
          amountPaise: Math.round(remaining * 100),
          currency: "INR",
          status: "pending",
        };
      }
      return {
        provider: "cashfree" as const,
        orderId: order.id,
        paymentId: existing.id,
        cashfreeOrderId: existingMeta.cashfreeOrderId!,
        paymentSessionId: existingMeta.paymentSessionId!,
        mode: creds.mode,
        amount: remaining,
        amountPaise: Math.round(remaining * 100),
        currency: "INR",
        status: "pending",
      };
    }

    const pending = existing
      ? sameAmount
        ? existing
        : await this.prisma.payment.update({
            where: { id: existing.id },
            data: {
              amount: remaining,
              metadata: {
                kind: "diner",
                provider: creds.provider,
                outletId: order.outletId,
              } satisfies PaymentMetadata,
            },
          })
      : (await this.prisma.payment.create({
        data: {
          organizationId: orgId,
          orderId: order.id,
          paymentMethodId: (await this.ensureMethod("upi", "UPI")).id,
          amount: remaining,
          status: "pending",
          metadata: {
            kind: "diner",
            provider: creds.provider,
            outletId: order.outletId,
          } satisfies PaymentMetadata,
        },
      }));

    if (creds.provider === "razorpay") {
      return this.createRazorpayIntent(creds, order, pending.id, remaining);
    }
    return this.createCashfreeIntent(creds, order, pending.id, remaining);
  }

  private async createRazorpayIntent(
    creds: ResolvedPaymentCredentials,
    order: { id: string; organizationId: string; outletId: string },
    paymentId: string,
    remaining: number,
  ) {
    const amountPaise = Math.round(remaining * 100);
    if (amountPaise < 100) {
      throw new BadRequestException("Amount must be at least ₹1.00 (100 paise)");
    }

    const rzOrder = await createTenantRazorpayOrder(creds, {
      amountPaise,
      receipt: `ord_${order.id}`.slice(0, 40),
      notes: {
        kind: "diner",
        orderId: order.id,
        organizationId: order.organizationId,
        paymentId,
        outletId: order.outletId,
      },
    });

    await this.prisma.payment.update({
      where: { id: paymentId },
      data: {
        amount: remaining,
        reference: rzOrder.id,
        metadata: {
          kind: "diner",
          provider: "razorpay",
          outletId: order.outletId,
          razorpayOrderId: rzOrder.id,
        } satisfies PaymentMetadata,
      },
    });

    return {
      provider: "razorpay" as const,
      orderId: order.id,
      paymentId,
      keyId: creds.keyId,
      razorpayOrderId: rzOrder.id,
      amount: remaining,
      amountPaise: rzOrder.amount ?? amountPaise,
      currency: rzOrder.currency ?? "INR",
      status: "pending",
    };
  }

  private async createCashfreeIntent(
    creds: ResolvedPaymentCredentials,
    order: { id: string; organizationId: string; outletId: string },
    paymentId: string,
    remaining: number,
  ) {
    if (remaining < 1) {
      throw new BadRequestException("Amount must be at least ₹1.00");
    }

    const cfOrderId = `cf_${paymentId}`.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 50);
    const created = await this.cashfree.createOrder(creds, {
      orderId: cfOrderId,
      amount: remaining,
      customerId: `guest_${order.id}`.slice(0, 50),
      tags: {
        kind: "diner",
        orderId: order.id,
        organizationId: order.organizationId,
        paymentId,
        outletId: order.outletId,
      },
    });

    await this.prisma.payment.update({
      where: { id: paymentId },
      data: {
        amount: remaining,
        reference: created.cashfreeOrderId,
        metadata: {
          kind: "diner",
          provider: "cashfree",
          outletId: order.outletId,
          cashfreeOrderId: created.cashfreeOrderId,
          paymentSessionId: created.paymentSessionId,
        } satisfies PaymentMetadata,
      },
    });

    return {
      provider: "cashfree" as const,
      orderId: order.id,
      paymentId,
      cashfreeOrderId: created.cashfreeOrderId,
      paymentSessionId: created.paymentSessionId,
      mode: creds.mode,
      amount: remaining,
      amountPaise: Math.round(remaining * 100),
      currency: created.orderCurrency ?? "INR",
      status: "pending",
    };
  }

  async verifyOnlinePayment(
    orgId: string,
    data: {
      provider?: string;
      razorpayOrderId?: string;
      razorpayPaymentId?: string;
      razorpaySignature?: string;
      cashfreeOrderId?: string;
    },
    opts?: { expectedOrderId?: string },
  ) {
    const providerHint =
      data.provider && isPaymentGatewayProvider(data.provider)
        ? data.provider
        : data.cashfreeOrderId
          ? "cashfree"
          : "razorpay";

    if (providerHint === "cashfree") {
      return this.verifyCashfreePayment(orgId, data.cashfreeOrderId ?? "", opts?.expectedOrderId);
    }

    if (
      !data.razorpayOrderId?.trim() ||
      !data.razorpayPaymentId?.trim() ||
      !data.razorpaySignature?.trim()
    ) {
      throw new BadRequestException("Missing payment verification fields");
    }

    const byRef = await this.prisma.payment.findFirst({
      where: { organizationId: orgId, reference: data.razorpayOrderId },
      orderBy: { createdAt: "desc" },
    });

    if (!byRef) throw new NotFoundException("Payment not found");
    if (opts?.expectedOrderId && byRef.orderId !== opts.expectedOrderId) {
      throw new BadRequestException("Payment does not belong to this order");
    }

    const meta = (byRef.metadata ?? {}) as PaymentMetadata;
    const creds = await this.credentials.resolveForProvider(
      orgId,
      "razorpay",
      meta.outletId,
    );
    if (!creds) {
      throw new BadRequestException("Razorpay is not configured for this restaurant");
    }

    if (
      !verifyTenantRazorpayPaymentSignature(
        creds.secret,
        data.razorpayOrderId,
        data.razorpayPaymentId,
        data.razorpaySignature,
      )
    ) {
      throw new BadRequestException("Invalid payment signature");
    }

    return this.completeDinerPayment({
      organizationId: orgId,
      razorpayOrderId: data.razorpayOrderId,
      razorpayPaymentId: data.razorpayPaymentId,
      signature: data.razorpaySignature,
      provider: "razorpay",
    });
  }

  private async verifyCashfreePayment(
    orgId: string,
    cashfreeOrderId: string,
    expectedOrderId?: string,
  ) {
    if (!cashfreeOrderId?.trim()) {
      throw new BadRequestException("Missing cashfreeOrderId");
    }

    const payment = await this.prisma.payment.findFirst({
      where: { organizationId: orgId, reference: cashfreeOrderId },
      orderBy: { createdAt: "desc" },
    });
    if (!payment) throw new NotFoundException("Payment not found");
    if (expectedOrderId && payment.orderId !== expectedOrderId) {
      throw new BadRequestException("Payment does not belong to this order");
    }

    const meta = (payment.metadata ?? {}) as PaymentMetadata;
    const creds = await this.credentials.resolveForProvider(
      orgId,
      "cashfree",
      meta.outletId,
    );
    if (!creds) {
      throw new BadRequestException("Cashfree is not configured for this restaurant");
    }

    const order = await this.cashfree.getOrder(creds, cashfreeOrderId);
    if (order.orderStatus !== "PAID") {
      throw new BadRequestException(
        `Cashfree payment not completed (status: ${order.orderStatus})`,
      );
    }

    if (order.orderAmount != null) {
      const expected = Math.round(Number(payment.amount) * 100) / 100;
      if (Math.abs(order.orderAmount - expected) > 0.01) {
        throw new BadRequestException("Payment amount mismatch");
      }
    }

    return this.completeDinerPayment({
      organizationId: orgId,
      paymentId: payment.id,
      cashfreeOrderId,
      provider: "cashfree",
      amountPaise: Math.round(Number(payment.amount) * 100),
      currency: order.orderCurrency ?? "INR",
    });
  }

  /**
   * Persist webhook event idempotently.
   * Returns false when the event was already processed.
   */
  async claimWebhookEvent(input: {
    provider: string;
    eventId: string;
    eventType: string;
    payload?: unknown;
  }): Promise<boolean> {
    try {
      await this.prisma.paymentWebhookEvent.create({
        data: {
          provider: input.provider,
          eventId: input.eventId,
          eventType: input.eventType,
          payload: input.payload as Prisma.InputJsonValue | undefined,
        },
      });
      return true;
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        return false;
      }
      throw err;
    }
  }

  /** Undo a claim so the provider's retry is processed instead of treated as a duplicate. */
  async releaseWebhookEvent(provider: string, eventId: string): Promise<void> {
    await this.prisma.paymentWebhookEvent.deleteMany({ where: { provider, eventId } });
  }

  async resolveRazorpayWebhookCredentials(body: Record<string, unknown>): Promise<{
    kind: "saas" | "diner" | "unknown";
    creds: ResolvedPaymentCredentials | null;
    organizationId?: string;
    paymentId?: string;
    outletId?: string;
  }> {
    const payload = (body.payload ?? {}) as Record<string, unknown>;
    const payment = (payload.payment as { entity?: Record<string, unknown> } | undefined)
      ?.entity;
    const order = (payload.order as { entity?: Record<string, unknown> } | undefined)
      ?.entity;
    const subscription = (
      payload.subscription as { entity?: Record<string, unknown> } | undefined
    )?.entity;

    const kind =
      this.notesKind(payment) ??
      this.notesKind(order) ??
      this.notesKind(subscription);

    const event = typeof body.event === "string" ? body.event : "";
    const isSaas =
      kind === "saas" ||
      event.startsWith("subscription.") ||
      Boolean(payment?.subscription_id);

    if (isSaas) {
      return { kind: "saas", creds: null };
    }

    const notes =
      (typeof payment?.notes === "object" && payment.notes
        ? (payment.notes as Record<string, string>)
        : undefined) ??
      (typeof order?.notes === "object" && order.notes
        ? (order.notes as Record<string, string>)
        : undefined);

    const organizationId = notes?.organizationId;
    const paymentId = notes?.paymentId;
    const outletId = notes?.outletId;
    const razorpayOrderId =
      (typeof payment?.order_id === "string" ? payment.order_id : undefined) ??
      (typeof order?.id === "string" ? order.id : undefined);

    let orgId = organizationId;
    let outlet = outletId;

    if (!orgId && (paymentId || razorpayOrderId)) {
      const row = await this.prisma.payment.findFirst({
        where: paymentId
          ? { id: paymentId }
          : { reference: razorpayOrderId! },
      });
      if (row) {
        orgId = row.organizationId;
        const meta = (row.metadata ?? {}) as PaymentMetadata;
        outlet = outlet ?? meta.outletId;
      }
    }

    if (!orgId) {
      return { kind: "unknown", creds: null };
    }

    const creds = await this.credentials.resolveForProvider(
      orgId,
      "razorpay",
      outlet,
    );
    return {
      kind: "diner",
      creds,
      organizationId: orgId,
      paymentId,
      outletId: outlet,
    };
  }

  verifyDinerRazorpayWebhook(
    creds: ResolvedPaymentCredentials | null,
    raw: Buffer | string,
    signature: string | undefined,
  ): boolean {
    if (!creds) return false;
    return verifyTenantRazorpayWebhookSignature(
      creds.webhookSecret ?? creds.secret,
      raw,
      signature,
    );
  }

  async resolveCashfreeWebhookCredentials(body: Record<string, unknown>): Promise<{
    creds: ResolvedPaymentCredentials | null;
    organizationId?: string;
    paymentId?: string;
    cashfreeOrderId?: string;
  }> {
    const data = (body.data ?? body) as Record<string, unknown>;
    const order = (data.order ?? data) as Record<string, unknown>;
    const tags =
      typeof order.order_tags === "object" && order.order_tags
        ? (order.order_tags as Record<string, string>)
        : typeof data.order_tags === "object" && data.order_tags
          ? (data.order_tags as Record<string, string>)
          : {};

    const cashfreeOrderId =
      (typeof order.order_id === "string" ? order.order_id : undefined) ??
      (typeof data.order_id === "string" ? data.order_id : undefined);

    let organizationId = tags.organizationId;
    let paymentId = tags.paymentId;
    let outletId = tags.outletId;

    if ((!organizationId || !outletId) && cashfreeOrderId) {
      const row = await this.prisma.payment.findFirst({
        where: { reference: cashfreeOrderId },
      });
      if (row) {
        organizationId = organizationId ?? row.organizationId;
        paymentId = paymentId ?? row.id;
        const meta = (row.metadata ?? {}) as PaymentMetadata;
        outletId = outletId ?? meta.outletId;
      }
    }

    if (!organizationId) {
      return { creds: null, cashfreeOrderId };
    }

    const creds = await this.credentials.resolveForProvider(
      organizationId,
      "cashfree",
      outletId,
    );
    return { creds, organizationId, paymentId, cashfreeOrderId };
  }

  async completeDinerPayment(input: {
    organizationId?: string;
    paymentId?: string;
    orderId?: string;
    provider?: PaymentGatewayProvider;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    cashfreeOrderId?: string;
    signature?: string;
    method?: string;
    failed?: boolean;
    amountPaise?: number;
    currency?: string;
  }) {
    const result = await this.completeDinerPaymentTx(input);
    if (result.success && !input.failed) {
      await this.loyalty?.earnIfOrderSettled(result.orderId, {
        organizationId: input.organizationId,
      });
      await this.completeIfServed(result.orderId);
    }
    return result;
  }

  private completeDinerPaymentTx(input: Parameters<PaymentsService["completeDinerPayment"]>[0]) {
    return this.prisma.$transaction(async (tx) => {
      const payment = await this.findDinerPaymentTx(tx, input);
      if (!payment) {
        throw new NotFoundException("Payment not found");
      }

      if (input.failed) {
        if (payment.status === "completed") {
          return { success: true, orderId: payment.orderId, paymentId: payment.id };
        }
        await tx.payment.updateMany({
          where: { id: payment.id, status: { not: "completed" } },
          data: { status: "failed" },
        });
        return { success: false, orderId: payment.orderId, paymentId: payment.id };
      }

      if (payment.status === "completed") {
        return {
          success: true,
          orderId: payment.orderId,
          paymentId: payment.id,
          alreadyPaid: true,
        };
      }

      if (input.amountPaise != null) {
        const expectedPaise = Math.round(Number(payment.amount) * 100);
        if (expectedPaise !== input.amountPaise) {
          throw new BadRequestException("Payment amount mismatch");
        }
      }
      if (input.currency && input.currency.toUpperCase() !== "INR") {
        throw new BadRequestException("Payment currency mismatch");
      }

      const methodCode = this.mapGatewayMethod(input.method);
      const method = await this.ensureMethodTx(
        tx,
        methodCode,
        methodCode === "card" ? "Card" : "UPI",
      );
      const meta = (payment.metadata ?? {}) as PaymentMetadata;
      const provider =
        input.provider ?? meta.provider ?? ("razorpay" as PaymentGatewayProvider);

      // A failed attempt can be followed by a successful retry on the same gateway order.
      const updated = await tx.payment.updateMany({
        where: { id: payment.id, status: { in: ["pending", "failed"] } },
        data: {
          status: "completed",
          paymentMethodId: method.id,
          reference:
            input.razorpayPaymentId ??
            input.cashfreeOrderId ??
            payment.reference,
          processedAt: new Date(),
          metadata: {
            ...meta,
            kind: "diner",
            provider,
            razorpayOrderId: input.razorpayOrderId ?? meta.razorpayOrderId,
            razorpayPaymentId: input.razorpayPaymentId,
            cashfreeOrderId: input.cashfreeOrderId ?? meta.cashfreeOrderId,
            signature: input.signature,
            method: input.method,
          } satisfies PaymentMetadata,
        },
      });

      if (updated.count === 0) {
        const current = await tx.payment.findUnique({ where: { id: payment.id } });
        if (current?.status === "completed") {
          return {
            success: true,
            orderId: payment.orderId,
            paymentId: payment.id,
            alreadyPaid: true,
          };
        }
        throw new BadRequestException("Payment could not be completed");
      }

      return { success: true, orderId: payment.orderId, paymentId: payment.id };
    });
  }

  notesKind(entity: Record<string, unknown> | null | undefined): string | undefined {
    const notes = entity?.notes;
    if (!notes || typeof notes !== "object") return undefined;
    const kind = (notes as Record<string, unknown>).kind;
    return typeof kind === "string" ? kind : undefined;
  }

  private findDinerPaymentTx(
    tx: Prisma.TransactionClient,
    input: {
      organizationId?: string;
      paymentId?: string;
      orderId?: string;
      razorpayOrderId?: string;
      cashfreeOrderId?: string;
    },
  ) {
    if (input.paymentId) {
      return tx.payment.findFirst({
        where: {
          id: input.paymentId,
          ...(input.organizationId ? { organizationId: input.organizationId } : {}),
        },
      });
    }

    const ref = input.razorpayOrderId ?? input.cashfreeOrderId;
    if (ref) {
      return tx.payment.findFirst({
        where: {
          reference: ref,
          ...(input.organizationId ? { organizationId: input.organizationId } : {}),
        },
        orderBy: { createdAt: "desc" },
      });
    }

    if (input.orderId) {
      return tx.payment.findFirst({
        where: {
          orderId: input.orderId,
          status: "pending",
          ...(input.organizationId ? { organizationId: input.organizationId } : {}),
        },
        orderBy: { createdAt: "desc" },
      });
    }

    return Promise.resolve(null);
  }

  private async requireOrder(orgId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, organizationId: orgId },
    });
    if (!order) throw new NotFoundException("Order not found");
    return order;
  }

  private async requirePayableOrder(orgId: string, orderId: string) {
    const order = await this.requireOrder(orgId, orderId);
    if (order.status === "cancelled" || order.status === "voided") {
      throw new BadRequestException(`Cannot take payment on a ${order.status} order`);
    }
    return order;
  }

  /**
   * Refund every completed payment on an order so cancel/void can proceed.
   * Cash is reversed on the open shift. Razorpay and Cashfree use the tenant
   * credentials for that outlet. Payments we cannot send to a gateway stay
   * completed until staff confirm the refund was done in the provider dashboard.
   */
  async refundCompletedForOrder(
    orgId: string,
    orderId: string,
    opts: { userId?: string; outletId: string; externalRefundConfirmed?: boolean },
  ) {
    const payments = await this.prisma.payment.findMany({
      where: { organizationId: orgId, orderId, status: "completed" },
      include: { paymentMethod: true },
      orderBy: { createdAt: "asc" },
    });
    for (const payment of payments) {
      await this.refundOne(orgId, payment.id, opts);
    }
    return { refunded: payments.length };
  }

  private async refundOne(
    orgId: string,
    paymentId: string,
    opts: { userId?: string; outletId: string; externalRefundConfirmed?: boolean },
  ) {
    const preview = await this.prisma.payment.findFirst({
      where: { id: paymentId, organizationId: orgId },
      include: { paymentMethod: true },
    });
    if (!preview || preview.status !== "completed") return;

    const previewMeta = (preview.metadata ?? {}) as PaymentMetadata;
    const plan = planPaymentRefund(preview);
    let recordExternal = plan.action === "unsupported" || Boolean(previewMeta.refundClaim);
    if (plan.action === "razorpay" || plan.action === "cashfree") {
      const creds = await this.credentials.resolveForProvider(
        orgId,
        plan.action,
        opts.outletId,
      );
      if (!creds) recordExternal = true;
    }
    if (recordExternal && !opts.externalRefundConfirmed) {
      const providerName = plan.action === "cashfree" ? "Cashfree" : "Razorpay";
      throw new BadRequestException(
        externalRefundBody(
          previewMeta.refundClaim
            ? "A refund was already sent to the payment gateway but not recorded. Check the provider dashboard, then confirm the external refund to cancel."
            : plan.action === "unsupported"
              ? plan.reason
              : `${providerName} credentials are not configured for this outlet, so Cullinos cannot send the refund. If it is already refunded in the provider dashboard, confirm the external refund.`,
        ),
      );
    }

    const gate = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM payments WHERE id = ${paymentId} AND organization_id = ${orgId} FOR UPDATE`;
      const row = await tx.payment.findFirst({
        where: { id: paymentId, organizationId: orgId },
        include: { paymentMethod: true },
      });
      if (!row || row.status !== "completed") return { kind: "skip" as const };
      const meta = (row.metadata ?? {}) as PaymentMetadata;
      const lockedPlan = planPaymentRefund(row);

      if (
        opts.externalRefundConfirmed &&
        (recordExternal || lockedPlan.action === "unsupported" || meta.refundClaim)
      ) {
        await this.markRefunded(tx, row.id, orgId, meta, "external_dashboard");
        return { kind: "done" as const };
      }
      if (lockedPlan.action === "unsupported") {
        return { kind: "needsExternal" as const, message: lockedPlan.reason };
      }
      if (meta.refundClaim) {
        return {
          kind: "needsExternal" as const,
          message:
            "A refund was already sent to the payment gateway but not recorded. Check the provider dashboard, then confirm the external refund to cancel.",
        };
      }
      if (lockedPlan.action === "cash") {
        await this.markRefunded(tx, row.id, orgId, meta, "cash");
        if (opts.userId) {
          const shift = await tx.cashierShift.findFirst({
            where: { outletId: opts.outletId, userId: opts.userId, status: "open" },
          });
          if (shift) {
            await tx.cashMovement.create({
              data: {
                shiftId: shift.id,
                type: "cash_out",
                amount: lockedPlan.amount,
                reason: `Refund · payment ${row.id}`,
              },
            });
          }
        }
        return { kind: "done" as const };
      }

      await tx.payment.update({
        where: { id: row.id },
        data: { metadata: { ...meta, refundClaim: row.id } satisfies PaymentMetadata },
      });
      return {
        kind: "gateway" as const,
        plan: lockedPlan,
        meta: { ...meta, refundClaim: row.id } satisfies PaymentMetadata,
      };
    });

    if (gate.kind === "skip" || gate.kind === "done") return;
    if (gate.kind === "needsExternal") {
      throw new BadRequestException(externalRefundBody(gate.message));
    }

    try {
      const gatewayRefundId = await this.sendGatewayRefund(orgId, opts.outletId, gate.plan);
      const { refundClaim: _claim, ...rest } = gate.meta;
      await this.prisma.payment.updateMany({
        where: { id: paymentId, organizationId: orgId, status: "completed" },
        data: {
          status: "refunded",
          metadata: {
            ...rest,
            refundSource: "gateway",
            gatewayRefundId,
          } satisfies PaymentMetadata,
        },
      });
    } catch (err) {
      if (this.isDuplicateRefundError(err)) {
        const { refundClaim: _claim, ...rest } = gate.meta;
        await this.prisma.payment.updateMany({
          where: { id: paymentId, organizationId: orgId, status: "completed" },
          data: {
            status: "refunded",
            metadata: { ...rest, refundSource: "gateway" } satisfies PaymentMetadata,
          },
        });
        return;
      }
      if (err instanceof InternalServerErrorException) {
        throw new BadRequestException(
          externalRefundBody(
            "The payment gateway did not confirm the refund. Check the provider dashboard, then confirm the external refund if it succeeded.",
          ),
        );
      }
      if (!this.isExternalRefundError(err)) {
        await this.clearRefundClaim(orgId, paymentId);
      }
      throw err;
    }
  }

  private async sendGatewayRefund(
    orgId: string,
    outletId: string,
    plan: Extract<PaymentRefundPlan, { action: "razorpay" | "cashfree" }>,
  ) {
    const creds = await this.credentials.resolveForProvider(orgId, plan.action, outletId);
    if (!creds) {
      throw new BadRequestException(
        externalRefundBody(
          `${plan.action === "razorpay" ? "Razorpay" : "Cashfree"} credentials are not configured for this outlet.`,
        ),
      );
    }
    if (plan.action === "razorpay") {
      const refund = await refundTenantRazorpayPayment(creds, {
        paymentId: plan.razorpayPaymentId,
        amountPaise: plan.amountPaise,
        receipt: plan.receipt,
      });
      return refund.id;
    }
    const refund = await this.cashfree.createRefund(creds, {
      orderId: plan.cashfreeOrderId,
      refundId: plan.refundId,
      amount: plan.amount,
      note: "Order cancel",
    });
    return refund.refundId;
  }

  private async markRefunded(
    tx: Prisma.TransactionClient,
    paymentId: string,
    orgId: string,
    meta: PaymentMetadata,
    source: NonNullable<PaymentMetadata["refundSource"]>,
  ) {
    const { refundClaim: _claim, ...rest } = meta;
    await tx.payment.updateMany({
      where: { id: paymentId, organizationId: orgId, status: "completed" },
      data: {
        status: "refunded",
        metadata: { ...rest, refundSource: source } satisfies PaymentMetadata,
      },
    });
  }

  private async clearRefundClaim(orgId: string, paymentId: string) {
    const row = await this.prisma.payment.findFirst({
      where: { id: paymentId, organizationId: orgId, status: "completed" },
    });
    if (!row) return;
    const meta = (row.metadata ?? {}) as PaymentMetadata;
    if (!meta.refundClaim) return;
    const { refundClaim: _claim, ...rest } = meta;
    await this.prisma.payment.updateMany({
      where: { id: paymentId, organizationId: orgId, status: "completed" },
      data: { metadata: rest },
    });
  }

  private isExternalRefundError(err: unknown): boolean {
    if (!(err instanceof BadRequestException)) return false;
    const body = err.getResponse();
    return (
      typeof body === "object" &&
      body !== null &&
      (body as { code?: string }).code === EXTERNAL_REFUND_CODE
    );
  }

  private isDuplicateRefundError(err: unknown): boolean {
    if (!(err instanceof BadRequestException)) return false;
    return isDuplicateGatewayRefund(err.message);
  }

  async remainingUnpaid(orderId: string, total: number) {
    const paid = await this.prisma.payment.aggregate({
      where: { orderId, status: "completed" },
      _sum: { amount: true },
    });
    const paidAmount = Number(paid._sum.amount ?? 0);
    return Math.max(0, Math.round((total - paidAmount) * 100) / 100);
  }

  private mapGatewayMethod(method?: string) {
    const normalized = method?.toLowerCase();
    if (
      normalized === "card" ||
      normalized === "emi" ||
      normalized === "debit" ||
      normalized === "credit"
    ) {
      return "card";
    }
    if (normalized === "wallet") return "wallet";
    return "upi";
  }

  private ensureMethod(code: string, name: string) {
    return this.prisma.paymentMethod.upsert({
      where: { code },
      update: { isActive: true },
      create: { name, code },
    });
  }

  private ensureMethodTx(tx: Prisma.TransactionClient, code: string, name: string) {
    return tx.paymentMethod.upsert({
      where: { code },
      update: { isActive: true },
      create: { name, code },
    });
  }
}
