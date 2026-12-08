
'use client';

import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { ArrowRight } from 'lucide-react';

export default function PrivacyPolicyPage() {
  const lastUpdated = 'December 8, 2026';

  return (
    <div className="min-h-screen bg-[#f1f1f1] text-gray-900 antialiased selection:bg-emerald-500/10 selection:text-emerald-900">
      <Header />

      <main>
        {/* HERO / DOCUMENT HEADER */}
        <section className="px-5 pb-16 pt-28 sm:px-8 sm:pb-20 sm:pt-32 lg:px-12 lg:pb-24 lg:pt-36">
          <div className="mx-auto max-w-[1440px]">
            <div className="pt-10 sm:pt-14 lg:pt-16">
              <h1 className="max-w-5xl text-[clamp(3rem,7.5vw,7.5rem)] font-bold leading-[0.9] tracking-[-0.06em] text-gray-900">
                Privacy
                <br />
                <span className="text-emerald-900">Policy.</span>
              </h1>

              <div className="mt-12 grid grid-cols-1 gap-8 border-t border-gray-300 pt-7 sm:grid-cols-[1fr_1.5fr] lg:mt-16">
                <div>
                  <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-gray-400">
                    Last updated
                  </span>

                  <p className="mt-3 text-sm font-medium text-gray-900">
                    {lastUpdated}
                  </p>
                </div>

                <p className="max-w-2xl text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                  This policy explains how Monietar collects, uses,
                  stores, protects, and shares information when you
                  use our website, products, and services.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* INTRODUCTION */}
        <section className="bg-white px-5 pb-15">
          <div className="mx-auto max-w-[1440px]">
            <div className="grid grid-cols-1 gap-12 pt-12 lg:grid-cols-[1fr_1.5fr] lg:gap-20 lg:pt-16">
              <div>
                <p className="mb-5 text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-900">
                  1. Introduction
                </p>

                <h2 className="max-w-xl text-3xl font-bold leading-[0.98] tracking-[-0.045em] text-gray-900 sm:text-5xl">
                  Your data deserves to be handled with care.
                </h2>
              </div>

              <div className="max-w-2xl space-y-6 text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                <p>
                  Welcome to Monietar (&ldquo;we,&rdquo; &ldquo;our,&rdquo; or
                  &ldquo;us&rdquo;), a business financial management
                  platform operated under Algoritic Inc. We help
                  businesses organise their financial records,
                  understand their income and expenses, and keep
                  track of their money in one place.
                </p>

                <p>
                  This Privacy Policy explains how we collect, use,
                  store, share, and protect information when you
                  visit our website or use Monietar. It also explains
                  the choices and rights available to you regarding
                  your information.
                </p>

                <p>
                  By using Monietar, you acknowledge that your
                  information will be handled as described in this
                  policy. If you do not agree with this policy,
                  please do not use the platform.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* INFORMATION WE COLLECT */}
        <section className="bg-[#f1f1f1] px-5 pb-15">
          <div className="mx-auto max-w-[1440px]">
            <div className="grid grid-cols-1 gap-12 pt-12 lg:grid-cols-[1fr_1.5fr] lg:gap-20 lg:pt-16">
              <div>
                <p className="mb-5 text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-900">
                  2. Information We Collect
                </p>

                <h2 className="max-w-xl text-3xl font-bold leading-[0.98] tracking-[-0.045em] text-gray-900 sm:text-5xl">
                  The information needed to run the platform.
                </h2>
              </div>

              <div className="max-w-2xl">
                <p className="mb-8 text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                  We collect information that you provide when
                  creating an account, managing your business
                  records, importing documents, or using available
                  Monietar features. This may include:
                </p>

                <div className="border-t border-gray-300">
                  <div className="border-b border-gray-300 py-7">
                    <h3 className="text-sm font-semibold text-gray-900">
                      Account Information
                    </h3>

                    <p className="mt-3 text-sm font-light leading-6 text-gray-500">
                      Your name, email address, business or
                      organisation name, account details, and
                      information required to authenticate and
                      maintain your account.
                    </p>
                  </div>

                  <div className="border-b border-gray-300 py-7">
                    <h3 className="text-sm font-semibold text-gray-900">
                      Financial and Business Records
                    </h3>

                    <p className="mt-3 text-sm font-light leading-6 text-gray-500">
                      Income and expense records, transaction
                      descriptions, amounts, dates, payment
                      categories, physical cash records, balances,
                      and other financial information you enter
                      into Monietar.
                    </p>
                  </div>

                  <div className="border-b border-gray-300 py-7">
                    <h3 className="text-sm font-semibold text-gray-900">
                      Uploaded Documents
                    </h3>

                    <p className="mt-3 text-sm font-light leading-6 text-gray-500">
                      Bank statements and other financial documents
                      you choose to upload, including supported PDF
                      and CSV files. We use the information in these
                      documents to help organise your business
                      financial records.
                    </p>
                  </div>

                  <div className="border-b border-gray-300 py-7">
                    <h3 className="text-sm font-semibold text-gray-900">
                      Currency and Business Activity Data
                    </h3>

                    <p className="mt-3 text-sm font-light leading-6 text-gray-500">
                      Currency balances, exchange amounts, rates
                      entered by you, exchange records, and other
                      business activity information you choose to
                      manage through available Monietar features.
                    </p>
                  </div>

                  <div className="py-7">
                    <h3 className="text-sm font-semibold text-gray-900">
                      Technical and Usage Information
                    </h3>

                    <p className="mt-3 text-sm font-light leading-6 text-gray-500">
                      Information such as IP addresses, browser
                      type, device and operating system details,
                      access times, and technical logs. This
                      information helps us maintain platform
                      security, troubleshoot issues, and improve
                      the service.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* HOW WE USE YOUR INFORMATION */}
        <section className="bg-white px-5 pb-15">
          <div className="mx-auto max-w-[1440px]">
            <div className="grid grid-cols-1 gap-12 pt-12 lg:grid-cols-[1fr_1.5fr] lg:gap-20 lg:pt-16">
              <div>
                <p className="mb-5 text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-900">
                  3. How We Use Your Information
                </p>

                <h2 className="max-w-xl text-3xl font-bold leading-[0.98] tracking-[-0.045em] text-gray-900 sm:text-5xl">
                  Information should serve a purpose.
                </h2>
              </div>

              <div className="max-w-2xl">
                <p className="text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                  We use the information collected to provide,
                  maintain, and improve Monietar. This includes:
                </p>

                <div className="mt-8 border-t border-gray-200">
                  {[
                    'Creating and maintaining your account and providing access to Monietar features.',
                    'Organising manually entered financial records and information extracted from uploaded bank statements.',
                    'Calculating and displaying financial summaries, income, expenses, profit and loss, and cash-flow information.',
                    'Helping you manage physical cash records and track activity across supported currencies.',
                    'Generating requested reports, including AI-powered voice reports where that feature is available and used.',
                    'Responding to support requests, troubleshooting technical issues, and improving the platform.',
                    'Detecting suspicious activity, protecting accounts, and meeting applicable legal obligations.',
                  ].map((item, index) => (
                    <div
                      key={item}
                      className="grid grid-cols-[40px_1fr] gap-4 border-b border-gray-200 py-6"
                    >
                      <span className="text-[10px] font-semibold tracking-[0.15em] text-gray-400">
                        {String(index + 1).padStart(2, '0')}
                      </span>

                      <p className="text-sm font-light leading-6 text-gray-500">
                        {item}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* DATA PROTECTION */}
        <section className="bg-[#f1f1f1] px-5 pb-15">
          <div className="mx-auto max-w-[1440px]">
            <div className="grid grid-cols-1 gap-12 pt-12 lg:grid-cols-[1fr_1.5fr] lg:gap-20 lg:pt-16">
              <div>
                <p className="mb-5 text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-900">
                  4. Data Protection and Security
                </p>

                <h2 className="max-w-xl text-3xl font-bold leading-[0.98] tracking-[-0.045em] text-gray-900 sm:text-5xl">
                  Protection is part of the architecture.
                </h2>
              </div>

              <div className="max-w-2xl space-y-6 text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                <p>
                  We take the security of your business and financial
                  information seriously. We use technical and
                  organisational safeguards, including encryption
                  and access controls, to help protect information
                  against unauthorised access, loss, alteration, or
                  disclosure.
                </p>

                <p>
                  Access to information is intended to be limited to
                  authorised systems and individuals who need it to
                  provide, maintain, or support the service.
                </p>

                <p>
                  Monietar&apos;s current launch features rely on
                  information you enter or documents you upload.
                  You do not need to connect your bank account or
                  provide your bank login credentials to use these
                  features.
                </p>

                <p>
                  No method of storing or transmitting information
                  over the internet is completely secure. While we
                  work to protect your information, we cannot
                  guarantee absolute security.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* SHARING & DISCLOSURE */}
        <section className="bg-white px-5 pb-15">
          <div className="mx-auto max-w-[1440px]">
            <div className="grid grid-cols-1 gap-12 pt-12 lg:grid-cols-[1fr_1.5fr] lg:gap-20 lg:pt-16">
              <div>
                <p className="mb-5 text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-900">
                  5. Sharing and Disclosure of Data
                </p>

                <h2 className="max-w-xl text-3xl font-bold leading-[0.98] tracking-[-0.045em] text-gray-900 sm:text-5xl">
                  Your information is not a product.
                </h2>
              </div>

              <div className="max-w-2xl">
                <p className="text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                  We do not sell, rent, or trade your personal or
                  business financial information to third parties
                  for their own marketing purposes. We may share
                  information only where necessary for the
                  following purposes:
                </p>

                <div className="mt-8 border-t border-gray-200">
                  <div className="border-b border-gray-200 py-7">
                    <h3 className="text-sm font-semibold text-gray-900">
                      Service Providers
                    </h3>

                    <p className="mt-3 text-sm font-light leading-6 text-gray-500">
                      We may work with trusted third-party providers
                      that help us host the platform, store
                      information, process documents, maintain
                      security, provide technical services, or
                      support other parts of Monietar&apos;s
                      operations. These providers may access
                      information only as necessary to perform
                      their services.
                    </p>
                  </div>

                  <div className="border-b border-gray-200 py-7">
                    <h3 className="text-sm font-semibold text-gray-900">
                      AI and Report Services
                    </h3>

                    <p className="mt-3 text-sm font-light leading-6 text-gray-500">
                      If you use an AI-powered reporting feature,
                      relevant business information may be
                      processed to generate the report you request.
                      Any third-party service involved in providing
                      that feature may process the information
                      needed to complete the request.
                    </p>
                  </div>

                  <div className="py-7">
                    <h3 className="text-sm font-semibold text-gray-900">
                      Legal Requirements
                    </h3>

                    <p className="mt-3 text-sm font-light leading-6 text-gray-500">
                      We may disclose information when required by
                      applicable law, a valid legal process, a court
                      order, or a lawful request from an authorised
                      regulatory or government authority.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHTS */}
        <section className="bg-[#f1f1f1] px-5 pb-15">
          <div className="mx-auto max-w-[1440px]">
            <div className="grid grid-cols-1 gap-12 pt-12 lg:grid-cols-[1fr_1.5fr] lg:gap-20 lg:pt-16">
              <div>
                <p className="mb-5 text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-900">
                  6. Your Rights and Data Controls
                </p>

                <h2 className="max-w-xl text-3xl font-bold leading-[0.98] tracking-[-0.045em] text-gray-900 sm:text-5xl">
                  You have control over your data.
                </h2>
              </div>

              <div className="max-w-2xl">
                <p className="text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                  Depending on applicable data protection laws and
                  your location, you may have the right to:
                </p>

                <div className="mt-8 border-t border-gray-300">
                  {[
                    'Request access to the personal information we hold about you.',
                    'Ask us to correct information that is inaccurate or incomplete.',
                    'Request deletion of your personal information, subject to applicable legal and operational requirements.',
                    'Object to or request restrictions on certain types of information processing where applicable.',
                    'Withdraw consent where processing is based on your consent.',
                  ].map((item, index) => (
                    <div
                      key={item}
                      className="grid grid-cols-[40px_1fr] gap-4 border-b border-gray-300 py-6"
                    >
                      <span className="text-[10px] font-semibold tracking-[0.15em] text-gray-400">
                        {String(index + 1).padStart(2, '0')}
                      </span>

                      <p className="text-sm font-light leading-6 text-gray-500">
                        {item}
                      </p>
                    </div>
                  ))}
                </div>

                <p className="mt-7 text-sm font-light leading-7 text-gray-500">
                  To exercise these rights, contact us using the
                  details in the Legal Contact Information section.
                  We may need to verify your identity before
                  processing a request. Some requests may be
                  limited where we have a legal obligation to
                  retain certain information.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* DATA RETENTION */}
        <section className="bg-white px-5 pb-15">
          <div className="mx-auto max-w-[1440px]">
            <div className="grid grid-cols-1 gap-12 pt-12 lg:grid-cols-[1fr_1.5fr] lg:gap-20 lg:pt-16">
              <div>
                <p className="mb-5 text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-900">
                  7. Data Retention
                </p>

                <h2 className="max-w-xl text-3xl font-bold leading-[0.98] tracking-[-0.045em] text-gray-900 sm:text-5xl">
                  We keep information for a reason.
                </h2>
              </div>

              <div className="max-w-2xl space-y-6 text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                <p>
                  We retain personal and business information for
                  as long as reasonably necessary to provide
                  Monietar, maintain your account, support your use
                  of the platform, and fulfil the purposes described
                  in this policy.
                </p>

                <p>
                  We may also retain certain information where
                  necessary to comply with legal obligations,
                  resolve disputes, enforce our agreements, or
                  protect the security of our services.
                </p>

                <p>
                  When information is no longer required for these
                  purposes, we will take appropriate steps to
                  delete it or otherwise handle it in accordance
                  with applicable requirements.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* POLICY ADJUSTMENTS */}
        <section className="bg-[#f1f1f1] px-5 pb-15">
          <div className="mx-auto max-w-[1440px]">
            <div className="grid grid-cols-1 gap-12 pt-12 lg:grid-cols-[1fr_1.5fr] lg:gap-20 lg:pt-16">
              <div>
                <p className="mb-5 text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-900">
                  8. Policy Adjustments
                </p>

                <h2 className="max-w-xl text-3xl font-bold leading-[0.98] tracking-[-0.045em] text-gray-900 sm:text-5xl">
                  Policies evolve with the platform.
                </h2>
              </div>

              <div className="max-w-2xl">
                <p className="text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                  We may update this Privacy Policy from time to
                  time to reflect changes to Monietar, our
                  information-handling practices, or applicable
                  legal requirements.
                </p>

                <p className="mt-6 text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                  When we make significant changes, we will take
                  reasonable steps to notify users, such as
                  publishing an updated policy on our website or
                  sending a notice through an appropriate
                  communication channel.
                </p>

                <p className="mt-6 text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                  The latest revision date will always be displayed
                  at the top of this page. We encourage you to
                  review this policy periodically.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* CONTACT */}
        <section className="bg-white px-5 pb-15">
          <div className="mx-auto max-w-[1440px]">
            <div className="grid grid-cols-1 gap-12 pt-12 lg:grid-cols-[1fr_1.5fr] lg:gap-20 lg:pt-16">
              <div>
                <p className="mb-5 text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-900">
                  9. Legal Contact Information
                </p>

                <h2 className="max-w-xl text-3xl font-bold leading-[0.98] tracking-[-0.045em] text-gray-900 sm:text-5xl">
                  Questions about your data?
                </h2>
              </div>

              <div className="max-w-2xl">
                <p className="text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                  If you have questions about this Privacy Policy,
                  how your information is handled, or wish to
                  exercise your data protection rights, you can
                  contact us through the details below:
                </p>

                <div className="mt-8 border-t border-gray-300">
                  <div className="grid grid-cols-[120px_1fr] border-b border-gray-300 py-5 text-sm">
                    <span className="text-gray-400">Entity</span>

                    <span className="font-medium text-gray-900">
                      Monietar{' '}
                      <span className="text-gray-400">
                        Powered by{' '}
                        <a
                          href="https://algoritic.com.ng"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline decoration-gray-300 underline-offset-4 transition-colors hover:text-emerald-900 hover:decoration-emerald-900"
                        >
                          Algoritic Inc.
                        </a>
                      </span>
                    </span>
                  </div>

                  <div className="grid grid-cols-[120px_1fr] border-b border-gray-300 py-5 text-sm">
                    <span className="text-gray-400">
                      Inquiries Email
                    </span>

                    <a
                      href="mailto:hello@monietar.com.ng"
                      className="font-medium text-gray-900 underline decoration-gray-300 underline-offset-4 transition-colors hover:text-emerald-900 hover:decoration-emerald-900"
                    >
                      hello@monietar.com.ng
                    </a>
                  </div>

                  <div className="grid grid-cols-[120px_1fr] py-5 text-sm">
                    <span className="text-gray-400">Attention</span>

                    <span className="font-medium text-gray-900">
                      Data Privacy & Compliance Desk
                    </span>
                  </div>
                </div>

                <a
                  href="mailto:hello@monietar.com.ng"
                  className="group mt-8 inline-flex items-center gap-3 border border-gray-900 px-5 py-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-gray-900 transition-colors duration-300 hover:bg-gray-900 hover:text-white"
                >
                  Contact privacy desk
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1" />
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
