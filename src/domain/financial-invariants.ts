export interface LedgerInvariantEntry { direction: "debit" | "credit"; amount: number; currency: string }
export interface SettlementInvariantLine { gross: number; fee: number; tax: number; net: number }

const minor = (value: number) => Math.round(value * 100);

export function remainingRefundableAmount(paymentAmount: number,
  refunds: Array<{ amount: number; status: string }>) {
  const committed = refunds.filter((item) => ["pending_approval", "approved", "processing", "refunded"]
    .includes(item.status)).reduce((sum, item) => sum + minor(item.amount), 0);
  return Math.max(0, (minor(paymentAmount) - committed) / 100);
}

export function settlementBalances(summary: SettlementInvariantLine,
  lines: SettlementInvariantLine[]) {
  const totals = lines.reduce((total, line) => ({ gross: total.gross + minor(line.gross),
    fee: total.fee + minor(line.fee), tax: total.tax + minor(line.tax),
    net: total.net + minor(line.net) }), { gross: 0, fee: 0, tax: 0, net: 0 });
  return lines.every((line) => minor(line.net) === minor(line.gross) - minor(line.fee) - minor(line.tax))
    && minor(summary.gross) === totals.gross && minor(summary.fee) === totals.fee
    && minor(summary.tax) === totals.tax && minor(summary.net) === totals.net;
}

export function ledgerBalances(entries: LedgerInvariantEntry[]) {
  const currencies = new Map<string, { debit: number; credit: number }>();
  for (const entry of entries) {
    const total = currencies.get(entry.currency) ?? { debit: 0, credit: 0 };
    total[entry.direction] += minor(entry.amount); currencies.set(entry.currency, total);
  }
  return entries.length >= 2 && [...currencies.values()].every((item) => item.debit === item.credit);
}

export function policyAllows(input: { amount: number; amountLimit?: number | null;
  weekday: number; allowedWeekdays: number[]; localMinutes: number;
  startsAtMinutes: number; endsAtMinutes: number }) {
  return (input.amountLimit == null || input.amount <= input.amountLimit)
    && input.allowedWeekdays.includes(input.weekday)
    && input.localMinutes >= input.startsAtMinutes && input.localMinutes <= input.endsAtMinutes;
}
