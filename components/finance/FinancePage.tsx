"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useRef, useState, type FormEvent } from "react";
import {
  ChartNoAxesCombined,
  ClipboardList,
  History,
  LockKeyhole,
  Wallet,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import FeesPage from "@/components/fees/FeesPage";
import { authApi } from "@/services/api/authApi";
import {
  financeApi,
  type FinanceSettings,
  type OpeningProposal,
} from "@/services/api/financeApi";
import { ApiError } from "@/services/api/apiError";
import {
  businessToday,
  financeDateLabel,
  isBusinessDate,
  vnd,
} from "@/lib/finance";
import FinanceOverview from "./FinanceOverview";
import FinanceHistory from "./FinanceHistory";
import {
  errorText,
  FinanceDialog,
  Notice,
  useFinanceRequest,
} from "./financeUi";
import styles from "./finance.module.css";

const tabs = [
  { id: "overview", label: "Tổng quan thu chi", Icon: ChartNoAxesCombined },
  { id: "membership", label: "Theo dõi hội phí", Icon: ClipboardList },
  { id: "history", label: "Lịch sử thu chi", Icon: History },
] as const;

export default function FinancePage() {
  return (
    <AppShell activeHref="/admin/fees">
      <Suspense fallback={<Notice loading />}>
        <Workspace />
      </Suspense>
    </AppShell>
  );
}

function Workspace() {
  const query = useSearchParams();
  const selected =
    tabs.find((tab) => tab.id === query.get("tab"))?.id ??
    (query.get("campaignId") ? "membership" : "overview");
  const date = query.get("date");
  return (
    <div className={styles.workspace}>
      <header className={styles.intro}>
        <div className={styles.introIcon}>
          <Wallet size={25} aria-hidden="true" />
        </div>
        <h1>Theo dõi thu chi</h1>
      </header>
      <nav className={styles.tabs} aria-label="Theo dõi thu chi">
        {tabs.map(({ id, label, Icon }) => (
          <Link
            key={id}
            href={id === "overview" ? "/admin/fees" : "/admin/fees?tab=" + id}
            aria-current={selected === id ? "page" : undefined}
            scroll={false}
            prefetch={false}
          >
            <Icon size={17} aria-hidden="true" /> {label}
          </Link>
        ))}
      </nav>
      {selected === "membership" ? (
        <FeesPage />
      ) : (
        <Ledger
          tab={selected}
          date={date && isBusinessDate(date) ? date : undefined}
        />
      )}
    </div>
  );
}

function Ledger({ tab, date }: { tab: "overview" | "history"; date?: string }) {
  const config = useFinanceRequest(financeApi.settings);
  const user = useFinanceRequest(authApi.getMe);
  const [opened, setOpened] = useState<FinanceSettings>();
  const [opening, setOpening] = useState(false);
  const settings = opened ?? config.data;
  const canManage = user.data?.role === "SUPER_ADMIN";
  const today = businessToday();

  if (!settings)
    return (
      <section className={styles.panel}>
        <Notice
          loading={config.loading}
          error={config.error}
          retry={config.reload}
        />
      </section>
    );
  if (!settings.initialized || !settings.openingDate)
    return (
      <section className={`${styles.panel} ${styles.setup}`}>
        <span className={styles.setupIcon}>
          <LockKeyhole size={26} aria-hidden="true" />
        </span>
        <h2>Sổ quỹ chưa được thiết lập</h2>
        <p>
          {canManage
            ? "Sổ quỹ sẽ lấy số tiền hội phí đã thực nhận làm số dư mở sổ."
            : user.loading
              ? "Đang kiểm tra quyền quản trị…"
              : "Liên hệ quản trị viên cấp cao để xác nhận mở sổ từ số tiền đã thu."}
        </p>
        {user.error && <Notice error={user.error} retry={user.reload} />}
        {settings.openingProposal && (
          <p>
            Số đã thu đến hiện tại:{" "}
            <strong>{vnd(settings.openingProposal.openingBalance)}</strong> từ{" "}
            {settings.openingProposal.feePaymentCount.toLocaleString("vi-VN")}{" "}
            khoản hội phí đã xác nhận.
          </p>
        )}
        {canManage && settings.openingProposal && (
          <button
            type="button"
            className="button button-primary"
            onClick={() => setOpening(true)}
          >
            Mở sổ từ số tiền đã thu
          </button>
        )}
        <button
          type="button"
          className="button button-secondary"
          onClick={config.reload}
        >
          Làm mới
        </button>
        {!settings.openingProposal && (
          <Notice error="Backend chưa trả số tiền thực nhận để mở sổ. Hãy kiểm tra phiên bản Backend." />
        )}
        {opening && settings.openingProposal && (
          <OpeningDialog
            proposal={settings.openingProposal}
            onClose={() => setOpening(false)}
            onRefresh={() => {
              setOpening(false);
              config.reload();
            }}
            onSaved={(value) => {
              setOpened(value);
              setOpening(false);
            }}
          />
        )}
      </section>
    );
  return (
    <>
      {user.error && <Notice error={user.error} retry={user.reload} />}
      {tab === "overview" ? (
        <FinanceOverview openingDate={settings.openingDate} today={today} />
      ) : (
        <FinanceHistory
          selectedDate={date}
          settings={{ ...settings, openingDate: settings.openingDate }}
          today={today}
          canManage={canManage}
        />
      )}
    </>
  );
}

function OpeningDialog({
  proposal,
  onClose,
  onRefresh,
  onSaved,
}: {
  proposal: OpeningProposal;
  onClose: () => void;
  onRefresh: () => void;
  onSaved: (settings: FinanceSettings) => void;
}) {
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || stale) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      onSaved(await financeApi.open(proposal));
    } catch (failure) {
      if (
        failure instanceof ApiError &&
        ["FINANCE_OPENING_CHANGED", "FINANCE_ALREADY_INITIALIZED"].includes(
          failure.code ?? "",
        )
      )
        setStale(true);
      setError(errorText(failure));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <FinanceDialog
      title="Mở sổ từ số tiền đã thu"
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      disabled={stale}
      confirm="Mở sổ quỹ"
    >
      <dl className={styles.snapshot}>
        <dt>Ngày mở sổ</dt>
        <dd>{financeDateLabel(proposal.openingDate)}</dd>
        <dt>Số dư mở sổ</dt>
        <dd>
          <strong>{vnd(proposal.openingBalance)}</strong>
        </dd>
        <dt>Khoản hội phí đã xác nhận</dt>
        <dd>{proposal.feePaymentCount.toLocaleString("vi-VN")}</dd>
      </dl>
      <p>
        Đối chiếu với tiền thực tế trước khi mở sổ. Nếu có khoản chi cũ chưa
        được ghi nhận hoặc khoản thu ngoài hội phí, hãy lập phiếu tương ứng sau
        khi mở sổ.
      </p>
      {stale && (
        <button
          type="button"
          className="button button-secondary"
          onClick={onRefresh}
        >
          Tải lại số đã thu
        </button>
      )}
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
    </FinanceDialog>
  );
}
