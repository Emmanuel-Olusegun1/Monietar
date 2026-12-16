
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createClient as createServerSupabaseClient } from '@/lib/supabase/server';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as pdfjsWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import * as XLSX from 'xlsx';

export const runtime = 'nodejs';
export const maxDuration = 60;

type TransactionType = 'income' | 'expense';

type ParsedTransaction = {
  type: TransactionType;
  amount: number;
  date: string;
  description: string;
  reference: string | null;
};

type PdfItem = {
  str: string;
  x: number;
  y: number;
  width: number;
};

type PdfRow = {
  items: PdfItem[];
  text: string;
};

const createSupabaseAdmin = () => {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    throw new Error('Supabase service role key is not configured.');
  }

  return createClient(supabaseUrl, serviceKey, {
    auth: {
      persistSession: false,
    },
  });
};

function normalizeHeader(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function normalizeCell(value: unknown): string {
  if (value === null || value === undefined) return '';

  return String(value)
    .replace(/\u00a0/g, ' ')
    .trim();
}

function isEmptyAmount(value: string) {
  const normalized = value.trim().toLowerCase();

  return (
    !normalized ||
    normalized === '--' ||
    normalized === '-' ||
    normalized === '—' ||
    normalized === '–' ||
    normalized === 'n/a' ||
    normalized === 'na'
  );
}

function parseDecimal(value: string | null | undefined): number | null {
  if (value === null || value === undefined) return null;

  let cleaned = value
    .trim()
    .replace(/[\u00a0\s]/g, '')
    .replace(/[₦$€£]/g, '');

  if (isEmptyAmount(cleaned)) return null;

  const isNegative = /^\(.*\)$/.test(cleaned);

  cleaned = cleaned
    .replace(/[()]/g, '')
    .replace(/,/g, '');

  if (!/^[+-]?\d+(\.\d+)?$/.test(cleaned)) {
    return null;
  }

  const parsed = Number(cleaned);

  if (!Number.isFinite(parsed)) return null;

  return isNegative ? -Math.abs(parsed) : parsed;
}

function parseDateValue(value: string | null | undefined): string | null {
  if (!value) return null;

  const raw = value.trim();

  if (!raw) return null;

  // ISO dates and timestamps.
  const isoMatch = raw.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})/
  );

  if (isoMatch) {
    return makeValidDate(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3])
    );
  }

  // DD/MM/YYYY or DD-MM-YYYY.
  const numericMatch = raw.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/
  );

  if (numericMatch) {
    let year = Number(numericMatch[3]);

    if (year < 100) {
      year += year < 50 ? 2000 : 1900;
    }

    return makeValidDate(
      year,
      Number(numericMatch[2]),
      Number(numericMatch[1])
    );
  }

  // DD Mon YYYY, including a date followed by a time.
  const monthNames: Record<string, number> = {
    jan: 1,
    january: 1,
    feb: 2,
    february: 2,
    mar: 3,
    march: 3,
    apr: 4,
    april: 4,
    may: 5,
    jun: 6,
    june: 6,
    jul: 7,
    july: 7,
    aug: 8,
    august: 8,
    sep: 9,
    sept: 9,
    september: 9,
    oct: 10,
    october: 10,
    nov: 11,
    november: 11,
    dec: 12,
    december: 12,
  };

  const namedMatch = raw.match(
    /^(\d{1,2})[\s,-]+([A-Za-z]{3,9})[\s,-]+(\d{4})/
  );

  if (namedMatch) {
    const month = monthNames[namedMatch[2].toLowerCase()];

    if (!month) return null;

    return makeValidDate(
      Number(namedMatch[3]),
      month,
      Number(namedMatch[1])
    );
  }

  return null;
}

function makeValidDate(
  year: number,
  month: number,
  day: number
): string | null {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return [
    year,
    String(month).padStart(2, '0'),
    String(day).padStart(2, '0'),
  ].join('-');
}

function parseAmountFromColumns(
  debitValue: string,
  creditValue: string,
  amountValue = '',
  typeValue = ''
): { amount: number; type: TransactionType } | null {
  const debit = parseDecimal(debitValue);
  const credit = parseDecimal(creditValue);

  // Both columns containing amounts is ambiguous.
  if (debit !== null && credit !== null) {
    return null;
  }

  if (debit !== null && debit !== 0) {
    return {
      amount: Math.abs(debit),
      type: 'expense',
    };
  }

  if (credit !== null && credit !== 0) {
    return {
      amount: Math.abs(credit),
      type: 'income',
    };
  }

  const amount = parseDecimal(amountValue);

  if (amount === null || amount === 0) return null;

  const normalizedType = typeValue.toLowerCase();

  if (/debit|withdrawal|payment|expense|outflow|transferout|\bdr\b/.test(normalizedType)) {
    return {
      amount: Math.abs(amount),
      type: 'expense',
    };
  }

  if (/credit|deposit|income|inflow|transferin|\bcr\b/.test(normalizedType)) {
    return {
      amount: Math.abs(amount),
      type: 'income',
    };
  }

  if (amount < 0) {
    return {
      amount: Math.abs(amount),
      type: 'expense',
    };
  }

  // A positive amount without a direction is not safe to classify.
  return null;
}

function createTransaction(
  dateValue: string,
  descriptionValue: string,
  amountResult: { amount: number; type: TransactionType },
  referenceValue = ''
): ParsedTransaction | null {
  const date = parseDateValue(dateValue);

  if (!date || !Number.isFinite(amountResult.amount) || amountResult.amount <= 0) {
    return null;
  }

  return {
    type: amountResult.type,
    amount: amountResult.amount,
    date,
    description:
      descriptionValue.trim().slice(0, 180) || 'Imported transaction',
    reference: referenceValue.trim()
      ? referenceValue.trim().slice(0, 120)
      : null,
  };
}

/* -------------------------------------------------------------------------- */
/* CSV AND SPREADSHEET PARSING                                                 */
/* -------------------------------------------------------------------------- */

function findHeaderIndex(
  headers: string[],
  candidates: string[]
): number {
  return headers.findIndex((header) => candidates.includes(header));
}

function parseTabularStatement(
  rows: unknown[][]
): ParsedTransaction[] {
  if (!rows.length) return [];

  const headerCandidates = {
    date: [
      'date',
      'transtime',
      'transactiontime',
      'transactiondate',
      'posteddate',
      'valuedate',
      'dateoftransaction',
      'operationdate',
      'dateposted',
    ],
    description: [
      'description',
      'narration',
      'details',
      'memo',
      'transaction',
      'particulars',
      'label',
    ],
    debit: [
      'debit',
      'withdrawal',
      'outflow',
      'debitamount',
      'amountdebit',
    ],
    credit: [
      'credit',
      'deposit',
      'inflow',
      'creditamount',
      'amountcredit',
    ],
    amount: [
      'amount',
      'total',
      'transactionamount',
      'netamount',
      'value',
    ],
    type: [
      'type',
      'transactiontype',
      'entrytype',
      'direction',
    ],
    reference: [
      'reference',
      'ref',
      'transactionref',
      'transactionreference',
      'id',
      'checknumber',
    ],
  };

  const headerRowIndex = rows.findIndex((row) => {
    const headers = row.map((cell) =>
      normalizeHeader(normalizeCell(cell))
    );

    const dateIndex = findHeaderIndex(headers, headerCandidates.date);
    const descriptionIndex = findHeaderIndex(
      headers,
      headerCandidates.description
    );

    const hasAmount =
      findHeaderIndex(headers, headerCandidates.debit) >= 0 ||
      findHeaderIndex(headers, headerCandidates.credit) >= 0 ||
      findHeaderIndex(headers, headerCandidates.amount) >= 0;

    return dateIndex >= 0 && descriptionIndex >= 0 && hasAmount;
  });

  if (headerRowIndex < 0) return [];

  const headers = rows[headerRowIndex].map((cell) =>
    normalizeHeader(normalizeCell(cell))
  );

  const dateIndex = findHeaderIndex(headers, headerCandidates.date);
  const descriptionIndex = findHeaderIndex(
    headers,
    headerCandidates.description
  );
  const debitIndex = findHeaderIndex(headers, headerCandidates.debit);
  const creditIndex = findHeaderIndex(headers, headerCandidates.credit);
  const amountIndex = findHeaderIndex(headers, headerCandidates.amount);
  const typeIndex = findHeaderIndex(headers, headerCandidates.type);
  const referenceIndex = findHeaderIndex(
    headers,
    headerCandidates.reference
  );

  const parsed: ParsedTransaction[] = [];

  for (
    let rowIndex = headerRowIndex + 1;
    rowIndex < rows.length;
    rowIndex += 1
  ) {
    const row = rows[rowIndex];

    const dateValue = normalizeCell(row[dateIndex]);
    const description = normalizeCell(row[descriptionIndex]);
    const debitValue =
      debitIndex >= 0 ? normalizeCell(row[debitIndex]) : '';
    const creditValue =
      creditIndex >= 0 ? normalizeCell(row[creditIndex]) : '';
    const amountValue =
      amountIndex >= 0 ? normalizeCell(row[amountIndex]) : '';
    const typeValue =
      typeIndex >= 0 ? normalizeCell(row[typeIndex]) : '';
    const referenceValue =
      referenceIndex >= 0 ? normalizeCell(row[referenceIndex]) : '';

    const amountResult = parseAmountFromColumns(
      debitValue,
      creditValue,
      amountValue,
      typeValue
    );

    if (!amountResult) continue;

    const transaction = createTransaction(
      dateValue,
      description,
      amountResult,
      referenceValue
    );

    if (transaction) parsed.push(transaction);
  }

  return parsed;
}

async function extractTabularRows(file: File): Promise<unknown[][]> {
  const buffer = await file.arrayBuffer();

  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellDates: false,
    raw: false,
  });

  const rows: unknown[][] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];

    const sheetRows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: '',
      raw: false,
    }) as unknown[][];

    if (sheetRows.length) {
      rows.push(...sheetRows);
    }
  }

  return rows;
}

/* -------------------------------------------------------------------------- */
/* PDF EXTRACTION                                                              */
/* -------------------------------------------------------------------------- */

class PdfPasswordRequiredError extends Error {
  code = 'PDF_PASSWORD_REQUIRED';
}

class PdfPasswordIncorrectError extends Error {
  code = 'PDF_PASSWORD_INCORRECT';
}

async function extractPdfPages(
  file: File,
  password?: string
): Promise<PdfRow[][]> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  const pdfjsGlobal = globalThis as typeof globalThis & {
    pdfjsWorker?: typeof pdfjsWorker;
  };

  pdfjsGlobal.pdfjsWorker = pdfjsWorker;

  try {
    const pdf = await pdfjsLib.getDocument({
      data: bytes,
      ...(password ? { password } : {}),
    }).promise;

    const pages: PdfRow[][] = [];

    for (
      let pageNumber = 1;
      pageNumber <= pdf.numPages;
      pageNumber += 1
    ) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();

      const items: PdfItem[] = content.items
        .filter((item): item is typeof item & { str: string; transform: number[]; width: number } =>
          'str' in item && Boolean(item.str?.trim()) && 'transform' in item
        )
        .map((item) => ({
          str: item.str,
          x: item.transform[4],
          y: item.transform[5],
          width: item.width || 0,
        }));

      // PDF text coordinates use a bottom-left origin.
      // Group items by their vertical position.
      items.sort((a, b) => {
        if (Math.abs(b.y - a.y) > 2.5) return b.y - a.y;
        return a.x - b.x;
      });

      const groupedRows: PdfRow[] = [];

      for (const item of items) {
        let row = groupedRows.find(
          (candidate) =>
            candidate.items.length > 0 &&
            Math.abs(candidate.items[0].y - item.y) <= 2.5
        );

        if (!row) {
          row = {
            items: [],
            text: '',
          };

          groupedRows.push(row);
        }

        row.items.push(item);
      }

      for (const row of groupedRows) {
        row.items.sort((a, b) => a.x - b.x);
        row.text = row.items.map((item) => item.str).join(' ').trim();
      }

      pages.push(groupedRows);
    }

    return pages;
  } catch (error) {
    const pdfError = error as { code?: number; name?: string };

    if (pdfError.code === 1 || pdfError.name === 'PasswordException') {
      if (password) {
        throw new PdfPasswordIncorrectError(
          'The PDF password is incorrect.'
        );
      }

      throw new PdfPasswordRequiredError(
        'This PDF is password protected.'
      );
    }

    throw error;
  }
}

/* -------------------------------------------------------------------------- */
/* OPay PDF TABLE PARSING                                                      */
/* -------------------------------------------------------------------------- */

type PdfColumn = {
  name: string;
  x: number;
};

function findPdfColumnAnchors(row: PdfRow): PdfColumn[] {
  const columns: PdfColumn[] = [];

  for (const item of row.items) {
    const value = normalizeHeader(item.str);

    if (
      value.includes('transtime') ||
      value === 'transactiontime'
    ) {
      columns.push({ name: 'date', x: item.x });
    } else if (value === 'description' || value === 'narration') {
      columns.push({ name: 'description', x: item.x });
    } else if (value.startsWith('debit')) {
      columns.push({ name: 'debit', x: item.x });
    } else if (value.startsWith('credit')) {
      columns.push({ name: 'credit', x: item.x });
    } else if (value.startsWith('balanceafter')) {
      columns.push({ name: 'balance', x: item.x });
    } else if (
      value.includes('transactionreference') ||
      value === 'reference'
    ) {
      columns.push({ name: 'reference', x: item.x });
    }
  }

  return columns.sort((a, b) => a.x - b.x);
}

function assignPdfRowToColumns(
  row: PdfRow,
  columns: PdfColumn[]
): Record<string, string> {
  const result: Record<string, string> = {};

  for (const column of columns) {
    result[column.name] = '';
  }

  for (const item of row.items) {
    const nearest = columns.reduce<PdfColumn | null>(
      (best, candidate) => {
        if (!best) return candidate;

        return Math.abs(candidate.x - item.x) <
          Math.abs(best.x - item.x)
          ? candidate
          : best;
      },
      null
    );

    if (!nearest) continue;

    result[nearest.name] = [
      result[nearest.name],
      item.str,
    ]
      .filter(Boolean)
      .join(' ')
      .trim();
  }

  return result;
}

function isOpayHeader(row: PdfRow): boolean {
  const normalized = normalizeHeader(row.text);

  return (
    normalized.includes('transtime') &&
    normalized.includes('description') &&
    normalized.includes('debit') &&
    normalized.includes('credit') &&
    normalized.includes('balanceafter')
  );
}

function parseOpayPdf(
  pages: PdfRow[][]
): ParsedTransaction[] {
  const parsed: ParsedTransaction[] = [];

  let currentColumns: PdfColumn[] = [];
  let currentSection: 'wallet' | 'savings' | 'unknown' = 'unknown';

  for (const pageRows of pages) {
    for (const row of pageRows) {
      const normalizedText = normalizeHeader(row.text);

      // Keep the primary wallet section separate from savings.
      if (normalizedText.includes('walletaccount')) {
        currentSection = 'wallet';
        currentColumns = [];
        continue;
      }

      if (normalizedText.includes('savingsaccount')) {
        currentSection = 'savings';
        currentColumns = [];
        continue;
      }

      if (isOpayHeader(row)) {
        currentColumns = findPdfColumnAnchors(row);
        continue;
      }

      if (!currentColumns.length) continue;

      // Do not combine a separate savings account with the wallet.
      if (currentSection === 'savings') continue;

      const cells = assignPdfRowToColumns(row, currentColumns);

      const dateValue = cells.date || '';
      const description = cells.description || '';
      const debitValue = cells.debit || '';
      const creditValue = cells.credit || '';
      const reference = cells.reference || '';

      const date = parseDateValue(dateValue);

      if (!date) continue;

      // Balance and reference are deliberately never used as amounts.
      const amountResult = parseAmountFromColumns(
        debitValue,
        creditValue
      );

      if (!amountResult) continue;

      const transaction = createTransaction(
        dateValue,
        description,
        amountResult,
        reference
      );

      if (transaction) parsed.push(transaction);
    }
  }

  return parsed;
}

/* -------------------------------------------------------------------------- */
/* IMPORT VALIDATION                                                           */
/* -------------------------------------------------------------------------- */

function validateTransactions(
  transactions: ParsedTransaction[]
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!transactions.length) {
    errors.push('No valid transactions were found.');
    return { valid: false, errors };
  }

  const invalidAmounts = transactions.filter(
    (transaction) =>
      !Number.isFinite(transaction.amount) ||
      transaction.amount <= 0
  );

  if (invalidAmounts.length) {
    errors.push('Some transactions contain invalid amounts.');
  }

  const invalidDates = transactions.filter(
    (transaction) => !parseDateValue(transaction.date)
  );

  if (invalidDates.length) {
    errors.push('Some transactions contain invalid dates.');
  }

  // Prevent an unexpectedly large parsed batch from being inserted.
  if (transactions.length > 10000) {
    errors.push(
      'More than 10,000 transactions were detected. Please split the statement into smaller files.'
    );
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

function getImportSummary(transactions: ParsedTransaction[]) {
  const income = transactions
    .filter((transaction) => transaction.type === 'income')
    .reduce((total, transaction) => total + transaction.amount, 0);

  const expenses = transactions
    .filter((transaction) => transaction.type === 'expense')
    .reduce((total, transaction) => total + transaction.amount, 0);

  return {
    totalTransactions: transactions.length,
    incomeTransactions: transactions.filter(
      (transaction) => transaction.type === 'income'
    ).length,
    expenseTransactions: transactions.filter(
      (transaction) => transaction.type === 'expense'
    ).length,
    totalIncome: Number(income.toFixed(2)),
    totalExpenses: Number(expenses.toFixed(2)),
    netMovement: Number((income - expenses).toFixed(2)),
  };
}

/* -------------------------------------------------------------------------- */
/* ROUTE                                                                        */
/* -------------------------------------------------------------------------- */

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();

    const file = formData.get('file');
    const accountId = String(
      formData.get('account_id') || ''
    ).trim();

    const currency = String(
      formData.get('currency') || 'NGN'
    )
      .trim()
      .toUpperCase();

    const password = String(
      formData.get('password') || ''
    ).trim();

    const action = String(
      formData.get('action') || 'preview'
    ).trim().toLowerCase();

    if (!['preview', 'commit'].includes(action)) {
      return NextResponse.json(
        { error: 'Invalid import action.' },
        { status: 400 }
      );
    }

    if (currency !== 'NGN') {
      return NextResponse.json(
        {
          error:
            'Only NGN statements can be imported. Add XOF transactions manually so each transaction can include its actual exchange rate.',
        },
        { status: 400 }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'No bank statement file was provided.' },
        { status: 400 }
      );
    }

    const authClient = await createServerSupabaseClient();

    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: 'You must be signed in to import a statement.' },
        { status: 401 }
      );
    }

    const fileName = file.name.toLowerCase();
    const mimeType = file.type.toLowerCase();

    const isPdf =
      fileName.endsWith('.pdf') || mimeType.includes('pdf');

    const isCsv =
      fileName.endsWith('.csv') || mimeType.includes('csv');

    const isSpreadsheet =
      fileName.endsWith('.xls') ||
      fileName.endsWith('.xlsx') ||
      mimeType.includes('spreadsheet') ||
      mimeType.includes('excel');

    if (!isPdf && !isCsv && !isSpreadsheet) {
      return NextResponse.json(
        {
          error:
            'Only PDF, CSV, XLS, and XLSX bank statements are supported.',
        },
        { status: 400 }
      );
    }

    if (file.size > 15 * 1024 * 1024) {
      return NextResponse.json(
        { error: 'The statement file cannot exceed 15 MB.' },
        { status: 400 }
      );
    }

    let transactions: ParsedTransaction[] = [];

    if (isPdf) {
      const pages = await extractPdfPages(file, password);

      const allRows = pages.flat();
      const isOpay = allRows.some(isOpayHeader);

      if (!isOpay) {
        return NextResponse.json(
          {
            error:
              'This PDF layout is not yet supported. We could not safely identify its transaction columns. Please use its CSV or Excel export if available.',
          },
          { status: 422 }
        );
      }

      transactions = parseOpayPdf(pages);
    } else {
      const rows = await extractTabularRows(file);
      transactions = parseTabularStatement(rows);
    }

    const validation = validateTransactions(transactions);

    if (!validation.valid) {
      return NextResponse.json(
        {
          error: validation.errors.join(' '),
          errors: validation.errors,
        },
        { status: 422 }
      );
    }

    const summary = getImportSummary(transactions);

    const supabase = createSupabaseAdmin();

    if (accountId) {
      const { data: account, error: accountError } = await supabase
        .from('user_accounts')
        .select('id')
        .eq('id', accountId)
        .eq('user_id', user.id)
        .maybeSingle();

      if (accountError) throw accountError;

      if (!account) {
        return NextResponse.json(
          {
            error:
              'The selected bank account does not belong to the signed-in user.',
          },
          { status: 403 }
        );
      }
    }

    // Preview never writes to the database.
    if (action === 'preview') {
      return NextResponse.json({
        action: 'preview',
        source: 'statement_import',
        fileName: file.name,
        accountId,
        currency,
        summary,
        transactions,
      });
    }

    const sourceLabel = isPdf
      ? 'PDF'
      : isCsv
        ? 'CSV'
        : 'spreadsheet';

    const payload = transactions.map((transaction) => ({
      user_id: user.id,
      type: transaction.type,
      amount: transaction.amount,
      amount_base: transaction.amount,
      currency,
      exchange_rate: 1,
      category:
        transaction.type === 'income'
          ? 'Other income'
          : 'Other expense',
      description: transaction.description,
      date: transaction.date,
      account_id: accountId || null,
      status: 'completed',
      reference: transaction.reference,
      notes: `Imported from ${sourceLabel} statement`,
      is_deleted: false,
      source: 'statement_import',
    }));

    // Insert in manageable batches.
    const batchSize = 500;

    for (
      let index = 0;
      index < payload.length;
      index += batchSize
    ) {
      const batch = payload.slice(index, index + batchSize);

      const { error: insertError } = await supabase
        .from('transactions')
        .insert(batch);

      if (insertError) throw insertError;
    }

    return NextResponse.json({
      action: 'commit',
      inserted: payload.length,
      source: 'statement_import',
      accountId,
      currency,
      summary,
    });
  } catch (error) {
    console.error('Bank statement import failed:', error);

    if (
      error instanceof PdfPasswordRequiredError ||
      error instanceof PdfPasswordIncorrectError
    ) {
      return NextResponse.json(
        {
          code: error.code,
          error: error.message,
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to import the uploaded statement.',
      },
      { status: 500 }
    );
  }
}
