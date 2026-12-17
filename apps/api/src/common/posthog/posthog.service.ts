import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { PostHog } from "posthog-node";

/**
 * Server-side PostHog events. No-op when POSTHOG_KEY is unset (local dev, tests).
 * Never send PII beyond what the admin app already identifies with (user id, org id).
 */
@Injectable()
export class PosthogService implements OnModuleDestroy {
  private readonly logger = new Logger(PosthogService.name);
  private readonly client: PostHog | null;

  constructor() {
    const key = process.env.POSTHOG_KEY?.trim();
    // flushAt 1: events are rare and main.ts has no shutdown hooks, so don't buffer.
    this.client = key
      ? new PostHog(key, {
          host: process.env.POSTHOG_HOST?.trim() || "https://us.i.posthog.com",
          flushAt: 1,
        })
      : null;
  }

  capture(event: {
    distinctId: string;
    event: string;
    organizationId?: string;
    properties?: Record<string, unknown>;
  }): void {
    if (!this.client) return;
    try {
      this.client.capture({
        distinctId: event.distinctId,
        event: event.event,
        properties: event.properties,
        groups: event.organizationId ? { organization: event.organizationId } : undefined,
      });
    } catch (err) {
      this.logger.warn(`PostHog capture failed: ${err instanceof Error ? err.message : err}`);
    }
  }

  async onModuleDestroy() {
    await this.client?.shutdown();
  }
}
