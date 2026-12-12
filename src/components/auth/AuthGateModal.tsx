import React, { useState, useEffect, useRef } from 'react';
import {
  Shield,
  Lock,
  Key,
  Mail,
  HelpCircle,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  Smartphone,
  Fingerprint,
  QrCode,
  Sliders,
  Check,
  Eye,
  EyeOff,
  User,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { loginWithBackend, verify2FaWithBackend } from '../../services/api';

export interface AuthConfig {
  userName: string;
  email: string;
  passwordHash: string;
  pin: string;
  passkeyEnabled: boolean;
  passkeyPhoneType: string;
  securityQuestion: string;
  securityAnswer: string;
  isFirstTimeLogin: boolean;
}

const DEFAULT_AUTH_CONFIG: AuthConfig = {
  userName: 'Bhavyashree K.',
  email: 'bhavyashree.soc@crossguard.corp',
  passwordHash: 'CrossGuard@2026',
  pin: '894102',
  passkeyEnabled: true,
  passkeyPhoneType: 'Fingerprint / Touch ID (Paired Phone)',
  securityQuestion: 'What is your primary SOC detection engine?',
  securityAnswer: 'eBPF',
  isFirstTimeLogin: true, // First time requires 2 methods; subsequent requires only 1
};

interface AuthGateModalProps {
  isAuthenticated: boolean;
  onAuthenticated: () => void;
  onShowToast: (title: string, message?: string, type?: 'success' | 'warning' | 'error' | 'info') => void;
}

type AuthStep =
  | 'IDENTIFIER'        // Step 1: Username / Email entry (Google-style)
  | 'CHOOSE_METHOD'     // Step 2: Choose authentication challenge
  | 'VERIFY_PASSWORD'   // Enter password
  | 'VERIFY_PIN'        // Enter 6-digit PIN
  | 'VERIFY_PASSKEY'    // Phone QR / Fingerprint scan
  | 'VERIFY_OTP'        // Email OTP
  | 'VERIFY_SECURITY_Q' // Security question answer
  | 'CHANGE_CREDENTIALS'// Google-style credential management (requires 2 methods including security question)
  | 'SETUP_WIZARD';     // Initial setup wizard

export const AuthGateModal: React.FC<AuthGateModalProps> = ({
  isAuthenticated,
  onAuthenticated,
  onShowToast,
}) => {
  // Load stored credentials
  const [config, setConfig] = useState<AuthConfig>(() => {
    try {
      const saved = localStorage.getItem('crossguard_auth_config');
      return saved ? JSON.parse(saved) : DEFAULT_AUTH_CONFIG;
    } catch {
      return DEFAULT_AUTH_CONFIG;
    }
  });

  const [step, setStep] = useState<AuthStep>('IDENTIFIER');
  const [inputIdentifier, setInputIdentifier] = useState(config.userName);
  const [verifiedMethods, setVerifiedMethods] = useState<string[]>([]);
  const [errorMessage, setErrorMessage] = useState('');
  const [backendSessionId, setBackendSessionId] = useState<string | null>(null);

  // Method input values
  const [inputPassword, setInputPassword] = useState('');
  const [inputPin, setInputPin] = useState('');
  const [inputOtp, setInputOtp] = useState('');
  const [inputAnswer, setInputAnswer] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // OTP state
  const [generatedOtp, setGeneratedOtp] = useState('');
  const [otpTimer, setOtpTimer] = useState(0);

  // Passkey simulation state
  const [passkeyStatus, setPasskeyStatus] = useState<'scan' | 'verifying' | 'success'>('scan');

  // Credential change state
  const [changeAuthVerified, setChangeAuthVerified] = useState<string[]>([]);
  const [newPassword, setNewPassword] = useState('');
  const [newPin, setNewPin] = useState('');
  const [newQuestion, setNewQuestion] = useState(config.securityQuestion);
  const [newAnswer, setNewAnswer] = useState('');

  const isCompletingRef = useRef<boolean>(false);
  const completionTimerRef = useRef<number | null>(null);

  // Countdown timer for OTP
  useEffect(() => {
    if (otpTimer > 0) {
      const timer = setTimeout(() => setOtpTimer(otpTimer - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [otpTimer]);

  useEffect(() => {
    return () => {
      if (completionTimerRef.current !== null) {
        window.clearTimeout(completionTimerRef.current);
      }
    };
  }, []);

  if (isAuthenticated) return null;

  const completeAuthentication = (factors: string[]) => {
    if (isCompletingRef.current) return;
    if (!sessionStorage.getItem('crossguard_access_token')) {
      setErrorMessage('Authentication incomplete: server did not issue an access token.');
      return;
    }

    isCompletingRef.current = true;
    const updatedConfig = { ...config, isFirstTimeLogin: false };
    try {
      localStorage.setItem('crossguard_auth_config', JSON.stringify(updatedConfig));
    } catch {
      // Ignore storage quota errors
    }
    sessionStorage.setItem('crossguard_auth_session', 'true');
    setConfig(updatedConfig);

    onShowToast(
      'Authentication Successful',
      `Access granted via ${factors.join(' + ').toUpperCase()}. Welcome to CrossGuard SOC.`,
      'success'
    );

    completionTimerRef.current = window.setTimeout(() => {
      onAuthenticated();
    }, 300);
  };

  // Handle Identifier Next
  const handleIdentifierSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    if (!inputIdentifier.trim()) {
      setErrorMessage('Please enter your user name or email address.');
      return;
    }
    setStep('CHOOSE_METHOD');
  };

  // 1. Password Verification (Calls Backend API /api/auth/login)
  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const backendRes = await loginWithBackend(inputIdentifier || config.email, inputPassword);
    if (backendRes.success) {
      const nextFactors = verifiedMethods.includes('password')
        ? verifiedMethods
        : [...verifiedMethods, 'password'];
      setVerifiedMethods(nextFactors);

      if (backendRes.status === '2FA_REQUIRED' && backendRes.sessionId) {
        setBackendSessionId(backendRes.sessionId);
        onShowToast(
          'Primary Authentication Verified',
          'MFA is required. Please verify with your 6-digit PIN or Security Question.',
          'info'
        );
        setStep('CHOOSE_METHOD');
        return;
      }
      if (backendRes.status === 'AUTHENTICATED') {
        completeAuthentication(nextFactors);
        return;
      }
    }

    setErrorMessage(backendRes.error || 'Authentication failed. Check your username and password.');
  };

  // 2. PIN Verification (Calls Backend API /api/auth/verify-2fa)
  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!backendSessionId) {
      setErrorMessage('Please verify your Master Password first to initiate an MFA session.');
      setStep('VERIFY_PASSWORD');
      return;
    }

    const vRes = await verify2FaWithBackend(backendSessionId, 'pin', inputPin);
    if (vRes.success) {
      const nextFactors = verifiedMethods.includes('pin')
        ? verifiedMethods
        : [...verifiedMethods, 'pin'];
      setVerifiedMethods(nextFactors);
      completeAuthentication(nextFactors);
      return;
    }

    setErrorMessage(vRes.error || 'PIN verification failed against backend.');
  };

  // 3. Passkey Verification (Strictly Enforces Policy: Passkeys Unsupported in current release)
  const handlePasskeyScan = async () => {
    setPasskeyStatus('verifying');
    if (backendSessionId) {
      const vRes = await verify2FaWithBackend(backendSessionId, 'passkey', 'touch');
      setPasskeyStatus('scan');
      setErrorMessage(
        vRes.error ||
          'Policy Rejection (HTTP 400): Hardware passkey authentication is unsupported. Please authenticate using PIN or security question.'
      );
      onShowToast(
        'Passkey Unsupported',
        'Hardware passkeys are disabled. Please use PIN or Security Question.',
        'warning'
      );
      return;
    }
    setTimeout(() => {
      setPasskeyStatus('scan');
      setErrorMessage(
        'Policy Rejection (HTTP 400): Hardware passkey authentication is unsupported. Please authenticate using Master Password + PIN or Security Question.'
      );
      onShowToast(
        'Passkey Unsupported',
        'Hardware passkeys are disabled. Please use PIN or Security Question.',
        'warning'
      );
    }, 300);
  };

  // 4. Email OTP Dispatch & Verification (disabled when server SMTP isn't configured)
  const handleSendOtp = () => {
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    setGeneratedOtp(code);
    setOtpTimer(60);
    onShowToast(
      'Email OTP Unavailable',
      'Use Master Password + 6-Digit PIN or Security Question to obtain a server token.',
      'warning'
    );
  };

  const handleOtpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('Email OTP is not enabled on the server. Use 6-Digit PIN or Security Question.');
  };

  // 5. Security Question Verification (Calls Backend API /api/auth/verify-2fa)
  const handleSecurityQuestionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!backendSessionId) {
      setErrorMessage('Please verify your Master Password first to initiate an MFA session.');
      setStep('VERIFY_PASSWORD');
      return;
    }

    const vRes = await verify2FaWithBackend(backendSessionId, 'security_question', inputAnswer.trim().toLowerCase());
    if (vRes.success) {
      const nextFactors = verifiedMethods.includes('security_question')
        ? verifiedMethods
        : [...verifiedMethods, 'security_question'];
      setVerifiedMethods(nextFactors);
      completeAuthentication(nextFactors);
      return;
    }

    setErrorMessage(vRes.error || 'Security answer rejected by backend.');
  };

  // Change Credentials Flow (Requires 2 methods including security question!)
  const handleSaveChangedCredentials = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    // Must verify at least 2 methods including security question
    if (
      !changeAuthVerified.includes('security_question') ||
      changeAuthVerified.length < 2
    ) {
      setErrorMessage(
        'Policy Violation: You must answer your Security Question AND verify a 2nd method (Password or PIN) before updating credentials.'
      );
      return;
    }

    const updated: AuthConfig = {
      ...config,
      passwordHash: newPassword || config.passwordHash,
      pin: newPin || config.pin,
      securityQuestion: newQuestion || config.securityQuestion,
      securityAnswer: newAnswer || config.securityAnswer,
    };

    setConfig(updated);
    localStorage.setItem('crossguard_auth_config', JSON.stringify(updated));
    onShowToast('Credentials Updated', 'Your security PIN and Password have been updated.', 'success');
    setStep('CHOOSE_METHOD');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#070C16]/95 backdrop-blur-md animate-fade-in select-none">
      <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-[#111C2E] shadow-2xl overflow-hidden flex flex-col">
        {/* Google-Style Header Card */}
        <div className="p-6 border-b border-slate-800 bg-[#0F172A] text-center relative">
          <div className="flex justify-center mb-3">
            <div className="relative flex items-center justify-center w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-500/20 to-sky-500/10 border border-emerald-500/40 text-emerald-400 shadow-lg shadow-emerald-950/40">
              <Shield className="w-6 h-6" />
              <div className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
              <div className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400" />
            </div>
          </div>

          <h2 className="text-base font-bold text-slate-100 flex items-center justify-center gap-1.5">
            CROSS<span className="text-emerald-400">GUARD</span>
            <span className="text-xs text-slate-400 font-normal">| Security Sign In</span>
          </h2>

          <p className="text-xs text-slate-400 mt-1">
            {config.isFirstTimeLogin
              ? 'First-Time Setup: Verify ANY TWO methods'
              : 'Enterprise Security: Verify identity to enter'}
          </p>

          {/* Progress Pill */}
          <div className="mt-3 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0B1220] border border-slate-800 text-[11px] font-mono">
            <span className="text-slate-400">Factors Verified:</span>
            <span className="text-emerald-400 font-bold">
              {verifiedMethods.length} / {config.isFirstTimeLogin ? '2 (Initial Setup)' : '1 (Returning)'}
            </span>
          </div>
        </div>

        {/* Error message */}
        {errorMessage && (
          <div className="mx-6 mt-4 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* SCREEN 1: IDENTIFIER (USERNAME / EMAIL) */}
        {step === 'IDENTIFIER' && (
          <form onSubmit={handleIdentifierSubmit} className="p-6 space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300">
                User Name or Enterprise Email
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={inputIdentifier}
                  onChange={(e) => setInputIdentifier(e.target.value)}
                  placeholder="e.g. Bhavyashree K."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B1220] border border-slate-700 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-400 font-medium"
                  autoFocus
                />
              </div>
              <span className="text-[11px] text-slate-500 font-mono">
                Configured: {config.userName} ({config.email})
              </span>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep('CHANGE_CREDENTIALS')}
                className="text-xs text-sky-400 hover:underline"
              >
                Change PIN/Password?
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 transition-colors shadow-lg shadow-emerald-950"
              >
                <span>Next</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        )}

        {/* SCREEN 2: CHOOSE AUTHENTICATION METHOD (GOOGLE-STYLE) */}
        {step === 'CHOOSE_METHOD' && (
          <div className="p-6 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setStep('IDENTIFIER')}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-semibold text-slate-200 truncate">
                  {inputIdentifier}
                </span>
              </div>
              <span className="text-[10px] font-mono text-emerald-400 font-bold">
                {config.isFirstTimeLogin && verifiedMethods.length === 1
                  ? 'Verify 2nd Factor'
                  : 'Select Verification'}
              </span>
            </div>

            <div className="space-y-2">
              {/* Option 1: Password */}
              <button
                onClick={() => {
                  setErrorMessage('');
                  setStep('VERIFY_PASSWORD');
                }}
                disabled={verifiedMethods.includes('password')}
                className={`w-full p-3 rounded-xl border text-left flex items-center justify-between transition-all ${
                  verifiedMethods.includes('password')
                    ? 'bg-emerald-950/20 border-emerald-500/40 opacity-70'
                    : 'bg-[#172338] border-slate-800 hover:border-slate-600 hover:bg-[#1E2D47]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-sky-500/10 text-sky-400">
                    <Key className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-100">Master Password</div>
                    <div className="text-[11px] text-slate-400">Enter your primary account password</div>
                  </div>
                </div>
                {verifiedMethods.includes('password') ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                )}
              </button>

              {/* Option 2: 6-Digit PIN */}
              <button
                onClick={() => {
                  if (!backendSessionId) {
                    setErrorMessage('Step 1 Required: Please verify your Master Password before entering your 6-Digit PIN.');
                    setStep('VERIFY_PASSWORD');
                    return;
                  }
                  setErrorMessage('');
                  setStep('VERIFY_PIN');
                }}
                disabled={verifiedMethods.includes('pin')}
                className={`w-full p-3 rounded-xl border text-left flex items-center justify-between transition-all ${
                  verifiedMethods.includes('pin')
                    ? 'bg-emerald-950/20 border-emerald-500/40 opacity-70'
                    : !backendSessionId
                    ? 'bg-[#172338]/60 border-slate-800/60 opacity-75 hover:border-slate-700'
                    : 'bg-[#172338] border-slate-800 hover:border-slate-600 hover:bg-[#1E2D47]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-100">6-Digit Security PIN</div>
                    <div className="text-[11px] text-slate-400">
                      {!backendSessionId ? 'Verify Master Password first (MFA Factor 2)' : 'Hardware or memory PIN code'}
                    </div>
                  </div>
                </div>
                {verifiedMethods.includes('pin') ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                )}
              </button>

              {/* Option 3: Phone Passkey / Fingerprint */}
              <button
                onClick={() => {
                  setErrorMessage('');
                  setPasskeyStatus('scan');
                  setStep('VERIFY_PASSKEY');
                }}
                disabled={verifiedMethods.includes('passkey')}
                className={`w-full p-3 rounded-xl border text-left flex items-center justify-between transition-all ${
                  verifiedMethods.includes('passkey')
                    ? 'bg-emerald-950/20 border-emerald-500/40 opacity-70'
                    : 'bg-[#172338] border-slate-800 hover:border-slate-600 hover:bg-[#1E2D47]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400">
                    <Fingerprint className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-100">Phone Passkey / Biometrics</div>
                    <div className="text-[11px] text-slate-400">Scan QR / Fingerprint from paired phone</div>
                  </div>
                </div>
                {verifiedMethods.includes('passkey') ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                )}
              </button>

              {/* Option 4: Email OTP */}
              <button
                onClick={() => {
                  setErrorMessage('');
                  setStep('VERIFY_OTP');
                  if (!generatedOtp) handleSendOtp();
                }}
                disabled={verifiedMethods.includes('otp')}
                className={`w-full p-3 rounded-xl border text-left flex items-center justify-between transition-all ${
                  verifiedMethods.includes('otp')
                    ? 'bg-emerald-950/20 border-emerald-500/40 opacity-70'
                    : 'bg-[#172338] border-slate-800 hover:border-slate-600 hover:bg-[#1E2D47]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-purple-500/10 text-purple-400">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-100">Email OTP Passcode</div>
                    <div className="text-[11px] text-slate-400">Verification code sent to email</div>
                  </div>
                </div>
                {verifiedMethods.includes('otp') ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                )}
              </button>

              {/* Option 5: Security Question */}
              <button
                onClick={() => {
                  if (!backendSessionId) {
                    setErrorMessage('Step 1 Required: Please verify your Master Password before answering your Security Question.');
                    setStep('VERIFY_PASSWORD');
                    return;
                  }
                  setErrorMessage('');
                  setStep('VERIFY_SECURITY_Q');
                }}
                disabled={verifiedMethods.includes('security_question')}
                className={`w-full p-3 rounded-xl border text-left flex items-center justify-between transition-all ${
                  verifiedMethods.includes('security_question')
                    ? 'bg-emerald-950/20 border-emerald-500/40 opacity-70'
                    : !backendSessionId
                    ? 'bg-[#172338]/60 border-slate-800/60 opacity-75 hover:border-slate-700'
                    : 'bg-[#172338] border-slate-800 hover:border-slate-600 hover:bg-[#1E2D47]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-sky-500/10 text-sky-400">
                    <HelpCircle className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-100">Security Question Clue</div>
                    <div className="text-[11px] text-slate-400">
                      {!backendSessionId ? 'Verify Master Password first (MFA Factor 2)' : 'Answer your pre-configured secret clue'}
                    </div>
                  </div>
                </div>
                {verifiedMethods.includes('security_question') ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                )}
              </button>
            </div>
          </div>
        )}

        {/* SCREEN: VERIFY PASSWORD */}
        {step === 'VERIFY_PASSWORD' && (
          <form onSubmit={handlePasswordSubmit} className="p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <button
                type="button"
                onClick={() => setStep('CHOOSE_METHOD')}
                className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to methods
              </button>
              <span className="text-xs font-mono text-sky-400">Method 1/5</span>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300">
                Enter your Master Password:
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Default: CrossGuard@2026"
                  value={inputPassword}
                  onChange={(e) => setInputPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B1220] border border-slate-700 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-400"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors shadow-lg shadow-emerald-950"
            >
              Verify Password
            </button>
          </form>
        )}

        {/* SCREEN: VERIFY PIN */}
        {step === 'VERIFY_PIN' && (
          <form onSubmit={handlePinSubmit} className="p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <button
                type="button"
                onClick={() => setStep('CHOOSE_METHOD')}
                className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to methods
              </button>
              <span className="text-xs font-mono text-amber-400">Method 2/5</span>
            </div>

            <div className="space-y-1 text-center">
              <label className="text-xs font-semibold text-slate-300 block">
                Enter your 6-Digit Security PIN:
              </label>
              <input
                type="text"
                maxLength={6}
                placeholder="Default PIN: 894102"
                value={inputPin}
                onChange={(e) => setInputPin(e.target.value)}
                className="w-48 mx-auto px-4 py-2.5 text-center text-lg font-mono tracking-widest rounded-xl bg-[#0B1220] border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-400"
                autoFocus
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors shadow-lg shadow-emerald-950"
            >
              Verify PIN
            </button>
          </form>
        )}

        {/* SCREEN: VERIFY PASSKEY & PHONE BIOMETRICS */}
        {step === 'VERIFY_PASSKEY' && (
          <div className="p-6 space-y-4 text-center">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-left">
              <button
                type="button"
                onClick={() => setStep('CHOOSE_METHOD')}
                className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to methods
              </button>
              <span className="text-xs font-mono text-emerald-400">Method 3/5</span>
            </div>

            <div className="space-y-3">
              <h4 className="text-sm font-bold text-slate-100">
                Phone Passkey & Fingerprint Verification
              </h4>
              <p className="text-xs text-slate-400">
                Scan QR code with your mobile camera or tap below to authenticate with Touch ID / Phone PIN
              </p>

              {/* QR Code / Fingerprint Graphic */}
              <div className="p-4 mx-auto w-44 rounded-xl bg-white border border-slate-700 flex flex-col items-center justify-center">
                <QrCode className="w-32 h-32 text-slate-900" />
                <span className="text-[10px] font-mono text-slate-700 font-bold mt-1">
                  ID: {config.pin} (FIDO2)
                </span>
              </div>

              {passkeyStatus === 'scan' && (
                <button
                  type="button"
                  onClick={handlePasskeyScan}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-lg shadow-emerald-950"
                >
                  <Fingerprint className="w-4 h-4" />
                  <span>Simulate Phone Fingerprint Touch</span>
                </button>
              )}

              {passkeyStatus === 'verifying' && (
                <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-300 text-xs font-mono flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-sky-400" />
                  <span>Negotiating WebAuthn FIDO2 handshake...</span>
                </div>
              )}

              {passkeyStatus === 'success' && (
                <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-mono flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>Passkey Verified Successfully!</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* SCREEN: VERIFY EMAIL OTP */}
        {step === 'VERIFY_OTP' && (
          <form onSubmit={handleOtpSubmit} className="p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <button
                type="button"
                onClick={() => setStep('CHOOSE_METHOD')}
                className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to methods
              </button>
              <span className="text-xs font-mono text-purple-400">Method 4/5</span>
            </div>

            <div className="space-y-2">
              <div className="text-xs text-slate-300">
                Code sent to: <span className="font-mono text-purple-400 font-bold">{config.email}</span>
              </div>
              <input
                type="text"
                maxLength={6}
                placeholder="Enter 6-digit OTP"
                value={inputOtp}
                onChange={(e) => setInputOtp(e.target.value)}
                className="w-full px-4 py-2.5 text-center text-lg font-mono tracking-widest rounded-xl bg-[#0B1220] border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-purple-400"
                autoFocus
              />
              <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                <span>{otpTimer > 0 ? `Expires in ${otpTimer}s` : 'Code expired'}</span>
                <button
                  type="button"
                  onClick={handleSendOtp}
                  disabled={otpTimer > 0}
                  className="text-purple-400 hover:underline disabled:opacity-40"
                >
                  Resend OTP
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs transition-colors shadow-lg shadow-purple-950"
            >
              Verify OTP Code
            </button>
          </form>
        )}

        {/* SCREEN: VERIFY SECURITY QUESTION */}
        {step === 'VERIFY_SECURITY_Q' && (
          <form onSubmit={handleSecurityQuestionSubmit} className="p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <button
                type="button"
                onClick={() => setStep('CHOOSE_METHOD')}
                className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to methods
              </button>
              <span className="text-xs font-mono text-sky-400">Method 5/5</span>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
                Secret Security Question:
              </span>
              <p className="p-3 rounded-xl bg-[#0B1220] border border-slate-800 text-xs font-bold text-slate-200">
                {config.securityQuestion}
              </p>

              <input
                type="text"
                placeholder={`Answer (Default: "${config.securityAnswer}")`}
                value={inputAnswer}
                onChange={(e) => setInputAnswer(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B1220] border border-slate-700 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-400"
                autoFocus
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors shadow-lg shadow-emerald-950"
            >
              Confirm Security Answer
            </button>
          </form>
        )}

        {/* SCREEN: GOOGLE-STYLE CHANGE CREDENTIALS (REQUIRES 2 FACTORS INCLUDING SECURITY QUESTION) */}
        {step === 'CHANGE_CREDENTIALS' && (
          <form onSubmit={handleSaveChangedCredentials} className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <button
                type="button"
                onClick={() => setStep('IDENTIFIER')}
                className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back
              </button>
              <span className="text-xs font-mono text-amber-400">Account Recovery Policy</span>
            </div>

            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
              <strong className="block text-amber-300 font-semibold mb-1">
                2-Factor Security Challenge:
              </strong>
              To update your PIN, Password, or Passkey, you must answer your <strong>Security Question</strong> AND verify your identity.
            </div>

            {/* Verification Checklist */}
            <div className="space-y-2 text-xs">
              <div className="p-2.5 rounded-lg bg-[#0B1220] border border-slate-800 flex items-center justify-between">
                <span>1. Security Question: "{config.securityQuestion}"</span>
                <button
                  type="button"
                  onClick={() => {
                    const ans = prompt('Answer your security question:');
                    if (ans && ans.trim().toLowerCase() === config.securityAnswer.trim().toLowerCase()) {
                      setChangeAuthVerified((prev) => [...prev, 'security_question']);
                      onShowToast('Security Question Answered', 'Identity verified factor 1.', 'success');
                    } else {
                      alert('Incorrect answer.');
                    }
                  }}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold ${
                    changeAuthVerified.includes('security_question')
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {changeAuthVerified.includes('security_question') ? 'Verified' : 'Answer'}
                </button>
              </div>

              <div className="p-2.5 rounded-lg bg-[#0B1220] border border-slate-800 flex items-center justify-between">
                <span>2. Master Password or PIN Verification</span>
                <button
                  type="button"
                  onClick={() => {
                    const p = prompt('Enter your current Master Password or PIN:');
                    if (p === config.passwordHash || p === config.pin) {
                      setChangeAuthVerified((prev) => [...prev, 'second_factor']);
                      onShowToast('Second Factor Verified', 'Full authorization granted.', 'success');
                    } else {
                      alert('Incorrect credential.');
                    }
                  }}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold ${
                    changeAuthVerified.includes('second_factor')
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {changeAuthVerified.includes('second_factor') ? 'Verified' : 'Verify'}
                </button>
              </div>
            </div>

            {/* New Credentials Form */}
            <div className="space-y-2 text-xs pt-2 border-t border-slate-800">
              <div>
                <label className="text-slate-400 block mb-1">New Master Password</label>
                <input
                  type="text"
                  placeholder="Enter new password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B1220] border border-slate-700 text-slate-100"
                />
              </div>

              <div>
                <label className="text-slate-400 block mb-1">New 6-Digit PIN</label>
                <input
                  type="text"
                  maxLength={6}
                  placeholder="Enter new 6-digit PIN"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B1220] border border-slate-700 text-slate-100 font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors shadow-lg shadow-emerald-950"
            >
              Save New Credentials
            </button>
          </form>
        )}

        {/* Footer info */}
        <div className="px-6 py-3 border-t border-slate-800 bg-[#0F172A] flex items-center justify-between text-[11px] text-slate-500 font-mono">
          <span>CrossGuard Identity Protection</span>
          <span>NIST SP 800-63B MFA</span>
        </div>
      </div>
    </div>
  );
};

export default AuthGateModal;
