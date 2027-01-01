import { NextRequest, NextResponse } from 'next/server';

import { hasPlanFeatureForUser } from '@/lib/plan-access';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

type ExportTransaction = {
  id: string;
  description: string;
  category: string;
  type: string;
  amount: number;
  currency: string;
  exchangeRate: number | null;
  amountBase: number | null;
  hasValidConversion: boolean;
  date: string;
  createdAt: string | null;
  accountLabel: string;
  reference: string;
  source: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isExportTransaction(
  value: unknown,
): value is ExportTransaction {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.description === 'string' &&
    typeof value.category === 'string' &&
    typeof value.type === 'string' &&
    typeof value.amount === 'number' &&
    Number.isFinite(value.amount) &&
    typeof value.currency === 'string' &&
    (value.exchangeRate === null ||
      (typeof value.exchangeRate === 'number' &&
        Number.isFinite(value.exchangeRate))) &&
    (value.amountBase === null ||
      (typeof value.amountBase === 'number' &&
        Number.isFinite(value.amountBase))) &&
    typeof value.hasValidConversion === 'boolean' &&
    typeof value.date === 'string' &&
    (value.createdAt === null || typeof value.createdAt === 'string') &&
    typeof value.accountLabel === 'string' &&
    typeof value.reference === 'string' &&
    typeof value.source === 'string'
  );
}

function csvCell(value: unknown, untrustedText = false): string {
  let text = String(value ?? '');
  if (untrustedText && /^[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

function formatTimestamp(value: string | null): string {
  if (!value) return '';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Lagos',
  }).format(date);
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Authentication required.' },
        { status: 401 },
      );
    }

    if (
      !(await hasPlanFeatureForUser(
        user.id,
        'financial_statement_exports',
      ))
    ) {
      return NextResponse.json(
        {
          error: 'Transaction exports require Borderless Pro.',
          upgradeRequired: true,
        },
        { status: 403 },
      );
    }

    const body = (await request.json()) as {
      transactions?: unknown;
    };
    if (
      !Array.isArray(body.transactions) ||
      body.transactions.length === 0 ||
      body.transactions.length > 5000 ||
      !body.transactions.every(isExportTransaction)
    ) {
      return NextResponse.json(
        { error: 'Select between 1 and 5,000 transactions to export.' },
        { status: 400 },
      );
    }

    const transactions = body.transactions;
    const headers = [
      'Transaction ID',
      'Description',
      'Category',
      'Type',
      'Amount',
      'Currency',
      'Exchange Rate (NGN per unit)',
      'Base Amount (NGN)',
      'Conversion Status',
      'Transaction Date',
      'Recorded At (Africa/Lagos)',
      'Account',
      'Reference',
      'Source',
    ];
    const rows = transactions.map((transaction) => [
      csvCell(transaction.id),
      csvCell(transaction.description, true),
      csvCell(transaction.category, true),
      csvCell(transaction.type),
      csvCell(transaction.amount),
      csvCell(transaction.currency),
      csvCell(transaction.exchangeRate ?? ''),
      csvCell(
        transaction.hasValidConversion && transaction.amountBase !== null
          ? transaction.amountBase
          : '',
      ),
      csvCell(
        transaction.hasValidConversion
          ? 'Converted'
          : 'Conversion not recorded',
      ),
      csvCell(transaction.date),
      csvCell(formatTimestamp(transaction.createdAt)),
      csvCell(transaction.accountLabel, true),
      csvCell(transaction.reference, true),
      csvCell(transaction.source, true),
    ]);
    const csv = [headers.map((value) => csvCell(value)), ...rows]
      .map((row) => row.join(','))
      .join('\r\n');
    const date = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Lagos',
    }).format(new Date());

    return new NextResponse(`\uFEFF${csv}`, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="monietar-transactions-${date}.csv"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    console.error('Transaction export failed:', error);
    return NextResponse.json(
      { error: 'Unable to export transactions.' },
      { status: 500 },
    );
  }
}
