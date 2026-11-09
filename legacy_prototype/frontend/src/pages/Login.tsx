import { useState } from 'react';
import { Shield, Key, Mail, Lock, CheckCircle } from 'lucide-react';

interface Props {
  onLogin: () => void;
}

const Login = ({ onLogin }: Props) => {
  const [methods, setMethods] = useState<string[]>([]);
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);

  const toggleMethod = (method: string) => {
    if (methods.includes(method)) {
      setMethods(methods.filter(m => m !== method));
    } else {
      if (methods.length < 2) setMethods([...methods, method]);
    }
  };

  const handleNext = () => {
    if (methods.length === 2) {
      setStep(2);
    }
  };

  const handleLogin = (e: any) => {
    e.preventDefault();
    setLoading(true);
    setTimeout(() => {
      onLogin();
    }, 1500);
  };

  return (
    <div className="app-container flex justify-center items-center" style={{ backgroundColor: 'var(--color-bg-main)' }}>
      <div className="card" style={{ width: '450px', padding: '40px' }}>
        <div className="flex flex-col items-center mb-8">
          <Shield size={48} className="text-accent-primary mb-4" />
          <h1 className="text-2xl font-bold">CROSSGUARD</h1>
          <p className="text-muted text-sm text-center mt-2">Enterprise Security Platform</p>
        </div>

        {step === 1 ? (
          <div className="flex flex-col gap-6">
            <div>
              <h3 className="font-medium mb-2 text-center">Select 2 Authentication Methods</h3>
              <p className="text-muted text-xs text-center mb-4">Required by security policy</p>
            </div>
            
            <div className="flex flex-col gap-3">
              {[
                { id: 'pwd', name: 'Master Password', icon: Key },
                { id: 'pin', name: '4-Digit PIN', icon: Lock },
                { id: 'otp', name: 'Email OTP', icon: Mail },
              ].map(m => (
                <div 
                  key={m.id}
                  onClick={() => toggleMethod(m.id)}
                  style={{
                    padding: '16px',
                    borderRadius: '8px',
                    border: `1px solid ${methods.includes(m.id) ? 'var(--color-accent-primary)' : 'var(--color-border)'}`,
                    backgroundColor: methods.includes(m.id) ? 'rgba(0, 214, 160, 0.1)' : 'var(--color-bg-surface)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    transition: 'all var(--transition-fast)'
                  }}
                >
                  <div className="flex items-center gap-3">
                    <m.icon size={20} className={methods.includes(m.id) ? 'text-accent-primary' : 'text-muted'} />
                    <span className={methods.includes(m.id) ? 'font-medium' : ''}>{m.name}</span>
                  </div>
                  {methods.includes(m.id) && <CheckCircle size={18} className="text-accent-primary" />}
                </div>
              ))}
            </div>

            <button 
              className={`btn ${methods.length === 2 ? 'btn-primary' : 'btn-secondary'}`} 
              disabled={methods.length !== 2}
              onClick={handleNext}
              style={{ padding: '12px', marginTop: '10px' }}
            >
              Continue
            </button>
          </div>
        ) : (
          <form onSubmit={handleLogin} className="flex flex-col gap-6">
            <h3 className="font-medium mb-4 text-center">Provide Credentials</h3>
            
            {methods.includes('pwd') && (
              <div className="flex flex-col gap-2">
                <label className="text-sm text-muted">Master Password</label>
                <input type="password" required className="search-bar w-full" style={{ padding: '10px' }} placeholder="••••••••" />
              </div>
            )}
            
            {methods.includes('pin') && (
              <div className="flex flex-col gap-2">
                <label className="text-sm text-muted">4-Digit PIN</label>
                <input type="password" required className="search-bar w-full" style={{ padding: '10px' }} placeholder="••••" maxLength={4} pattern="[0-9]{4}" />
              </div>
            )}
            
            {methods.includes('otp') && (
              <div className="flex flex-col gap-2">
                <label className="text-sm text-muted">Email OTP</label>
                <div className="flex gap-2">
                  <input type="text" required className="search-bar" style={{ flex: 1, padding: '10px' }} placeholder="6-digit code" />
                  <button type="button" className="btn btn-secondary">Send</button>
                </div>
              </div>
            )}

            <button type="submit" className="btn btn-primary" style={{ padding: '12px', marginTop: '10px' }} disabled={loading}>
              {loading ? 'Authenticating...' : 'Secure Login'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setStep(1)} disabled={loading}>
              Back
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default Login;
