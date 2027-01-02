'use client';

import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import FeatureVisual from './FeatureVisual';

const groups = [
  {
    title: 'Sell and get paid',
    items: [
      ['Sales and services', 'Record goods or services, by cash, transfer or both.'],
      ['Invoices and receipts', 'Create and share professional invoices and receipts.'],
      ['Who’s owing', 'Track credit sales and part-payments.'],
    ],
  },
  {
    title: 'Track your money',
    items: [
      ['Profit and expenses', 'See what you spent and what you gained.'],
      ['Cash and bank', 'Manage cash vaults and import statements.'],
      ['Multi-currency', 'Record other currencies and your exchange rates.'],
    ],
  },
  {
    title: 'Run your shop',
    items: [
      ['Stock', 'See what’s left, what’s running low and what sells fast.'],
      ['Team', 'See who sold what, even when you’re away.'],
      ['Daily summary', 'Get the day’s results in the app.'],
    ],
  },
  {
    title: 'Grow',
    items: [
      ['Reports', 'Create and export clear business records.'],
      ['Credit readiness', 'Build a record of your business that you can show a lender.'],
      ['Mistake correction', 'Reverse wrong entries while keeping the history.'],
    ],
  },
];

// Title and features drift at different speeds to give the parallax effect
function Group({ group }: { group: (typeof groups)[number] }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });
  const titleY = useTransform(scrollYProgress, [0, 1], [48, -48]);
  const itemsY = useTransform(scrollYProgress, [0, 1], [20, -20]);

  return (
    <div
      ref={ref}
      className="grid gap-6 border-b border-gray-200 py-14 lg:grid-cols-[1fr_3fr] lg:gap-10 lg:py-20"
    >
      <motion.div style={{ y: reduceMotion ? 0 : titleY }}>
        <h3 className="text-2xl font-semibold tracking-[-0.035em] text-emerald-900 sm:text-3xl">
          {group.title}
        </h3>
        <FeatureVisual title={group.title} />
      </motion.div>

      <motion.dl
        style={{ y: reduceMotion ? 0 : itemsY }}
        className="grid gap-6 sm:grid-cols-3 sm:gap-8"
      >
        {group.items.map(([name, desc]) => (
          <div key={name} className="border-t border-gray-200 pt-4">
            <dt className="text-lg font-medium leading-snug tracking-[-0.015em] text-gray-900">
              {name}
            </dt>
            <dd className="mt-2 text-sm leading-5 text-gray-500">{desc}</dd>
          </div>
        ))}
      </motion.dl>
    </div>
  );
}

export default function Feature() {
  return (
    <section id="features" className="bg-white px-4 py-16 sm:px-6 md:py-20 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <motion.div
          className="mb-10 flex flex-col gap-5 pt-6 md:mb-12 md:flex-row md:items-end md:justify-between"
          initial={{ opacity: 0, y: 15 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
        >
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-gray-500">
              The Monietar System
            </span>
            <h2 className="mt-3 max-w-2xl text-3xl font-semibold tracking-[-0.035em] text-gray-950 sm:text-4xl md:text-5xl">
              Everything you need to
              <span className="text-emerald-900"> know your money.</span>
            </h2>
          </div>

          <p className="max-w-sm text-sm leading-6 text-gray-500 md:text-right">
          From bank transfers and physical cash to expenses, currencies, and financial reports, manage your business finances in one place.
          </p>
        </motion.div>

        <div className="border-t border-gray-200">
          {groups.map((group) => (
            <Group key={group.title} group={group} />
          ))}
        </div>
      </div>
    </section>
  );
}