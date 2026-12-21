import { useEffect, useState, type ReactNode } from 'react';
import { BeianFooter } from '../components/BeianFooter.tsx';
import { PRODUCT } from '../productConfig.ts';
import { t2PriceFor } from '../t2/pricing.ts';
import { planYuan } from '../t2/trainingPlanCopy.ts';
import { AFTER_SALES, SERVICES_COPY as C } from './copy.ts';

/**
 * 「服务与价格」（`/services`，只在專案 A）：**不用登入**就看得到賣什麼、多少錢、售後與客服。
 * 微信支付 H5 審核要求（2026-12-21 被駁回：審核員打開網站只看到登入頁）。
 * 價錢與購買頁同一個來源：T2 是 `t2PriceFor`，訓練計劃是 `GET /api/training/plans`（公開）。
 */
interface Plan { months: number; priceFen: number | null; title: string; features: string[] }

const T2_TIERS = [[1, 3], [4, 6], [7, 9]] as const;

function Card({ id, children }: { id: string; children: ReactNode }) {
  return <section id={id} className="rounded-3xl border border-brand-stone bg-white p-5 sm:p-6 space-y-3">{children}</section>;
}

function Price({ children }: { children: ReactNode }) {
  return <span className="shrink-0 text-base font-black text-brand-forest tabular-nums">{children}</span>;
}

export default function ServicesPage() {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [qr, setQr] = useState('/kefu-qr.jpg');

  useEffect(() => {
    document.title = `${C.title} - ${PRODUCT.brand.headerTitle}`;
    fetch('/api/training/plans')
      .then(r => (r.ok ? r.json() : null))
      .then(body => setPlans(Array.isArray(body?.plans) ? body.plans : []))
      .catch(() => setPlans([]));
    fetch('/api/wecom-qr')
      .then(r => (r.ok ? r.json() : null))
      .then(body => { if (typeof body?.url === 'string' && body.url.startsWith('/media/wecom/')) setQr(body.url); })
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-brand-cream/40 text-left">
      <header className="bg-white border-b border-brand-stone/60">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <a href="/" className="text-sm font-black text-brand-forest">{PRODUCT.brand.headerTitle}</a>
          <a href="/" className="rounded-full bg-brand-forest px-4 py-1.5 text-xs font-bold text-white">{C.cta}</a>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 space-y-4 px-4 py-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-black text-brand-forest">{C.title}</h1>
          <p className="text-sm leading-relaxed text-brand-charcoal/80">{C.intro}</p>
          <p className="text-xs text-brand-charcoal/80">运营方：{C.operator}</p>
        </div>

        <Card id="service-t1">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-base font-black text-brand-forest">{C.t1.name}</h2>
            <Price>{C.free}</Price>
          </div>
          <p className="text-sm leading-relaxed text-brand-charcoal/80">{C.t1.desc}</p>
        </Card>

        <Card id="service-t2">
          <h2 className="text-base font-black text-brand-forest">{C.t2.name}</h2>
          <p className="text-sm leading-relaxed text-brand-charcoal/80">{C.t2.desc}</p>
          <ul className="divide-y divide-brand-stone/60">
            {T2_TIERS.map(([from, to]) => (
              <li key={from} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>{C.t2.tier(from, to)}</span>
                <Price>{planYuan(t2PriceFor(from)!.priceFen)}</Price>
              </li>
            ))}
          </ul>
        </Card>

        <Card id="service-plan">
          <h2 className="text-base font-black text-brand-forest">{C.plan.name}</h2>
          <p className="text-sm leading-relaxed text-brand-charcoal/80">{C.plan.desc}</p>
          <ul className="divide-y divide-brand-stone/60">
            {(plans ?? []).map(plan => (
              <li key={plan.months} className="py-2.5">
                <div className="flex items-center justify-between gap-3 text-sm font-bold">
                  <span>{plan.title}</span>
                  <Price>{plan.priceFen !== null ? planYuan(plan.priceFen) : C.plan.pending}</Price>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-brand-charcoal/80">{plan.features.join('；')}</p>
              </li>
            ))}
          </ul>
        </Card>

        <Card id="service-how">
          <h2 className="text-base font-black text-brand-forest">{C.howTitle}</h2>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-brand-charcoal/80">
            {C.how.map(line => <li key={line}>{line}</li>)}
          </ol>
        </Card>

        <Card id="service-after-sales">
          <h2 className="text-base font-black text-brand-forest">{C.afterTitle}</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-brand-charcoal/80">
            {AFTER_SALES.map(line => <li key={line}>{line}</li>)}
          </ul>
        </Card>

        <Card id="service-contact">
          <h2 className="text-base font-black text-brand-forest">{C.contactTitle}</h2>
          <div className="flex flex-wrap items-center gap-4">
            <img src={qr} alt="客服二维码" className="h-32 w-32 rounded-2xl border border-brand-stone object-contain" />
            <div className="min-w-0 flex-1 space-y-1.5 text-sm leading-relaxed text-brand-charcoal/80">
              <p>{C.contactLead}</p>
              <p className="text-xs">{C.contactHours}</p>
            </div>
          </div>
        </Card>

        <div className="pb-2 text-center">
          <a href="/" className="inline-block rounded-full bg-brand-forest px-8 py-3 text-sm font-bold text-white">{C.cta}</a>
        </div>
      </main>

      <footer className="bg-white border-t border-brand-stone/60 py-3 text-center text-xs text-brand-charcoal/80">
        <p>{PRODUCT.brand.copyright} · {C.operator}</p>
        <BeianFooter />
      </footer>
    </div>
  );
}
