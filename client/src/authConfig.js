const clientId =
  import.meta.env.VITE_AZURE_CLIENT_ID ||
  import.meta.env.VITE_MSAL_CLIENT_ID ||
  '';

const tenantId =
  import.meta.env.VITE_AZURE_TENANT_ID ||
  import.meta.env.VITE_MSAL_TENANT_ID ||
  'common';

export const msalConfig = {
  auth: {
    clientId: clientId,
    authority: `https://login.microsoftonline.com/${tenantId}`,
    redirectUri: window.location.origin,
    navigateToLoginRequestUrl: false,
  },
  cache: {
    cacheLocation: 'localStorage',
    storeAuthStateInCookie: true,
  },
  system: {
    iframeHashTimeout: 15000,
    windowHashTimeout: 60000,
    loadFrameTimeout: 20000,
  },
};

export const loginRequest = {
  scopes: ['User.Read', 'Mail.Send'],
};

// Demo mode (open http://localhost:5173/?demo=true) fakes sending so you can try the UI.
// Outside demo mode a missing sign-in is always an error, so mail is never "sent" silently.
export function isDemoMode() {
  if (typeof window === 'undefined') return false;
  const p = new URLSearchParams(window.location.search);
  return p.get('demo') === 'true' || p.get('preview') === 'true';
}

export const graphConfig = {
  graphMeEndpoint: 'https://graph.microsoft.com/v1.0/me',
};

export async function getValidGraphToken(instance, accounts, forceRefresh = false) {
  const account = (accounts && accounts[0]) || instance?.getActiveAccount?.() || instance?.getAllAccounts?.()[0];

  if (!account) {
    if (isDemoMode()) {
      return 'mock-demo-token';
    }
    return null;
  }

  const request = {
    ...loginRequest,
    account,
    forceRefresh: Boolean(forceRefresh),
  };

  if (!forceRefresh && typeof window !== 'undefined') {
    const storages = [window.localStorage, window.sessionStorage].filter(Boolean);
    for (const store of storages) {
      try {
        const keys = Object.keys(store);
        for (const k of keys) {
          if (k.toLowerCase().includes('accesstoken')) {
            const raw = store.getItem(k);
            if (raw) {
              try {
                const entry = JSON.parse(raw);
                if (entry && entry.secret) {
                  const expiresOnSec = Number(entry.expiresOn);
                  const entryHome = (entry.homeAccountId || '').toLowerCase();
                  const accHome = (account?.homeAccountId || '').toLowerCase();
                  const accUser = (account?.username || '').toLowerCase();
                  const matchesAccount = !accHome || !entryHome || entryHome === accHome || (accUser && entryHome.includes(accUser));
                  if (matchesAccount && expiresOnSec && (expiresOnSec * 1000 > Date.now() + 30000)) {
                    return entry.secret;
                  }
                }
              } catch {}
            }
          }
        }
      } catch {}
    }
  }

  try {
    const res = await instance.acquireTokenSilent(request);
    if (res?.accessToken) {
      return res.accessToken;
    }
  } catch (silentErr) {
    console.warn('[MSAL] acquireTokenSilent failed:', silentErr?.message || silentErr);
  }

  if (typeof window !== 'undefined') {
    const storages = [window.localStorage, window.sessionStorage].filter(Boolean);
    for (const store of storages) {
      try {
        const keys = Object.keys(store);
        for (const k of keys) {
          if (k.toLowerCase().includes('accesstoken')) {
            const raw = store.getItem(k);
            if (raw) {
              try {
                const entry = JSON.parse(raw);
                const expiresOnSec = Number(entry.expiresOn);
                if (entry?.secret && expiresOnSec && (expiresOnSec * 1000 > Date.now())) {
                  console.info('[MSAL] Using valid cached token from storage');
                  return entry.secret;
                }
              } catch {}
            }
          }
        }
      } catch {}
    }
  }

  try {
    console.info('[MSAL] Falling back to acquireTokenPopup...');
    const popupRes = await instance.acquireTokenPopup(request);
    if (popupRes?.accessToken) {
      return popupRes.accessToken;
    }
  } catch (popupErr) {
    console.error('[MSAL] acquireTokenPopup failed:', popupErr);
    throw popupErr;
  }

  return null;
}
