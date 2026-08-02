import { describe, expect, it } from "vitest";
import type {
  CollectionTask,
  Payment,
  PaymentPromise,
} from "../../../domain/models";
import { buildWeeklyValueReport } from "./buildWeeklyValueReport";

describe("buildWeeklyValueReport", () => {
  it("summarizes only the inclusive seven-day window", () => {
    const payments = [
      {
        id: "payment-1",
        invoiceId: "invoice-1",
        amount: 100.105,
        currency: "PEN",
        paidAt: "2026-07-29T12:00:00Z",
        method: "transfer",
      },
      {
        id: "payment-2",
        invoiceId: "invoice-1",
        amount: 50,
        currency: "PEN",
        paidAt: "2026-07-23T01:00:00Z",
        method: "cash",
      },
      {
        id: "payment-old",
        invoiceId: "invoice-2",
        amount: 900,
        currency: "PEN",
        paidAt: "2026-07-22T23:59:59Z",
        method: "cash",
      },
    ] satisfies Payment[];
    const promises = [
      {
        id: "promise-kept",
        invoiceId: "invoice-1",
        promisedFor: "2026-07-24",
        promisedAmount: 100,
        currency: "PEN",
        status: "kept",
        createdAt: "2026-07-20T00:00:00Z",
      },
      {
        id: "promise-broken",
        invoiceId: "invoice-2",
        promisedFor: "2026-07-29",
        promisedAmount: 100,
        currency: "PEN",
        status: "broken",
        createdAt: "2026-07-20T00:00:00Z",
      },
      {
        id: "promise-active",
        invoiceId: "invoice-3",
        promisedFor: "2026-07-29",
        promisedAmount: 100,
        currency: "PEN",
        status: "active",
        createdAt: "2026-07-20T00:00:00Z",
      },
    ] satisfies PaymentPromise[];
    const tasks = [
      {
        id: "task-1",
        title: "Cobrar",
        priority: "high",
        completedAt: "2026-07-23T00:00:00Z",
        createdAt: "2026-07-20T00:00:00Z",
      },
      {
        id: "task-old",
        title: "Anterior",
        priority: "low",
        completedAt: "2026-07-22T23:59:59Z",
        createdAt: "2026-07-20T00:00:00Z",
      },
    ] satisfies CollectionTask[];

    expect(
      buildWeeklyValueReport({
        payments,
        promises,
        collectionTasks: tasks,
        currency: "PEN",
        today: "2026-07-29",
      }),
    ).toEqual({
      windowStart: "2026-07-23",
      windowEnd: "2026-07-29",
      recoveredAmount: 150.11,
      paidInvoiceCount: 1,
      keptPromises: 1,
      brokenPromises: 1,
      promiseReliability: 50,
      completedTasks: 1,
    });
  });

  it("does not invent a promise percentage without resolved promises", () => {
    expect(
      buildWeeklyValueReport({
        payments: [],
        promises: [],
        collectionTasks: [],
        currency: "PEN",
        today: "2026-01-03",
      }),
    ).toMatchObject({
      windowStart: "2025-12-28",
      recoveredAmount: 0,
      promiseReliability: undefined,
    });
  });
});
