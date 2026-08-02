import type {
  CollectionRule,
  CollectionTask,
  CurrencyCode,
  InvoiceDispute,
  MessageEvent,
} from "../../domain/models";
import { normalizeAmount } from "../../domain/money";

type Row = Record<string, unknown>;

export const mapCollectionTask = (row: Row): CollectionTask => ({
  id: String(row.id),
  invoiceId: row.invoice_id == null ? undefined : String(row.invoice_id),
  title: String(row.title),
  priority: row.priority as CollectionTask["priority"],
  dueAt: row.due_at == null ? undefined : String(row.due_at),
  completedAt: row.completed_at == null ? undefined : String(row.completed_at),
  outcome: row.outcome == null ? undefined : String(row.outcome),
  createdAt: String(row.created_at),
  assignedTo: row.assigned_to == null ? undefined : String(row.assigned_to),
  ruleId: row.rule_id == null ? undefined : String(row.rule_id),
  scheduledFor:
    row.scheduled_for == null ? undefined : String(row.scheduled_for),
});

export const mapInvoiceDispute = (
  row: Row,
  currency: CurrencyCode,
): InvoiceDispute => ({
  id: String(row.id),
  invoiceId: String(row.invoice_id),
  reason: String(row.reason),
  status: row.status as InvoiceDispute["status"],
  resolvedAt: row.resolved_at == null ? undefined : String(row.resolved_at),
  createdAt: String(row.created_at),
  assignedTo: row.assigned_to == null ? undefined : String(row.assigned_to),
  category: row.category as InvoiceDispute["category"],
  disputedAmount:
    row.disputed_amount == null
      ? undefined
      : normalizeAmount(Number(row.disputed_amount), currency),
  dueAt: row.due_at == null ? undefined : String(row.due_at),
  resolution: row.resolution == null ? undefined : String(row.resolution),
});

export const mapCollectionRule = (row: Row): CollectionRule => ({
  id: String(row.id),
  name: String(row.name),
  offsetDays: Number(row.offset_days),
  channel: row.channel as CollectionRule["channel"],
  templateName:
    row.template_name == null ? undefined : String(row.template_name),
  active: Boolean(row.active),
  requireHumanApproval: Boolean(row.require_human_approval),
  createdAt: String(row.created_at),
  updatedAt: row.updated_at == null ? undefined : String(row.updated_at),
  version: Number(row.version),
});

export const mapMessageEvent = (row: Row): MessageEvent => ({
  id: String(row.id),
  clientId: String(row.client_id),
  invoiceId: row.invoice_id == null ? undefined : String(row.invoice_id),
  direction: row.direction as MessageEvent["direction"],
  channel: String(row.channel),
  body: row.body == null ? undefined : String(row.body),
  templateName:
    row.template_name == null ? undefined : String(row.template_name),
  status: row.status as MessageEvent["status"],
  createdAt: String(row.created_at),
  sentAt: row.sent_at == null ? undefined : String(row.sent_at),
  lastError: row.last_error == null ? undefined : String(row.last_error),
});
