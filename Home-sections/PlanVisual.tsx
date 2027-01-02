'use client';

import { motion } from 'framer-motion';

// Vaults included in each plan, and how full the capacity bar looks
const PLANS = {
    free: { vaults: 1, fill: 20, label: '100,000' },
    pro: { vaults: 2, fill: 65, label: '500,000' },
    premium: { vaults: 3, fill: 100, label: 'Unlimited' },
};

export default function PlanVisual({ plan }: { plan: keyof typeof PLANS }) {
    const { vaults, fill, label } = PLANS[plan];

    return (
        <div className="mt-6">
            <div className="grid grid-cols-3 gap-2" aria-hidden="true">
                {[0, 1, 2].map((slot) => (
                    <div
                        key={slot}
                        className={`relative h-20 overflow-hidden border ${
                            slot < vaults ? 'border-emerald-900 bg-white' : 'border-dashed border-gray-300'
                        }`}
                    >
                        {slot < vaults && (
                            <motion.div
                                initial={{ scaleY: 0 }}
                                whileInView={{ scaleY: 1 }}
                                viewport={{ once: true }}
                                transition={{ duration: 0.9, delay: 0.2 + slot * 0.2, ease: 'easeOut' }}
                                style={{ height: `${fill}%` }}
                                className="absolute bottom-0 left-0 w-full origin-bottom bg-emerald-900"
                            />
                        )}
                    </div>
                ))}
            </div>
            <p className="mt-2 text-[10px] uppercase tracking-[0.12em] text-gray-500">
                {vaults} {vaults === 1 ? 'vault' : 'vaults'} included · {label} capacity each
            </p>
        </div>
    );
}