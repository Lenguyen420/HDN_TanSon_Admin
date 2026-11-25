"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  financeDateLabel,
  isBusinessDate,
  requestFor,
  vnd,
} from "@/lib/finance";
import { financeApi, type Transaction } from "@/services/api/financeApi";
import { ApiError } from "@/services/api/apiError";
import { errorText, FinanceDialog } from "./financeUi";
import styles from "./finance.module.css";

export type FinanceAction =
  | { kind: "close"; date: string }
  | { kind: "void"; entry: Transaction }
  | { kind: "reverse"; entry: Transaction }
  | {
      kind: "receive";
      contribution: { id: string; title: string; amount: number };
    };

const titles = {
  close: "Chốt sổ theo ngày",
  void: "Hủy phiếu",
  reverse: "Tạo phiếu đảo",
  receive: "Xác nhận thực nhận tài trợ",
};
export default function FinanceActionDialog({
  action,
  min,
  today,
  onClose,
  onSaved,
  onConflict,
}: {
  action: FinanceAction;
  min: string;
  today: string;
  onClose: () => void;
  onSaved: (date: string) => void;
  onConflict?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflicted, setConflicted] = useState(false);
  const saving = useRef(false);
  const last = useRef<{ fingerprint: string; key: string } | null>(null);
  const kind = action.kind;
  const lower =
    action.kind === "reverse" && action.entry.businessDate > min
      ? action.entry.businessDate
      : min;
  const needsDate = kind === "reverse" || kind === "receive";
  const needsReason = kind === "reverse" || kind === "void";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || conflicted) return;
    const form = new FormData(event.currentTarget);
    const date = String(form.get("businessDate") ?? "");
    const reason = String(form.get("reason") ?? "").trim();
    if (
      (needsDate && (!isBusinessDate(date) || date < lower || date > today)) ||
      (needsReason && !reason)
    ) {
      setError("Vui lòng điền ngày đang mở và lý do cho thao tác này.");
      return;
    }
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      if (action.kind === "close") {
        await financeApi.close(action.date);
        onSaved(action.date);
      } else if (action.kind === "void") {
        await financeApi.void(action.entry.id, action.entry.version, reason);
        onSaved(action.entry.businessDate);
      } else {
        last.current = requestFor(last.current, { date, reason }, () =>
          crypto.randomUUID(),
        );
        const saved =
          action.kind === "reverse"
            ? await financeApi.reverse(
                action.entry.id,
                date,
                reason,
                last.current.key,
              )
            : await financeApi.receiveSponsorship(
                action.contribution.id,
                date,
                last.current.key,
              );
        onSaved(saved.businessDate);
      }
    } catch (failure) {
      if (
        failure instanceof ApiError &&
        [
          "FINANCE_DATE_CLOSED",
          "FINANCE_VERSION_CONFLICT",
          "FINANCE_ENTRY_LOCKED",
          "FINANCE_NOT_REVERSIBLE",
          "FINANCE_SPONSORSHIP_ALREADY_RECEIVED",
        ].includes(failure.code ?? "")
      ) {
        if (
          kind === "void" ||
          (kind === "receive" &&
            failure.code === "FINANCE_SPONSORSHIP_ALREADY_RECEIVED")
        )
          setConflicted(true);
        onConflict?.();
      }
      setError(errorText(failure));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <FinanceDialog
      title={titles[kind]}
      onSubmit={submit}
      onClose={onClose}
      busy={busy}
      disabled={conflicted || (needsDate && lower > today)}
      confirm={
        kind === "close"
          ? "Chốt ngày"
          : kind === "receive"
            ? "Xác nhận đã nhận tiền"
            : titles[kind]
      }
      danger={kind === "void"}
    >
      <fieldset className={styles.fieldset} disabled={busy || conflicted}>
        {action.kind === "close" ? (
          <p>
            Chốt sổ ngày <strong>{financeDateLabel(action.date)}</strong>. Các
            phiếu trong ngày sẽ bị khóa sửa và hủy.
          </p>
        ) : action.kind === "receive" ? (
          <p>
            Xác nhận Hội đã thực nhận{" "}
            <strong>{vnd(action.contribution.amount)}</strong> cho khoản{" "}
            <strong>{action.contribution.title}</strong>.
          </p>
        ) : (
          <p>
            <strong>{action.entry.content}</strong> · {vnd(action.entry.amount)}
            <br />
            {action.kind === "reverse"
              ? "Phiếu đảo ghi số tiền ngược chiều vào ngày đang mở. Phiếu gốc vẫn được lưu."
              : "Phiếu sẽ được giữ trong lịch sử và loại khỏi số dư."}
          </p>
        )}
        {needsDate && (
          <label className="form-field">
            <span>
              {kind === "receive" ? "Ngày thực nhận" : "Ngày lập phiếu đảo"}
            </span>
            <input
              name="businessDate"
              type="date"
              min={lower}
              max={today}
              defaultValue={lower <= today ? today : ""}
              required
            />
          </label>
        )}
        {needsReason && (
          <label className="form-field">
            <span>Lý do</span>
            <textarea name="reason" rows={3} maxLength={1000} required />
          </label>
        )}
      </fieldset>
      {needsDate && lower > today && (
        <p className={styles.notice} role="status">
          Ngày hiện tại đã chốt. Hãy thực hiện vào ngày mở kế tiếp.
        </p>
      )}
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
    </FinanceDialog>
  );
}
