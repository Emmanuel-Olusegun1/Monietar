
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { hasPlanFeatureForUser } from '@/lib/plan-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const resendApiKey = process.env.RESEND_API_KEY;
const cronSecret = process.env.CRON_SECRET;

const appUrl = (
  process.env.NEXT_PUBLIC_APP_URL || 'https://monietar.com.ng'
).replace(/\/$/, '');

const fromEmail =
  process.env.RESEND_FROM_EMAIL ||
  'Monietar <hello@monietar.com.ng>';

const supabase =
  supabaseUrl && serviceRoleKey
    ? createClient(supabaseUrl, serviceRoleKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      })
    : null;

type EmailJob = {
  id: string;
  user_id: string;
  recipient_email: string;
  category: string;
  subject: string;
  payload: {
    title?: string;
    message?: string;
    action_url?: string;
    priority?: string;
    created_at?: string;
  };
  attempts: number;
};

const LOW_STOCK_EMAIL_CATEGORIES = new Set([
  'low_stock_alert',
  'out_of_stock_alert',
  'lowStock',
]);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function getActionUrl(path?: string): string | null {
  if (!path || !path.startsWith('/') || path.startsWith('//')) {
    return null;
  }

  return `${appUrl}${path}`;
}

function buildEmail(job: EmailJob) {
  const title = escapeHtml(
    job.payload?.title || job.subject || 'A new update from Monietar'
  );

  const message = escapeHtml(
    job.payload?.message ||
      'There is a new update on your Monietar account.'
  ).replace(/\r?\n/g, '<br />');

  const actionUrl = getActionUrl(job.payload?.action_url);

  const categoryLabels: Record<string, string> = {
    transaction_activity: 'Transaction Update',
    cash_vault_activity: 'Cash Vault Update',
    low_stock_alert: 'Inventory Alert',
    out_of_stock_alert: 'Inventory Alert',
    weekly_financial_summary: 'Weekly Financial Summary',
    cash_flow_alert: 'Cash Flow Alert',
    budget_alert: 'Budget Alert',
    cashFlow: 'Financial Alert',
    lowStock: 'Inventory Alert',
    transactions: 'Transaction Update',
    weeklyReport: 'Financial Summary',
    system_test: 'System Notification',
  };

  const categoryLabel =
    categoryLabels[job.category] ||
    job.category.replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) =>
      char.toUpperCase()
    );

  const buttonHtml = actionUrl
    ? `
      <div style="margin:30px 0;text-align:left;">
        <a
          href="${escapeHtml(actionUrl)}"
          style="display:inline-block;background:#79b58a;color:#122016;text-decoration:none;padding:14px 22px;font-size:14px;font-weight:bold;"
        >
          View in Monietar
        </a>
      </div>
    `
    : '';

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta name="color-scheme" content="dark" />
        <meta name="supported-color-schemes" content="dark" />
        <title>${title}</title>
      </head>

      <body style="margin:0;background:#171916;padding:32px 16px;font-family:Arial,sans-serif;color:#f5f5f0;">

        <div style="max-width:620px;margin:0 auto;background:#20231f;border:1px solid #343a32;">

          <!-- Header -->
          <div style="padding:28px 28px 20px;border-bottom:1px solid #343a32;">
            <img
              src="https://res.cloudinary.com/dzibfknxq/image/upload/v1768783064/Artboard_23_hn5kno.png"
              alt="Monietar"
              width="150"
              style="display:block;width:150px;height:auto;"
            />
          </div>

          <!-- Main Content -->
          <div style="padding:34px 28px 30px;">

            <p style="margin:0 0 14px;color:#8ca693;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;">
              ${escapeHtml(categoryLabel)}
            </p>

            <h1 style="margin:0;color:#ffffff;font-size:32px;line-height:1.15;font-weight:700;">
              ${title}
            </h1>

            <p style="margin:22px 0 0;color:#c6ccc4;font-size:16px;line-height:1.7;">
              ${message}
            </p>

            <!-- Action Button -->
            ${buttonHtml}

            <!-- Information Notice -->
            <div style="margin:28px 0;padding:20px;border-left:3px solid #79b58a;background:#293029;">
              <p style="margin:0;color:#ffffff;font-size:14px;line-height:1.7;">
                This is an automated notification from Monietar to keep you informed about your business finances. You can review your account activity from your dashboard.
              </p>
            </div>

            <!-- Signature -->
            <p style="margin:34px 0 0;color:#ffffff;font-size:15px;line-height:1.8;">
              <span style="color:#c6ccc4;">The Monietar Team</span><br />
              <span style="color:#8f998e;font-size:12px;">Powered by Algoritic Inc.</span>
            </p>

          </div>

          <!-- Footer -->
          <div style="padding:20px 28px;border-top:1px solid #343a32;color:#8f998e;font-size:12px;line-height:1.6;">
            Monietar &bull; Built for clearer business decisions.
            <br />
            &copy; 2026 Algoritic Inc. All rights reserved.
            <br />
            Need help? Contact us at
            <a href="mailto:support@monietar.com.ng" style="color:#79b58a;text-decoration:none;">
              support@monietar.com.ng
            </a>.
          </div>

        </div>

      </body>
    </html>
  `;

  const text = [
    categoryLabel,
    '',
    job.payload?.title || job.subject || 'A new update from Monietar',
    '',
    job.payload?.message ||
      'There is a new update on your Monietar account.',
    '',
    actionUrl ? `View in Monietar: ${actionUrl}` : '',
    '',
    'The Monietar Team',
    'Powered by Algoritic Inc.',
    '',
    'Monietar - Built for clearer business decisions.',
    'support@monietar.com.ng',
  ]
    .filter(Boolean)
    .join('\n');

  return { html, text };
}

async function sendEmail(job: EmailJob) {
  if (!resendApiKey) {
    throw new Error('RESEND_API_KEY is not configured.');
  }

  const { html, text } = buildEmail(job);

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `monietar-outbox-${job.id}`,
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [job.recipient_email],
      subject: job.subject,
      html,
      text,
    }),
    signal: AbortSignal.timeout(20000),
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      result?.message ||
        result?.error ||
        `Resend returned HTTP ${response.status}`
    );
  }

  return result;
}

async function processEmailQueue(request: NextRequest) {
  // Authenticate both Supabase POST requests and manual GET requests.
  if (
    !cronSecret ||
    request.headers.get('authorization') !== `Bearer ${cronSecret}`
  ) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized' },
      { status: 401 }
    );
  }

  if (!supabase || !resendApiKey) {
    console.error('Email worker environment is incomplete.');

    return NextResponse.json(
      {
        success: false,
        error: 'Email worker environment is incomplete.',
      },
      { status: 500 }
    );
  }

  // Claim pending jobs from the database.
  const { data: jobs, error: claimError } = await supabase.rpc(
    'claim_email_outbox',
    { p_batch_size: 20 }
  );

  if (claimError) {
    console.error('Email queue claim failed:', claimError);

    return NextResponse.json(
      {
        success: false,
        error: 'Could not retrieve email queue.',
      },
      { status: 500 }
    );
  }

  const results = {
    claimed: jobs?.length || 0,
    sent: 0,
    failed: 0,
    cancelled: 0,
  };

  for (const job of (jobs || []) as EmailJob[]) {
    try {
      if (LOW_STOCK_EMAIL_CATEGORIES.has(job.category)) {
        const canSend = await hasPlanFeatureForUser(
          job.user_id,
          'low_stock_email_alerts',
        );

        if (!canSend) {
          const now = new Date().toISOString();
          const { error: cancelError } = await supabase
            .from('email_outbox')
            .update({
              status: 'cancelled',
              processing_started_at: null,
              last_error: 'Cancelled because the account has no active email-alert entitlement.',
              updated_at: now,
            })
            .eq('id', job.id)
            .eq('status', 'processing');

          if (cancelError) {
            throw new Error(
              `Could not cancel an ineligible low-stock email: ${cancelError.message}`,
            );
          }

          results.cancelled++;
          continue;
        }
      }

      await sendEmail(job);

      const now = new Date().toISOString();

      const { error: updateError } = await supabase
        .from('email_outbox')
        .update({
          status: 'sent',
          sent_at: now,
          processing_started_at: null,
          last_error: null,
          updated_at: now,
        })
        .eq('id', job.id)
        .eq('status', 'processing');

      if (updateError) {
        throw new Error(
          `Email sent but delivery status update failed: ${updateError.message}`
        );
      }

      results.sent++;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown email error';

      const isFinalAttempt = job.attempts >= 5;

      const retryDelayMinutes = Math.min(
        60,
        5 * Math.pow(2, Math.max(0, job.attempts - 1))
      );

      const now = new Date().toISOString();

      const updatePayload = {
        status: 'failed',
        last_error: message.slice(0, 2000),
        processing_started_at: null,
        scheduled_at: isFinalAttempt
          ? now
          : new Date(
              Date.now() + retryDelayMinutes * 60 * 1000
            ).toISOString(),
        updated_at: now,
      };

      const { error: updateError } = await supabase
        .from('email_outbox')
        .update(updatePayload)
        .eq('id', job.id)
        .eq('status', 'processing');

      if (updateError) {
        console.error(
          'Could not update failed email:',
          job.id,
          updateError
        );
      }

      console.error('Email delivery failed:', {
        id: job.id,
        attempt: job.attempts,
        finalAttempt: isFinalAttempt,
        error: message,
      });

      results.failed++;
    }
  }

  return NextResponse.json({
    success: true,
    ...results,
  });
}

// Supabase database webhook uses POST.
export async function POST(request: NextRequest) {
  return processEmailQueue(request);
}

// Retain GET for authenticated manual testing.
export async function GET(request: NextRequest) {
  return processEmailQueue(request);
}
