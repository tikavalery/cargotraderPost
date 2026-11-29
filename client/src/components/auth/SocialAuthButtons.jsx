import { GoogleOAuthProvider, GoogleLogin } from '@react-oauth/google';
import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { authApi } from '../../api';

export default function SocialAuthButtons({
  dividerLabel = 'or sign up with',
  mode = 'login',
  registerMeta = {},
  onSuccess,
  onError
}) {
  const { loginWithGoogle } = useAuth();
  const [clientId, setClientId] = useState('');
  const [configHint, setConfigHint] = useState('');
  const [configLoading, setConfigLoading] = useState(true);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    authApi
      .googleConfig()
      .then((res) => {
        if (cancelled) return;
        const { clientId: id, configured, hint } = res.data || {};
        if (configured && id) {
          setClientId(id);
          setConfigHint('');
          return;
        }
        setClientId('');
        const problem = String(hint || '');
        if (/client secret|format is invalid/i.test(problem)) {
          setConfigHint(problem);
          return;
        }
        // No client ID is optional. Email sign-in does not need Google.
        setConfigHint('');
      })
      .catch(() => {
        if (!cancelled) {
          setClientId('');
          setConfigHint('Cannot reach the API. Start the server and try again.');
        }
      })
      .finally(() => {
        if (!cancelled) setConfigLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleGoogleSuccess = async (credentialResponse) => {
    const credential = credentialResponse?.credential;
    if (!credential) {
      onError?.('Google did not return a sign-in credential');
      return;
    }

    setLoading(true);
    try {
      const data = await loginWithGoogle({
        credential,
        mode,
        rememberMe: true,
        ...registerMeta
      });
      onSuccess?.(data);
    } catch (err) {
      onError?.(err.response?.data?.message || 'Google sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  if (!configLoading && !clientId && !configHint) return null;

  return (
    <>
      <div className="or-divider">
        <span>{dividerLabel}</span>
      </div>

      {configLoading && (
        <p className="auth-google-hint">
          <i className="fas fa-spinner fa-spin" /> Loading Google sign-in…
        </p>
      )}

      {!configLoading && !clientId && configHint && (
        <div className="auth-google-hint">
          <p style={{ margin: 0 }}>{configHint}</p>
        </div>
      )}

      {!configLoading && clientId && (
        <div className={`social-row google-login-wrap${loading ? ' is-loading' : ''}`}>
          {loading ? (
            <button type="button" className="btn-social btn-social-google" disabled>
              <i className="fas fa-spinner fa-spin" /> Signing in with Google…
            </button>
          ) : (
            <GoogleOAuthProvider clientId={clientId}>
              <GoogleLogin
                onSuccess={handleGoogleSuccess}
                onError={() =>
                  onError?.(
                    'Google blocked sign-in (invalid_client). Create a new OAuth Web Client ID in Google Cloud Console, update GOOGLE_CLIENT_ID in server/.env, and restart the server.'
                  )
                }
                useOneTap={false}
                ux_mode="popup"
                theme="outline"
                size="large"
                text={mode === 'register' ? 'signup_with' : 'continue_with'}
                shape="rectangular"
                width="360"
              />
            </GoogleOAuthProvider>
          )}
        </div>
      )}
    </>
  );
}
