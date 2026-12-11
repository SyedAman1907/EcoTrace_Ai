import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  Factory,
  Gift,
  Leaf,
  MapPin,
  Menu,
  Moon,
  QrCode,
  Recycle,
  ShieldCheck,
  Sparkles,
  Sun,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../services/api';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { AppLanguage, useLanguage } from '../../context/LanguageContext';
import { Button, Card } from '../../components/ui/Primitives';

const PLASTIC_CODES = [
  { code: '1 · PET', name: 'Polyethylene Terephthalate', ex: 'Water & beverage bottles', rate: '20 pts/kg' },
  { code: '2 · HDPE', name: 'High-Density Polyethylene', ex: 'Milk jugs & detergent bottles', rate: '25 pts/kg' },
  { code: '3 · PVC', name: 'Polyvinyl Chloride', ex: 'Pipes & cable insulation', rate: '10 pts/kg' },
  { code: '4 · LDPE', name: 'Low-Density Polyethylene', ex: 'Plastic bags & films', rate: '15 pts/kg' },
  { code: '5 · PP', name: 'Polypropylene', ex: 'Food tubs & bottle caps', rate: '20 pts/kg' },
  { code: '6 · PS', name: 'Polystyrene', ex: 'Foam cups & packaging', rate: '10 pts/kg' },
  { code: '7 · OTHER', name: 'Other / Mixed Resins', ex: 'Multi-layer & composite plastics', rate: '10 pts/kg' },
];

const FAQS = [
  {
    q: 'How does EcoTrace AI identify plastic types?',
    a: 'When you upload or capture a photo, our AI assistant suggests a likely plastic category and highlights visible resin codes (1–7). Physical collector verification confirms the final category and weight.',
  },
  {
    q: 'When are EcoRewards points credited?',
    a: 'Reward points are credited automatically to your wallet as soon as an authorized collector scans your QR passport and verifies the actual collected weight.',
  },
  {
    q: 'How can municipalities, scrap dealers, or recycling factories join?',
    a: 'Submit an onboarding application through the Partnerships portal. Administrators verify business credentials before activating operational access.',
  },
];

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const { user } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const { data: stats } = useQuery({
    queryKey: ['public-stats'],
    queryFn: async () => (await api.get('/analytics/public')).data.data,
  });

  const { data: marketplace } = useQuery({
    queryKey: ['public-marketplace'],
    queryFn: async () => (await api.get('/rewards/marketplace')).data.data,
  });

  const portalLink =
    user?.role === 'ADMIN'
      ? '/admin'
      : user?.role === 'COLLECTOR'
        ? '/collector'
        : user?.role === 'RECYCLING_CENTER'
          ? '/recycler'
          : '/contributor';

  return (
    <div className="min-h-screen bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-[#142D23] focus:text-[#F6F8F4] focus:text-sm focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* Navbar */}
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 font-extrabold text-xl tracking-tight">
            <div className="p-2 rounded-xl bg-[#22C55E] text-white dark:bg-[#A3E635] dark:text-[#101814]">
              <Leaf className="w-5 h-5" />
            </div>
            <span>EcoTrace AI</span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-muted-foreground">
            <a href="#how-it-works" className="hover:text-foreground">{t('nav.howItWorks')}</a>
            <Link to="/ecomap" className="hover:text-foreground font-semibold text-[#22C55E]">
              {t('nav.ecoMap')}
            </Link>
            <Link to="/track" className="hover:text-foreground">{t('nav.trackWaste')}</Link>
            <a href="#ecorewards" className="hover:text-foreground">{t('nav.ecoRewards')}</a>
            <Link to="/partnerships" className="hover:text-foreground">{t('nav.partnerships')}</Link>
          </nav>

          <div className="flex items-center gap-2">
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as AppLanguage)}
              aria-label="Select language"
              className="h-9 rounded-xl border border-border bg-card px-2 text-xs font-medium"
            >
              <option value="en">EN</option>
              <option value="te">తెలుగు</option>
              <option value="hi">हिंदी</option>
            </select>
            <Button variant="ghost" size="sm" onClick={toggleTheme} aria-label="Toggle theme">
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </Button>
            <div className="hidden sm:flex items-center gap-2">
              {user ? (
                <Link to={portalLink}>
                  <Button size="sm">{t('nav.openPortal')}</Button>
                </Link>
              ) : (
                <>
                  <Link to="/login">
                    <Button variant="outline" size="sm">{t('nav.signIn')}</Button>
                  </Link>
                  <Link to="/register">
                    <Button size="sm">{t('nav.getStarted')}</Button>
                  </Link>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen((o) => !o)}
              className="md:hidden inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-xl hover:bg-muted"
              aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileNavOpen}
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <div className="md:hidden border-t border-border bg-background px-4 py-4 space-y-3">
            <nav className="flex flex-col space-y-2 text-sm font-medium">
              <a href="#how-it-works" onClick={() => setMobileNavOpen(false)} className="py-2 text-muted-foreground hover:text-foreground">
                How It Works
              </a>
              <Link to="/ecomap" onClick={() => setMobileNavOpen(false)} className="py-2 font-semibold text-[#22C55E]">
                EcoMap
              </Link>
              <Link to="/track" onClick={() => setMobileNavOpen(false)} className="py-2 text-muted-foreground hover:text-foreground">
                Track Waste
              </Link>
              <a href="#ecorewards" onClick={() => setMobileNavOpen(false)} className="py-2 text-muted-foreground hover:text-foreground">
                EcoRewards
              </a>
              <Link to="/partnerships" onClick={() => setMobileNavOpen(false)} className="py-2 text-muted-foreground hover:text-foreground">
                Partnerships
              </Link>
            </nav>
            <div className="pt-2 border-t border-border flex flex-wrap gap-2 sm:hidden">
              {user ? (
                <Link to={portalLink} className="w-full" onClick={() => setMobileNavOpen(false)}>
                  <Button size="sm" className="w-full">Open Portal</Button>
                </Link>
              ) : (
                <>
                  <Link to="/login" className="flex-1" onClick={() => setMobileNavOpen(false)}>
                    <Button variant="outline" size="sm" className="w-full">Sign In</Button>
                  </Link>
                  <Link to="/register" className="flex-1" onClick={() => setMobileNavOpen(false)}>
                    <Button size="sm" className="w-full">Get Started</Button>
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main id="main-content">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14 md:py-20 grid lg:grid-cols-2 gap-10 items-center">
        <div className="space-y-6">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#22C55E] dark:text-[#A3E635]">
            {t('hero.eyebrow')}
          </p>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.12]">
            {t('hero.titleLead')}{' '}
            <span className="text-[#22C55E] dark:text-[#A3E635]">{t('hero.titleHighlight')}</span>
          </h1>
          <p className="text-base text-muted-foreground max-w-xl leading-relaxed">
            {t('hero.subtitle')}
          </p>
          <div className="flex flex-wrap gap-3">
            <Link to={user ? '/contributor/register-waste' : '/register'}>
              <Button size="lg">
                {t('hero.ctaPrimary')} <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
            <Link to="/ecomap">
              <Button variant="outline" size="lg">
                <MapPin className="w-4 h-4" /> {t('hero.ctaSecondary')}
              </Button>
            </Link>
          </div>
        </div>

        <div className="rounded-2xl overflow-hidden shadow-lg border border-border bg-[#142D23]">
          <img
            src="/images/hero-recycling.svg"
            alt="EcoTrace AI circular plastic recycling traceability illustration"
            className="w-full h-auto aspect-[16/10] object-cover"
          />
        </div>
      </section>

      {/* Live Database Platform Statistics */}
      <section className="border-y border-border bg-card py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
          <div>
            <p className="text-3xl font-extrabold text-[#22C55E] dark:text-[#A3E635]">
              {stats?.totalBatches ?? 0}
            </p>
            <p className="text-xs font-medium text-muted-foreground mt-1">Registered Batches</p>
          </div>
          <div>
            <p className="text-3xl font-extrabold">
              {Number(stats?.totalRecycledKg ?? 0).toFixed(1)} kg
            </p>
            <p className="text-xs font-medium text-muted-foreground mt-1">Verified Recycled</p>
          </div>
          <div>
            <p className="text-3xl font-extrabold">
              {Number(stats?.co2eAvoidedKg ?? 0).toFixed(1)} kg
            </p>
            <p className="text-xs font-medium text-muted-foreground mt-1">Est. CO₂e Avoided</p>
          </div>
          <div>
            <p className="text-3xl font-extrabold">{stats?.activeCenters ?? 0}</p>
            <p className="text-xs font-medium text-muted-foreground mt-1">Verified Partner Centers</p>
          </div>
        </div>
      </section>

      {/* How EcoTrace Works */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <h2 className="text-3xl font-bold tracking-tight">How EcoTrace Works</h2>
          <p className="text-sm text-muted-foreground">
            From AI-assisted identification to mass-balance verified plastic regeneration.
          </p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8 pt-2">
          {[
            { step: '01', icon: Sparkles, title: 'AI Identification', desc: 'Capture or upload a plastic photo for automatic resin sorting guidance.' },
            { step: '02', icon: QrCode, title: 'QR Waste Passport', desc: 'Receive a scannable tracking passport and schedule pickup from your location.' },
            { step: '03', icon: Truck, title: 'Verified Collection', desc: 'Collectors scan your QR, weigh the plastic, and credit EcoRewards immediately.' },
            { step: '04', icon: Factory, title: 'Regeneration & Impact', desc: 'Recycling centers convert waste into flakes or granules with mass-balance audits.' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="border-t-2 border-[#22C55E]/40 pt-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold tracking-widest text-[#22C55E]">{item.step}</span>
                  <Icon className="w-4 h-4 text-muted-foreground" />
                </div>
                <h3 className="font-bold text-base">{item.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Real Recycling Network & Community Drives */}
      <section className="bg-card border-y border-border py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid md:grid-cols-2 gap-6">
          <Card className="p-6 space-y-3 bg-[#F6F8F4] dark:bg-[#14201a]">
            <div className="flex items-center gap-2 font-bold">
              <MapPin className="w-5 h-5 text-[#22C55E]" /> Real Recycling Network (EcoMap)
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Discover plastic collection centers, scrap dealers, municipal waste processing centers,
              and regeneration factories around your saved city or PIN code.
            </p>
            <Link to="/ecomap">
              <Button size="sm" variant="outline">Open EcoMap</Button>
            </Link>
          </Card>
          <Card className="p-6 space-y-3 bg-[#F6F8F4] dark:bg-[#14201a]">
            <div className="flex items-center gap-2 font-bold">
              <Users className="w-5 h-5 text-[#22C55E]" /> Community Recycling Drives
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Colleges, residential communities, and municipalities can launch verified plastic
              recovery drives and track transparent leaderboards.
            </p>
            <Link to="/register">
              <Button size="sm" variant="outline">Join a Drive</Button>
            </Link>
          </Card>
        </div>
      </section>

      {/* EcoRewards Coming Soon Marketplace */}
      <section id="ecorewards" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 mb-2">
              <Gift className="w-3.5 h-3.5" /> Coming Soon
            </span>
            <h2 className="text-3xl font-bold tracking-tight">EcoRewards Marketplace</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Illustrative sustainable rewards preview. Keep earning points in your wallet today.
            </p>
          </div>
          <Link to="/register">
            <Button variant="outline" size="sm">Start Earning Points</Button>
          </Link>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {(marketplace?.items || []).map((item: any) => (
            <Card key={item.id} className="p-4 space-y-3">
              <img
                src={item.image}
                alt={item.title}
                loading="lazy"
                className="w-full h-36 object-contain rounded-xl bg-[#F6F8F4]"
              />
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-bold text-sm">{item.title}</p>
                  <p className="text-xs text-muted-foreground">{item.category}</p>
                </div>
                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-muted">
                  ~{item.illustrativePoints} pts
                </span>
              </div>
              <Button size="sm" variant="outline" className="w-full" disabled>
                Coming Soon
              </Button>
            </Card>
          ))}
        </div>
      </section>

      {/* Supported Plastic Categories */}
      <section className="bg-card border-y border-border py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
          <h2 className="text-2xl font-bold">Supported Plastic Categories &amp; Collection Rates</h2>
          <div className="overflow-x-auto rounded-2xl border border-border bg-background">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="py-3.5 px-4 font-semibold">Resin Code</th>
                  <th className="py-3.5 px-4 font-semibold">Polymer</th>
                  <th className="py-3.5 px-4 font-semibold">Common Items</th>
                  <th className="py-3.5 px-4 font-semibold text-right">Collection Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {PLASTIC_CODES.map((p) => (
                  <tr key={p.code} className="hover:bg-muted/40 transition-colors">
                    <td className="py-3.5 px-4 font-bold text-[#22C55E] whitespace-nowrap">{p.code}</td>
                    <td className="py-3.5 px-4 font-medium">{p.name}</td>
                    <td className="py-3.5 px-4 text-muted-foreground">{p.ex}</td>
                    <td className="py-3.5 px-4 text-right font-semibold whitespace-nowrap">{p.rate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="max-w-3xl mx-auto px-4 sm:px-6 py-14 space-y-5">
        <h2 className="text-2xl font-bold text-center">Frequently Asked Questions</h2>
        <div className="space-y-3">
          {FAQS.map((f, idx) => (
            <Card key={f.q} className="p-4">
              <button
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                aria-expanded={openFaq === idx}
                className="w-full flex items-center justify-between text-left font-semibold text-sm"
              >
                <span>{f.q}</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${openFaq === idx ? 'rotate-180' : ''}`} />
              </button>
              {openFaq === idx && (
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">{f.a}</p>
              )}
            </Card>
          ))}
        </div>
      </section>
      </main>

      {/* Footer */}
      <footer className="bg-[#142D23] text-[#F6F8F4] py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-white/80">
          <div className="flex items-center gap-2 font-semibold text-white">
            <Award className="w-4 h-4 text-[#22C55E]" />
            EcoTrace AI • Support: support@ecotrace.ai
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link to="/ecomap" className="hover:text-white">EcoMap</Link>
            <Link to="/track" className="hover:text-white">Track Passport</Link>
            <Link to="/partnerships" className="hover:text-white">Partnerships</Link>
            <button onClick={() => setLegalModal('privacy')} className="hover:text-white">
              Privacy Policy
            </button>
            <button onClick={() => setLegalModal('terms')} className="hover:text-white">
              Terms of Service
            </button>
          </div>
        </div>
      </footer>

      {legalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="max-w-md w-full p-6 space-y-3">
            <h3 className="font-bold text-lg">
              {legalModal === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {legalModal === 'privacy'
                ? 'EcoTrace AI collects only necessary account and pickup location details, protects exact contributor addresses on public QR pages, and requests explicit permission before accessing camera or GPS.'
                : 'EcoTrace AI points represent platform sustainability rewards and not cash currency. AI plastic predictions are advisory and subject to physical verification.'}
            </p>
            <Button size="sm" onClick={() => setLegalModal(null)}>Close</Button>
          </Card>
        </div>
      )}
    </div>
  );
}
