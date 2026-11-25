"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  financeCategories,
  financeDateLabel,
  financeMethods,
  financeTypes,
  integerVnd,
  isBusinessDate,
  requestFor,
  vnd,
  type FinanceType,
} from "@/lib/finance";
import {
  financeApi,
  type EntryInput,
  type Preview,
  type Transaction,
} from "@/services/api/financeApi";
import { ApiError } from "@/services/api/apiError";
import { errorText, FinanceDialog } from "./financeUi";
import styles from "./finance.module.css";

const maxAmount = 1_000_000_000_000;
const fileLimit = 1024 * 1024;
type DateBounds = { min: string; max: string; available: boolean };
const readFile = (file: File) =>
  new Promise<{ name: string; base64: string }>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve({ name: file.name, base64: String(reader.result).split(",")[1] });
    reader.onerror = () =>
      reject(new Error("Không đọc được chứng từ " + file.name + "."));
    reader.readAsDataURL(file);
  });

export default function FinanceEntryDialog({
  entry,
  date,
  initialType,
  bounds,
  onClose,
  onSaved,
  onConflict,
}: {
  entry?: Transaction;
  date: string;
  initialType?: FinanceType;
  bounds: DateBounds;
  onClose: () => void;
  onSaved: (saved: Transaction) => void;
  onConflict: () => void;
}) {
  const [businessDate, setBusinessDate] = useState(entry?.businessDate ?? date);
  const [type, setType] = useState<FinanceType>(
    entry?.type ?? initialType ?? "INCOME",
  );
  const [amountText, setAmountText] = useState(String(entry?.amount ?? ""));
  const [retained, setRetained] = useState(
    () => entry?.attachments.map((file) => file.id) ?? [],
  );
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [conflicted, setConflicted] = useState(false);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const last = useRef<{ fingerprint: string; key: string } | null>(null);
  const [quote, setQuote] = useState<{
    input: string;
    data?: Preview;
    error?: string;
  }>();
  const amount = integerVnd(amountText, 1, maxAmount);
  const validDate =
    bounds.available &&
    isBusinessDate(businessDate) &&
    businessDate >= bounds.min &&
    businessDate <= bounds.max;
  const input =
    !entry && validDate && amount !== null
      ? `${businessDate}/${type}/${amount}`
      : "";
  useEffect(() => {
    if (!input || amount === null) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void financeApi
        .preview({ businessDate, type, amount }, controller.signal)
        .then(
          (data) => {
            if (!controller.signal.aborted) setQuote({ input, data });
          },
          (failure: unknown) => {
            if (!controller.signal.aborted)
              setQuote({ input, error: errorText(failure) });
          },
        );
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [input, businessDate, type, amount]);
  const preview = input && quote?.input === input ? quote : undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || conflicted) return;
    const form = new FormData(event.currentTarget);
    const content = String(form.get("content") ?? "").trim();
    setError("");
    if (!validDate || amount === null || !content) {
      setError(
        "Chọn ngày đang mở, nhập số tiền VND nguyên dương và nội dung phiếu.",
      );
      return;
    }
    if (
      retained.length + pendingFiles.length > 3 ||
      pendingFiles.some(
        (file) =>
          !/\.(pdf|jpe?g|png|webp)$/i.test(file.name) ||
          !file.size ||
          file.size > fileLimit,
      ) ||
      pendingFiles.reduce((size, file) => size + file.size, 0) > 2 * fileLimit
    ) {
      setError(
        "Tối đa 3 chứng từ PDF/JPG/PNG/WebP, mỗi tệp 1 MiB và tổng tệp mới 2 MiB.",
      );
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      const payload: EntryInput = {
        businessDate,
        type,
        amount,
        content,
        category: form.get("category") as EntryInput["category"],
        paymentMethod: form.get("paymentMethod") as EntryInput["paymentMethod"],
        counterparty: String(form.get("counterparty") ?? "").trim(),
        referenceNo: String(form.get("referenceNo") ?? "").trim(),
        note: String(form.get("note") ?? "").trim(),
        attachments: await Promise.all(pendingFiles.map(readFile)),
      };
      let saved: Transaction;
      if (entry) {
        saved = await financeApi.update(entry.id, {
          ...payload,
          version: entry.version,
          retainAttachmentIds: retained,
        });
      } else {
        last.current = requestFor(last.current, payload, () =>
          crypto.randomUUID(),
        );
        saved = await financeApi.create(payload, last.current.key);
      }
      onSaved(saved);
    } catch (failure) {
      if (
        failure instanceof ApiError &&
        [
          "FINANCE_DATE_CLOSED",
          "FINANCE_ENTRY_LOCKED",
          "FINANCE_VERSION_CONFLICT",
        ].includes(failure.code ?? "")
      ) {
        if (entry) setConflicted(true);
        onConflict();
      }
      setError(errorText(failure));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <FinanceDialog
      title={`${entry ? "Sửa" : "Lập"} phiếu ${type === "INCOME" ? "thu" : "chi"}`}
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      disabled={
        conflicted ||
        !bounds.available ||
        Boolean(preview?.data && !preview.data.allowed)
      }
      confirm="Lưu phiếu"
    >
      <fieldset disabled={busy || conflicted} className={styles.fieldset}>
        <div className="form-grid">
          <label className="form-field">
            <span>Loại giao dịch</span>
            <select
              name="type"
              value={type}
              onChange={(event) => setType(event.target.value as FinanceType)}
            >
              {Object.entries(financeTypes).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Ngày phát sinh</span>
            <input
              name="businessDate"
              type="date"
              required
              min={bounds.min}
              max={bounds.max}
              value={businessDate}
              onChange={(event) => setBusinessDate(event.target.value)}
            />
          </label>
          <label className="form-field">
            <span>Số tiền (VND)</span>
            <input
              name="amount"
              inputMode="numeric"
              pattern="[0-9]+"
              maxLength={13}
              required
              value={amountText}
              onChange={(event) => setAmountText(event.target.value)}
            />
          </label>
          <label className="form-field">
            <span>Hình thức thanh toán</span>
            <select
              name="paymentMethod"
              defaultValue={entry?.paymentMethod ?? "BANK_TRANSFER"}
            >
              {Object.entries(financeMethods).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className={`form-field ${styles.span}`}>
            <span>Nội dung</span>
            <textarea
              name="content"
              required
              maxLength={1000}
              rows={3}
              placeholder={
                type === "EXPENSE"
                  ? "Ví dụ: Chi mua hoa tặng đơn vị A"
                  : "Ví dụ: Thu đóng góp hoạt động Hội"
              }
              defaultValue={entry?.content}
            />
          </label>
          <label className="form-field">
            <span>Danh mục</span>
            <select
              name="category"
              defaultValue={entry?.category ?? "ACTIVITY"}
            >
              {Object.entries(financeCategories).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>
              {type === "INCOME"
                ? "Người hoặc đơn vị nộp tiền"
                : "Người hoặc đơn vị nhận tiền"}
            </span>
            <input
              name="counterparty"
              placeholder={
                type === "EXPENSE" ? "Tên người hoặc đơn vị" : undefined
              }
              maxLength={250}
              defaultValue={entry?.counterparty}
            />
          </label>
          <label className="form-field">
            <span>Mã chứng từ</span>
            <input
              name="referenceNo"
              maxLength={250}
              defaultValue={entry?.referenceNo}
            />
          </label>
          <label className="form-field">
            <span>Tệp chứng từ</span>
            <input
              name="files"
              type="file"
              multiple
              accept=".pdf,.jpeg,.jpg,.png,.webp"
              onChange={(event) =>
                setPendingFiles(Array.from(event.target.files ?? []))
              }
            />
          </label>
          {entry?.attachments.length ? (
            <div className={styles.span}>
              <p>Giữ chứng từ đã lưu</p>
              <div className={styles.fileList}>
                {entry.attachments.map((file) => (
                  <label key={file.id} className={styles.check}>
                    <input
                      type="checkbox"
                      checked={retained.includes(file.id)}
                      onChange={(event) =>
                        setRetained((ids) =>
                          event.target.checked
                            ? [...ids, file.id]
                            : ids.filter((id) => id !== file.id),
                        )
                      }
                    />{" "}
                    {file.name}
                  </label>
                ))}
              </div>
            </div>
          ) : null}
          <label className={`form-field ${styles.span}`}>
            <span>Ghi chú</span>
            <textarea
              name="note"
              rows={2}
              maxLength={2000}
              defaultValue={entry?.note}
            />
          </label>
        </div>
      </fieldset>
      {input && (
        <div className={styles.preview} role="status">
          {!preview ? (
            "Đang lấy số dư dự kiến…"
          ) : preview.data ? (
            <>
              <strong>
                {vnd(preview.data.beforeBalance)} →{" "}
                {vnd(preview.data.afterBalance)}
              </strong>
              <span>Số dư cuối ngày trước và sau khi thêm phiếu</span>
              {!preview.data.allowed && (
                <span className={styles.expense}>
                  {preview.data.firstNegativeDate
                    ? `Thiếu quỹ vào ngày ${financeDateLabel(preview.data.firstNegativeDate)}.`
                    : "Dữ liệu vượt giới hạn số dư của sổ quỹ."}
                </span>
              )}
            </>
          ) : (
            <span>
              Không lấy được số dư dự kiến. {preview.error} Số dư sẽ được kiểm
              tra khi lưu.
            </span>
          )}
        </div>
      )}
      {error && (
        <p className="error-message" role="alert">
          {error}
          {conflicted
            ? " Dữ liệu đã được tải lại bên dưới. Đóng hộp thoại và mở lại phiếu để dùng phiên bản mới."
            : ""}
        </p>
      )}
    </FinanceDialog>
  );
}
