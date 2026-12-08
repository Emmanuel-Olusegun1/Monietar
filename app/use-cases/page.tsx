
'use client';

import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { motion } from 'framer-motion';
import {
  Store,
  Globe2,
  Users,
  Check,
  ShoppingBag,
  Utensils,
  Shirt,
  Monitor,
  BriefcaseBusiness,
  Stethoscope,
  Wheat,
  Factory,
  Truck,
  GraduationCap,
  Building2,
  Package,
  Plane,
} from 'lucide-react';

export default function UseCasesPage() {
  const useCases = [
    {
      id: 'retail-merchants',
      icon: Store,
      number: '01',
      badge: 'Retail & Commerce',
      title: 'Know where your business money goes, every day.',
      description:
        'For shop owners and retail businesses managing daily sales, supplier payments, cash transactions, and business expenses across different payment channels.',
      painPoint:
        'When sales records, bank statements, cash transactions, and expenses are kept in different places, it becomes difficult to know how much the business actually makes or has available.',
      solution:
        'Monietar brings your manually recorded transactions, imported bank statement information, and physical cash records into one financial view, helping you understand your income, expenses, and business cash position.',
      benefits: [
        'Organised financial records',
        'Clearer daily cash position',
        'Better understanding of business profit',
      ],
    },
    {
      id: 'growing-businesses',
      icon: Users,
      number: '02',
      badge: 'Growing Businesses',
      title: 'Make better decisions as your business gets bigger.',
      description:
        'For growing businesses managing more transactions, additional expenses, multiple business activities, and increasingly complex financial records.',
      painPoint:
        'As a business grows, keeping track of income, operating expenses, supplier payments, and cash movement becomes harder. Records can become scattered, making it difficult to understand overall performance.',
      solution:
        'Monietar helps organise business transactions and financial records in one place. With statement imports, manual entries, and financial summaries, owners can get a clearer view of how the business is performing.',
      benefits: [
        'More organised bookkeeping',
        'Clearer income and expense tracking',
        'Better visibility into business performance',
      ],
    },
    {
      id: 'cross-border',
      icon: Globe2,
      number: '03',
      badge: 'Cross-Border Trade',
      title: 'Keep track of your money across different currencies.',
      description:
        'For businesses buying from or selling across Nigeria and Francophone West Africa, where transactions and operating costs involve more than one currency.',
      painPoint:
        'When business money moves between Naira and CFA Franc, separate records and changing exchange rates can make it difficult to understand the actual cost of transactions and the business’s overall financial position.',
      solution:
        'Monietar helps you maintain financial records across supported currencies, record your own exchange rates, and keep track of currency movements alongside your other business transactions.',
      benefits: [
        'Organised multi-currency records',
        'Clearer currency exchange history',
        'Better visibility into cross-border costs',
      ],
    },
  ];

  const industries = [
    { title: 'Retail & Commerce', icon: ShoppingBag },
    { title: 'Food & Hospitality', icon: Utensils },
    { title: 'Fashion & Beauty', icon: Shirt },
    { title: 'Technology & Startups', icon: Monitor },
    { title: 'Professional Services', icon: BriefcaseBusiness },
    { title: 'Healthcare', icon: Stethoscope },
    { title: 'Agriculture', icon: Wheat },
    { title: 'Manufacturing', icon: Factory },
    { title: 'Wholesale & Distribution', icon: Package },
    { title: 'Transportation & Logistics', icon: Truck },
    { title: 'Education', icon: GraduationCap },
    { title: 'Construction & Real Estate', icon: Building2 },
    { title: 'Import & Export', icon: Plane },
  ];

  return (
    <div className="min-h-screen bg-[#f1f1f1] font-sans text-gray-900 antialiased selection:bg-emerald-900/10 selection:text-emerald-900">
      <Header />

      <main>
        {/* Hero */}
        <section className="px-5 pb-20 pt-28 sm:px-8 sm:pb-24 sm:pt-32 lg:px-12 lg:pb-28 lg:pt-36">
          <div className="mx-auto max-w-[1440px]">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
            >
              <h1 className="mt-5 max-w-6xl text-[clamp(3.2rem,8vw,8rem)] font-bold leading-[0.88] tracking-[-0.065em] text-gray-950">
                Built around
                <br />
                <span className="text-emerald-900">
                  how businesses actually operate.
                </span>
              </h1>
            </motion.div>

            <motion.div
              className="mt-12 grid grid-cols-1 gap-8 border-t border-gray-300 pt-7 sm:grid-cols-[1fr_1.5fr] lg:mt-16"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.6, delay: 0.15 }}
            >
              <div>
                <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-gray-400">
                  Financial intelligence
                </span>

                <p className="mt-3 text-sm font-medium text-gray-900">
                  Designed for growing businesses
                </p>
              </div>

              <p className="max-w-2xl text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                From everyday retail transactions to growing business
                operations and cross-border trade, Monietar helps
                businesses bring their financial records together,
                understand their numbers, and make more informed
                decisions.
              </p>
            </motion.div>
          </div>
        </section>

        {/* Use Cases */}
        <section className="bg-white px-5 py-20 sm:px-8 lg:px-12 lg:py-28">
          <div className="mx-auto max-w-[1440px]">
            <div className="mb-14 border-b border-gray-300 pb-6">
              <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-900">
                Where Monietar fits
              </span>
            </div>

            <div className="divide-y divide-gray-300">
              {useCases.map((uc, index) => {
                const IconComponent = uc.icon;

                return (
                  <motion.article
                    key={uc.id}
                    className="grid grid-cols-1 gap-10 py-14 first:pt-0 last:pb-0 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20 lg:py-20"
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{
                      duration: 0.55,
                      delay: index * 0.05,
                    }}
                  >
                    {/* Meta */}
                    <div>
                      <div className="flex items-start justify-between">
                        <span className="font-mono text-[10px] tracking-widest text-gray-400">
                          {uc.number}
                        </span>

                        <IconComponent className="h-5 w-5 text-emerald-900" />
                      </div>

                      <div className="mt-10">
                        <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-emerald-900">
                          {uc.badge}
                        </span>

                        <p className="mt-4 max-w-xs text-xs leading-5 text-gray-400">
                          A practical use case for businesses that
                          need better organised financial records
                          and a clearer understanding of their money.
                        </p>
                      </div>
                    </div>

                    {/* Main Content */}
                    <div>
                      <h2 className="max-w-4xl text-3xl font-semibold leading-[1.02] tracking-[-0.045em] text-gray-950 sm:text-4xl lg:text-5xl">
                        {uc.title}
                      </h2>

                      <p className="mt-6 max-w-3xl text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                        {uc.description}
                      </p>

                      <div className="mt-10 grid grid-cols-1 gap-8 border-t border-gray-200 pt-8 md:grid-cols-2">
                        {/* Friction */}
                        <div>
                          <div className="mb-3 flex items-center gap-2">
                            <span className="h-1.5 w-1.5 bg-gray-400" />

                            <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-gray-400">
                              The friction
                            </span>
                          </div>

                          <p className="text-sm leading-6 text-gray-600">
                            {uc.painPoint}
                          </p>
                        </div>

                        {/* Impact */}
                        <div>
                          <div className="mb-3 flex items-center gap-2">
                            <span className="h-1.5 w-1.5 bg-emerald-900" />

                            <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-emerald-900">
                              Monietar impact
                            </span>
                          </div>

                          <p className="text-sm leading-6 text-gray-700">
                            {uc.solution}
                          </p>
                        </div>
                      </div>

                      {/* Benefits */}
                      <div className="mt-8 border-t border-gray-200 pt-6">
                        <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-gray-400">
                          What changes
                        </span>

                        <div className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
                          {uc.benefits.map((benefit, benefitIndex) => (
                            <div
                              key={benefitIndex}
                              className="flex items-center gap-2"
                            >
                              <Check className="h-3.5 w-3.5 text-emerald-900" />

                              <span className="text-xs font-medium text-gray-700">
                                {benefit}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </motion.article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Industries Marquee */}
        <section className="overflow-hidden bg-[#f1f1f1] py-20 lg:py-28">
          <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-12">
            <motion.div
              className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_1.5fr]"
              initial={{ opacity: 0, y: 15 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6 }}
            >
              <div>
                <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-emerald-900">
                  Across industries
                </span>

                <h2 className="mt-5 max-w-xl text-3xl font-bold leading-[0.98] tracking-[-0.045em] text-gray-950 sm:text-5xl">
                  Supporting businesses
                  <br />
                  <span className="text-emerald-900">
                    across every industry.
                  </span>
                </h2>
              </div>

              <p className="max-w-2xl text-sm font-light leading-7 text-gray-600 sm:text-base sm:leading-8">
                Whether you sell products, provide services, manufacture
                goods, or operate across borders, Monietar helps bring
                your business finances into clearer view.
              </p>
            </motion.div>
          </div>

          {/* Scrolling Industries */}
          <div className="relative mt-14 border-y border-gray-300 py-8">
            <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-[#f1f1f1] to-transparent sm:w-24" />

            <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-[#f1f1f1] to-transparent sm:w-24" />

            <motion.div
              className="flex w-max"
              animate={{ x: ['0%', '-50%'] }}
              transition={{
                duration: 45,
                ease: 'linear',
                repeat: Infinity,
              }}
            >
              {[0, 1].map((group) => (
                <div
                  key={group}
                  className="flex shrink-0 items-center gap-10 pr-10 sm:gap-14 sm:pr-14"
                  aria-hidden={group === 1}
                >
                  {industries.map((industry) => {
                    const Icon = industry.icon;

                    return (
                      <div
                        key={`${group}-${industry.title}`}
                        className="flex shrink-0 items-center gap-3 text-gray-700"
                      >
                        <Icon className="h-5 w-5 text-emerald-900" />

                        <span className="whitespace-nowrap text-sm font-medium tracking-tight sm:text-base">
                          {industry.title}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </motion.div>
          </div>
        </section>

        {/* Closing Statement */}
        <section className="bg-white px-5 py-20 sm:px-8 lg:px-12 lg:py-28">
          <div className="mx-auto max-w-[1440px]">
            <motion.div
              className="border-t border-gray-300 pt-8"
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6 }}
            >
              <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-gray-400">
                The bigger picture
              </span>

              <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[1.5fr_1fr] lg:items-end">
                <h2 className="max-w-5xl text-3xl font-bold leading-[0.98] tracking-[-0.05em] text-gray-950 sm:text-5xl lg:text-6xl">
                  Your business is already generating the data.
                  <span className="text-emerald-900">
                    {' '}
                    Monietar helps you make sense of it.
                  </span>
                </h2>

                <p className="max-w-md text-sm font-light leading-7 text-gray-500 lg:justify-self-end lg:text-right">
                  From everyday transactions to cash flow, business
                  expenses, and cross-border activity, the goal is
                  simple: give business owners a clearer financial
                  picture without adding unnecessary complexity
                  to the way they work.
                </p>
              </div>
            </motion.div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
