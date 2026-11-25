"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import {
  ArrowLeft,
  Download,
  History,
  LockKeyhole,
  Plus,
  RefreshCw,
} from "lucide-react";
import { ApiError } from "@/services/api/apiError";
import {
  financeApi,
  type AuditLog,
  type Transaction,
} from "@/services/api/financeApi";
import {
  financeCategories,
  financeDateLabel,
  financeDayHref,
  financeMethods,
  financeSources,
  financeTimestamp,
  financeTypes,
  transactionActions,
  vnd,
} from "@/lib/finance";
import type { FinanceAction } from "./FinanceActionDialog";
import {
  BalanceCards,
  CloseBadge,
  errorText,
  FinanceDialog,
  Notice,
  Pagination,
  saveDownload,
  useFinanceRequest,
} from "./financeUi";
import styles from "./finance.module.css";

type DayProps = {
  date: string;
  revision: number;
  canManage: boolean;
  hasOpenDate: boolean;
  onRefresh: () => void;
  onCreate: (date: string) => void;
  onEdit: (entry: Transaction) => void;
  onAction: (action: FinanceAction) => void;
};
export default function FinanceDay({
  date,
  revision,
  canManage,
  hasOpenDate,
  onRefresh,
  onCreate,
  onEdit,
  onAction,
}: DayProps) {
  const [page, setPage] = useState(1);
  const [audit, setAudit] = useState<Transaction>();
  const [download, setDownload] = useState<{ id: string; error?: string }>();
  const load = useCallback(
    (signal: AbortSignal) => financeApi.day(date, page, signal),
    [date, page],
  );
  const state = useFinanceRequest(load, true, revision);
  const day = state.data;
  const closed = day?.status === "CLOSED";
  async function getFile(id: string, fileId?: string, name?: string) {
    setDownload({ id });
    try {
      await saveDownload(
        () =>
          fileId
            ? financeApi.attachment(id, fileId)
            : financeApi.membershipProof(id),
        name ?? "minh-chung-hoi-phi",
      );
      setDownload(undefined);
    } catch (failure) {
      setDownload({
        id,
        error:
          failure instanceof ApiError && failure.statusCode === 404
            ? "Không tìm thấy chứng từ cho phiếu này."
            : errorText(failure),
      });
    }
  }
  return (
    <section className={styles.workspace} aria-label="Chi tiết ngày thu chi">
      <Link
        className={styles.backLink}
        href="/admin/fees?tab=history"
        prefetch={false}
      >
        <ArrowLeft size={16} aria-hidden="true" /> Lịch sử thu chi
      </Link>
      <div className={styles.sectionHeading}>
        <div>
          <h2>Chi tiết ngày {financeDateLabel(date)}</h2>
          {day && (
            <div className={styles.actions}>
              <CloseBadge closed={closed} />
              {day.closedAt && (
                <span className={styles.muted}>
                  Chốt lúc {financeTimestamp(day.closedAt)} · {day.closedBy}
                </span>
              )}
              {closed && !day.closedAt && (
                <span className={styles.muted}>
                  Ngày này nằm trước mốc chốt sổ.
                </span>
              )}
            </div>
          )}
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className="button button-secondary"
            onClick={onRefresh}
            disabled={state.loading}
          >
            <RefreshCw size={16} aria-hidden="true" /> Làm mới
          </button>
          {day && !closed && (
            <>
              {canManage && (
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => onAction({ kind: "close", date })}
                >
                  <LockKeyhole size={16} aria-hidden="true" /> Chốt ngày
                </button>
              )}
              <button
                type="button"
                className="button button-primary"
                onClick={() => onCreate(date)}
              >
                <Plus size={16} aria-hidden="true" /> Thêm phiếu
              </button>
            </>
          )}
        </div>
      </div>
      <Notice loading={state.loading} error={state.error} retry={onRefresh} />
      {day && (
        <>
          <BalanceCards totals={day} compact />
          <section className={styles.panel}>
            <div className={styles.panelHeading}>
              <h3>Phiếu thu chi</h3>
              <span className={styles.muted}>
                {day.transactionCount} phiếu đang ghi sổ
              </span>
            </div>
            {download?.error && (
              <p className="error-message" role="alert">
                {download.error}
              </p>
            )}
            {day.transactions.length ? (
              <div
                className={styles.tableWrap}
                role="region"
                aria-label="Bảng phiếu thu chi của ngày"
                tabIndex={0}
              >
                <table className={`${styles.table} ${styles.entryTable}`}>
                  <thead>
                    <tr>
                      <th scope="col">Phiếu / thời điểm</th>
                      <th scope="col">Loại</th>
                      <th scope="col">Nội dung / danh mục</th>
                      <th scope="col" className={styles.number}>
                        Số tiền
                      </th>
                      <th scope="col">Thanh toán / nguồn</th>
                      <th scope="col">Người tạo / chứng từ</th>
                      <th scope="col">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {day.transactions.map((entry) => {
                      const sourceId = entry.sourceId;
                      const actions = transactionActions(
                        entry,
                        day.status,
                        canManage,
                        hasOpenDate,
                      );
                      return (
                        <tr key={entry.id}>
                          <th scope="row">
                            <code title={entry.code}>{entry.code}</code>
                            <small>{financeTimestamp(entry.createdAt)}</small>
                          </th>
                          <td>
                            <span
                              className={
                                entry.type === "INCOME"
                                  ? styles.income
                                  : styles.expense
                              }
                            >
                              {financeTypes[entry.type]}
                            </span>
                            {entry.status === "VOIDED" && (
                              <small className={styles.expense}>Đã hủy</small>
                            )}
                          </td>
                          <td>
                            <strong>{entry.content}</strong>
                            <small>{financeCategories[entry.category]}</small>
                            {entry.counterparty && (
                              <small>{entry.counterparty}</small>
                            )}
                            {entry.note && <small>{entry.note}</small>}
                            {entry.reversal && (
                              <Link
                                className={styles.textLink}
                                href={financeDayHref(
                                  entry.reversal.businessDate,
                                )}
                                prefetch={false}
                              >
                                Phiếu đảo ngày{" "}
                                {financeDateLabel(entry.reversal.businessDate)}
                              </Link>
                            )}
                            {entry.reversalOf && (
                              <small>Đảo phiếu {entry.reversalOf}</small>
                            )}
                          </td>
                          <td
                            className={`${styles.number} ${entry.type === "INCOME" ? styles.income : styles.expense}`}
                          >
                            {vnd(entry.amount)}
                          </td>
                          <td>
                            {financeMethods[entry.paymentMethod]}
                            <small>{financeSources[entry.sourceType]}</small>
                          </td>
                          <td>
                            {entry.createdBy}
                            {entry.referenceNo && (
                              <small>{entry.referenceNo}</small>
                            )}
                            <div className={styles.fileList}>
                              {entry.attachments.map((file) => (
                                <button
                                  key={file.id}
                                  type="button"
                                  className={styles.textButton}
                                  disabled={!!download && !download.error}
                                  onClick={() =>
                                    void getFile(entry.id, file.id, file.name)
                                  }
                                >
                                  <Download size={14} aria-hidden="true" />{" "}
                                  {file.name}
                                </button>
                              ))}
                              {entry.sourceType === "MEMBERSHIP_FEE" &&
                                sourceId && (
                                  <button
                                    type="button"
                                    className={styles.textButton}
                                    disabled={!!download && !download.error}
                                    onClick={() => void getFile(sourceId)}
                                  >
                                    <Download size={14} aria-hidden="true" />{" "}
                                    Minh chứng hội phí
                                  </button>
                                )}
                            </div>
                          </td>
                          <td>
                            <div className={styles.rowActions}>
                              <button
                                type="button"
                                className={styles.textButton}
                                onClick={() => setAudit(entry)}
                                aria-label={`Lịch sử thay đổi phiếu ${entry.code}`}
                              >
                                <History size={15} aria-hidden="true" /> Lịch sử
                              </button>
                              {actions.editable && (
                                <>
                                  <button
                                    type="button"
                                    className={styles.textButton}
                                    onClick={() => onEdit(entry)}
                                  >
                                    Sửa
                                  </button>
                                  <button
                                    type="button"
                                    className={`${styles.textButton} ${styles.expense}`}
                                    onClick={() =>
                                      onAction({ kind: "void", entry })
                                    }
                                  >
                                    Hủy phiếu
                                  </button>
                                </>
                              )}
                              {actions.reversible && (
                                <button
                                  type="button"
                                  className={styles.textButton}
                                  onClick={() =>
                                    onAction({ kind: "reverse", entry })
                                  }
                                >
                                  Đảo phiếu
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <Notice empty="Ngày này chưa có phiếu thu chi." />
            )}
            <Pagination data={day.pagination} onPage={setPage} label="phiếu" />
          </section>
        </>
      )}
      {audit && (
        <AuditDialog entry={audit} onClose={() => setAudit(undefined)} />
      )}
    </section>
  );
}

const auditLabels: Record<string, string> = {
  CREATE: "Tạo phiếu",
  UPDATE: "Sửa phiếu",
  VOID: "Hủy phiếu",
  REVERSE: "Tạo phiếu đảo",
  REVERSED: "Đã đảo phiếu",
  SOURCE_RECEIVED: "Xác nhận thực nhận",
};
function AuditDialog({
  entry,
  onClose,
}: {
  entry: Transaction;
  onClose: () => void;
}) {
  const [page, setPage] = useState(1);
  const [downloadError, setDownloadError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    (signal: AbortSignal) => financeApi.audit(entry.id, page, signal),
    [entry.id, page],
  );
  const state = useFinanceRequest(load);
  async function getFile(fileId: string, name: string) {
    setBusy(true);
    setDownloadError("");
    try {
      await saveDownload(() => financeApi.attachment(entry.id, fileId), name);
    } catch (failure) {
      setDownloadError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }
  function snapshot(label: string, value: AuditLog["after"]) {
    if (!value) return null;
    if ("reversalId" in value) return <p>Phiếu đảo: {value.reversalId}</p>;
    return (
      <div>
        <strong>{label}</strong>
        <dl className={styles.snapshot}>
          <dt>Ngày phát sinh</dt>
          <dd>{financeDateLabel(value.businessDate)}</dd>
          <dt>Loại / số tiền</dt>
          <dd>
            {financeTypes[value.type]} · {vnd(value.amount)}
          </dd>
          <dt>Nội dung</dt>
          <dd>{value.content}</dd>
          <dt>Danh mục</dt>
          <dd>{financeCategories[value.category]}</dd>
          <dt>Hình thức</dt>
          <dd>{financeMethods[value.paymentMethod]}</dd>
          <dt>Người nộp / nhận</dt>
          <dd>{value.counterparty || "—"}</dd>
          <dt>Mã chứng từ</dt>
          <dd>{value.referenceNo || "—"}</dd>
          <dt>Ghi chú</dt>
          <dd>{value.note || "—"}</dd>
          <dt>Trạng thái / phiên bản</dt>
          <dd>
            {value.status === "VOIDED" ? "Đã hủy" : "Đang ghi sổ"} ·{" "}
            {value.version}
          </dd>
          {value.attachments?.length > 0 && (
            <>
              <dt>Chứng từ</dt>
              <dd className={styles.fileList}>
                {value.attachments.map((file) => (
                  <button
                    type="button"
                    key={file.id}
                    className={styles.textButton}
                    disabled={busy}
                    onClick={() => void getFile(file.id, file.name)}
                  >
                    {file.name}
                  </button>
                ))}
              </dd>
            </>
          )}
        </dl>
      </div>
    );
  }
  return (
    <FinanceDialog title="Lịch sử thay đổi phiếu" onClose={onClose} wide>
      <p className={styles.muted}>{entry.code}</p>
      {downloadError && (
        <p className="error-message" role="alert">
          {downloadError}
        </p>
      )}
      <Notice
        loading={state.loading}
        error={state.error}
        retry={state.reload}
        empty={
          state.data?.pagination.total === 0
            ? "Phiếu này chưa có lịch sử thay đổi."
            : undefined
        }
      />
      {state.data && (
        <>
          <ol className={styles.auditList}>
            {state.data.data.map((log) => (
              <li key={log.id}>
                <strong>{auditLabels[log.action] ?? log.action}</strong>
                <p className={styles.muted}>
                  {financeTimestamp(log.createdAt)} · {log.actorId}
                </p>
                {log.reason && <p>Lý do: {log.reason}</p>}
                <details>
                  <summary>Chi tiết thay đổi</summary>
                  <div className="form-grid">
                    {snapshot("Trước", log.before)}
                    {snapshot("Sau", log.after)}
                  </div>
                </details>
              </li>
            ))}
          </ol>
          <Pagination
            data={state.data.pagination}
            onPage={setPage}
            label="lần thay đổi"
          />
        </>
      )}
    </FinanceDialog>
  );
}
