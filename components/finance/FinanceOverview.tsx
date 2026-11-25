"use client";

import { useCallback, useState, type FormEvent } from "react";
import { RefreshCw, Wallet } from "lucide-react";
import { financeApi } from "@/services/api/financeApi";
import {
  financeCategories,
  initialRange,
  rangeError,
  vnd,
} from "@/lib/finance";
import {
  BalanceCards,
  DateFields,
  DatePeriod,
  Notice,
  useFinanceRequest,
} from "./financeUi";
import styles from "./finance.module.css";

export default function FinanceOverview({
  openingDate,
  today,
}: {
  openingDate: string;
  today: string;
}) {
  const [range, setRange] = useState(() => initialRange(today));
  const [validation, setValidation] = useState("");
  const load = useCallback(
    (signal: AbortSignal) => financeApi.summary(range, signal),
    [range],
  );
  const state = useFinanceRequest(load);
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = { from: String(form.get("from")), to: String(form.get("to")) };
    const message = rangeError(next, openingDate, today);
    setValidation(message);
    if (message) return;
    setRange(next);
  }
  return (
    <section className={styles.workspace} aria-label="Tổng quan thu chi">
      <div className={styles.sectionHeading}>
        <div>
          <h2>Tổng quan thu chi</h2>
          <p>Theo dõi số dư và các khoản thu, chi theo kỳ.</p>
        </div>
        <button
          className="button button-secondary"
          type="button"
          onClick={state.reload}
          disabled={state.loading}
        >
          <RefreshCw size={16} aria-hidden="true" /> Làm mới
        </button>
      </div>
      <form className={styles.filters} onSubmit={apply}>
        <DateFields {...range} today={today} />
        <button className="button button-primary" type="submit">
          Áp dụng
        </button>
      </form>
      {validation && (
        <p className="error-message" role="alert">
          {validation}
        </p>
      )}
      <Notice
        loading={state.loading}
        error={state.error}
        retry={state.reload}
      />
      {state.data && (
        <div className={styles.workspace}>
          <div className={styles.period}>
            <Wallet size={17} aria-hidden="true" /> Kỳ báo cáo{" "}
            <DatePeriod {...state.data} />
          </div>
          <BalanceCards totals={state.data} />
          <section className={styles.panel}>
            <div className={styles.panelHeading}>
              <h3>Thu chi theo danh mục</h3>
            </div>
            {state.data.breakdown.length ? (
              <div
                className={styles.tableWrap}
                tabIndex={0}
                role="region"
                aria-label="Bảng thu chi theo danh mục"
              >
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Danh mục</th>
                      <th scope="col" className={styles.number}>
                        Tổng thu
                      </th>
                      <th scope="col" className={styles.number}>
                        Tổng chi
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.data.breakdown.map((row) => (
                      <tr key={row.category}>
                        <th scope="row">{financeCategories[row.category]}</th>
                        <td className={`${styles.number} ${styles.income}`}>
                          {vnd(row.totalIncome)}
                        </td>
                        <td className={`${styles.number} ${styles.expense}`}>
                          {vnd(row.totalExpense)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Notice empty="Kỳ này chưa có khoản thu hoặc chi." />
            )}
          </section>
        </div>
      )}
    </section>
  );
}
