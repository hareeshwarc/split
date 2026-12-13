export type SplitType = 'equal' | 'exact' | 'percent' | 'shares' | 'itemized';

export interface User {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  upi_id: string | null;
}

export interface Group {
  id: string;
  name: string;
  invite_code: string;
  simplify_debts: boolean;
  created_by: string;
  created_at: string;
}

export interface Member {
  group_id: string;
  user_id: string;
  role: 'admin' | 'member';
  joined_at: string;
  user: User;
}

export interface ReceiptItem {
  name: string;
  quantity: number | null;
  amount_paise: number;
  claimed_by: string[];
}

export interface ExpenseSplit {
  id?: string;
  expense_id?: string;
  user_id: string;
  owed_paise: number;
  split_type: SplitType;
  split_value: number | null;
}

export interface Expense {
  id: string;
  group_id: string;
  paid_by: string;
  amount_paise: number;
  currency: string;
  title: string;
  category: string;
  expense_date: string;
  receipt_path: string | null;
  receipt_raw_text: string | null;
  receipt_items: ReceiptItem[] | null;
  created_by: string;
  created_at: string;
  expense_splits: ExpenseSplit[];
}

export interface Settlement {
  id: string;
  group_id: string;
  from_user: string;
  to_user: string;
  amount_paise: number;
  method: 'upi' | 'cash' | 'other' | 'import';
  created_by: string;
  created_at: string;
}

/** A directed debt: `from` owes `to` `amount` paise. */
export interface Transfer {
  from: string;
  to: string;
  amount: number;
}

export interface ParsedReceipt {
  merchant: string | null;
  total_amount: number | null;
  date: string | null;
  category: string;
  line_items: { name: string; quantity: number | null; amount: number }[];
  raw_text: string;
}

export const CATEGORIES: { id: string; label: string; emoji: string }[] = [
  { id: 'food', label: 'Food & drink', emoji: '🍽️' },
  { id: 'groceries', label: 'Groceries', emoji: '🛒' },
  { id: 'transport', label: 'Transport', emoji: '🚕' },
  { id: 'travel', label: 'Travel', emoji: '✈️' },
  { id: 'rent', label: 'Rent', emoji: '🏠' },
  { id: 'utilities', label: 'Utilities', emoji: '💡' },
  { id: 'entertainment', label: 'Entertainment', emoji: '🎬' },
  { id: 'shopping', label: 'Shopping', emoji: '🛍️' },
  { id: 'health', label: 'Health', emoji: '💊' },
  { id: 'general', label: 'General', emoji: '🧾' },
];

export const categoryEmoji = (id: string) => CATEGORIES.find((c) => c.id === id)?.emoji ?? '🧾';
