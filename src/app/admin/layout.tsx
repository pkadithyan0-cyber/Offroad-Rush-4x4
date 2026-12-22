import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Admin | OFFROAD RUSH 4x4', robots: { index: false } };
export default function AdminLayout({ children }: { children: React.ReactNode }) { return <div className="admin">{children}</div>; }
