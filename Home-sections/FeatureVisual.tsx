'use client';

import { motion } from 'framer-motion';
import { Check } from 'lucide-react';

const inView = { once: true, amount: 0.5 };

// Illustrative cards only: no real customer figures
function Receipt() {
    return (
        <div className="space-y-2">
            {['Goods sold', 'Cash paid', 'Transfer paid'].map((row, i) => (
                <motion.div
                    key={row}
                    initial={{ opacity: 0, x: -16 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={inView}
                    transition={{ delay: i * 0.2 }}
                    className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs text-gray-700"
                >
                    {row}
                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                </motion.div>
            ))}
        </div>
    );
}

function CashFlow() {
    return (
        <svg viewBox="0 0 220 100" className="w-full" fill="none">
            <path d="M0 98H220M0 66H220M0 34H220" stroke="#d1fae5" />
            <motion.path
                d="M4 86L40 70L74 78L112 48L146 56L182 26L216 12"
                stroke="#064e3b"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: 0 }}
                whileInView={{ pathLength: 1 }}
                viewport={inView}
                transition={{ duration: 1.4 }}
            />
        </svg>
    );
}

function Stock() {
    const items: [string, number][] = [['Rice', 85], ['Oil', 55], ['Soap', 18]];
    return (
        <div className="space-y-3">
            {items.map(([name, level]) => (
                <div key={name} className="flex items-center gap-3 text-xs text-gray-700">
                    <span className="w-8">{name}</span>
                    <div className="h-2.5 flex-1 rounded-full bg-white">
                        <motion.div
                            initial={{ width: 0 }}
                            whileInView={{ width: `${level}%` }}
                            viewport={inView}
                            transition={{ duration: 1 }}
                            className={`h-full rounded-full ${level < 30 ? 'bg-amber-500' : 'bg-emerald-800'}`}
                        />
                    </div>
                </div>
            ))}
        </div>
    );
}

function Growth() {
    return (
        <div className="flex h-28 items-end gap-2">
            {[28, 40, 36, 58, 70, 92].map((height, i) => (
                <motion.div
                    key={i}
                    initial={{ height: 0 }}
                    whileInView={{ height: `${height}%` }}
                    viewport={inView}
                    transition={{ duration: 0.7, delay: i * 0.1 }}
                    className="flex-1 rounded-t-md bg-emerald-800"
                />
            ))}
        </div>
    );
}

const visuals: Record<string, () => React.JSX.Element> = {
    'Sell and get paid': Receipt,
    'Track your money': CashFlow,
    'Run your shop': Stock,
    Grow: Growth,
};

export default function FeatureVisual({ title }: { title: string }) {
    const Visual = visuals[title];
    if (!Visual) return null;

    return (
        <div aria-hidden="true" className="mt-5 max-w-xs rounded-2xl bg-emerald-50 p-4">
            <Visual />
        </div>
    );
}
