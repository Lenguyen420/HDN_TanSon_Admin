"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState, type FormEvent } from "react";
import { Download, Eye, LockKeyhole, RefreshCw } from "lucide-react";
import {
  financeDateLabel,
  financeDayHref,
  financeTypes,
  initialRange,
  openDateRange,
  rangeError,
  vnd,
  type DayStatus,
  type FinanceType,
} from "@/lib/finance";
import {
  financeApi,
  type DailyFilters,
  type FinanceSettings,
  type Transaction,
} from "@/services/api/financeApi";
import FinanceDay from "./FinanceDay";
import FinanceEntryDialog from "./FinanceEntryDialog";
import FinanceActionDialog, { type FinanceAction } from "./FinanceActionDialog";
import {
  CloseBadge,
  DateFields,
  DatePeriod,
  errorText,
  NewEntryButtons,
  Notice,
  Pagination,
  saveDownload,
  useFinanceRequest,
} from "./financeUi";
import styles from "./finance.module.css";

export default function FinanceHistory({
  selectedDate,
  settings,
  today,
  canManage,
}: {
  selectedDate?: string;
  settings: FinanceSettings & { openingDate: string };
  today: string;
  canManage: boolean;
}) {
  const router = useRouter();
  const [latest, setLatest] = useState(settings);
  const [filters, setFilters] = useState<DailyFilters>(() => ({
    ...initialRange(today),
    type: "",
    q: "",
    status: "",
    includeEmpty: false,
  }));
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [validation, setValidation] = useState("");
  const [editor, setEditor] = useState<{
    date: string;
    type?: FinanceType;
    entry?: Transaction;
  }>();
  const [action, setAction] = useState<FinanceAction>();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [settingsError, setSettingsError] = useState("");
  const [saved, setSaved] = useState<{ date: string; label: string }>();
  const load = useCallback(
    (signal: AbortSignal) => financeApi.daily(filters, page, signal),
    [filters, page],
  );
  const state = useFinanceRequest(load, !selectedDate, revision);
  const bounds = openDateRange(latest.openingDate, latest.closedThrough, today);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const range = {
      from: String(form.get("from")),
      to: String(form.get("to")),
    };
    const message = rangeError(range, settings.openingDate, today, 366);
    setValidation(message);
    if (message) return;
    setFilters({
      ...range,
      type: (form.get("type") ?? "") as FinanceType | "",
      q: String(form.get("q") ?? "").trim(),
      status: (form.get("status") ?? "") as DayStatus | "",
      includeEmpty: form.get("includeEmpty") === "on",
    });
    setExportError("");
    setPage(1);
  }
  function refresh() {
    setRevision((n) => n + 1);
    void financeApi.settings().then(
      (value) => {
        if (value.initialized && value.openingDate) {
          const openingDate = value.openingDate;
          setLatest((current) =>
            (current.closedThrough ?? "") > (value.closedThrough ?? "")
              ? current
              : { ...value, openingDate },
          );
          setSettingsError("");
        }
      },
      (failure: unknown) => setSettingsError(errorText(failure)),
    );
  }
  function mutationSaved(date: string, label: string) {
    setEditor(undefined);
    setAction(undefined);
    setSaved({ date, label });
    setPage(1);
    refresh();
    if (selectedDate && selectedDate !== date)
      router.push(financeDayHref(date), { scroll: false });
  }
  async function exportReport() {
    if (exporting) return;
    setExporting(true);
    setExportError("");
    const range = { from: filters.from, to: filters.to };
    try {
      await saveDownload(
        () => financeApi.export(range),
        `thu-chi-${range.from}-${range.to}.xlsx`,
      );
    } catch (failure) {
      setExportError(errorText(failure));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className={styles.workspace}>
      {saved && (
        <div className={styles.success} role="status">
          {saved.label}
          {!selectedDate && (
            <Link
              className={styles.textLink}
              href={financeDayHref(saved.date)}
              prefetch={false}
            >
              Xem ngày {financeDateLabel(saved.date)}
            </Link>
          )}
        </div>
      )}
      {settingsError && <Notice error={settingsError} retry={refresh} />}
      {selectedDate ? (
        <FinanceDay
          key={selectedDate}
          date={selectedDate}
          revision={revision}
          canManage={canManage}
          hasOpenDate={bounds.available}
          onRefresh={refresh}
          onCreate={(date, type) => setEditor({ date, type })}
          onEdit={(entry) => setEditor({ date: entry.businessDate, entry })}
          onAction={setAction}
        />
      ) : (
        <>
          <section className={styles.workspace} aria-label="Lịch sử thu chi">
            <div className={styles.sectionHeading}>
              <div>
                <h2>Lịch sử thu chi</h2>
                <p>Số dư cuối ngày tự chuyển thành số dư đầu ngày tiếp theo.</p>
              </div>
              <div className={styles.actions}>
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={refresh}
                  disabled={state.loading}
                >
                  <RefreshCw size={16} aria-hidden="true" /> Làm mới
                </button>
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => void exportReport()}
                  disabled={exporting || state.loading || !state.data}
                  title="Xuất tất cả phiếu trong kỳ đã áp dụng, gồm cả phiếu hủy"
                >
                  <Download size={16} aria-hidden="true" />{" "}
                  {exporting ? "Đang xuất…" : "Xuất Excel"}
                </button>
                <NewEntryButtons
                  onCreate={(type) => setEditor({ date: today, type })}
                  disabled={!bounds.available}
                />
              </div>
            </div>
            {!bounds.available && (
              <p className={styles.notice}>
                Hôm nay đã chốt sổ. Có thể tạo phiếu từ ngày{" "}
                {financeDateLabel(bounds.min)}.
              </p>
            )}
            <form className={styles.filters} onSubmit={apply}>
              <DateFields {...filters} today={today} />
              <label className="form-field">
                <span>Loại giao dịch</span>
                <select name="type" defaultValue={filters.type}>
                  <option value="">Tất cả</option>
                  {Object.entries(financeTypes).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                <span>Trạng thái chốt</span>
                <select name="status" defaultValue={filters.status}>
                  <option value="">Tất cả</option>
                  <option value="OPEN">Chưa chốt</option>
                  <option value="CLOSED">Đã chốt</option>
                </select>
              </label>
              <label className={`form-field ${styles.search}`}>
                <span>Tìm nội dung</span>
                <input
                  name="q"
                  defaultValue={filters.q}
                  maxLength={200}
                  placeholder="Nhập nội dung phiếu"
                />
              </label>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  name="includeEmpty"
                  defaultChecked={filters.includeEmpty}
                />{" "}
                Hiển thị ngày trống
              </label>
              <button className="button button-primary" type="submit">
                Áp dụng
              </button>
            </form>
            {(validation || exportError) && (
              <p role="alert" className="error-message">
                {validation || exportError}
              </p>
            )}
            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <h3>Sổ quỹ theo ngày</h3>
                {state.data && (
                  <span className={styles.muted}>
                    <DatePeriod {...state.data} />
                  </span>
                )}
              </div>
              <Notice
                loading={state.loading}
                error={state.error}
                retry={state.reload}
                empty={
                  state.data?.data.length === 0
                    ? "Không có ngày nào phù hợp với bộ lọc."
                    : undefined
                }
              />
              {state.data?.data.length ? (
                <div
                  className={styles.tableWrap}
                  role="region"
                  aria-label="Bảng lịch sử thu chi"
                  tabIndex={0}
                >
                  <table className={`${styles.table} ${styles.dailyTable}`}>
                    <thead>
                      <tr>
                        <th scope="col">Ngày</th>
                        <th scope="col" className={styles.number}>
                          Số dư đầu kỳ
                        </th>
                        <th scope="col" className={styles.number}>
                          Thu
                        </th>
                        <th scope="col" className={styles.number}>
                          Chi
                        </th>
                        <th scope="col">Nội dung</th>
                        <th scope="col" className={styles.number}>
                          Số dư cuối kỳ
                        </th>
                        <th scope="col">Trạng thái</th>
                        <th scope="col">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.data.data.map((day) => (
                        <tr key={day.businessDate}>
                          <th scope="row">
                            {financeDateLabel(day.businessDate)}
                          </th>
                          <td className={styles.number}>
                            {vnd(day.openingBalance)}
                          </td>
                          <td className={`${styles.number} ${styles.income}`}>
                            {vnd(day.totalIncome)}
                          </td>
                          <td className={`${styles.number} ${styles.expense}`}>
                            {vnd(day.totalExpense)}
                          </td>
                          <td className={styles.content}>
                            {day.contentSummary || "—"}
                            <small>
                              {day.matchingTransactionCount} phiếu ghi sổ
                              {day.matchingTransactionCount !==
                              day.transactionCount
                                ? " khớp bộ lọc"
                                : ""}
                            </small>
                          </td>
                          <td className={`${styles.number} ${styles.balance}`}>
                            {vnd(day.closingBalance)}
                          </td>
                          <td>
                            <CloseBadge closed={day.status === "CLOSED"} />
                          </td>
                          <td>
                            <div className={styles.rowActions}>
                              <Link
                                href={financeDayHref(day.businessDate)}
                                className={styles.textLink}
                                prefetch={false}
                                aria-label={`Xem ngày ${financeDateLabel(day.businessDate)}`}
                              >
                                <Eye size={15} aria-hidden="true" /> Xem
                              </Link>
                              {day.status === "OPEN" && (
                                <>
                                  <NewEntryButtons
                                    compact
                                    onCreate={(type) =>
                                      setEditor({
                                        date: day.businessDate,
                                        type,
                                      })
                                    }
                                  />
                                  {canManage && (
                                    <button
                                      className={styles.textButton}
                                      type="button"
                                      onClick={() =>
                                        setAction({
                                          kind: "close",
                                          date: day.businessDate,
                                        })
                                      }
                                    >
                                      <LockKeyhole
                                        size={13}
                                        aria-hidden="true"
                                      />{" "}
                                      Chốt
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              {state.data && (
                <Pagination
                  data={state.data.pagination}
                  onPage={setPage}
                  label="ngày"
                />
              )}
            </section>
          </section>
          <PendingReceipts revision={revision} />
        </>
      )}
      {editor && (
        <FinanceEntryDialog
          date={editor.date}
          entry={editor.entry}
          initialType={editor.type}
          bounds={bounds}
          onClose={() => setEditor(undefined)}
          onConflict={refresh}
          onSaved={(entry) =>
            mutationSaved(
              entry.businessDate,
              entry.type === "EXPENSE"
                ? "Đã lưu phiếu chi."
                : "Đã lưu phiếu thu.",
            )
          }
        />
      )}
      {action && (
        <FinanceActionDialog
          action={action}
          min={bounds.min}
          today={today}
          onClose={() => setAction(undefined)}
          onConflict={refresh}
          onSaved={(date) =>
            mutationSaved(
              date,
              action.kind === "close"
                ? "Đã chốt sổ ngày."
                : action.kind === "void"
                  ? "Đã hủy phiếu."
                  : "Đã lập phiếu đảo.",
            )
          }
        />
      )}
    </div>
  );
}

function PendingReceipts({ revision }: { revision: number }) {
  const [page, setPage] = useState(1);
  const load = useCallback(
    (signal: AbortSignal) => financeApi.pendingReceipts(page, signal),
    [page],
  );
  const state = useFinanceRequest(load, true, revision);
  if (!state.error && !state.data?.pagination.total && page === 1) return null;
  return (
    <section className={styles.panel}>
      <div className={styles.panelHeading}>
        <h3>Hội phí chờ ghi sổ</h3>
      </div>
      <Notice
        loading={state.loading}
        error={state.error}
        retry={state.reload}
      />
      {state.data && (
        <>
          <div
            className={styles.tableWrap}
            role="region"
            aria-label="Khoản hội phí chờ ghi sổ"
            tabIndex={0}
          >
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Mã tham chiếu</th>
                  <th scope="col">Thực nhận</th>
                  <th scope="col">Ngày ghi sổ</th>
                  <th scope="col" className={styles.number}>
                    Số tiền
                  </th>
                </tr>
              </thead>
              <tbody>
                {state.data.data.map((item) => (
                  <tr key={item.id}>
                    <th scope="row">{item.referenceNo}</th>
                    <td>{financeDateLabel(item.receivedOn)}</td>
                    <td>{financeDateLabel(item.postOn)}</td>
                    <td className={`${styles.number} ${styles.income}`}>
                      {vnd(item.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            data={state.data.pagination}
            onPage={setPage}
            label="khoản chờ"
          />
        </>
      )}
    </section>
  );
}
