import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import type { AuthUser, ThemeMode } from '../types/chat';
import { ChatLogo } from './ChatLogo';

interface AuthScreenProps {
  theme: ThemeMode;
  needsSetup: boolean;
  adminConfiguredViaEnv: boolean;
  onToggleTheme: () => void;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  theme,
  needsSetup,
  adminConfiguredViaEnv,
  onToggleTheme,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSetupView = needsSetup;
  const isRegisterView = !needsSetup && mode === 'register';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSetupView || isRegisterView) {
      if (!name.trim()) {
        setError('Veuillez saisir votre nom.');
        return;
      }
      if (password.length < 8) {
        setError('Le mot de passe doit contenir au moins 8 caractères.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Les deux mots de passe ne correspondent pas.');
        return;
      }
    }

    setLoading(true);
    try {
      const endpoint = isSetupView
        ? '/api/auth/setup'
        : isRegisterView
          ? '/api/auth/register'
          : '/api/auth/login';

      const payload =
        isSetupView || isRegisterView
          ? { name: name.trim(), email: email.trim(), password }
          : { email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        token?: string;
        user?: AuthUser;
        error?: string;
      };

      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'Connexion impossible. Vérifiez vos identifiants.');
        return;
      }

      onAuthenticated(data.token, data.user);
    } catch {
      setError('Impossible de joindre le serveur.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full flex flex-col bg-white dark:bg-[#191919] text-[#0D0D0D] dark:text-[#ECECEC]">
      {/* Top minimal bar */}
      <header className="h-14 px-4 sm:px-6 flex items-center justify-between shrink-0">
        <div
          aria-label="Horizon IA\"
          className="text-[17px] font-semibold text-[#0D0D0D] dark:text-[#ECECEC] inline-flex items-baseline"
        >
          <span>Horizon IA</span>
          <svg
            viewBox="0 0 10 14"
            aria-hidden="true"
            className="inline-block h-[0.72em] w-[0.52em] align-baseline ml-[0.5px]"
          >
            <polygon points="0.6,0 2.75,0 9.4,14 7.25,14" fill="currentColor" />
          </svg>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-[#F4F4F4] dark:hover:bg-[#2F2F2F] hover:text-[#0D0D0D] dark:hover:text-white transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
        </button>
      </header>

      {/* Centered Auth Card */}
      <main className="flex-1 flex items-center justify-center px-4 pb-10">
        <div className="w-full max-w-[420px] rounded-2xl bg-[#FAFAFA] dark:bg-[#212121] border border-black/10 dark:border-white/10 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="flex flex-col items-center text-center space-y-2.5">
            <div className="w-11 h-11 rounded-full border border-black/10 dark:border-white/15 bg-white dark:bg-[#191919] flex items-center justify-center">
              <ChatLogo className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-[#0D0D0D] dark:text-white">
              {isSetupView
                ? 'Configurer votre accès'
                : isRegisterView
                  ? 'Créer un compte'
                  : 'Connexion'}
            </h1>
            <p className="text-xs leading-relaxed text-[#676767] dark:text-[#9B9B9B] max-w-xs">
              {isSetupView
                ? 'Créez le premier compte administrateur pour sécuriser votre espace Horizon IA et Horizon Work.'
                : isRegisterView
                  ? 'Créez votre profil personnel pour accéder à Horizon IA et Horizon Work.'
                  : 'Connectez-vous pour accéder à vos conversations, agents et dossiers Work.'}
            </p>
          </div>

          {!isSetupView && (
            <div className="grid grid-cols-2 p-1 rounded-xl bg-[#EFEFEF] dark:bg-[#171717] border border-black/[0.06] dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white dark:bg-[#2A2A2A] text-[#0D0D0D] dark:text-white shadow-xs'
                    : 'text-[#676767] dark:text-[#9B9B9B] hover:text-[#0D0D0D] dark:hover:text-white'
                }`}
              >
                Se connecter
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white dark:bg-[#2A2A2A] text-[#0D0D0D] dark:text-white shadow-xs'
                    : 'text-[#676767] dark:text-[#9B9B9B] hover:text-[#0D0D0D] dark:hover:text-white'
                }`}
              >
                Créer un compte
              </button>
            </div>
          )}

          {isSetupView && (
            <div className="rounded-xl bg-[#D97757]/10 border border-[#D97757]/25 px-3 py-2.5 flex items-start gap-2.5 text-xs text-[#9A472C] dark:text-[#F2A88E]">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Premier démarrage : ce compte sera l’administrateur principal et verrouillera
                l’inscription initiale.
              </span>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/25 px-3 py-2.5 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {(isSetupView || isRegisterView) && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#424242] dark:text-[#C8C8C8]">
                  Nom complet
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#8E8E8E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Votre nom"
                    autoComplete="name"
                    required
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white dark:bg-[#171717] border border-black/12 dark:border-white/12 text-sm text-[#0D0D0D] dark:text-white placeholder:text-[#8E8E8E] focus:outline-none focus:border-[#0D0D0D] dark:focus:border-white/40"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#424242] dark:text-[#C8C8C8]">
                Adresse e-mail
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#8E8E8E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nom@exemple.com"
                  autoComplete="email"
                  required={!adminConfiguredViaEnv || isRegisterView || isSetupView}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white dark:bg-[#171717] border border-black/12 dark:border-white/12 text-sm text-[#0D0D0D] dark:text-white placeholder:text-[#8E8E8E] focus:outline-none focus:border-[#0D0D0D] dark:focus:border-white/40"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#424242] dark:text-[#C8C8C8]">
                {isSetupView || isRegisterView
                  ? 'Mot de passe (8 caractères min.)'
                  : adminConfiguredViaEnv
                    ? 'Mot de passe ou code administrateur'
                    : 'Mot de passe'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#8E8E8E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete={
                    isSetupView || isRegisterView ? 'new-password' : 'current-password'
                  }
                  required
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-white dark:bg-[#171717] border border-black/12 dark:border-white/12 text-sm text-[#0D0D0D] dark:text-white placeholder:text-[#8E8E8E] focus:outline-none focus:border-[#0D0D0D] dark:focus:border-white/40"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Masquer' : 'Afficher'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#7D7D7D] hover:text-[#0D0D0D] dark:hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {(isSetupView || isRegisterView) && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#424242] dark:text-[#C8C8C8]">
                  Confirmer le mot de passe
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#8E8E8E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="new-password"
                    required
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white dark:bg-[#171717] border border-black/12 dark:border-white/12 text-sm text-[#0D0D0D] dark:text-white placeholder:text-[#8E8E8E] focus:outline-none focus:border-[#0D0D0D] dark:focus:border-white/40"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-2.5 px-4 rounded-xl bg-[#0D0D0D] dark:bg-white text-white dark:text-[#0D0D0D] text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer inline-flex items-center justify-center gap-2"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>
                    {isSetupView
                      ? 'Activer mon compte'
                      : isRegisterView
                        ? 'Créer mon compte'
                        : 'Se connecter'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
