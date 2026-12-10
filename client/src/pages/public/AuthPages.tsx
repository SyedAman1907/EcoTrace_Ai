import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, Leaf, Loader2 } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { Button, Card, Input } from '../../components/ui/Primitives';

function extractAuthError(err: any, fallback: string): string {
  if (!err.response) {
    return 'Unable to connect to the server. Please check that the backend is running.';
  }
  const status = err.response.status;
  const data = err.response.data;

  if (status === 409) {
    return data?.message || 'Email address is already registered.';
  }
  if (status === 503) {
    return data?.message || 'Database service is currently unavailable.';
  }
  if (status >= 500 && !data?.message) {
    return 'Unable to connect to the server. Please try again shortly.';
  }
  if (Array.isArray(data?.details) && data.details.length > 0) {
    return data.details.map((d: { message: string }) => d.message).join(' ');
  }
  return data?.message || fallback;
}

function getPasswordStrength(password: string): { label: string; score: number; color: string } {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password)) score += 1;
  if (/[0-9]/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  if (score <= 1) return { label: 'Weak', score: 25, color: 'bg-red-500' };
  if (score === 2) return { label: 'Fair', score: 50, color: 'bg-amber-500' };
  if (score === 3) return { label: 'Good', score: 75, color: 'bg-sky-500' };
  return { label: 'Strong', score: 100, color: 'bg-[#22C55E]' };
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    setLoading(true);
    try {
      const user = await login(email.trim(), password);
      if (user.role === 'ADMIN') navigate('/admin');
      else if (user.role === 'COLLECTOR') navigate('/collector');
      else if (user.role === 'RECYCLING_CENTER') navigate('/recycler');
      else navigate('/contributor');
    } catch (err: any) {
      setError(extractAuthError(err, 'Invalid email or password.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <Card className="w-full max-w-md p-7 space-y-6">
        <div className="text-center space-y-2">
          <Link to="/" className="inline-flex items-center gap-2 font-bold text-xl">
            <Leaf className="w-6 h-6 text-[#22C55E]" />
            EcoTrace AI
          </Link>
          <h1 className="text-2xl font-bold">Sign In to Your Portal</h1>
          <p className="text-xs text-muted-foreground">
            Contributors, Collectors, Recycling Centers & Administrators
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Email</label>
            <Input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Password</label>
            <div className="relative">
              <Input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-3 top-2.5 text-muted-foreground hover:text-foreground"
                aria-label="Toggle password visibility"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="flex justify-between text-xs">
            <Link to="/verify-email" className="text-muted-foreground hover:underline">
              Resend verification
            </Link>
            <Link to="/forgot-password" className="text-[#22C55E] hover:underline">
              Forgot password?
            </Link>
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Signing in...
              </>
            ) : (
              'Sign In'
            )}
          </Button>
        </form>

        <p className="text-center text-xs text-muted-foreground">
          New to EcoTrace AI?{' '}
          <Link to="/register" className="text-[#22C55E] font-semibold hover:underline">
            Create an account
          </Link>
        </p>
      </Card>
    </div>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [role, setRole] = useState<'CONTRIBUTOR' | 'COLLECTOR' | 'RECYCLING_CENTER'>('CONTRIBUTOR');
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    phone: '',
    consent: false,
    vehicleType: 'Electric Van',
    serviceArea: '',
    maxCapacityKg: '250',
    centerName: '',
    registrationNumber: '',
    address: '',
    city: '',
    state: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const strength = getPasswordStrength(form.password);

  const validateClientForm = (): string | null => {
    if (form.fullName.trim().length < 2) {
      return 'Please enter your full name (at least 2 characters).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      return 'Please enter a valid email address.';
    }
    if (
      form.password.length < 8 ||
      !/[A-Z]/.test(form.password) ||
      !/[0-9]/.test(form.password)
    ) {
      return 'Password does not meet security requirements (min 8 characters, 1 uppercase letter, 1 number).';
    }
    if (form.password !== form.confirmPassword) {
      return 'Passwords do not match.';
    }
    if (form.phone.trim() && form.phone.trim().length < 7) {
      return 'Phone number must be at least 7 digits or left blank.';
    }
    if (!form.consent) {
      return 'Please accept the Terms of Service and Privacy Policy to continue.';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    const validationError = validateClientForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        role,
        fullName: form.fullName.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
      };
      if (role === 'COLLECTOR') {
        payload.vehicleType = form.vehicleType.trim();
        payload.serviceArea = form.serviceArea.trim();
        payload.maxCapacityKg = Number(form.maxCapacityKg);
      }
      if (role === 'RECYCLING_CENTER') {
        payload.centerName = form.centerName.trim();
        payload.registrationNumber = form.registrationNumber.trim();
        payload.address = form.address.trim();
        payload.city = form.city.trim();
        payload.state = form.state.trim();
      }

      const res = await api.post('/auth/register', payload);
      const requiresApproval = res.data?.data?.requiresAdminApproval;
      setSuccessMsg(
        requiresApproval
          ? 'Account created and awaiting administrator approval.'
          : res.data.message || 'Account created successfully!'
      );
      setTimeout(() => navigate('/login'), 2200);
    } catch (err: any) {
      setError(extractAuthError(err, 'Unable to complete registration. Please check your details.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <Card className="w-full max-w-lg p-7 space-y-5">
        <div className="text-center space-y-1">
          <Link to="/" className="inline-flex items-center gap-2 font-bold text-xl">
            <Leaf className="w-6 h-6 text-[#22C55E]" />
            EcoTrace AI
          </Link>
          <h1 className="text-2xl font-bold">Create Account</h1>
          <p className="text-xs text-muted-foreground">
            Collectors & Recycling Centers require Administrator approval.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(['CONTRIBUTOR', 'COLLECTOR', 'RECYCLING_CENTER'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setRole(r);
                setError('');
              }}
              className={`py-2 px-2 rounded-xl text-xs font-semibold border transition-colors ${
                role === r
                  ? 'bg-[#22C55E] text-white border-[#22C55E]'
                  : 'border-border hover:bg-muted'
              }`}
            >
              {r === 'RECYCLING_CENTER' ? 'Recycling Center' : r.charAt(0) + r.slice(1).toLowerCase()}
            </button>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs"
          >
            {error}
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-xl bg-green-500/10 border border-green-500/30 text-green-700 dark:text-lime-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg} Redirecting to login...</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <Input
            placeholder="Full Name"
            required
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
          />
          <Input
            type="email"
            placeholder="Email Address"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />

          <div className="space-y-1.5">
            <div className="relative">
              <Input
                type={showPassword ? 'text' : 'password'}
                placeholder="Password (min 8 chars, 1 uppercase, 1 number)"
                required
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-3 top-2.5 text-muted-foreground hover:text-foreground"
                aria-label="Toggle password visibility"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {form.password && (
              <div className="space-y-1">
                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full transition-all ${strength.color}`}
                    style={{ width: `${strength.score}%` }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Password strength: <span className="font-semibold">{strength.label}</span>
                </p>
              </div>
            )}
          </div>

          <div className="relative">
            <Input
              type={showConfirm ? 'text' : 'password'}
              placeholder="Confirm Password"
              required
              value={form.confirmPassword}
              onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowConfirm((s) => !s)}
              className="absolute right-3 top-2.5 text-muted-foreground hover:text-foreground"
              aria-label="Toggle confirm password visibility"
            >
              {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <Input
            placeholder="Phone (optional)"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />

          {role === 'COLLECTOR' && (
            <div className="space-y-3 pt-2 border-t border-border">
              <Input
                placeholder="Vehicle Type (e.g. Electric Van)"
                required
                value={form.vehicleType}
                onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}
              />
              <Input
                placeholder="Service Area / City"
                required
                value={form.serviceArea}
                onChange={(e) => setForm({ ...form, serviceArea: e.target.value })}
              />
              <Input
                type="number"
                placeholder="Max Capacity (kg)"
                required
                value={form.maxCapacityKg}
                onChange={(e) => setForm({ ...form, maxCapacityKg: e.target.value })}
              />
            </div>
          )}

          {role === 'RECYCLING_CENTER' && (
            <div className="space-y-3 pt-2 border-t border-border">
              <Input
                placeholder="Center Name"
                required
                value={form.centerName}
                onChange={(e) => setForm({ ...form, centerName: e.target.value })}
              />
              <Input
                placeholder="Registration / License Number"
                required
                value={form.registrationNumber}
                onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
              />
              <Input
                placeholder="Street Address"
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  placeholder="City"
                  required
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                />
                <Input
                  placeholder="State"
                  required
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                />
              </div>
            </div>
          )}

          <label className="flex items-start gap-2 text-xs text-muted-foreground pt-1">
            <input
              type="checkbox"
              checked={form.consent}
              onChange={(e) => setForm({ ...form, consent: e.target.checked })}
              className="mt-0.5"
            />
            <span>
              I agree to the EcoTrace AI Terms of Service and Privacy Policy (including location and
              camera consent prompts when registering waste).
            </span>
          </label>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Creating Account...
              </>
            ) : (
              'Create Account'
            )}
          </Button>
        </form>

        <p className="text-center text-xs text-muted-foreground">
          Already registered?{' '}
          <Link to="/login" className="text-[#22C55E] font-semibold hover:underline">
            Sign in
          </Link>
        </p>
      </Card>
    </div>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>(
    token ? 'loading' : 'idle'
  );
  const [message, setMessage] = useState(
    token ? 'Verifying your email...' : 'Enter your email below to resend a verification link.'
  );
  const [resendEmail, setResendEmail] = useState('');

  useEffect(() => {
    if (!token) return;
    api
      .post('/auth/verify-email', { token })
      .then(() => {
        setStatus('success');
        setMessage('Your email has been verified. You can now sign in.');
      })
      .catch((err) => {
        setStatus('error');
        setMessage(extractAuthError(err, 'Invalid or expired verification token.'));
      });
  }, [token]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('loading');
    try {
      const res = await api.post('/auth/resend-verification', { email: resendEmail.trim() });
      setStatus('success');
      setMessage(res.data.message);
    } catch (err: any) {
      setStatus('error');
      setMessage(extractAuthError(err, 'Unable to resend verification email.'));
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <Card className="w-full max-w-md p-6 text-center space-y-4">
        <h1 className="text-xl font-bold">Email Verification</h1>
        <p
          className={`text-sm ${
            status === 'error'
              ? 'text-red-600'
              : status === 'success'
                ? 'text-[#22C55E]'
                : 'text-muted-foreground'
          }`}
        >
          {message}
        </p>
        {!token && (
          <form onSubmit={handleResend} className="space-y-3">
            <Input
              type="email"
              required
              placeholder="Account email address"
              value={resendEmail}
              onChange={(e) => setResendEmail(e.target.value)}
            />
            <Button type="submit" className="w-full" disabled={status === 'loading'}>
              Resend Verification Email
            </Button>
          </form>
        )}
        <Link to="/login" className="block">
          <Button variant="outline" className="w-full">
            Go to Login
          </Button>
        </Link>
      </Card>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/auth/forgot-password', { email: email.trim() });
      setSent(true);
    } catch (err: any) {
      setError(extractAuthError(err, 'Unable to send reset link.'));
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <Card className="w-full max-w-md p-6 space-y-4">
        <h1 className="text-xl font-bold">Reset Password</h1>
        {error && <p className="text-xs text-red-600">{error}</p>}
        {sent ? (
          <p className="text-sm text-muted-foreground">
            If an account exists for {email}, a reset link has been sent.
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <Input
              type="email"
              required
              placeholder="Enter your account email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Button type="submit" className="w-full">
              Send Reset Link
            </Button>
          </form>
        )}
        <Link to="/login" className="block text-center text-xs text-[#22C55E] hover:underline">
          Back to Login
        </Link>
      </Card>
    </div>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/auth/reset-password', {
        token: params.get('token') || '',
        newPassword: password,
      });
      setMsg('Password reset! Redirecting...');
      setTimeout(() => navigate('/login'), 1500);
    } catch (err: any) {
      setError(extractAuthError(err, 'Unable to reset password.'));
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <Card className="w-full max-w-md p-6 space-y-4">
        <h1 className="text-xl font-bold">Set New Password</h1>
        {error && <p className="text-xs text-red-600">{error}</p>}
        {msg && <p className="text-xs text-green-600">{msg}</p>}
        <form onSubmit={submit} className="space-y-3">
          <Input
            type="password"
            required
            placeholder="New password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" className="w-full">
            Update Password
          </Button>
        </form>
      </Card>
    </div>
  );
}
