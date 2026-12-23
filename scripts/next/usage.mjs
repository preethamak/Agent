// Account-wide counters. Run the checks and the write in one BEGIN IMMEDIATE transaction.
export function prepareUsage(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS policies(
    account TEXT PRIMARY KEY REFERENCES accounts(id),
    per_minute INTEGER NOT NULL CHECK(per_minute>0),
    per_month INTEGER CHECK(per_month>0));
  CREATE TABLE IF NOT EXISTS monthly_usage(
    month TEXT NOT NULL, account TEXT NOT NULL REFERENCES accounts(id),
    writes INTEGER NOT NULL DEFAULT 0, blocked INTEGER NOT NULL DEFAULT 0,
    minute INTEGER NOT NULL DEFAULT 0, recent INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(month,account));`);
}

export const monthOf = (now) => new Date(now).toISOString().slice(0, 7);
const minuteMs = 60000;
const defaultLimit = 30;

function positive(value) {
  if (!/^[1-9][0-9]{0,8}$/.test(value))
    throw Error("Use positive whole numbers");
  return Number(value);
}

export function changeLimits(db, account, minute, month) {
  db.prepare(
    `INSERT INTO policies(account,per_minute,per_month) VALUES(?,?,?)
    ON CONFLICT(account) DO UPDATE SET per_minute=excluded.per_minute,per_month=excluded.per_month`,
  ).run(account, positive(minute), month === "off" ? null : positive(month));
}

export function policy(db, account) {
  return (
    db
      .prepare(
        "SELECT per_minute AS perMinute,per_month AS perMonth FROM policies WHERE account=?",
      )
      .get(account) ?? { perMinute: defaultLimit, perMonth: null }
  );
}

export function countWrite(db, account, now) {
  const month = monthOf(now);
  const minute = Math.floor(now / minuteMs);
  const limits = policy(db, account);
  const row = db
    .prepare("SELECT * FROM monthly_usage WHERE month=? AND account=?")
    .get(month, account);
  const recent = row?.minute === minute ? row.recent : 0;
  if (
    row &&
    ((limits.perMonth !== null && row.writes >= limits.perMonth) ||
      recent >= limits.perMinute)
  ) {
    const monthly = limits.perMonth !== null && row.writes >= limits.perMonth;
    const date = new Date(now);
    const until = monthly
      ? Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)
      : (minute + 1) * minuteMs;
    db.prepare(
      "UPDATE monthly_usage SET blocked=blocked+1 WHERE month=? AND account=?",
    ).run(month, account);
    return {
      period: monthly ? "month" : "minute",
      retry: Math.ceil((until - now) / 1000),
    };
  }
  db.prepare(
    `INSERT INTO monthly_usage(month,account,writes,minute,recent) VALUES(?,?,1,?,?)
    ON CONFLICT(month,account) DO UPDATE SET writes=writes+1,minute=excluded.minute,recent=excluded.recent`,
  ).run(month, account, minute, recent + 1);
  if (!row) {
    const date = new Date(now);
    db.prepare("DELETE FROM monthly_usage WHERE month < ?").run(
      monthOf(Date.UTC(date.getUTCFullYear() - 1, date.getUTCMonth(), 1)),
    );
  }
  return null;
}

// Only aggregate counts leave the server in a dashboard report.
export function report(db, client, month = monthOf(Date.now())) {
  if (!/^\d{4}-(0[1-9]|1[012])$/.test(month)) throw Error("Use YYYY-MM");
  const counts = db
    .prepare(
      `SELECT count(*) AS active,coalesce(sum(writes),0) AS writes,
    coalesce(sum(blocked),0) AS blocked FROM monthly_usage WHERE month=?`,
    )
    .get(month);
  return { format: "agent-usage-v1", client, month, ...counts };
}

// Cost modelling only. Keep money in integer minor units and never start a payment.
export function estimate(summary, currency, minorPerWrite) {
  if (
    !/^[A-Z]{3}$/.test(currency) ||
    !/^(0|[1-9][0-9]{0,8})$/.test(minorPerWrite)
  )
    throw Error("Invalid price");
  return {
    month: summary.month,
    currency,
    writes: summary.writes,
    minorPerWrite: Number(minorPerWrite),
    estimatedMinor: (BigInt(summary.writes) * BigInt(minorPerWrite)).toString(),
    charged: false,
  };
}
