"use client";
import { useRef, useState } from "react";
import { ChartNoAxesColumn, ChevronDown } from "lucide-react";

type Report = {
  month: string;
  active: number;
  writes: number;
  blocked: number;
};
function parse(text: string, site: string): Report {
  const data = JSON.parse(text);
  if (
    !data ||
    Object.keys(data).sort().join(",") !==
      "active,blocked,client,format,month,writes" ||
    data.format !== "agent-usage-v1" ||
    data.client !== site ||
    typeof data.month !== "string" ||
    !/^\d{4}-(0[1-9]|1[012])$/.test(data.month) ||
    ![data.writes, data.blocked, data.active].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    data.active > data.writes ||
    (data.active === 0 && data.writes !== 0)
  )
    throw Error();
  return {
    month: data.month,
    active: data.active,
    writes: data.writes,
    blocked: data.blocked,
  };
}

export function UsageReport({ site }: { site: string }) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState(false);
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("INR");
  const counter = useRef(0);
  function clear() {
    counter.current++;
    setReport(null);
    setError(false);
    setPrice("");
  }
  async function load(file: File) {
    clear();
    const id = counter.current;
    try {
      if (file.size > 2048) throw Error();
      const result = parse(await file.text(), site);
      if (counter.current === id) setReport(result);
    } catch {
      if (counter.current === id) setError(true);
    }
  }
  const digits =
    report && /^(0|[1-9][0-9]{0,8})$/.test(price)
      ? (BigInt(report.writes) * BigInt(price)).toString().padStart(3, "0")
      : null;
  const unit = currency === "INR" ? "paise" : "cents";
  return (
    <details className="ws-report">
      <summary>
        <ChartNoAxesColumn aria-hidden="true" /> Monthly usage{" "}
        <ChevronDown aria-hidden="true" className="ml-auto" />
      </summary>
      <div className="mt-4 space-y-3">
        <p>
          Run this in your generated Next.js site. Use <code>src/app</code> if
          needed. Choose the JSON file below to view it in this browser. The
          file stays on this device.
        </p>
        <code className="block break-words rounded-lg bg-zinc-50 p-3 text-xs">
          node app/_agent/members.mjs report &gt; usage.json
        </code>
        <label htmlFor="site-usage">Website usage report</label>
        <input
          id="site-usage"
          type="file"
          accept="application/json,.json"
          onChange={(e) => {
            const input = e.currentTarget;
            const file = input.files?.[0];
            input.value = "";
            if (file) void load(file);
          }}
        />
        {error && (
          <p role="alert" className="text-red-800">
            Choose a monthly JSON report from this website. Check the client ID
            and report format.
          </p>
        )}
        {report && (
          <div>
            <div className="flex flex-wrap justify-between gap-2">
              <strong role="status">
                Imported totals · {report.month} UTC
              </strong>
              <button
                type="button"
                onClick={clear}
                className="text-sm underline underline-offset-4"
              >
                Clear report
              </button>
            </div>
            <dl
              aria-label="Monthly usage totals"
              className="my-4 grid gap-3 border-y border-zinc-200 py-4 sm:grid-cols-3"
            >
              {(
                [
                  ["Writing accounts", report.active],
                  ["Accepted writes", report.writes],
                  ["Blocked by limits", report.blocked],
                ] as const
              ).map(([name, value]) => (
                <div key={name} className="min-w-0">
                  <dt className="text-xs text-zinc-600">{name}</dt>
                  <dd className="mt-1 break-all text-xl font-semibold tabular-nums">
                    {value.toLocaleString("en-US")}
                  </dd>
                </div>
              ))}
            </dl>
            <p>
              Estimate the cost of accepted writes. This preview does not create
              an invoice or collect payment.
            </p>
            <div className="grid items-end gap-x-3 sm:grid-cols-[7rem_1fr]">
              <div>
                <label htmlFor="report-currency">Currency</label>
                <select
                  className="w-full rounded-lg border border-zinc-400 bg-white px-3 py-3"
                  value={currency}
                  onChange={(e) => {
                    setCurrency(e.target.value);
                    setPrice("");
                  }}
                  id="report-currency"
                >
                  <option>INR</option>
                  <option>USD</option>
                  <option>EUR</option>
                </select>
              </div>
              <div>
                <label htmlFor="report-price">Price per write ({unit})</label>
                <input
                  id="report-price"
                  value={price}
                  inputMode="numeric"
                  placeholder="Whole numbers"
                  maxLength={9}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </div>
            </div>
            <div
              className="mt-4 break-words text-sm font-semibold tabular-nums"
              aria-live="polite"
            >
              {digits
                ? "Estimated cost · " +
                  currency +
                  " " +
                  digits.slice(0, -2) +
                  "." +
                  digits.slice(-2)
                : price
                  ? "Enter a non-negative whole number with no leading zeros."
                  : ""}
            </div>
          </div>
        )}
        <a href="/docs#usage" className="text-sm underline underline-offset-4">
          Write limits and webhooks
        </a>
      </div>
    </details>
  );
}
