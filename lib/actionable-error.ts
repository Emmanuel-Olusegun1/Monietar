type ErrorLike = {
  message?: unknown;
  details?: unknown;
  hint?: unknown;
  code?: unknown;
  error?: unknown;
};

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Turn SDK and database failures into short, user-facing explanations. */
export function actionableError(error: unknown, context: string): string {
  const source = error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : error && typeof error === 'object'
        ? text((error as ErrorLike).message) || text((error as ErrorLike).error) || text((error as ErrorLike).details) || text((error as ErrorLike).hint)
        : '';
  const message = source.toLowerCase();

  if (/network|failed to fetch|internet|timed? ?out|connection/i.test(message)) {
    return `${context} Check your internet connection, then try again.`;
  }
  if (/not authenticated|unauthorized|sign.?in|jwt|session.*expired/i.test(message)) {
    return `${context} Your sign-in may have expired. Sign in again and retry.`;
  }
  if (/business not found|could not find.*business/i.test(message)) {
    return `${context} We could not match this entry to your business, so it was not changed. Refresh and try again. If it still fails, contact support.`;
  }
  if (/permission denied|not allowed|forbidden|row-level security|policy/i.test(message)) {
    return `${context} Your account does not have access to do this. Ask the business owner to check your access.`;
  }
  if (/overpay|exceed.*balance|greater than.*owed|payment.*larger/i.test(message)) {
    return `${context} The payment is more than the amount still owed. Enter the amount due or less.`;
  }
  if (/insufficient|not enough.*balance|spend more cash/i.test(message)) {
    return `${context} There is not enough money in this Cash Vault for that amount. Check the available balance.`;
  }
  if (/duplicate|already exists|unique constraint/i.test(message)) {
    return `${context} This entry may already have been saved. Refresh the page and check before trying again.`;
  }
  if (/immutable|cannot be modified|cannot be deleted|already reversed|already corrected/i.test(message)) {
    return `${context} This saved entry cannot be changed again. Open its history to check whether it was already corrected.`;
  }
  if (/does not exist|schema cache|could not find.*column|unknown column/i.test(message)) {
    return `${context} This feature needs a database update that is not available yet. Please contact support.`;
  }
  if (/check constraint|invalid input|must be greater|must not be null|violates/i.test(message)) {
    return `${context} One or more details are not valid. Check the amount, date and required fields, then try again.`;
  }
  if (/payment.*not confirmed|not yet confirmed/i.test(message)) {
    return 'Your payment has not been confirmed yet. Check again shortly; do not pay a second time.';
  }

  // Do not show raw database text, field names, or internal error codes.
  return `${context} Check your details and internet connection, then try again. If it keeps happening, contact support.`;
}
