"use client";

import Link from "next/link";
import { businessToday, openDateRange } from "@/lib/finance";
import { financeApi } from "@/services/api/financeApi";
import type { Contribution } from "@/services/api/partnerApi";
import FinanceActionDialog from "@/components/finance/FinanceActionDialog";
import {
  FinanceDialog,
  Notice,
  useFinanceRequest,
} from "@/components/finance/financeUi";

export default function SponsorshipReceiptDialog({
  contribution,
  onClose,
  onSaved,
  onConflict,
}: {
  contribution: Contribution & { amount: number };
  onClose: () => void;
  onSaved: () => void;
  onConflict: () => void;
}) {
  const settings = useFinanceRequest(financeApi.settings);
  const today = businessToday();
  if (!settings.data?.initialized || !settings.data.openingDate)
    return (
      <FinanceDialog title="Xác nhận thực nhận tài trợ" onClose={onClose}>
        <Notice
          loading={settings.loading}
          error={settings.error}
          retry={settings.reload}
        />
        {settings.data && (
          <p>
            Sổ quỹ chưa được thiết lập.{" "}
            <Link href="/admin/fees">Mở trang Theo dõi thu chi</Link>
          </p>
        )}
      </FinanceDialog>
    );
  const dates = openDateRange(
    settings.data.openingDate,
    settings.data.closedThrough,
    today,
  );
  return (
    <FinanceActionDialog
      action={{
        kind: "receive",
        contribution: {
          id: contribution.id,
          title: contribution.title,
          amount: contribution.amount,
        },
      }}
      min={dates.min}
      today={today}
      onClose={onClose}
      onSaved={onSaved}
      onConflict={onConflict}
    />
  );
}
