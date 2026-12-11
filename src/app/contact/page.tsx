import type { Metadata } from 'next';
import { Mail, MessageCircle, Clock } from 'lucide-react';
import { t } from '@/lib/i18n';
import { langFromCookie } from '@/lib/lang-cookie';
import { LandingHeader } from '../_landing/header';
import { FullFooter } from '../_landing/footer';
import { ContactForm } from '@/components/contact/contact-form';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const lang = await langFromCookie();
  return { title: `${t('contact.title', lang)} · LeaderSmart`, description: t('contact.subtitle', lang) };
}

// Public contact page — the only support channel (there is no mailbox).
// Same header, footer and palette as the landing page.
export default async function ContactPage() {
  const lang = await langFromCookie();

  return (
    <>
      <LandingHeader lang={lang} />
      <main className="min-h-screen bg-[#FDFCF7] px-4 pb-16 pt-28 sm:px-6 sm:pt-36">
        <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#3D4470]">
              {t('contact.page_kicker', lang)}
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#1A1E3F] sm:text-4xl">
              {t('contact.title', lang)}
            </h1>
            <p className="mt-3 text-base text-[#3D4470]">{t('contact.subtitle', lang)}</p>
            <ul className="mt-6 hidden space-y-3 text-sm text-[#3D4470] lg:block">
              <li className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#1A1E3F]" aria-hidden="true" />
                {t('contact.success.body', lang).replace(/^[^—]*—\s*/, '')}
              </li>
              <li className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-[#1A1E3F]" aria-hidden="true" />
                {t('contact.topic.support', lang)} · {t('contact.topic.question', lang)}
              </li>
              <li className="flex items-center gap-2">
                <MessageCircle className="h-4 w-4 text-[#1A1E3F]" aria-hidden="true" />
                {t('contact.topic.partnership', lang)}
              </li>
            </ul>
          </div>
          <div className="rounded-3xl border border-[#1A1E3F]/10 bg-white p-5 shadow-xl shadow-[#1A1E3F]/5 sm:p-8 lg:col-span-3">
            <ContactForm lang={lang} />
          </div>
        </div>
      </main>
      <FullFooter lang={lang} />
    </>
  );
}
