// Minimum viable rate and scope-creep reality calculator. Pure and deterministic.
//
// Take-home = (revenue - overhead) x (1 - set-aside), because tax falls on profit, not on revenue.
// So the revenue a month needs is  goal / (1 - set-aside) + overhead,  and the minimum hourly
// rate spreads that over the billable hours actually sold:
//   billable hours per month = billable hours per week x (52 - weeks off) / 12.
// Non-billable admin and marketing time does not change the minimum rate (nobody pays for it),
// but it does change what every hour you actually work is worth, which is what the
// minimum wage comparison uses.

const ceilCents = (x) => Math.ceil(x * 100 - 1e-7) / 100;
const roundCents = (x) => Math.round(x * 100) / 100;

export function computePricing(p) {
  const t = Math.max(0, (p.taxSetAsidePct || 0) / 100);
  const reserveInfeasible = t >= 1;
  const admin = Math.min(0.9, Math.max(0, (p.adminPct || 0) / 100));
  const weeks = Math.max(0, 52 - (p.weeksOff || 0));
  const billableMonth = ((p.billableHoursWeek || 0) * weeks) / 12;
  const totalMonth = billableMonth / (1 - admin);
  const overhead = p.overheadMonthly || 0;
  const revenueNeeded = reserveInfeasible ? null : (p.takeHomeGoal || 0) / (1 - t) + overhead;
  const valid = billableMonth > 0 && !reserveInfeasible;
  const minHourly = valid ? ceilCents(revenueNeeded / billableMonth) : null;
  const projectHours = p.projectHours || 0;
  const minProjectQuote = valid ? Math.ceil(minHourly * projectHours * (1 + (p.scopeBufferPct || 0) / 100) - 1e-7) : null;

  // What the current rate really pays per hour worked, after overhead, tax and admin time.
  // A loss is a loss in full: a tax reserve is never a negative tax credit or refund.
  const currentRevenue = (p.currentRate || 0) * billableMonth;
  const netBeforeTax = currentRevenue - overhead;
  const taxReserve = Math.max(0, netBeforeTax) * t;
  const currentTakeHome = netBeforeTax - taxReserve;
  const effectiveHourly = totalMonth > 0 ? currentTakeHome / totalMonth : 0;
  const minimumWage = p.minimumWage || 0;
  return {
    valid,
    reserveInfeasible,
    billableHoursMonth: roundCents(billableMonth),
    totalHoursMonth: roundCents(totalMonth),
    revenueNeeded: revenueNeeded === null ? null : roundCents(revenueNeeded),
    minHourly,
    minProjectQuote,
    currentTakeHome: roundCents(currentTakeHome),
    takeHomeGap: roundCents(currentTakeHome - (p.takeHomeGoal || 0)),
    effectiveHourly: roundCents(effectiveHourly),
    belowMinimumWage: valid && effectiveHourly < minimumWage,
    belowMinimumRate: valid && (p.currentRate || 0) < minHourly,
    minimumWage
  };
}

/** Quoted fee versus logged hours for each project, plus totals. */
export function analyzeProjects(projects, minHourly) {
  const rows = projects.map((pj) => {
    const quotedRate = pj.estHours > 0 ? pj.fee / pj.estHours : null;
    const effectiveRate = pj.actualHours > 0 ? pj.fee / pj.actualHours : null;
    const creepHours = pj.actualHours - pj.estHours;
    const creepPct = pj.estHours > 0 ? (creepHours / pj.estHours) * 100 : null;
    const creepCost = quotedRate !== null && creepHours > 0 ? creepHours * quotedRate : 0;
    return {
      name: pj.name,
      fee: pj.fee,
      estHours: pj.estHours,
      actualHours: pj.actualHours,
      quotedRate: quotedRate === null ? null : roundCents(quotedRate),
      effectiveRate: effectiveRate === null ? null : roundCents(effectiveRate),
      creepHours: roundCents(creepHours),
      creepPct: creepPct === null ? null : Math.round(creepPct * 10) / 10,
      creepCost: roundCents(creepCost),
      belowMinimum: effectiveRate !== null && minHourly !== null && effectiveRate < minHourly
    };
  });
  const fee = rows.reduce((a, r) => a + r.fee, 0);
  const est = rows.reduce((a, r) => a + r.estHours, 0);
  const act = rows.reduce((a, r) => a + r.actualHours, 0);
  return {
    rows,
    totals: {
      fee: roundCents(fee),
      estHours: roundCents(est),
      actualHours: roundCents(act),
      effectiveRate: act > 0 ? roundCents(fee / act) : null,
      creepHours: roundCents(act - est),
      creepCost: roundCents(rows.reduce((a, r) => a + r.creepCost, 0)),
      belowMinimumCount: rows.filter((r) => r.belowMinimum).length
    }
  };
}
