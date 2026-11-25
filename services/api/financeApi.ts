import http from "./axiosConfig";
import type {
  DateRange,
  DayStatus,
  FinanceCategory,
  FinanceMethod,
  FinanceSource,
  FinanceType,
} from "@/lib/finance";

type Envelope<T> = { data: T };
export type PageInfo = { page: number; limit: number; total: number };
export type Page<T> = Envelope<T[]> & { pagination: PageInfo };
export type OpeningProposal = {
  openingDate: string;
  openingBalance: number;
  feePaymentCount: number;
};
export type FinanceSettings = {
  initialized: boolean;
  openingDate: string | null;
  openingBalance: number | null;
  openingProposal?: OpeningProposal;
  closedThrough: string | null;
  createdBy?: string;
  createdAt?: string;
};
export type Balances = {
  openingBalance: number;
  totalIncome: number;
  totalExpense: number;
  closingBalance: number;
};
export type FinanceSummary = DateRange &
  Balances & {
    breakdown: {
      category: FinanceCategory;
      totalIncome: number;
      totalExpense: number;
    }[];
  };
export type DailyRow = Balances & {
  businessDate: string;
  contentSummary: string;
  status: DayStatus;
  transactionCount: number;
  matchingTransactionCount: number;
  activityCount: number;
  closedBy: string | null;
  closedAt: string | null;
};
export type DayDetail = DailyRow & {
  transactions: Transaction[];
  pagination: PageInfo;
};
export type DailyFilters = DateRange & {
  type: FinanceType | "";
  q: string;
  status: DayStatus | "";
  includeEmpty: boolean;
};
export type EntryFields = {
  businessDate: string;
  type: FinanceType;
  amount: number;
  content: string;
  category: FinanceCategory;
  paymentMethod: FinanceMethod;
  counterparty: string;
  referenceNo: string;
  note: string;
};
export type Attachment = {
  id: string;
  name: string;
  type: string;
  size: number;
};
export type Transaction = EntryFields & {
  id: string;
  code: string;
  status: "POSTED" | "VOIDED";
  sourceType: FinanceSource;
  sourceId?: string;
  attachments: Attachment[];
  reversalOf?: string;
  reversal?: { id: string; businessDate: string } | null;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
  version: number;
};
type NewFile = { name: string; base64: string };
export type EntryInput = EntryFields & { attachments: NewFile[] };
export type AuditLog = {
  id: string;
  action: string;
  before: Transaction | null;
  after: Transaction | { reversalId: string } | null;
  reason: string;
  actorId: string;
  createdAt: string;
};
export type Preview = {
  businessDate: string;
  beforeBalance: number;
  afterBalance: number;
  firstNegativeDate: string | null;
  withinLimit: boolean;
  allowed: boolean;
};
export type PendingReceipt = {
  id: string;
  postOn: string;
  receivedOn: string;
  amount: number;
  referenceNo: string;
};
type PreviewInput = Pick<EntryFields, "businessDate" | "type" | "amount">;
const root = "/association/finance";
const entryUrl = (id: string) => "/transactions/" + encodeURIComponent(id);
const dayUrl = (date: string) => "/daily/" + encodeURIComponent(date);
const requestHeaders = (key: string) => ({
  headers: { "Idempotency-Key": key },
});

async function get<T>(path: string, signal?: AbortSignal, params?: object) {
  return (await http.get<Envelope<T>>(root + path, { params, signal })).data
    .data;
}
async function post<T>(path: string, payload: object, key?: string) {
  return (
    await http.post<Envelope<T>>(
      root + path,
      payload,
      key ? requestHeaders(key) : undefined,
    )
  ).data.data;
}
async function download(path: string, params?: object) {
  const response = await http.get<Blob>(path, { params, responseType: "blob" });
  return {
    blob: response.data,
    disposition: response.headers["content-disposition"] as string | undefined,
  };
}
export const financeApi = {
  settings: (signal?: AbortSignal) => get<FinanceSettings>("/settings", signal),
  open: ({ openingDate, openingBalance }: OpeningProposal) =>
    post<FinanceSettings>("/settings/opening", {
      expectedOpeningDate: openingDate,
      expectedOpeningBalance: openingBalance,
    }),
  summary: (range: DateRange, signal?: AbortSignal) =>
    get<FinanceSummary>("/summary", signal, range),
  daily: async (
    { type, q, status, ...range }: DailyFilters,
    page: number,
    signal?: AbortSignal,
  ) =>
    (
      await http.get<Page<DailyRow> & DateRange>(root + "/daily", {
        params: {
          ...range,
          type: type || undefined,
          q: q || undefined,
          status: status || undefined,
          page,
          limit: 20,
        },
        signal,
      })
    ).data,
  day: (date: string, page: number, signal?: AbortSignal) =>
    get<DayDetail>(dayUrl(date), signal, { page, limit: 20 }),
  preview: async (input: PreviewInput, signal?: AbortSignal) =>
    (
      await http.post<Envelope<Preview>>(
        root + "/transactions/preview",
        input,
        { signal },
      )
    ).data.data,
  create: (input: EntryInput, key: string) =>
    post<Transaction>("/transactions", input, key),
  update: async (
    id: string,
    input: EntryInput & { version: number; retainAttachmentIds: string[] },
  ) =>
    (await http.patch<Envelope<Transaction>>(root + entryUrl(id), input)).data
      .data,
  void: (id: string, version: number, reason: string) =>
    post<Transaction>(entryUrl(id) + "/void", { version, reason }),
  reverse: (id: string, businessDate: string, reason: string, key: string) =>
    post<Transaction>(entryUrl(id) + "/reverse", { businessDate, reason }, key),
  audit: async (id: string, page: number, signal?: AbortSignal) =>
    (
      await http.get<Page<AuditLog>>(root + entryUrl(id) + "/audit", {
        params: { page, limit: 20 },
        signal,
      })
    ).data,
  close: (date: string) =>
    post<
      Balances &
        Pick<DailyRow, "businessDate" | "status" | "closedBy" | "closedAt">
    >(dayUrl(date) + "/close", {}),
  receiveSponsorship: (id: string, businessDate: string, key: string) =>
    post<Transaction>(
      "/sponsorships/" + encodeURIComponent(id) + "/receive",
      { businessDate },
      key,
    ),
  pendingReceipts: async (page: number, signal?: AbortSignal) =>
    (
      await http.get<Page<PendingReceipt>>(root + "/pending-receipts", {
        params: { page, limit: 20 },
        signal,
      })
    ).data,
  export: (range: DateRange) => download(root + "/export", range),
  attachment: (id: string, fileId: string) =>
    download(
      root + entryUrl(id) + "/attachments/" + encodeURIComponent(fileId),
    ),
  membershipProof: (id: string) =>
    download(
      "/association/membership-fee-payments/" +
        encodeURIComponent(id) +
        "/proof",
    ),
};
