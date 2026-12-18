import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { cloudSyncEnabled, isEdge } from "./edge-config";
import { lit, q, syncTables, type SyncTable } from "./sync-tables";

export const TRIGGER_NAME = "cullinos_sync";

/** Trigger args as Postgres stores them in pg_trigger.tgargs (each arg NUL-terminated). */
export function triggerArgs(t: SyncTable, edge: boolean): string[] {
  return [t.orgSql, edge ? "edge" : "cloud"];
}

export function createTriggerSql(t: SyncTable, edge: boolean): string {
  const args = triggerArgs(t, edge).map(lit).join(", ");
  return `CREATE OR REPLACE TRIGGER ${TRIGGER_NAME} AFTER INSERT OR UPDATE OR DELETE ON ${q(t.table)} FOR EACH ROW EXECUTE FUNCTION cullinos_log_change(${args})`;
}

/**
 * Attaches the change-log trigger to every replicated table, and drops it from tables
 * no longer replicated. Only touches tables whose trigger is missing or out of date, so a
 * normal boot takes no table locks.
 */
@Injectable()
export class EdgeSyncTriggersService implements OnModuleInit {
  private readonly logger = new Logger(EdgeSyncTriggersService.name);

  constructor(private prisma: PrismaService) {}

  async onModuleInit() {
    if (!isEdge() && !cloudSyncEnabled()) return;
    await this.ensureTriggers(isEdge());
  }

  async ensureTriggers(edge: boolean): Promise<{ created: number; dropped: number }> {
    const existing = await this.prisma.$queryRaw<Array<{ table: string; args: Buffer }>>`
      SELECT c.relname AS "table", t.tgargs AS args
      FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
      WHERE t.tgname = ${TRIGGER_NAME}`;
    const current = new Map(existing.map((e) => [e.table, e.args.toString("utf8").split("\0").slice(0, -1)]));
    const wanted = syncTables();
    let created = 0;
    let dropped = 0;
    for (const t of wanted.values()) {
      const have = current.get(t.table);
      const want = triggerArgs(t, edge);
      if (have && have.length === want.length && have.every((a, i) => a === want[i])) continue;
      await this.prisma.$executeRawUnsafe(createTriggerSql(t, edge));
      created++;
    }
    for (const table of current.keys()) {
      if (wanted.has(table)) continue;
      await this.prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${TRIGGER_NAME} ON ${q(table)}`);
      dropped++;
    }
    if (created || dropped) this.logger.log(`Sync triggers: ${created} installed, ${dropped} removed`);
    return { created, dropped };
  }
}
