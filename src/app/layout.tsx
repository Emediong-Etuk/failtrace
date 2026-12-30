import './globals.css';
import type { Metadata, Viewport } from 'next';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
export const metadata: Metadata = { title: { default: 'FailTrace: CI failures, investigated', template: '%s · FailTrace' }, description: 'FailTrace investigates failed GitHub Actions runs, reproduces them in an isolated Fly.io Sprite, and remembers what fixed them.' };
export const viewport: Viewport = { themeColor: '#0a0b0d' };
export default function Root({ children }: { children: React.ReactNode }) { return <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}><body>{children}</body></html>; }
