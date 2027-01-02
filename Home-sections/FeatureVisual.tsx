'use client';

import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { Check, Download, FileText, Landmark, Undo2, Wallet } from 'lucide-react';

const view = { once: true, amount: 0.6 };
const chip = 'rounded-lg bg-white px-3 py-2 text-xs font-medium text-gray-700 shadow-sm';

// Fades and slides its content in after a delay
function Pop({ children, delay = 0, className = '' }: { children?: ReactNode; delay?: number; className?: string }) {
    return (
        <motion.div initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={view} transition={{ delay, duration: 0.5 }} className={className}>
            {children}
        </motion.div>
    );
}

// A bar that grows to the given width
function Bar({ level, delay = 0, colour = 'bg-emerald-800' }: { level: number; delay?: number; colour?: string }) {
    return (
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-white">
            <motion.div initial={{ width: 0 }} whileInView={{ width: `${level}%` }} viewport={view} transition={{ delay, duration: 0.9 }} className={`h-full rounded-full ${colour}`} />
        </div>
    );
}

// An SVG line that draws itself
function Draw({ d, delay = 0, width = 4 }: { d: string; delay?: number; width?: number }) {
    return (
        <motion.path d={d} fill="none" stroke="#064e3b" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={view} transition={{ delay, duration: 1 }} />
    );
}

const labelled = (label: string, level: number, delay: number, colour?: string) => (
    <div key={label} className="flex w-full items-center gap-3 text-xs text-gray-700">
        <span className="w-14 shrink-0">{label}</span>
        <Bar level={level} delay={delay} colour={colour} />
    </div>
);

const visuals: Record<string, ReactNode> = {
    'Sales and services': (
        <div className="flex gap-2">
            {['Cash', 'Transfer', 'Both'].map((way, i) => (
                <Pop key={way} delay={i * 0.25} className={chip}>{way}</Pop>
            ))}
        </div>
    ),
    'Invoices and receipts': (
        <svg viewBox="0 0 80 90" className="h-24">
            <rect x="8" y="3" width="64" height="84" rx="8" fill="white" />
            {['M20 20H60', 'M20 36H52', 'M20 52H58'].map((d, i) => <Draw key={d} d={d} delay={i * 0.4} />)}
            <Draw d="M28 70L37 78L55 64" delay={1.4} />
        </svg>
    ),
    'Who’s owing': (
        <div className="w-full space-y-3">
            {labelled('Paid', 60, 0.2)}
            {labelled('Owing', 40, 0.6, 'bg-amber-500')}
        </div>
    ),
    'Profit and expenses': (
        <div className="w-full space-y-3">
            {labelled('Sales', 90, 0)}
            {labelled('Expenses', 45, 0.4, 'bg-amber-500')}
            {labelled('Profit', 45, 0.8, 'bg-emerald-500')}
        </div>
    ),
    'Cash and bank': (
        <div className="flex items-center gap-4 text-emerald-900">
            <Wallet className="h-9 w-9" />
            <div className="flex gap-2">
                {[0, 1, 2].map((i) => (
                    <motion.span key={i} animate={{ opacity: [0.15, 1, 0.15] }} transition={{ duration: 1.5, delay: i * 0.3, repeat: Infinity }} className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                ))}
            </div>
            <Landmark className="h-9 w-9" />
        </div>
    ),
    'Multi-currency': (
        <div className="flex gap-3">
            {['₦', 'CFA', '$'].map((sign, i) => (
                <motion.div key={sign} animate={{ y: [0, -10, 0] }} transition={{ duration: 2, delay: i * 0.3, repeat: Infinity }} className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-sm font-bold text-emerald-900 shadow-sm">
                    {sign}
                </motion.div>
            ))}
        </div>
    ),
    Stock: (
        <div className="w-full space-y-3">
            {labelled('Rice', 85, 0)}
            {labelled('Oil', 55, 0.2)}
            {labelled('Soap', 18, 0.4, 'bg-amber-500')}
        </div>
    ),
    Team: (
        <div className="flex gap-4">
            {['A', 'B', 'C'].map((person, i) => (
                <div key={person} className="relative">
                    <Pop delay={i * 0.25} className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-800 text-sm font-semibold text-white">{person}</Pop>
                    <Pop delay={0.8 + i * 0.25} className="absolute -right-1 -top-1 rounded-full bg-white p-0.5">
                        <Check className="h-3.5 w-3.5 text-emerald-700" />
                    </Pop>
                </div>
            ))}
        </div>
    ),
    'Daily summary': (
        <div className="w-40 space-y-2">
            {['Money in', 'Money out', 'What’s left'].map((row, i) => (
                <Pop key={row} delay={i * 0.35} className={chip}>{row}</Pop>
            ))}
        </div>
    ),
    Reports: (
        <div className="flex items-center gap-4 text-emerald-900">
            <FileText className="h-14 w-14" strokeWidth={1.4} />
            <motion.div animate={{ y: [-6, 6, -6] }} transition={{ duration: 1.8, repeat: Infinity }} className="rounded-full bg-white p-3 shadow-sm">
                <Download className="h-5 w-5" />
            </motion.div>
        </div>
    ),
    'Credit readiness': (
        <svg viewBox="0 0 120 70" className="h-24">
            <path d="M12 62A48 48 0 0 1 108 62" fill="none" stroke="white" strokeWidth="12" strokeLinecap="round" />
            <Draw d="M12 62A48 48 0 0 1 94 28" width={12} />
        </svg>
    ),
    'Mistake correction': (
        <div className="w-44 space-y-2">
            <div className={`relative ${chip}`}>
                Wrong entry
                <motion.span initial={{ width: 0 }} whileInView={{ width: '60%' }} viewport={view} transition={{ delay: 0.5, duration: 0.6 }} className="absolute left-3 top-1/2 h-0.5 bg-rose-500" />
            </div>
            <Pop delay={1.2} className={`flex items-center gap-2 ${chip}`}>
                <Undo2 className="h-3.5 w-3.5" /> Reversed, history kept
            </Pop>
        </div>
    ),
};

export default function FeatureVisual({ name }: { name: string }) {
    return (
        <div aria-hidden="true" className="flex h-36 items-center justify-center rounded-2xl bg-emerald-50 p-5">
            {visuals[name]}
        </div>
    );
}
