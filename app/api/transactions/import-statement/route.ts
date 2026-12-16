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

type PdfItem = { str: string; x: number; y: number; width: number };
type PdfRow = { items: PdfItem[]; text: string };
type ColumnName = 'date' | 'description' | 'debit' | 'credit' | 'amount' | 'type' | 'reference' | 'balance';
type PdfColumn = { name: ColumnName; x: number };
type ColumnIndexes = Partial<Record<ColumnName, number>>;
type AmountResult = { amount: number; type: TransactionType };

const MAX_FILE_SIZE = 15 * 1024 * 1024;
const MAX_TRANSACTIONS = 10000;

const createSupabaseAdmin = () => {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) throw new Error('Supabase service role key is not configured.');
  return createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
};

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '').trim();
}

function normalizeCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\u00a0/g, ' ').trim();
}

function isEmptyAmount(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return !normalized || ['--', '-', '—', '–', 'n/a', 'na', 'null'].includes(normalized);
}

function parseDecimal(value: string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  let cleaned = value.trim().replace(/[\u00a0\s]/g, '').replace(/[₦$€£]/g, '');
  if (isEmptyAmount(cleaned)) return null;

  const parenthesizedNegative = /^\(.*\)$/.test(cleaned);
  cleaned = cleaned.replace(/[()]/g, '').replace(/,/g, '').replace(/^₦/, '');
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(cleaned)) return null;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return null;
  return parenthesizedNegative ? -Math.abs(parsed) : parsed;
}

function makeValidDate(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseDateValue(value: string | null | undefined): string | null {
  if (!value) return null;
  const raw = value.trim();
  if (!raw) return null;

  const iso = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) return makeValidDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  // Nigerian bank statements commonly use DD/MM/YYYY. This is the default for ambiguous numeric dates.
  const numeric = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\b|$)/);
  if (numeric) {
    let year = Number(numeric[3]);
    if (year < 100) year += year < 50 ? 2000 : 1900;
    return makeValidDate(year, Number(numeric[2]), Number(numeric[1]));
  }

  const months: Record<string, number> = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
    apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
    aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10,
    october: 10, nov: 11, november: 11, dec: 12, december: 12,
  };
  const named = raw.match(/^(\d{1,2})[\s,-]+([A-Za-z]{3,9})[\s,-]+(\d{4})/);
  if (named) {
    const month = months[named[2].toLowerCase()];
    return month ? makeValidDate(Number(named[3]), month, Number(named[1])) : null;
  }
  return null;
}

function parseAmountFromColumns(
  debitValue: string,
  creditValue: string,
  amountValue = '',
  typeValue = '',
  descriptionValue = ''
): AmountResult | null {
  const debit = parseDecimal(debitValue);
  const credit = parseDecimal(creditValue);
  const hasDebit = debit !== null && debit !== 0;
  const hasCredit = credit !== null && credit !== 0;

  // A row with non-zero values in both directional columns is ambiguous and must not be guessed.
  if (hasDebit && hasCredit) return null;
  if (hasDebit) return { amount: Math.abs(debit as number), type: 'expense' };
  if (hasCredit) return { amount: Math.abs(credit as number), type: 'income' };

  const amount = parseDecimal(amountValue);
  if (amount === null || amount === 0) return null;

  const direction = `${typeValue} ${descriptionValue}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  if (/\b(debit|withdrawal|withdraw|payment out|expense|outflow|transfer out|dr)\b/.test(direction)) {
    return { amount: Math.abs(amount), type: 'expense' };
  }
  if (/\b(credit|deposit|lodgement|income|inflow|transfer in|cr)\b/.test(direction)) {
    return { amount: Math.abs(amount), type: 'income' };
  }
  if (amount < 0) return { amount: Math.abs(amount), type: 'expense' };
  return null;
}

function createTransaction(
  dateValue: string,
  descriptionValue: string,
  amountResult: AmountResult,
  referenceValue = ''
): ParsedTransaction | null {
  const date = parseDateValue(dateValue);
  if (!date || !Number.isFinite(amountResult.amount) || amountResult.amount <= 0) return null;
  return {
    type: amountResult.type,
    amount: Number(amountResult.amount.toFixed(2)),
    date,
    description: descriptionValue.trim().slice(0, 180) || 'Imported transaction',
    reference: referenceValue.trim() ? referenceValue.trim().slice(0, 120) : null,
  };
}

// Header aliases are deliberately broad, but only explicit direction columns or a clear
// direction indicator are accepted. A balance column is never treated as a transaction amount.
const HEADER_ALIASES: Record<ColumnName, string[]> = {
  date: ['transactiondate', 'transdate', 'dateoftransaction', 'transtime', 'transactiontime', 'date', 'operationdate', 'posteddate', 'dateposted', 'valuedate', 'bookingdate'],
  description: ['description', 'narration', 'transactiondetails', 'details', 'memo', 'particulars', 'transaction', 'remarks', 'remark', 'paymentdetails', 'beneficiarydetails', 'label'],
  debit: ['debit', 'debits', 'debitamount', 'debitsamount', 'amountdebit', 'withdrawal', 'withdrawals', 'withdrawalamount', 'moneyout', 'outflow', 'dramount', 'dr'],
  credit: ['credit', 'credits', 'creditamount', 'creditsamount', 'amountcredit', 'deposit', 'deposits', 'depositamount', 'moneyin', 'inflow', 'cramount', 'cr'],
  amount: ['amount', 'transactionamount', 'netamount', 'value', 'amt'],
  type: ['type', 'transactiontype', 'entrytype', 'direction', 'debitcredit', 'drcr', 'transactioncode'],
  reference: ['reference', 'ref', 'transactionref', 'transactionreference', 'referencenumber', 'transactionid', 'id', 'checknumber', 'chequenumber'],
  balance: ['balance', 'balanceafter', 'runningbalance', 'availablebalance', 'ledgerbalance', 'closingbalance'],
};

function findColumnIndex(headers: string[], name: ColumnName): number {
  const aliases = HEADER_ALIASES[name];
  return headers.findIndex((header) => aliases.includes(header));
}

function findDateColumn(headers: string[]): number {
  // Prefer transaction date; value date is a fallback, not the first choice.
  const priority = ['transactiondate', 'transdate', 'dateoftransaction', 'transtime', 'transactiontime', 'date', 'operationdate', 'bookingdate', 'posteddate', 'dateposted', 'valuedate'];
  for (const candidate of priority) {
    const index = headers.indexOf(candidate);
    if (index >= 0) return index;
  }
  return -1;
}

function detectTabularHeader(rows: unknown[][]): { rowIndex: number; headers: string[]; indexes: ColumnIndexes } | null {
  const scanLimit = Math.min(rows.length, 40);
  for (let rowIndex = 0; rowIndex < scanLimit; rowIndex++) {
    const headers = (rows[rowIndex] || []).map((cell) => normalizeHeader(normalizeCell(cell)));
    const indexes: ColumnIndexes = {
      date: findDateColumn(headers),
      description: findColumnIndex(headers, 'description'),
      debit: findColumnIndex(headers, 'debit'),
      credit: findColumnIndex(headers, 'credit'),
      amount: findColumnIndex(headers, 'amount'),
      type: findColumnIndex(headers, 'type'),
      reference: findColumnIndex(headers, 'reference'),
      balance: findColumnIndex(headers, 'balance'),
    };
    const hasDirection = indexes.debit !== undefined && indexes.debit >= 0 || indexes.credit !== undefined && indexes.credit >= 0 || indexes.amount !== undefined && indexes.amount >= 0;
    if ((indexes.date ?? -1) >= 0 && (indexes.description ?? -1) >= 0 && hasDirection) {
      return { rowIndex, headers, indexes };
    }
  }
  return null;
}

function parseTabularStatement(rows: unknown[][]): ParsedTransaction[] {
  const header = detectTabularHeader(rows);
  if (!header) return [];
  const { rowIndex, indexes } = header;
  const parsed: ParsedTransaction[] = [];

  for (let i = rowIndex + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const cell = (index: number | undefined) => index !== undefined && index >= 0 ? normalizeCell(row[index]) : '';
    const dateValue = cell(indexes.date);
    const description = cell(indexes.description);
    const amountResult = parseAmountFromColumns(
      cell(indexes.debit), cell(indexes.credit), cell(indexes.amount), cell(indexes.type), description
    );
    if (!amountResult) continue;
    const transaction = createTransaction(dateValue, description, amountResult, cell(indexes.reference));
    if (transaction) parsed.push(transaction);
  }
  return parsed;
}

async function extractTabularSheets(file: File): Promise<unknown[][][]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true, raw: false });
  const sheets: unknown[][][] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false }) as unknown[][];
    if (rows.length) sheets.push(rows);
  }
  return sheets;
}

class PdfPasswordRequiredError extends Error { code = 'PDF_PASSWORD_REQUIRED'; }
class PdfPasswordIncorrectError extends Error { code = 'PDF_PASSWORD_INCORRECT'; }

async function extractPdfPages(file: File, password?: string): Promise<PdfRow[][]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdfjsGlobal = globalThis as typeof globalThis & { pdfjsWorker?: typeof pdfjsWorker };
  pdfjsGlobal.pdfjsWorker = pdfjsWorker;
  try {
    const pdf = await pdfjsLib.getDocument({ data: bytes, ...(password ? { password } : {}) }).promise;
    const pages: PdfRow[][] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const items: PdfItem[] = content.items
        .filter((item): item is typeof item & { str: string; transform: number[]; width: number } =>
          'str' in item && Boolean(item.str?.trim()) && 'transform' in item
        )
        .map((item) => ({ str: item.str, x: item.transform[4], y: item.transform[5], width: item.width || 0 }));

      items.sort((a, b) => Math.abs(b.y - a.y) > 2.5 ? b.y - a.y : a.x - b.x);
      const rows: PdfRow[] = [];
      for (const item of items) {
        let row = rows.find((candidate) => candidate.items.length > 0 && Math.abs(candidate.items[0].y - item.y) <= 2.5);
        if (!row) { row = { items: [], text: '' }; rows.push(row); }
        row.items.push(item);
      }
      for (const row of rows) {
        row.items.sort((a, b) => a.x - b.x);
        row.text = row.items.map((item) => item.str).join(' ').trim();
      }
      rows.sort((a, b) => (b.items[0]?.y || 0) - (a.items[0]?.y || 0));
      pages.push(rows);
    }
    return pages;
  } catch (error) {
    const pdfError = error as { code?: number; name?: string; message?: string };

    if (pdfError.name === 'PasswordException') {
      // PDF.js PasswordResponses: NEED_PASSWORD = 1, INCORRECT_PASSWORD = 2.
      if (pdfError.code === 2) {
        throw new PdfPasswordIncorrectError(
          'The PDF password is incorrect. Please check it and try again.'
        );
      }

      if (pdfError.code === 1 || !password) {
        throw new PdfPasswordRequiredError(
          'This PDF is password protected. Enter its password to continue.'
        );
      }

      // Defensive fallback for PDF.js versions that expose an unknown password code.
      throw new PdfPasswordIncorrectError(
        'The PDF password could not be verified. Please check it and try again.'
      );
    }

    throw error;
  }
}

function classifyPdfHeader(row: PdfRow): PdfColumn[] {
  const columns: PdfColumn[] = [];
  for (const item of row.items) {
    const normalized = normalizeHeader(item.str);
    if (!normalized) continue;
    // Date aliases are checked in order to avoid matching value date as transaction date.
    let name: ColumnName | null = null;
    for (const candidate of ['date', 'description', 'debit', 'credit', 'amount', 'type', 'reference', 'balance'] as ColumnName[]) {
      if (HEADER_ALIASES[candidate].includes(normalized)) { name = candidate; break; }
    }
    if (name === 'date' && ['valuedate'].includes(normalized)) name = 'date';
    if (name) columns.push({ name, x: item.x });
  }
  // Keep the left-most occurrence of a column label. Duplicate labels make the layout ambiguous.
  const seen = new Set<ColumnName>();
  return columns.sort((a, b) => a.x - b.x).filter((column) => {
    if (seen.has(column.name)) return false;
    seen.add(column.name);
    return true;
  });
}

function isPdfTableHeader(row: PdfRow): boolean {
  const columns = classifyPdfHeader(row);
  const hasDate = columns.some((column) => column.name === 'date');
  const hasDescription = columns.some((column) => column.name === 'description');
  const hasAmount = columns.some((column) => ['debit', 'credit', 'amount'].includes(column.name));
  return hasDate && hasDescription && hasAmount;
}

function assignPdfRowToColumns(row: PdfRow, columns: PdfColumn[]): Partial<Record<ColumnName, string>> {
  const result: Partial<Record<ColumnName, string>> = {};
  const sorted = [...columns].sort((a, b) => a.x - b.x);
  for (const column of sorted) result[column.name] = '';
  for (const item of row.items) {
    // Assign by midpoint between column anchors, not nearest-anchor accumulation.
    let selected = 0;
    for (let i = 0; i < sorted.length - 1; i++) {
      const boundary = (sorted[i].x + sorted[i + 1].x) / 2;
      if (item.x >= boundary) selected = i + 1;
      else break;
    }
    const column = sorted[selected];
    if (!column) continue;
    const previous = result[column.name] || '';
    result[column.name] = `${previous} ${item.str}`.trim();
  }
  return result;
}

function parseGenericPdf(pages: PdfRow[][]): ParsedTransaction[] {
  const parsed: ParsedTransaction[] = [];
  let columns: PdfColumn[] = [];
  let walletSectionSeen = false;
  let savingsSection = false;
  const allText = pages.flat().map((row) => normalizeHeader(row.text)).join(' ');
  // Preserve the previous OPay behavior only when the document clearly contains both sections.
  const isMultiSectionOpay = allText.includes('walletaccount') && allText.includes('savingsaccount');

  for (const pageRows of pages) {
    for (const row of pageRows) {
      const normalized = normalizeHeader(row.text);
      if (isMultiSectionOpay && normalized.includes('walletaccount')) {
        walletSectionSeen = true;
        savingsSection = false;
        columns = [];
        continue;
      }
      if (isMultiSectionOpay && normalized.includes('savingsaccount')) {
        savingsSection = true;
        columns = [];
        continue;
      }
      if (isPdfTableHeader(row)) {
        columns = classifyPdfHeader(row);
        continue;
      }
      if (!columns.length || (isMultiSectionOpay && savingsSection)) continue;

      const cells = assignPdfRowToColumns(row, columns);
      const dateValue = cells.date || '';
      if (!parseDateValue(dateValue)) continue;
      const description = cells.description || '';
      const amountResult = parseAmountFromColumns(
        cells.debit || '', cells.credit || '', cells.amount || '', cells.type || '', description
      );
      if (!amountResult) continue;
      const transaction = createTransaction(dateValue, description, amountResult, cells.reference || '');
      if (transaction) parsed.push(transaction);
    }
  }

  // For a detected OPay multi-section statement, do not silently import if the wallet section was absent.
  if (isMultiSectionOpay && !walletSectionSeen) return [];
  return parsed;
}

function validateTransactions(transactions: ParsedTransaction[]): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!transactions.length) return { valid: false, errors: ['No valid transactions were found. Check that the statement has recognizable transaction dates, descriptions and debit/credit amounts.'] };
  if (transactions.length > MAX_TRANSACTIONS) errors.push(`More than ${MAX_TRANSACTIONS.toLocaleString()} transactions were detected. Please split the statement into smaller files.`);
  if (transactions.some((transaction) => !Number.isFinite(transaction.amount) || transaction.amount <= 0)) errors.push('Some transactions contain invalid amounts.');
  if (transactions.some((transaction) => !parseDateValue(transaction.date))) errors.push('Some transactions contain invalid dates.');
  return { valid: errors.length === 0, errors };
}

function getImportSummary(transactions: ParsedTransaction[]) {
  const incomeTransactions = transactions.filter((transaction) => transaction.type === 'income');
  const expenseTransactions = transactions.filter((transaction) => transaction.type === 'expense');
  const totalIncome = incomeTransactions.reduce((total, transaction) => total + transaction.amount, 0);
  const totalExpenses = expenseTransactions.reduce((total, transaction) => total + transaction.amount, 0);
  const byDate = new Map<string, { income: number; expenses: number; count: number }>();
  for (const transaction of transactions) {
    const daily = byDate.get(transaction.date) || { income: 0, expenses: 0, count: 0 };
    if (transaction.type === 'income') daily.income += transaction.amount;
    else daily.expenses += transaction.amount;
    daily.count += 1;
    byDate.set(transaction.date, daily);
  }
  return {
    totalTransactions: transactions.length,
    incomeTransactions: incomeTransactions.length,
    expenseTransactions: expenseTransactions.length,
    totalIncome: Number(totalIncome.toFixed(2)),
    totalExpenses: Number(totalExpenses.toFixed(2)),
    netMovement: Number((totalIncome - totalExpenses).toFixed(2)),
    dailyTotals: Array.from(byDate.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([date, totals]) => ({
      date,
      income: Number(totals.income.toFixed(2)),
      expenses: Number(totals.expenses.toFixed(2)),
      transactions: totals.count,
    })),
  };
}

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get('file');
    const accountId = String(formData.get('account_id') || '').trim();
    const currency = String(formData.get('currency') || 'NGN').trim().toUpperCase();
    const password = String(formData.get('password') || '');
    const action = String(formData.get('action') || 'preview').trim().toLowerCase();

    if (!['preview', 'commit'].includes(action)) return NextResponse.json({ error: 'Invalid import action.' }, { status: 400 });
    if (currency !== 'NGN') return NextResponse.json({ error: 'Only NGN statements can currently be imported. Add XOF transactions manually so each transaction can include its actual exchange rate.' }, { status: 400 });
    if (!(file instanceof File)) return NextResponse.json({ error: 'No bank statement file was provided.' }, { status: 400 });
    if (file.size > MAX_FILE_SIZE) return NextResponse.json({ error: 'The statement file cannot exceed 15 MB.' }, { status: 400 });

    const authClient = await createServerSupabaseClient();
    const { data: { user }, error: authError } = await authClient.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: 'You must be signed in to import a statement.' }, { status: 401 });

    const fileName = file.name.toLowerCase();
    const mimeType = (file.type || '').toLowerCase();
    const isPdf = fileName.endsWith('.pdf') || mimeType.includes('pdf');
    const isCsv = fileName.endsWith('.csv') || mimeType.includes('csv');
    const isSpreadsheet = /\.(xls|xlsx)$/i.test(fileName) || mimeType.includes('spreadsheet') || mimeType.includes('excel');
    if (!isPdf && !isCsv && !isSpreadsheet) return NextResponse.json({ error: 'Only PDF, CSV, XLS, and XLSX bank statements are supported.' }, { status: 400 });

    let transactions: ParsedTransaction[] = [];
    if (isPdf) {
      const pages = await extractPdfPages(file, password);
      transactions = parseGenericPdf(pages);
      if (!transactions.length) {
        return NextResponse.json({ error: 'We could not safely identify a supported transaction table in this PDF. If it is a scanned statement, OCR is required. If your bank offers CSV or Excel export, use that for a more reliable import.' }, { status: 422 });
      }
    } else {
      const sheets = await extractTabularSheets(file);
      // Parse each sheet independently so separate worksheets and their headers are not merged.
      transactions = sheets.flatMap((rows) => parseTabularStatement(rows));
      if (!transactions.length) {
        return NextResponse.json({ error: 'We could not identify transaction columns in this file. The statement should contain a date, description/narration, and debit/credit or amount with a clear transaction direction.' }, { status: 422 });
      }
    }

    const validation = validateTransactions(transactions);
    if (!validation.valid) return NextResponse.json({ error: validation.errors.join(' '), errors: validation.errors }, { status: 422 });

    const supabase = createSupabaseAdmin();
    if (accountId) {
      const { data: account, error: accountError } = await supabase
        .from('user_accounts').select('id').eq('id', accountId).eq('user_id', user.id).maybeSingle();
      if (accountError) throw accountError;
      if (!account) return NextResponse.json({ error: 'The selected bank account does not belong to the signed-in user.' }, { status: 403 });
    }

    const summary = getImportSummary(transactions);
    if (action === 'preview') {
      return NextResponse.json({
        action: 'preview', source: 'statement_import', fileName: file.name,
        accountId, currency, summary, transactions,
      });
    }

    const sourceLabel = isPdf ? 'PDF' : isCsv ? 'CSV' : 'spreadsheet';
    const payload = transactions.map((transaction) => ({
      user_id: user.id,
      type: transaction.type,
      amount: transaction.amount,
      amount_base: transaction.amount,
      currency,
      exchange_rate: 1,
      category: transaction.type === 'income' ? 'Other income' : 'Other expense',
      description: transaction.description,
      date: transaction.date,
      account_id: accountId || null,
      status: 'completed',
      reference: transaction.reference,
      notes: `Imported from ${sourceLabel} statement`,
      is_deleted: false,
      source: 'statement_import',
    }));

    // A single PostgREST insert request avoids the previous multi-batch partial-import behavior.
    const { error: insertError } = await supabase.from('transactions').insert(payload);
    if (insertError) throw insertError;

    return NextResponse.json({
      action: 'commit', inserted: payload.length, source: 'statement_import',
      accountId, currency, summary,
    });
  } catch (error) {
    console.error('Bank statement import failed:', error);
    if (error instanceof PdfPasswordRequiredError || error instanceof PdfPasswordIncorrectError) {
      return NextResponse.json({ code: error.code, error: error.message }, { status: 409 });
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unable to import the uploaded statement.' }, { status: 500 });
  }
}
