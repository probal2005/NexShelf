import { useEffect, useState } from 'react';
import { ArrowLeft, Download, FileText, Laptop, Monitor, Smartphone, Terminal } from 'lucide-react';
import { LanguageSetting, useLocale } from '../utils/locale';
import { NexShelfLogo } from './NexShelfLogo';

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const origin = 'https://nexshelf.vercel.app/downloads/';
const deb = 'nexshelf_1.0.0_all.deb';
const linux = 'nexshelf-linux-1.0.0.zip';
const windows = 'nexshelf-windows.cmd';
const mac = 'nexshelf-macos.sh';

const platforms = [
  { name: 'Android', icon: Smartphone, help: 'Chrome → ⋮ → Install app or Add to Home screen.' },
  { name: 'iPhone and iPad', icon: Smartphone, help: 'Safari → Share → Add to Home Screen. Turn on Open as Web App if that option appears.' },
  {
    name: 'Windows', icon: Monitor,
    help: 'Edge → Apps → Install this site as an app. You can also run the portable launcher with PowerShell.',
    file: windows, command: `curl.exe -fL "${origin}${windows}" -o "${windows}"\n.\\${windows}`,
  },
  {
    name: 'macOS', icon: Laptop,
    help: 'Safari on macOS Sonoma or later → File → Add to Dock. You can also run the portable launcher in Terminal.',
    file: mac, command: `curl -fLO ${origin}${mac} && sh ./${mac}`,
  },
  {
    name: 'Ubuntu, Debian and Linux Mint', icon: Terminal,
    help: 'Install the Debian package, then open NexShelf from your applications menu.',
    file: deb, command: `curl -fLO ${origin}${deb} &&\nsudo apt install ./${deb}`,
  },
  {
    name: 'Fedora, openSUSE, Arch and other Linux', icon: Terminal,
    help: 'Run the portable installer to add NexShelf to your applications menu. A compatible browser is required.',
    file: linux, command: `curl -fLO ${origin}${linux} &&\nunzip -o ${linux} && sh ./nexshelf-linux-1.0.0/install.sh`,
  },
];

export default function InstallPage() {
  const { t } = useLocale();
  const [prompt, setPrompt] = useState<InstallPrompt>();
  const [installed, setInstalled] = useState(() => matchMedia('(display-mode: standalone)').matches);

  useEffect(() => {
    const offer = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const finish = () => { setPrompt(undefined); setInstalled(true); };
    window.addEventListener('beforeinstallprompt', offer);
    window.addEventListener('appinstalled', finish);
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', offer);
      window.removeEventListener('appinstalled', finish);
    };
  }, []);

  return (
    <main className="mx-auto max-w-5xl px-4 pb-12 pt-5 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <a href="/" className="inline-flex items-center gap-2 rounded-lg text-sm text-amber-200 hover:text-amber-100">
          <ArrowLeft className="size-4" aria-hidden="true" /> {t('Back to library')}
        </a>
        <LanguageSetting />
      </header>
      <section className="py-8">
        <div className="flex items-center gap-3">
          <NexShelfLogo className="size-12 shrink-0" />
          <h1 className="font-display text-2xl font-bold sm:text-4xl">{t('Install NexShelf')}</h1>
        </div>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300">
          {t('Use the browser profile that stores your library. To move books and notes to another device, export and restore your library backup.')}
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {prompt && !installed && (
            <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-amber-400 px-3 font-semibold text-slate-950 hover:bg-amber-300" onClick={async () => {
              setPrompt(undefined);
              try {
                await prompt.prompt();
                const choice = await prompt.userChoice;
                if (choice.outcome === 'accepted') setInstalled(true);
              } catch { /* Platform instructions remain available. */ }
            }}><Download className="size-4" aria-hidden="true" /> {t('Install web app')}</button>
          )}
          <a className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-3 text-sm text-slate-200 hover:bg-white/10" href="/downloads/INSTALL.md" download>
            <FileText className="size-4" aria-hidden="true" /> {t('Download INSTALL.md')}
          </a>
          {installed && <p role="status" className="text-sm text-emerald-200">{t('Web app installed')}</p>}
        </div>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        {platforms.map(({ name, icon: Icon, help, file, command }) => (
          <section key={name} className="min-w-0 rounded-xl border border-white/15 bg-white/[0.035] p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-lg font-semibold"><Icon className="size-5 shrink-0 text-amber-300" aria-hidden="true" /> {t(name)}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">{t(help)}</p>
            {file && (
              <a href={`/downloads/${file}`} download className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-md border border-amber-500/35 px-3 text-sm text-amber-200 hover:bg-amber-500/15">
                <Download className="size-4" aria-hidden="true" /> {t('Download')} <span className="break-all">{file}</span>
              </a>
            )}
            {command && <pre tabIndex={0} aria-label={t('Install command')} className="mt-3 overflow-x-auto rounded-lg bg-black/40 p-3 text-xs leading-relaxed text-slate-200"><code>{command}</code></pre>}
          </section>
        ))}
      </div>
    </main>
  );
}
