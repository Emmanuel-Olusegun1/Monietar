'use client';

import type { ReactNode } from 'react';
import { motion, useReducedMotion, type TargetAndTransition } from 'framer-motion';
import { Check, Download, FileText, Landmark, Undo2, Wallet } from 'lucide-react';

const chip = 'rounded-lg border border-emerald-100 bg-white px-3 py-2 text-xs font-medium text-gray-700';

type Values = Record<string, number>;

// Every animation shares one 5-second rhythm: arrive, hold, leave, repeat
function useCycle(from: Values, to: Values, delay: number) {
    const still = useReducedMotion();
    if (still) return { off: to, on: to };

    const frames = Object.fromEntries(
        Object.keys(to).map((key) => [key, [from[key], to[key], to[key], from[key]]])
    );
    const on: TargetAndTransition = {
        ...frames,
        transition: { duration: 5, times: [0, 0.2, 0.85, 1], delay, repeat: Infinity, repeatDelay: 0.4, ease: 'easeInOut' },
    };
    return { off: from, on };
}

type Motion = { from?: Values; to?: Values; delay?: number; className?: string; children?: ReactNode };

// Rises and scales into place
function Pop({ from = { opacity: 0, y: 14, scale: 0.85 }, to = { opacity: 1, y: 0, scale: 1 }, delay = 0, className, children }: Motion) {
    return (
        <motion.div variants={useCycle(from, to, delay)} className={className}>
            {children}
        </motion.div>
    );
}

// An SVG line that draws itself
function Draw({ d, delay = 0, width = 4 }: { d: string; delay?: number; width?: number }) {
    return (
        <motion.path d={d} fill="none" stroke="#064e3b" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" variants={useCycle({ pathLength: 0, opacity: 0 }, { pathLength: 1, opacity: 1 }, delay)} />
    );
}

// A labelled bar that fills from the left
function Bar({ label, level, delay = 0, colour = 'bg-emerald-800' }: { label: string; level: number; delay?: number; colour?: string }) {
    return (
        <div className="flex w-full items-center gap-3 text-xs text-gray-700">
            <span className="w-14 shrink-0">{label}</span>
            <div className="h-2.5 w-full rounded-full bg-white">
                <div style={{ width: `${level}%` }} className="h-full">
                    <Pop from={{ scaleX: 0 }} to={{ scaleX: 1 }} delay={delay} className={`h-full origin-left rounded-full ${colour}`} />
                </div>
            </div>
        </div>
    );
}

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
            <Draw d="M20 20H60" />
            <Draw d="M20 36H52" delay={0.25} />
            <Draw d="M20 52H58" delay={0.5} />
            <Draw d="M28 70L37 78L55 64" delay={0.9} />
        </svg>
    ),
    'Who’s owing': (
        <div className="w-full space-y-3">
            <Bar label="Paid" level={60} />
            <Bar label="Owing" level={40} delay={0.35} colour="bg-amber-500" />
        </div>
    ),
    'Profit and expenses': (
        <div className="w-full space-y-3">
            <Bar label="Sales" level={90} />
            <Bar label="Expenses" level={45} delay={0.3} colour="bg-amber-500" />
            <Bar label="Profit" level={45} delay={0.6} colour="bg-emerald-500" />
        </div>
    ),
    'Cash and bank': (
        <div className="flex items-center gap-3 text-emerald-900">
            <Wallet className="h-9 w-9" />
            <div className="relative h-5 w-24">
                {[0, 0.3, 0.6].map((delay) => (
                    <Pop key={delay} from={{ x: 0, opacity: 0 }} to={{ x: 76, opacity: 1 }} delay={delay} className="absolute left-0 top-0 flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-white">
                        ₦
                    </Pop>
                ))}
            </div>
            <Landmark className="h-9 w-9" />
        </div>
    ),
    'Multi-currency': (
        <div className="flex gap-3">
            {['₦', 'CFA', '$'].map((sign, i) => (
                <Pop key={sign} from={{ rotateY: 90, opacity: 0 }} to={{ rotateY: 0, opacity: 1 }} delay={i * 0.3} className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-emerald-800 bg-white text-sm font-bold text-emerald-900">
                    {sign}
                </Pop>
            ))}
        </div>
    ),
    Stock: (
        <div className="w-full space-y-3">
            <Bar label="Rice" level={85} />
            <Bar label="Oil" level={55} delay={0.25} />
            <Bar label="Soap" level={18} delay={0.5} colour="bg-amber-500" />
        </div>
    ),
    Team: (
        <div className="flex gap-4">
            {['A', 'B', 'C'].map((person, i) => (
                <div key={person} className="relative">
                    <Pop delay={i * 0.2} className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-800 text-sm font-semibold text-white">{person}</Pop>
                    <Pop from={{ scale: 0 }} to={{ scale: 1 }} delay={0.6 + i * 0.2} className="absolute -right-1 -top-1 rounded-full border border-emerald-100 bg-white p-0.5">
                        <Check className="h-3.5 w-3.5 text-emerald-700" />
                    </Pop>
                </div>
            ))}
        </div>
    ),
    'Daily summary': (
        <div className="w-40 space-y-1.5">
            {['Money in', 'Money out', 'What’s left'].map((row, i) => (
                <Pop key={row} from={{ opacity: 0, x: -30 }} to={{ opacity: 1, x: 0 }} delay={i * 0.3} className={chip}>{row}</Pop>
            ))}
        </div>
    ),
    Reports: (
        <div className="flex items-center gap-4 text-emerald-900">
            <FileText className="h-14 w-14" strokeWidth={1.4} />
            <Pop from={{ y: -18, opacity: 0 }} to={{ y: 0, opacity: 1 }} className="rounded-full border border-emerald-100 bg-white p-3">
                <Download className="h-5 w-5" />
            </Pop>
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
                <Pop from={{ scaleX: 0 }} to={{ scaleX: 1 }} delay={0.4} className="absolute left-3 top-1/2 h-0.5 w-20 origin-left bg-rose-500" />
            </div>
            <Pop delay={1} className={`flex items-center gap-2 ${chip}`}>
                <Undo2 className="h-3.5 w-3.5" /> Reversed, history kept
            </Pop>
        </div>
    ),
};

export default function FeatureVisual({ name }: { name: string }) {
    return (
        // Animations play while the card is on screen
        <motion.div aria-hidden="true" initial="off" whileInView="on" viewport={{ amount: 0.5 }} className="flex h-36 items-center justify-center overflow-hidden rounded-2xl bg-emerald-50 p-5">
            {visuals[name]}
        </motion.div>
    );
}