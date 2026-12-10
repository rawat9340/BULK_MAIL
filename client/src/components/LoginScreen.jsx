import { useMsal } from '@azure/msal-react';
import toast from 'react-hot-toast';
import { loginRequest } from '../authConfig';
import { Mail, Zap, Shield, Clock, AlertCircle, Sparkles } from 'lucide-react';

const features = [
  { icon: Mail,   label: 'Personalised bulk email via Microsoft Graph API' },
  { icon: Zap,    label: 'Smart jitter queue — configurable delay per email' },
  { icon: Shield, label: 'OAuth 2.0 secured — your token never stored on server' },
  { icon: Clock,  label: 'Real-time status tracking for every recipient' },
];

export default function LoginScreen() {
  const { instance } = useMsal();

  const clientId =
    import.meta.env.VITE_AZURE_CLIENT_ID ||
    import.meta.env.VITE_MSAL_CLIENT_ID ||
    '';
  // A real Application (client) ID is a GUID, so leftover placeholder text counts as not configured.
  const isConfigured = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(clientId.trim());

  const handleLogin = async () => {
    if (!isConfigured) {
      toast.error('Azure Client ID not configured. Please add VITE_AZURE_CLIENT_ID in client/.env and restart Vite.', {
        duration: 6000,
      });
      return;
    }
    try {
      // Always show the account picker so the user chooses which Outlook account sends the mail.
      await instance.loginRedirect({ ...loginRequest, prompt: 'select_account' });
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'Login failed');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 relative">

      <div className="pointer-events-none fixed inset-0 overflow-hidden -z-10">
        <div
          className="absolute -top-32 -left-32 w-96 h-96 rounded-full opacity-20 blur-3xl"
          style={{ background: 'radial-gradient(circle, #BE5103, transparent)' }}
        />
        <div
          className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, #FFCE1B, transparent)' }}
        />
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full opacity-10 blur-3xl"
          style={{ background: 'radial-gradient(circle, #069494, transparent)' }}
        />
      </div>

      <div className="w-full max-w-md animate-slide-up">

        <div className="text-center mb-8">
          <div
            className="inline-flex items-center justify-center w-16 h-16 rounded-2xl mb-4 animate-float shadow-lg"
            style={{
              background: 'linear-gradient(135deg, #BE5103 0%, #B7410E 50%, #FFCE1B 100%)',
              boxShadow: '0 8px 24px rgba(190, 81, 3, 0.3)',
            }}
          >
            <Mail className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-4xl font-black gradient-sunset tracking-tight mb-2">
            BulkMail
          </h1>
          <p className="text-[#6E594D] text-sm font-medium">
            Semi-automated mail merge with Microsoft 365
          </p>
        </div>

        <div className="glass-card p-8 shadow-card-lg border border-[#F0E5DC]">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-bold text-[#2D1E16]">Sign in to continue</h2>
            <span className="flex items-center gap-1 text-[11px] font-semibold text-[#069494] bg-[#EBF8F8] px-2 py-0.5 rounded-full border border-[#ACE3E3]">
              <Sparkles className="w-3 h-3 text-[#FFCE1B]" /> OAuth 2.0
            </span>
          </div>

          <ul className="space-y-3 mb-6">
            {features.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-start gap-3 text-sm text-[#4D3A2F]">
                <span
                  className="mt-0.5 flex-shrink-0 w-5 h-5 rounded-md flex items-center justify-center text-white"
                  style={{ background: 'linear-gradient(135deg, #069494, #047A7A)' }}
                >
                  <Icon className="w-3 h-3" />
                </span>
                <span className="leading-snug">{label}</span>
              </li>
            ))}
          </ul>

          {!isConfigured && (
            <div className="mb-6 p-3.5 rounded-xl bg-[#FFFDF5] border border-[#FDEEAA] text-[#876100] text-xs flex items-start gap-2.5 shadow-sm">
              <AlertCircle className="w-4 h-4 text-[#D9A700] flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block text-[#614400] mb-0.5">Azure Client ID required</span>
                Add your Azure App Client ID to <code className="bg-[#FEF9E3] px-1.5 py-0.5 rounded font-mono text-[11px] text-[#614400]">client/.env</code> as <code className="bg-[#FEF9E3] px-1.5 py-0.5 rounded font-mono text-[11px] text-[#614400]">VITE_AZURE_CLIENT_ID</code>.
              </div>
            </div>
          )}

          <button
            id="login-btn"
            onClick={handleLogin}
            className="btn-primary w-full justify-center py-3.5 text-base font-bold cursor-pointer"
          >
            <svg className="w-5 h-5 mr-1" viewBox="0 0 21 21" fill="none">
              <rect x="1" y="1" width="9" height="9" fill="#F25022"/>
              <rect x="11" y="1" width="9" height="9" fill="#7FBA00"/>
              <rect x="1" y="11" width="9" height="9" fill="#00A4EF"/>
              <rect x="11" y="11" width="9" height="9" fill="#FFB900"/>
            </svg>
            Sign in with Microsoft
          </button>

          <p className="text-center text-xs text-[#8C7769] mt-4">
            Requires <code className="text-[#BE5103] bg-[#FDF6F0] px-1.5 py-0.5 rounded font-semibold">User.Read</code> and{' '}
            <code className="text-[#069494] bg-[#EBF8F8] px-1.5 py-0.5 rounded font-semibold">Mail.Send</code> permissions
          </p>
        </div>
      </div>
    </div>
  );
}
