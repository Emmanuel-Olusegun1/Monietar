// Subtle line art: globe, Africa and cash flow in Monietar's emerald.

// Simplified outline of Africa, sized to sit inside the globe
const AFRICA =
    'M120 22L210 12L290 75L430 68L500 165L570 265L690 262L600 390L575 430L585 510L535 560L500 670L380 728L350 670L300 540L315 470L270 340L190 320L100 336L50 295L10 233L15 180L85 70Z';

export default function MonietarLineBackground() {
    return (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <svg
                viewBox="0 0 800 800"
                className="absolute -right-32 top-1/2 h-[95%] -translate-y-1/2 opacity-20 sm:-right-20 sm:opacity-30 lg:right-0"
                fill="none"
                stroke="#064e3b"
                strokeWidth="1.5"
                strokeLinejoin="round"
            >
                {/* Globe */}
                <circle cx="400" cy="400" r="360" />
                {[90, 190, 290].map((rx) => (
                    <ellipse key={rx} cx="400" cy="400" rx={rx} ry="360" opacity="0.35" />
                ))}
                <path d="M74 248H726M40 400H760M74 552H726" opacity="0.35" />

                {/* Africa */}
                <path d={AFRICA} transform="translate(170 132) scale(0.7)" strokeWidth="4" />

                {/* Cash-flow lines */}
                <path d="M0 590C150 640 230 500 340 520S500 450 560 360S690 250 800 190" strokeWidth="3" />
                <path d="M0 620C160 680 260 540 370 560S540 500 610 410S720 320 800 280" strokeDasharray="4 10" />

                {/* Points along the flow */}
                {[[340, 520], [560, 360]].map(([x, y]) => (
                    <circle key={x} cx={x} cy={y} r="9" fill="#064e3b" />
                ))}
            </svg>
        </div>
    );
}