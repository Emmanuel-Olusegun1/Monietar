
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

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
  'Emmanuel from Monietar <emmanuel@monietar.com.ng>';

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
    job.payload.title || job.subject || 'Monietar Update'
  );

  const message = escapeHtml(
    job.payload.message || 'You have a new update from Monietar.'
  ).replace(/\n/g, '<br />');

  const actionUrl = getActionUrl(job.payload.action_url);

  const button = actionUrl
    ? `
      <div style="margin:28px 0;">
        <a
          href="${escapeHtml(actionUrl)}"
          style="
            display:inline-block;
            background:#059669;
            color:#ffffff;
            padding:13px 24px;
            border-radius:8px;
            text-decoration:none;
            font-weight:600;
          "
        >
          View in Monietar
        </a>
      </div>
    `
    : '';

  const html = `
    <!DOCTYPE html>
    <html>
      <body style="
        margin:0;
        padding:32px 16px;
        background:#f8fafc;
        font-family:Arial,sans-serif;
        color:#0f172a;
      ">
        <div style="
          max-width:560px;
          margin:0 auto;
          background:#ffffff;
          border:1px solid #e2e8f0;
          border-radius:12px;
          padding:32px;
        ">
          <div style="
            font-size:23px;
            font-weight:700;
            color:#059669;
            margin-bottom:28px;
          ">
            Monietar
          </div>

          <h2 style="font-size:21px;margin:0 0 16px;">
            ${title}
          </h2>

          <p style="
            font-size:15px;
            line-height:1.8;
            color:#475569;
          ">
            ${message}
          </p>

          ${button}

          <hr style="
            border:0;
            border-top:1px solid #e2e8f0;
            margin:30px 0 20px;
          " />

          <p style="
            color:#94a3b8;
            font-size:12px;
            line-height:1.6;
          ">
            You received this email because of your Monietar
            notification preferences.
            <br />
            Smart Solution. Infinite Possibilities.
          </p>
        </div>
      </body>
    </html>
  `;

  const text = [
    job.payload.title || job.subject,
    '',
    job.payload.message || 'You have a new update from Monietar.',
    '',
    actionUrl ? `View in Monietar: ${actionUrl}` : '',
    '',
    'Monietar',
  ].join('\n');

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
  };

  for (const job of (jobs || []) as EmailJob[]) {
    try {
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
