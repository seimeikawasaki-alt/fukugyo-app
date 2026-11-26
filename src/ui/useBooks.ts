import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type AppSettings } from '../db/db';
import { toJournals } from '../domain/journal';
import { yearJournals, profitLoss, balanceSheet, monthly } from '../domain/reports';
import { judgeReturnKind, blueDeduction } from '../domain/blueReturn';
import type { Entry } from '../domain/types';

export function useEntries(): Entry[] {
  return useLiveQuery(() => db.entries.toArray(), [], []);
}

export function useBooks(year: number, settings: AppSettings) {
  const entries = useEntries();
  return useMemo(() => {
    const all = toJournals(entries);
    const yj = yearJournals(all, year);
    const pl = profitLoss(yj);
    const bs = balanceSheet(yj);
    const kind = judgeReturnKind(year, settings.openDate, settings.applyDate);
    const method = settings.filingMethod === 'undecided' ? 'paper' : settings.filingMethod;
    const deduction = blueDeduction(year, kind.kind, method, pl.income);
    const yearEntries = entries.filter((e) => e.date.startsWith(`${year}-`));
    return {
      entries,
      yearEntries,
      journals: yj,
      pl,
      bs,
      kind,
      deduction,
      taxableIncome: Math.max(0, pl.income - deduction),
      monthly: monthly(all, year),
      unconfirmed: yearEntries.filter((e) => e.status === 'unconfirmed').length,
    };
  }, [entries, year, settings]);
}
