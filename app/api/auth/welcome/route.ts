
import { NextResponse } from 'next/server';
import { Resend } from 'resend';

export const runtime = 'nodejs';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const LOGO_URL =
  'https://res.cloudinary.com/dzibfknxq/image/upload/v1768783064/Artboard_23_hn5kno.png';

const DASHBOARD_URL = 'https://monietar.com.ng/dashboard/overview';

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;',
      })[character] || character,
  );

export async function POST(request: Request) {
  try {
    const resendApiKey = process.env.RESEND_API_KEY;

    if (!resendApiKey) {
      console.error(
        '[Welcome Email Configuration Error] RESEND_API_KEY is missing.',
      );

      return NextResponse.json(
        { message: 'Welcome email is temporarily unavailable.' },
        { status: 500 },
      );
    }

    const body = await request.json();

    const email =
      typeof body.email === 'string'
        ? body.email.trim().toLowerCase()
        : '';

    const name =
      typeof body.name === 'string'
        ? body.name.trim().slice(0, 100)
        : '';

    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { message: 'A valid email address is required.' },
        { status: 400 },
      );
    }

    const safeName = escapeHtml(name || 'there');

    const resend = new Resend(resendApiKey);

    const { error } = await resend.emails.send({
      from: 'Emmanuel from Monietar <emmanuel@monietar.com.ng>',
      to: email,
      subject: 'Welcome to Monietar',
      html: `
        <div style="margin:0;background:#171916;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#f5f5f0;">
          <div style="max-width:620px;margin:0 auto;background:#20231f;border:1px solid #343a32;">

            <div style="padding:28px 28px 22px;border-bottom:1px solid #343a32;">
              <img
                src="${LOGO_URL}"
                alt="Monietar"
                width="150"
                style="display:block;width:150px;height:auto;"
              />
            </div>

            <div style="padding:36px 28px 34px;">

              <p style="margin:0 0 16px;color:#8ca693;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;">
                Welcome to Monietar
              </p>

              <h1 style="margin:0;color:#ffffff;font-size:32px;line-height:1.2;font-weight:700;">
                Welcome to Monietar, ${safeName}!
              </h1>

              <p style="margin:24px 0 0;color:#c6ccc4;font-size:16px;line-height:1.8;">
                Running a business comes with many responsibilities, and understanding your finances is one of the most important. Every sale, every expense, and every financial decision contributes to the business you're working hard to build.
              </p>

              <p style="margin:18px 0 0;color:#c6ccc4;font-size:16px;line-height:1.8;">
                You deserve to know where your money is coming from, where it's going, and how your business is performing without having to rely on guesswork.
              </p>

              <p style="margin:18px 0 0;color:#c6ccc4;font-size:16px;line-height:1.8;">
                Financial clarity gives you the confidence to plan ahead, recognise opportunities, prepare for challenges, and make better decisions for your business.
              </p>

              <div style="margin:28px 0;padding:20px;border-left:3px solid #79b58a;background:#293029;">
                <p style="margin:0;color:#ffffff;font-size:15px;line-height:1.7;">
                  Your account is ready. Take a moment to explore your dashboard and begin bringing your business finances into clearer view.
                </p>
              </div>

              <a
                href="${DASHBOARD_URL}"
                style="display:inline-block;background:#79b58a;color:#122016;text-decoration:none;padding:14px 22px;font-size:14px;font-weight:bold;"
              >
                Explore your dashboard
              </a>

              <p style="margin:28px 0 0;color:#c6ccc4;font-size:15px;line-height:1.8;">
                Welcome to better financial clarity and the growth you're working towards.
              </p>

              <p style="margin:26px 0 0;color:#ffffff;font-size:16px;line-height:1.6;font-weight:bold;">
                Emmanuel Olusegun
              </p>

              <p style="margin:3px 0 0;color:#8ca693;font-size:13px;line-height:1.6;">
                Founder & CEO, Monietar
              </p>

            </div>

            <div style="padding:22px 28px;border-top:1px solid #343a32;color:#8f998e;font-size:12px;line-height:1.8;">
              <p style="margin:0;color:#c6ccc4;font-weight:bold;">
                Monietar
              </p>

              <p style="margin:5px 0 0;">
                Clearer finances. Better business decisions.
              </p>

              <p style="margin:12px 0 0;">
                Built by Algoritic Inc.
              </p>

              <p style="margin:8px 0 0;">
                <a
                  href="https://monietar.com.ng"
                  style="color:#79b58a;text-decoration:none;"
                >
                  monietar.com.ng
                </a>
              </p>
            </div>

          </div>
        </div>
      `,
    });

    if (error) {
      console.error('[Welcome Email Dispatch Error]:', error);

      return NextResponse.json(
        { message: 'Welcome email could not be sent.' },
        { status: 502 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[Welcome Email Exception]:', error);

    return NextResponse.json(
      { message: 'Welcome email could not be sent.' },
      { status: 500 },
    );
  }
}
