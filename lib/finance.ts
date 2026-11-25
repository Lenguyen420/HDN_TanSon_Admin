export const financeTypes = { INCOME: "Thu", EXPENSE: "Chi" } as const;
export const financeCategories = {
  MEMBERSHIP_FEE: "Hội phí",
  SPONSORSHIP: "Tài trợ",
  ACTIVITY: "Hoạt động Hội",
  ADMINISTRATION: "Hành chính",
  EVENT: "Sự kiện",
  OTHER: "Khác",
} as const;
export const financeMethods = {
  CASH: "Tiền mặt",
  BANK_TRANSFER: "Chuyển khoản",
} as const;
export const financeSources = {
  MANUAL: "Thủ công",
  MEMBERSHIP_FEE: "Hội phí",
  SPONSORSHIP: "Tài trợ",
  ADJUSTMENT: "Phiếu đảo",
} as const;
export type FinanceType = keyof typeof financeTypes;
export type FinanceCategory = keyof typeof financeCategories;
export type FinanceMethod = keyof typeof financeMethods;
export type FinanceSource = keyof typeof financeSources;
export type DayStatus = "OPEN" | "CLOSED";
export type DateRange = { from: string; to: string };

export const financeTimeZone = "Asia/Ho_Chi_Minh";
const money = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
});
const timestamp = new Intl.DateTimeFormat("vi-VN", {
  timeZone: financeTimeZone,
  dateStyle: "short",
  timeStyle: "short",
});
export const vnd = (value: number) => money.format(value);
export const businessToday = (now = new Date()) =>
  now.toLocaleDateString("en-CA", { timeZone: financeTimeZone });
export const financeTimestamp = (value: string) =>
  timestamp.format(new Date(value));
export const financeDateLabel = (value: string) =>
  value.split("-").reverse().join("/");
export const nextDay = (value: string) =>
  new Date(Date.parse(value) + 86_400_000).toISOString().slice(0, 10);
export const initialRange = (today: string): DateRange => ({
  from: today.slice(0, 7) + "-01",
  to: today,
});
export const isBusinessDate = (date: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) &&
  new Date(date).toISOString().slice(0, 10) === date;

export function rangeError(
  range: DateRange,
  openingDate: string,
  today: string,
  limitDays?: number,
) {
  if (!isBusinessDate(range.from) || !isBusinessDate(range.to))
    return "Chọn đầy đủ ngày bắt đầu và ngày kết thúc.";
  if (range.from > range.to)
    return "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.";
  if (range.to > today || range.to < openingDate)
    return "Ngày kết thúc phải từ ngày mở sổ đến hôm nay.";
  const start = range.from < openingDate ? openingDate : range.from;
  if (
    limitDays &&
    (Date.parse(range.to) - Date.parse(start)) / 86_400_000 + 1 > limitDays
  )
    return `Chọn khoảng thời gian tối đa ${limitDays} ngày.`;
  return "";
}

export function openDateRange(
  openingDate: string,
  closedThrough: string | null,
  today: string,
) {
  const min = closedThrough ? nextDay(closedThrough) : openingDate;
  return { min, max: today, available: min <= today };
}

export function transactionActions(
  entry: {
    status: "POSTED" | "VOIDED";
    sourceType: FinanceSource;
    reversalOf?: string;
    reversal?: unknown;
  },
  dayStatus: DayStatus,
  manager: boolean,
  hasOpenDate: boolean,
) {
  const eligible =
    entry.status === "POSTED" && !entry.reversalOf && !entry.reversal;
  const manual = entry.sourceType === "MANUAL";
  return {
    editable: eligible && manual && dayStatus === "OPEN",
    reversible: eligible && (manual || manager) && hasOpenDate,
  };
}

export function integerVnd(raw: string, min: number, max: number) {
  const input = raw.trim();
  if (!/^\d+$/.test(input)) return null;
  const amount = Number(input);
  return Number.isSafeInteger(amount) && amount >= min && amount <= max
    ? amount
    : null;
}

export function requestFor<T>(
  last: { fingerprint: string; key: string } | null,
  payload: T,
  newKey: () => string,
) {
  const fingerprint = JSON.stringify(payload);
  return last?.fingerprint === fingerprint
    ? last
    : { fingerprint, key: newKey() };
}

export function downloadName(header: string | undefined, fallback: string) {
  let candidate: string | undefined;
  const encoded = header?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encoded) {
    try {
      candidate = decodeURIComponent(encoded);
    } catch {
      /* Use the fallback below. */
    }
  }
  candidate ??= header?.match(/filename="([^"]+)"/i)?.[1];
  return candidate?.replace(/[\\/\u0000-\u001f\u007f]/g, "_") || fallback;
}

export const financeDayHref = (date: string) =>
  "/admin/fees?tab=history&date=" + encodeURIComponent(date);
