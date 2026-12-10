import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  Factory,
  Leaf,
  Moon,
  QrCode,
  Recycle,
  Scale,
  ShieldCheck,
  Sparkles,
  Sun,
  Truck,
} from 'lucide-react';
import { api } from '../../services/api';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { Button, Card } from '../../components/ui/Primitives';

const LIFECYCLE_STEPS = [
  { title: '1. Register & AI Triage', desc: 'Upload plastic waste photos; Gemini Vision suggests resin code (1-7) with human confirmation.' },
  { title: '2. Digital QR Passport', desc: 'Unique ECO-YYYY-XXXXXX batch ID and non-guessable QR code generated instantly.' },
  { title: '3. Smart Collection', desc: 'Approved collector scans QR, verifies actual weight, and captures GPS evidence.' },
  { title: '4. Mass Balance Audit', desc: 'Recycling center reconciles Received = Recycled + Rejected + Loss + Remaining.' },
  { title: '5. Rewards & Certificate', desc: 'Points credited atomically via idempotency keys + verifiable PDF certificate issued.' },
];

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
    q: 'Does EcoTrace AI guarantee exact polymer chemistry from a photo?',
    a: 'No. Visual AI classification is strictly advisory. EcoTrace AI prioritizes visible resin identification codes (1-7) and requires human verification at registration, collection, and recycling.',
  },
  {
    q: 'How are duplicate or fraudulent recycling claims prevented?',
    a: 'Every batch uses SHA-256 image hashing, non-guessable QR tokens, a strict backend state machine, a Mass Balance Verification Engine, and idempotent reward transactions.',
  },
  {
    q: 'How do collectors and recycling centers join?',
    a: 'Collectors and recycling centers can register on the platform, but they must be reviewed and approved by an Administrator before accessing operational features.',
  },
];

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const { user } = useAuth();
  const [activeStep, setActiveStep] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const { data: stats } = useQuery({
    queryKey: ['public-stats'],
    queryFn: async () => {
      const res = await api.get('/analytics/public');
      return res.data.data;
    },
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
      {/* Navbar */}
      <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 font-extrabold text-xl tracking-tight">
            <div className="p-2 rounded-xl bg-[#22C55E] text-white dark:bg-[#A3E635] dark:text-[#101814]">
              <Leaf className="w-5 h-5" />
            </div>
            <span>EcoTrace AI</span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-muted-foreground">
            <a href="#how-it-works" className="hover:text-foreground">How It Works</a>
            <a href="#plastics" className="hover:text-foreground">Plastics 1-7</a>
            <a href="#impact" className="hover:text-foreground">Impact</a>
            <Link to="/track" className="hover:text-foreground">Track Waste</Link>
            <a href="#faq" className="hover:text-foreground">FAQ</a>
          </nav>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={toggleTheme} aria-label="Toggle theme">
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </Button>
            {user ? (
              <Link to={portalLink}>
                <Button size="sm">Open Portal</Button>
              </Link>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="outline" size="sm">Sign In</Button>
                </Link>
                <Link to="/register">
                  <Button size="sm">Get Started</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 md:py-24 grid lg:grid-cols-2 gap-12 items-center">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="space-y-6"
        >
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#22C55E]/15 text-[#172D23] dark:bg-[#A3E635]/15 dark:text-[#A3E635]">
            <Sparkles className="w-3.5 h-3.5" />
            AI-Powered Circular Plastic Traceability
          </span>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.1]">
            Track Every Gram of Plastic From{' '}
            <span className="text-[#22C55E] dark:text-[#A3E635]">Registration to Recycling</span>
          </h1>
          <p className="text-base sm:text-lg text-muted-foreground max-w-xl">
            EcoTrace AI connects contributors, verified collectors, recycling centers, and
            administrators with QR Digital Waste Passports, Gemini Vision triage, and strict
            mass-balance reconciliation.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link to={user ? '/contributor/register-waste' : '/register'}>
              <Button size="lg">
                Register Waste <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
            <Link to="/track">
              <Button variant="secondary" size="lg">
                <QrCode className="w-4 h-4" /> Track Waste Passport
              </Button>
            </Link>
          </div>
        </motion.div>

        {/* Interactive Lifecycle Card */}
        <Card className="p-6 space-y-4 bg-[#172D23] text-[#F5F7F2] dark:bg-[#14201a] border-0 shadow-xl">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#A3E635]">
              Interactive Recycling Lifecycle
            </span>
            <Recycle className="w-5 h-5 text-[#22C55E]" />
          </div>
          <div className="space-y-2">
            {LIFECYCLE_STEPS.map((step, i) => (
              <button
                key={step.title}
                onClick={() => setActiveStep(i)}
                className={`w-full text-left p-3.5 rounded-xl transition-all border ${
                  activeStep === i
                    ? 'bg-[#22C55E]/20 border-[#22C55E] text-white'
                    : 'bg-white/5 border-white/10 text-white/75 hover:bg-white/10'
                }`}
              >
                <div className="font-semibold text-sm flex items-center justify-between">
                  <span>{step.title}</span>
                  {activeStep === i && <CheckCircle2 className="w-4 h-4 text-[#A3E635]" />}
                </div>
                {activeStep === i && (
                  <p className="text-xs text-white/80 mt-1.5">{step.desc}</p>
                )}
              </button>
            ))}
          </div>
        </Card>
      </section>

      {/* Live Database Platform Stats */}
      <section id="impact" className="border-y border-border bg-card/50 py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
            <div>
              <p className="text-3xl font-extrabold text-[#22C55E] dark:text-[#A3E635]">
                {stats?.totalBatches ?? 0}
              </p>
              <p className="text-xs font-medium text-muted-foreground mt-1">
                Registered Waste Batches
              </p>
            </div>
            <div>
              <p className="text-3xl font-extrabold">
                {Number(stats?.totalRecycledKg ?? 0).toFixed(1)} kg
              </p>
              <p className="text-xs font-medium text-muted-foreground mt-1">
                Verified Plastic Recycled
              </p>
            </div>
            <div>
              <p className="text-3xl font-extrabold">
                {Number(stats?.co2eAvoidedKg ?? 0).toFixed(1)} kg
              </p>
              <p className="text-xs font-medium text-muted-foreground mt-1">
                Estimated CO₂e Avoided
              </p>
            </div>
            <div>
              <p className="text-3xl font-extrabold">{stats?.activeCenters ?? 0}</p>
              <p className="text-xs font-medium text-muted-foreground mt-1">
                Verified Recycling Centers
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Role Benefits */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <h2 className="text-3xl font-bold tracking-tight">Built for Every Circular Stakeholder</h2>
          <p className="text-sm text-muted-foreground">
            Four dedicated role-based portals connected by real-time Socket.IO events and PostgreSQL
            transactions.
          </p>
        </div>
        <div className="grid md:grid-cols-4 gap-5">
          {[
            { icon: Leaf, title: 'Waste Contributors', desc: 'Register plastic with AI triage, track QR passports live, earn verified reward points & PDF certificates.' },
            { icon: Truck, title: 'Waste Collectors', desc: 'Mobile-first route assignments, camera QR scanning, GPS check-in, and offline sync queue.' },
            { icon: Factory, title: 'Recycling Centers', desc: 'Mass balance verification engine, inventory management, partial recycling, and capacity alerts.' },
            { icon: ShieldCheck, title: 'Administrators', desc: 'Approve collectors/centers, review fraud alerts, configure reward rules, and export audit logs.' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.title} className="p-6 space-y-3">
                <div className="p-2.5 rounded-xl bg-[#22C55E]/15 text-[#22C55E] w-fit">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-bold">{item.title}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{item.desc}</p>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Supported Plastic Categories */}
      <section id="plastics" className="bg-card/50 border-y border-border py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="text-3xl font-bold tracking-tight">Supported Plastic Categories</h2>
              <p className="text-sm text-muted-foreground mt-1">
                Standard resin identification codes 1–7 with configurable reward rates.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              <Scale className="w-4 h-4 text-[#22C55E]" />
              Mass balance verified per kilogram
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {PLASTIC_CODES.map((p) => (
              <Card key={p.code} className="p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-[#22C55E] dark:text-[#A3E635]">
                    {p.code}
                  </span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-muted">
                    {p.rate}
                  </span>
                </div>
                <p className="font-semibold text-sm">{p.name}</p>
                <p className="text-xs text-muted-foreground">{p.ex}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="max-w-3xl mx-auto px-4 sm:px-6 py-16 space-y-6">
        <h2 className="text-3xl font-bold text-center">Frequently Asked Questions</h2>
        <div className="space-y-3">
          {FAQS.map((f, idx) => (
            <Card key={f.q} className="p-4">
              <button
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                className="w-full flex items-center justify-between text-left font-semibold text-sm"
              >
                <span>{f.q}</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${openFaq === idx ? 'rotate-180' : ''}`}
                />
              </button>
              {openFaq === idx && (
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">{f.a}</p>
              )}
            </Card>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#172D23] text-[#F5F7F2] dark:bg-[#0b120e] py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-white/75">
          <div className="flex items-center gap-2 font-semibold text-white">
            <Award className="w-4 h-4 text-[#22C55E]" />
            EcoTrace AI — Circular Plastic Waste Tracking & Recycling Platform
          </div>
          <div className="flex items-center gap-5">
            <Link to="/track" className="hover:text-white">Track Passport</Link>
            <Link to="/login" className="hover:text-white">Portal Login</Link>
            <Link to="/register" className="hover:text-white">Register</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
