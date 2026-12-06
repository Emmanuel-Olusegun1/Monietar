
'use client';

import { motion } from 'framer-motion';
import Marquee from 'react-fast-marquee';

const businessTypes = [
  'Retail & Commerce',
  'Startups',
  'Small Businesses',
  'Service Businesses',
  'Growing Companies',
  'Cross-border Businesses',
];

export default function Trustbar() {
  return (
    <section className="relative overflow-hidden bg-[#f1f1f1]">
      <div className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-12">

        {/* Editorial divider */}
        <div className="border-t border-gray-300/80" />

        <div className="py-7 sm:py-9">

          {/* Section heading */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            className="mb-7 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-[9px] font-medium uppercase tracking-[0.18em] text-gray-400 sm:text-[10px]">
              Built for the businesses driving Africa forward
            </p>
          </motion.div>

          {/* Business categories marquee */}
          <motion.div
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.15 }}
            className="relative"
          >
            <div className="[mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
              <Marquee
                speed={35}
                gradient={false}
                pauseOnHover
                className="[scrollbar-width:none] [-ms-overflow-style:none] [-webkit-overflow-scrolling:touch]"
              >
                {businessTypes.map((business, i) => (
                  <motion.div
                    key={`${business}-${i}`}
                    className="mx-8 flex h-9 flex-shrink-0 items-center sm:mx-10 sm:h-10"
                    whileHover={{
                      scale: 1.04,
                      transition: { duration: 0.2 },
                    }}
                  >
                    <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-gray-400 transition-colors duration-300 hover:text-emerald-900 sm:text-base">
                      {business}
                    </span>
                  </motion.div>
                ))}
              </Marquee>
            </div>
          </motion.div>
        </div>

        {/* Bottom editorial divider */}
        <div className="border-b border-gray-300/80" />
      </div>

      <style jsx global>{`
        .marquee-container {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }

        .marquee-container::-webkit-scrollbar {
          display: none;
        }
      `}</style>
    </section>
  );
}
