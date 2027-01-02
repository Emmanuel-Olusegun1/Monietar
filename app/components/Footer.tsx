'use client';

import { motion, MotionConfig } from 'framer-motion';
import {
  Instagram,
  Linkedin,
  MessageCircle,
} from 'lucide-react';
import { SiTiktok, SiX } from 'react-icons/si';

type LinkProps = {
  title: string;
  link: string;
  external?: boolean;
};

const company: LinkProps[] = [
  { title: 'About', link: '/about' },
  { title: 'Careers', link: '/careers' },
  { title: 'Contact', link: '/contact' },
  { title: 'Privacy', link: '/privacy' },
  { title: 'Terms', link: '/terms' },
];

const productLinks: LinkProps[] = [
  { title: 'Monietar TAP', link: '/tap' },
  { title: 'Pricing', link: '/pricing' },
  { title: 'Use Cases', link: '/use-cases' },
  { title: 'API', link: '/api-docs' },
];

const resourceLinks: LinkProps[] = [
  { title: 'Journal', link: '/journal' },
  {
    title: 'Doc',
    link: 'https://monietardoc.hashnode.space/',
    external: true,
  },
  { title: 'Webinars', link: '/webinars' },
  { title: 'Help Center', link: '/help' },
  { title: 'Community', link: '/community' },
];

const socialLinks = [
  {
    title: 'X',
    link: 'https://x.com/monietar',
    icon: SiX,
  },
  {
    title: 'Instagram',
    link: 'https://instagram.com/monietar',
    icon: Instagram,
  },
  {
    title: 'LinkedIn',
    link: 'https://www.linkedin.com/showcase/monietar/',
    icon: Linkedin,
  },
  {
    title: 'TikTok',
    link: 'https://tiktok.com/@monietar',
    icon: SiTiktok,
  },
  {
    title: 'MONIETAR Community',
    link: 'https://whatsapp.com/channel/0029VbEH34Q4SpkFuRLMCA3M',
    icon: MessageCircle,
  },
];

export default function Footer() {
  return (
    <footer className="relative isolate overflow-hidden bg-[#f1f1f1] text-gray-500">

      {/* Full-width background wordmark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-0 flex w-full justify-center overflow-hidden"
      >
        <span
          className="block w-full select-none whitespace-nowrap text-center text-[22vw] font-black leading-[0.72] tracking-[-0.09em] text-emerald-950/[0.045]"
          style={{
            WebkitMaskImage:
              'linear-gradient(to bottom, transparent 0%, black 20%, black 65%, transparent 100%)',
            maskImage:
              'linear-gradient(to bottom, transparent 0%, black 20%, black 65%, transparent 100%)',
          }}
        >
          MONIETAR
        </span>
      </div>

      <div className="relative z-10 mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-12">

        {/* Top rule with money flowing along it */}
        <MotionConfig reducedMotion="user">
          <div aria-hidden="true" className="relative h-px bg-gray-300">
            {[0, 2.5, 5].map((delay) => (
              <motion.div
                key={delay}
                initial={{ x: '0%', opacity: 0 }}
                animate={{ x: ['0%', '100%'], opacity: [0, 1, 1, 0] }}
                transition={{ duration: 7.5, delay, repeat: Infinity, ease: 'linear' }}
                className="absolute inset-x-0 top-0"
              >
                <span className="absolute -top-[3px] right-0 h-[7px] w-[7px] bg-emerald-900" />
              </motion.div>
            ))}
          </div>
        </MotionConfig>

        {/* Main footer */}
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 py-12 sm:py-16 md:grid-cols-4 lg:grid-cols-[1.5fr_1fr_1fr_1fr] lg:gap-12 lg:py-20">

          {/* Brand */}
          <div className="col-span-2 max-w-sm md:col-span-1">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
            >
              {/* Logo */}
              <motion.a
                href="/"
                className="flex items-center"
                whileHover={{ y: -1 }}
                transition={{ duration: 0.2 }}
              >
                <img
                  src="https://res.cloudinary.com/dzibfknxq/image/upload/v1768783064/Artboard_23_hn5kno.png"
                  alt="Monietar Logo"
                  className="h-20 w-auto object-contain md:h-20"
                />
              </motion.a>

              <p className="mt-5 max-w-xs text-sm leading-6 text-gray-500">
                Record your income and expenses, import bank
                statements, and manage your physical cash and
                different currencies in one place. Understand
                where your money goes and how your business is doing.
              </p>

              {/* Social media */}
              <div className="mt-7">
                <p className="mb-4 text-[9px] font-semibold uppercase tracking-[0.2em] text-gray-400">
                  Follow Monietar
                </p>

                <div className="flex items-center gap-2">
                  {socialLinks.map((social) => {
                    const Icon = social.icon;

                    return (
                      <motion.a
                        key={social.title}
                        href={social.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={social.title}
                        title={social.title}
                        whileHover={{ y: -2 }}
                        transition={{ duration: 0.2 }}
                        className="flex h-9 w-9 items-center justify-center border border-gray-300 text-gray-500 transition-colors duration-200 hover:border-emerald-900 hover:bg-emerald-900 hover:text-white"
                      >
                        <Icon className="h-4 w-4" />
                      </motion.a>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          </div>

          {/* Product */}
          <FooterColumn
            title="Product"
            links={productLinks}
          />

          {/* Company */}
          <FooterColumn
            title="Company"
            links={company}
          />

          {/* Resources */}
          <FooterColumn
            title="Resources"
            links={resourceLinks}
          />
        </div>

        {/* Bottom metadata */}
        <motion.div
          className="border-t border-gray-300 py-5"
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, delay: 0.1 }}
        >
          <div className="flex flex-col gap-4 text-[9px] font-medium uppercase tracking-[0.16em] text-gray-400 sm:flex-row sm:items-center sm:justify-between sm:text-[10px]">

            <a
              href="https://algoritic.com.ng"
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-700 transition-colors duration-200 hover:text-emerald-800"
            >
              Powered by Algoritic Inc
            </a>

            <div className="flex items-center gap-3">
              <span>
                © {new Date().getFullYear()} All rights reserved.
              </span>
            </div>

          </div>
        </motion.div>
      </div>
    </footer>
  );
}

function FooterColumn({
  title,
  links,
}: {
  title: string;
  links: LinkProps[];
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5 }}
    >
      <h4 className="mb-5 text-[10px] font-semibold uppercase tracking-[0.2em] text-gray-400">
        {title}
      </h4>

      <ul className="space-y-3">
        {links.map((link) => (
          <li key={link.title}>
            <a
              href={link.link}
              target={link.external ? '_blank' : undefined}
              rel={
                link.external
                  ? 'noopener noreferrer'
                  : undefined
              }
              className="text-sm text-gray-600 transition-colors duration-200 hover:text-emerald-900"
            >
              {link.title}
            </a>
          </li>
        ))}
      </ul>
    </motion.div>
  );
}