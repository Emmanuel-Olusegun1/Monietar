'use client';

import { useEffect, useRef } from 'react';

type Point = [number, number]; // [longitude, latitude]

const AFRICA: Point[] = [
    [-6, 35.8], [3, 36.8], [10, 37.2], [11, 33.5], [19, 30.5], [25, 31.8],
    [32, 31.2], [34, 27], [37, 21], [39.5, 15.5], [43, 12], [51, 11.8],
    [48, 5], [42, -1], [39, -6], [40.5, -11], [40, -16], [35, -20],
    [35.5, -24], [32, -29], [27, -34], [20, -34.8], [17, -29], [14, -22],
    [12, -16], [13.5, -9], [9, -1], [9.5, 4], [6, 4.3], [1, 6], [-4, 5.2],
    [-8, 4.4], [-13, 8.5], [-17, 14.7], [-16.5, 20], [-13, 27.5], [-9.5, 31], [-6, 35.8],
];

// Money routes from Lagos
const LAGOS: Point = [3.4, 6.5];
const CITIES: Point[] = [[-17.4, 14.7], [31.2, 30], [36.8, -1.3], [28, -26.2]];

// Names scattered over the globe
const AFRICAN_COUNTRIES = 'Algeria|Angola|Benin|Botswana|Burkina Faso|Burundi|Cabo Verde|Cameroon|Central African Republic|Chad|Comoros|Congo|DR Congo|Côte d’Ivoire|Djibouti|Egypt|Equatorial Guinea|Eritrea|Eswatini|Ethiopia|Gabon|Gambia|Ghana|Guinea|Guinea-Bissau|Kenya|Lesotho|Liberia|Libya|Madagascar|Malawi|Mali|Mauritania|Mauritius|Morocco|Mozambique|Namibia|Niger|Nigeria|Rwanda|São Tomé and Príncipe|Senegal|Seychelles|Sierra Leone|Somalia|South Africa|South Sudan|Sudan|Tanzania|Togo|Tunisia|Uganda|Zambia|Zimbabwe'.split('|');
const NIGERIAN_STATES = 'Abia|Adamawa|Akwa Ibom|Anambra|Bauchi|Bayelsa|Benue|Borno|Cross River|Delta|Ebonyi|Edo|Ekiti|Enugu|Gombe|Imo|Jigawa|Kaduna|Kano|Katsina|Kebbi|Kogi|Kwara|Lagos|Nasarawa|Niger|Ogun|Ondo|Osun|Oyo|Plateau|Rivers|Sokoto|Taraba|Yobe|Zamfara|Abuja'.split('|');
const PLACES = NIGERIAN_STATES; // or AFRICAN_COUNTRIES
const DESKTOP_NAMES = 22;
const MOBILE_NAMES = 12; // fewer, so a small screen isn't crowded

// Spread points evenly over the whole sphere: [longitude, latitude, height]
const scatter = (count: number) =>
    Array.from({ length: count }, (_, i) => [
        i * 137.5,
        (Math.asin(-0.85 + (1.7 * (i + 0.5)) / count) * 180) / Math.PI,
        1.02,
    ]);

const DESKTOP_SPOTS = scatter(DESKTOP_NAMES);
const MOBILE_SPOTS = scatter(MOBILE_NAMES);

const SPEED = 8; // degrees per second
const TILT = (12 * Math.PI) / 180;
const EMERALD = '#064e3b';

// Points between a and b; lift raises the middle off the surface
const between = (a: Point, b: Point, steps: number, lift = 0) =>
    Array.from({ length: steps + 1 }, (_, i) => {
        const s = i / steps;
        return [
            a[0] + (b[0] - a[0]) * s,
            a[1] + (b[1] - a[1]) * s,
            1 + lift * Math.sin(Math.PI * s),
        ];
    });

const COAST = AFRICA.slice(1).flatMap((p, i) => between(AFRICA[i], p, 6));
const ROUTES = CITIES.map((city) => between(LAGOS, city, 40, 0.18));
const GRID = [
    ...Array.from({ length: 12 }, (_, i) =>
        Array.from({ length: 37 }, (_, j) => [i * 30, -90 + j * 5, 1])
    ),
    ...[-60, -30, 0, 30, 60].map((lat) =>
        Array.from({ length: 73 }, (_, j) => [j * 5, lat, 1])
    ),
];

export default function RotatingGlobeBackground() {
    const ref = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = ref.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        let frame = 0;

        // Shuffle, then take turns so every name gets shown
        const queue = [...PLACES];
        for (let i = queue.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [queue[i], queue[j]] = [queue[j], queue[i]];
        }
        const shown = queue.splice(0, DESKTOP_NAMES);
        const swapped = shown.map(() => false);

        const draw = (time: number) => {
            const seconds = still ? 0 : time / 1000;
            const size = canvas.clientWidth;
            const ratio = window.devicePixelRatio || 1;
            if (canvas.width !== Math.round(size * ratio)) {
                canvas.width = canvas.height = Math.round(size * ratio);
            }
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            ctx.clearRect(0, 0, size, size);

            const radius = size * 0.4;
            const centre = size / 2;
            // Start with Africa facing the viewer
            const spin = -18 + seconds * SPEED;

            // Turn a place on Earth into a screen position and depth
            const project = ([lon, lat, height = 1]: number[]) => {
                const l = ((lon + spin) * Math.PI) / 180;
                const p = (lat * Math.PI) / 180;
                const x = Math.cos(p) * Math.sin(l);
                const y = Math.sin(p);
                const z = Math.cos(p) * Math.cos(l);
                return {
                    x: centre + x * radius * height,
                    y: centre - (y * Math.cos(TILT) - z * Math.sin(TILT)) * radius * height,
                    z: y * Math.sin(TILT) + z * Math.cos(TILT),
                };
            };

            // The far side is drawn fainter, which gives the 3D depth
            const line = (points: number[][], width: number, front: number, back: number) => {
                const path = points.map(project);
                ctx.strokeStyle = EMERALD;
                ctx.lineWidth = width;
                for (let i = 1; i < path.length; i++) {
                    ctx.globalAlpha = path[i].z > 0 ? front : back;
                    ctx.beginPath();
                    ctx.moveTo(path[i - 1].x, path[i - 1].y);
                    ctx.lineTo(path[i].x, path[i].y);
                    ctx.stroke();
                }
            };

            GRID.forEach((points) => line(points, 1, 0.4, 0.14));
            line(COAST, 3, 1, 0.18);

            ROUTES.forEach((route, i) => {
                line(route, 1.5, 0.8, 0.1);
                const dot = project(route[Math.floor((seconds * 12 + i * 10) % route.length)]);
                if (dot.z > 0) {
                    ctx.globalAlpha = 1;
                    ctx.fillStyle = '#d97706';
                    ctx.beginPath();
                    ctx.arc(dot.x, dot.y, 4, 0, Math.PI * 2);
                    ctx.fill();
                }
            });

            const small = window.innerWidth < 1024;
            ctx.font = `600 ${small ? 11 : 15}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = EMERALD;
            ctx.strokeStyle = '#f1f1f1'; // halo so names stay readable over lines
            ctx.lineWidth = 4;
            (small ? MOBILE_SPOTS : DESKTOP_SPOTS).forEach((spot, i) => {
                const at = project(spot);
                // Names fade in as they turn towards the viewer
                if (at.z > 0) {
                    ctx.globalAlpha = Math.min(1, at.z * 2);
                    ctx.strokeText(shown[i], at.x, at.y);
                    ctx.fillText(shown[i], at.x, at.y);
                }

                // Change the name while it is hidden behind the globe
                const behind = at.z < -0.5;
                if (behind && !swapped[i]) {
                    queue.push(shown[i]);
                    shown[i] = queue.shift()!;
                }
                swapped[i] = behind;
            });

            if (!still) frame = requestAnimationFrame(draw);
        };

        frame = requestAnimationFrame(draw);
        const onResize = () => {
            if (still) frame = requestAnimationFrame(draw);
        };
        window.addEventListener('resize', onResize);

        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('resize', onResize);
        };
    }, []);

    return (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <canvas
                ref={ref}
                className="absolute left-1/2 top-[42%] aspect-square w-[115vw] max-w-[560px] -translate-x-1/2 -translate-y-1/2 opacity-55 sm:left-auto sm:right-[-96px] sm:top-1/2 sm:w-[700px] sm:max-w-none sm:translate-x-0 sm:opacity-60 lg:right-0 lg:w-[820px] lg:opacity-70"
            />
        </div>
    );
}