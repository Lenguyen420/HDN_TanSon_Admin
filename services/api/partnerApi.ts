import http from "./axiosConfig.ts";
import { isApiError } from "./apiError.ts";
export const partnerTierLabels = {
  main: "Chính",
  gold: "Vàng",
  silver: "Bạc",
  bronze: "Đồng",
} as const;
export type PartnerTier = keyof typeof partnerTierLabels;
export type PartnerTierFilter = PartnerTier | "unranked";

export function getPartnerTiers(partner: Pick<PartnerRecord, "tier" | "tiers">) {
  return partner.tiers ?? (partner.tier ? [partner.tier] : []);
}

export interface Audit {
  action: string;
  actorId: string;
  at: string;
}
export interface Contribution {
  id: string;
  partnerId: string;
  title: string;
  type: "money" | "in_kind";
  paymentMethod: "cash" | "bank_transfer" | null;
  amount: number | null;
  itemName: string;
  quantity: number | null;
  estimatedValue: number | null;
  contributionDate: string;
  description: string;
  eventId: string | null;
  images: string[];
  isPublished: boolean;
  financeReceiptId?: string;
  financeReceivedDate?: string;
  financeRefundId?: string;
  notification?: { status: string; sentAt?: string; error?: string };
  audit?: Audit[];
}
interface PartnerRecord {
  id: string;
  name: string;
  tier: PartnerTier | null;
  tiers?: PartnerTier[];
  logo: string;
  industry: string;
  description: string;
  address: string;
  website: string;
  memberId: string | null;
  isPublished: boolean;
  notification?: { status: string; sentAt?: string };
  audit?: Audit[];
}
export interface Partner extends PartnerRecord {
  totalAmount: number;
  contributionCount: number;
  contributions?: Contribution[];
  selectedContribution?: Contribution | null;
}
export type PartnerPayload = Pick<
  PartnerRecord,
  | "name"
  | "tiers"
  | "logo"
  | "industry"
  | "description"
  | "address"
  | "website"
  | "memberId"
  | "isPublished"
> & { sendNotification?: boolean };
export type ContributionPayload = Omit<
  Contribution,
  | "id"
  | "partnerId"
  | "notification"
  | "audit"
  | "financeReceiptId"
  | "financeReceivedDate"
  | "financeRefundId"
> & { sendNotification: boolean };
export interface Summary {
  totalPartners: number;
  totalAmount: number;
  contributionCount: number;
  inKindCount: number;
  estimatedValue: number;
  byPartner?: {
    partnerId: string;
    name: string;
    totalAmount: number;
    contributionCount: number;
    inKindCount: number;
    estimatedValue: number;
  }[];
}
export interface List<T> {
  data: T[];
  pagination: { page: number; limit: number; total: number };
  summary: Summary;
}
export interface PartnerReference {
  id: string;
  name?: string;
  company?: string;
  title?: string;
}
type PartnerListParams = {
  search?: string;
  page: number;
  limit: number;
  sort: "amount" | "updated" | "name";
  isPublished?: "true" | "false";
  tier?: PartnerTierFilter;
};
const root = "/association/partners";

async function listPartners(params: PartnerListParams, signal?: AbortSignal) {
  const load = async (query: PartnerListParams) =>
    (await http.get<List<Partner>>(root, { params: query, signal })).data;
  const { tier, ...filters } = params;
  try {
    return await load(params);
  } catch (error) {
    if (
      !tier ||
      !isApiError(error) ||
      error.statusCode !== 400 ||
      !/Unrecognized key:\s*["']tier["']/.test(error.message)
    ) {
      throw error;
    }
  }

  // Older backends return the stored tiers without supporting the tier query.
  const first = await load({ ...filters, page: 1, limit: 100 });
  const matches = (partner: Partner) => {
    const tiers = getPartnerTiers(partner);
    return tier === "unranked" ? tiers.length === 0 : tiers.includes(tier);
  };
  const rows = first.data.filter(matches);
  const pageCount = Math.ceil(first.pagination.total / first.pagination.limit);
  for (let page = 2; page <= pageCount; page++) {
    const result = await load({ ...filters, page, limit: 100 });
    rows.push(...result.data.filter(matches));
  }
  const start = (filters.page - 1) * filters.limit;
  return {
    ...first,
    data: rows.slice(start, start + filters.limit),
    pagination: { page: filters.page, limit: filters.limit, total: rows.length },
  };
}

export const partnerApi = {
  references: async (
    resource: "members" | "events",
    search: string,
    signal?: AbortSignal,
  ) =>
    (
      await http.get<{ data: PartnerReference[] }>("/association/" + resource, {
        params: { search, page: 1, limit: 20 },
        signal,
      })
    ).data.data,
  reference: async (
    resource: "members" | "events",
    id: string,
    signal?: AbortSignal,
  ) =>
    (
      await http.get<{ data: PartnerReference }>(
        "/association/" + resource + "/" + encodeURIComponent(id),
        { signal },
      )
    ).data.data,
  list: listPartners,
  detail: async (
    id: string,
    page = 1,
    signal?: AbortSignal,
    contributionId?: string,
  ) =>
    (
      await http.get<{
        data: Partner;
        pagination: List<Partner>["pagination"];
      }>(`${root}/${id}`, {
        params: { page, limit: 20, contributionId },
        signal,
      })
    ).data,
  statistics: async (params: Record<string, string>, signal?: AbortSignal) =>
    (
      await http.get<{ data: Summary }>(root + "/statistics", {
        params,
        signal,
      })
    ).data.data,
  create: async (data: PartnerPayload, requestId: string) =>
    (await http.post<{ data: PartnerRecord }>(root, { ...data, requestId })).data,
  update: async (id: string, data: Partial<PartnerPayload>) =>
    (await http.patch<{ data: PartnerRecord }>(root + "/" + id, data)).data,
  remove: async (id: string) => (await http.delete(root + "/" + id)).data,
  createContribution: async (
    id: string,
    data: ContributionPayload,
    requestId: string,
  ) =>
    (
      await http.post(root + "/" + id + "/contributions", {
        ...data,
        requestId,
      })
    ).data,
  updateContribution: async (id: string, data: Partial<ContributionPayload>) =>
    (await http.patch("/association/contributions/" + id, data)).data,
  removeContribution: async (id: string) =>
    (await http.delete("/association/contributions/" + id)).data,
};
export const money = (value: number | null) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(
    value || 0,
  );
