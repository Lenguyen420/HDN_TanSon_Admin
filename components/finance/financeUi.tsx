"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  LockKeyhole,
  Wallet,
  X,
} from "lucide-react";
import {
  downloadName,
  financeDateLabel,
  vnd,
  type FinanceType,
} from "@/lib/finance";
import type { Balances, PageInfo } from "@/services/api/financeApi";
import styles from "./finance.module.css";

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Không thể thực hiện yêu cầu.";

export function useFinanceRequest<T>(
  load: (signal: AbortSignal) => Promise<T>,
  enabled = true,
  version = 0,
) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    load: typeof load;
    revision: number;
    version: number;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted)
          setResult({ load, revision, version, data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setResult({ load, revision, version, error: errorText(error) });
      },
    );
    return () => controller.abort();
  }, [load, enabled, revision, version]);
  const current =
    enabled &&
    result?.load === load &&
    result.revision === revision &&
    result.version === version
      ? result
      : undefined;
  return {
    data: current?.data,
    error: current?.error,
    loading: enabled && !current,
    reload: () => setRevision((n) => n + 1),
  };
}

export async function saveDownload(
  load: () => Promise<{ blob: Blob; disposition?: string }>,
  fallback: string,
) {
  const { blob, disposition } = await load();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = downloadName(disposition, fallback);
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Notice({
  loading,
  error,
  retry,
  empty,
}: {
  loading?: boolean;
  error?: string;
  retry?: () => void;
  empty?: string;
}) {
  if (error)
    return (
      <div className={styles.notice}>
        <p role="alert" className="error-message">
          {error}
        </p>
        {retry && (
          <button
            type="button"
            className="button button-secondary"
            onClick={retry}
          >
            Thử lại
          </button>
        )}
      </div>
    );
  if (loading)
    return (
      <p className={styles.notice} role="status">
        Đang tải dữ liệu…
      </p>
    );
  return empty ? (
    <p className={styles.notice} role="status">
      {empty}
    </p>
  ) : null;
}

export function BalanceCards({
  totals,
  compact = false,
}: {
  totals: Balances;
  compact?: boolean;
}) {
  const cards = [
    {
      label: compact ? "Số dư đầu ngày" : "Số dư đầu kỳ",
      value: totals.openingBalance,
      Icon: Wallet,
      tone: "",
    },
    {
      label: "Tổng thu",
      value: totals.totalIncome,
      Icon: ArrowDownLeft,
      tone: styles.income,
    },
    {
      label: "Tổng chi",
      value: totals.totalExpense,
      Icon: ArrowUpRight,
      tone: styles.expense,
    },
    {
      label: compact ? "Số dư cuối ngày" : "Số dư cuối kỳ",
      value: totals.closingBalance,
      Icon: Wallet,
      tone: styles.balance,
    },
  ];
  return (
    <div className={`${styles.cards} ${compact ? styles.compactCards : ""}`}>
      {cards.map(({ label, value, Icon, tone }) => (
        <article key={label} className={tone}>
          <span className={styles.cardIcon}>
            <Icon size={18} aria-hidden="true" />
          </span>
          <span>{label}</span>
          <strong>{vnd(value)}</strong>
        </article>
      ))}
    </div>
  );
}

export function CloseBadge({ closed }: { closed: boolean }) {
  return (
    <span className={`${styles.badge} ${closed ? styles.badgeClosed : ""}`}>
      {closed && <LockKeyhole size={13} aria-hidden="true" />}{" "}
      {closed ? "Đã chốt" : "Chưa chốt"}
    </span>
  );
}

export function Pagination({
  data,
  onPage,
  label,
}: {
  data: PageInfo;
  onPage: (page: number) => void;
  label: string;
}) {
  if (!data.total && data.page === 1) return null;
  const last = Math.max(1, Math.ceil(data.total / data.limit));
  return (
    <div className={styles.pagination}>
      <span>
        {data.total.toLocaleString("vi-VN")} {label}
      </span>
      <div className={styles.actions}>
        <button
          type="button"
          className="button button-secondary"
          aria-label="Trang trước"
          disabled={data.page <= 1}
          onClick={() => onPage(data.page - 1)}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <span>
          Trang {data.page}/{last}
        </span>
        <button
          type="button"
          className="button button-secondary"
          aria-label="Trang sau"
          disabled={data.page >= last}
          onClick={() => onPage(data.page + 1)}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function DateFields({
  from,
  to,
  today,
}: {
  from: string;
  to: string;
  today: string;
}) {
  return (
    <>
      <label className="form-field">
        <span>Từ ngày</span>
        <input
          name="from"
          type="date"
          max={today}
          defaultValue={from}
          required
        />
      </label>
      <label className="form-field">
        <span>Đến ngày</span>
        <input name="to" type="date" max={today} defaultValue={to} required />
      </label>
    </>
  );
}

export function FinanceDialog({
  title,
  busy = false,
  wide = false,
  onClose,
  onSubmit,
  confirm,
  danger = false,
  disabled,
  children,
}: {
  title: string;
  busy?: boolean;
  wide?: boolean;
  onClose: () => void;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  confirm?: string;
  danger?: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  const content = (
    <>
      <div className="dialog-header">
        <h2 id={titleId}>{title}</h2>
        <button
          className="icon-button"
          type="button"
          aria-label="Đóng hộp thoại"
          onClick={onClose}
          disabled={busy}
        >
          <X size={20} />
        </button>
      </div>
      <div className="dialog-body">{children}</div>
      <div className="dialog-footer">
        <button
          type="button"
          className="button button-secondary"
          disabled={busy}
          onClick={onClose}
        >
          {onSubmit ? "Hủy" : "Đóng"}
        </button>
        {onSubmit && (
          <button
            type="submit"
            className={`button ${danger ? styles.dangerButton : "button-primary"}`}
            disabled={busy || disabled}
          >
            {busy ? "Đang xử lý…" : confirm}
          </button>
        )}
      </div>
    </>
  );
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={`record-dialog ${wide ? styles.wideDialog : ""}`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      {onSubmit ? <form onSubmit={onSubmit}>{content}</form> : content}
    </dialog>
  );
}

export function NewEntryButtons({
  onCreate,
  disabled,
  compact,
}: {
  onCreate: (type: FinanceType) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  return (
    <>
      <button
        type="button"
        className={compact ? styles.textButton : "button button-primary"}
        disabled={disabled}
        onClick={() => onCreate("INCOME")}
      >
        {!compact && <ArrowDownLeft size={16} aria-hidden="true" />} Lập phiếu
        thu
      </button>
      <button
        type="button"
        className={compact ? styles.textButton : "button button-secondary"}
        disabled={disabled}
        onClick={() => onCreate("EXPENSE")}
      >
        {!compact && <ArrowUpRight size={16} aria-hidden="true" />} Lập phiếu
        chi
      </button>
    </>
  );
}

export function DatePeriod({ from, to }: { from: string; to: string }) {
  return (
    <span>
      {financeDateLabel(from)} – {financeDateLabel(to)}
    </span>
  );
}
