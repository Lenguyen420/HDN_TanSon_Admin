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
import { financeApi, type FinanceSettings } from "@/services/api/financeApi";
import { businessToday, integerVnd, isBusinessDate } from "@/lib/finance";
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
            ? "Đối chiếu tiền mặt và ngân hàng, sau đó nhập số dư và ngày mở sổ."
            : user.loading
              ? "Đang kiểm tra quyền quản trị…"
              : "Liên hệ quản trị viên cấp cao để thiết lập ngày mở sổ và số dư ban đầu."}
        </p>
        {user.error && <Notice error={user.error} retry={user.reload} />}
        {canManage && (
          <button
            type="button"
            className="button button-primary"
            onClick={() => setOpening(true)}
          >
            Thiết lập số dư đầu kỳ
          </button>
        )}
        <button
          type="button"
          className="button button-secondary"
          onClick={config.reload}
        >
          Làm mới
        </button>
        {opening && (
          <OpeningDialog
            today={today}
            onClose={() => setOpening(false)}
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
  today,
  onClose,
  onSaved,
}: {
  today: string;
  onClose: () => void;
  onSaved: (settings: FinanceSettings) => void;
}) {
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const form = new FormData(event.currentTarget);
    const date = String(form.get("openingDate") ?? "");
    const balance = integerVnd(
      String(form.get("openingBalance") ?? ""),
      0,
      999_999_999_999_999,
    );
    if (
      !isBusinessDate(date) ||
      date < "1900-01-01" ||
      date > today ||
      balance === null
    ) {
      setError("Chọn ngày mở sổ hợp lệ và nhập số dư VND nguyên từ 0 trở lên.");
      return;
    }
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      onSaved(await financeApi.open(date, balance));
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <FinanceDialog
      title="Thiết lập số dư đầu kỳ"
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      confirm="Mở sổ quỹ"
    >
      <fieldset disabled={busy} className={styles.fieldset}>
        <p>
          Số dư ban đầu được thiết lập một lần. Hãy nhập tổng tiền mặt và ngân
          hàng ngay trước ngày mở sổ.
        </p>
        <div className="form-grid">
          <label className="form-field">
            <span>Ngày mở sổ</span>
            <input
              type="date"
              name="openingDate"
              min="1900-01-01"
              max={today}
              defaultValue={today}
              required
            />
          </label>
          <label className="form-field">
            <span>Số dư ban đầu (VND)</span>
            <input
              name="openingBalance"
              inputMode="numeric"
              pattern="[0-9]+"
              maxLength={15}
              required
            />
          </label>
        </div>
      </fieldset>
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
    </FinanceDialog>
  );
}
