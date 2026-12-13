import { ListItem } from 'konsta/react';
import { formatPaise } from '../lib/money';
import { categoryEmoji, type Expense, type User } from '../types';
import { firstName } from './Avatar';
import { IconReceipt } from './Icons';

export function ExpenseRow({
  e,
  people,
  meId,
  onClick,
  showGroup,
}: {
  e: Expense;
  people: Map<string, User>;
  meId: string;
  onClick: () => void;
  showGroup?: string;
}) {
  const mine = e.expense_splits.find((s) => s.user_id === meId)?.owed_paise ?? 0;
  const lent = e.paid_by === meId ? e.amount_paise - mine : 0;
  const owe = e.paid_by !== meId ? mine : 0;
  const date = new Date(e.expense_date + 'T00:00:00');

  return (
    <ListItem
      link
      onClick={onClick}
      media={
        <div className="flex w-10 flex-col items-center text-center leading-none">
          <span className="text-[10px] font-medium uppercase opacity-55">{date.toLocaleString('en-IN', { month: 'short' })}</span>
          <span className="text-lg font-semibold">{date.getDate()}</span>
        </div>
      }
      title={
        <span className="flex items-center gap-1.5">
          <span aria-hidden>{categoryEmoji(e.category)}</span>
          <span className="truncate">{e.title}</span>
          {e.receipt_path && <IconReceipt size={15} className="shrink-0 opacity-50" aria-label="Has receipt" />}
        </span>
      }
      subtitle={
        showGroup ??
        `${firstName(people.get(e.paid_by), meId, e.paid_by)} paid ${formatPaise(e.amount_paise)}`
      }
      after={
        e.expense_splits.length === 0 ? (
          <span className="text-sm">{formatPaise(e.amount_paise)}</span>
        ) : lent > 0 ? (
          <span className="text-right text-xs leading-tight text-emerald-600 dark:text-emerald-400">
            you lent<br /><b className="text-sm">{formatPaise(lent)}</b>
          </span>
        ) : owe > 0 ? (
          <span className="text-right text-xs leading-tight text-orange-600 dark:text-orange-400">
            you borrowed<br /><b className="text-sm">{formatPaise(owe)}</b>
          </span>
        ) : (
          <span className="text-xs opacity-50">not involved</span>
        )
      }
    />
  );
}
