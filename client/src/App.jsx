import { useState, useCallback, useEffect, useRef } from 'react';
import { useIsAuthenticated, useMsal } from '@azure/msal-react';
import { InteractionStatus } from '@azure/msal-browser';
import toast from 'react-hot-toast';
import Navbar from './components/Navbar';
import LoginScreen from './components/LoginScreen';
import TemplateManager from './components/TemplateManager';
import RecipientGrid from './components/RecipientGrid';
import DispatchPanel from './components/DispatchPanel';
import FollowUpDrawer from './components/FollowUpDrawer';
import BackgroundProgressHeader from './components/BackgroundProgressHeader';
import { getRecipientSheet, saveRecipientSheet, getSettings, saveSettings } from './api';

const MIN_ROWS = 15;

function createBlankRow(customColumns = []) {
  const row = { rowId: crypto.randomUUID(), email: '' };
  customColumns.forEach(c => {
    row[c] = '';
  });
  return row;
}

function ensureAtLeast15Rows(existingRows = [], customColumns = []) {
  const list = Array.isArray(existingRows) ? [...existingRows] : [];
  while (list.length < MIN_ROWS) {
    list.push(createBlankRow(customColumns));
  }
  return list;
}

const INITIAL_ROWS = ensureAtLeast15Rows([
  {
    rowId: 'row-1',
    email: 'alex.rivera@example.com',
    FirstName: 'Alex',
    Company: 'Acme Corp',
  },
  {
    rowId: 'row-2',
    email: 'taylor.kim@techstart.io',
    FirstName: 'Taylor',
    Company: 'TechStart Inc',
  },
  {
    rowId: 'row-3',
    email: 'jordan.lee@enterprise.net',
    FirstName: 'Jordan',
    Company: 'Enterprise Group',
  },
]);

export default function App() {
  const { inProgress, accounts } = useMsal();
  const isAuthenticated = useIsAuthenticated();
  const userEmail = accounts[0]?.username || 'default';

  const [placeholders, setPlaceholders] = useState(['FirstName', 'Company']);
  const [templateSubject, setTemplateSubject] = useState('');
  const [templateBody, setTemplateBody] = useState('');
  const [activeTemplateTitle, setActiveTemplateTitle] = useState(() => {
    try {
      const savedTitle = localStorage.getItem('bulkmail_active_template_title');
      if (savedTitle) return savedTitle;
      const cached = localStorage.getItem('bulkmail_saved_templates');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed[0].title;
      }
    } catch {}
    return 'Outreach';
  });
  const [jobStatuses, setJobStatuses] = useState(() => {
    try {
      const cached = localStorage.getItem('bulkmail_job_statuses');
      return cached ? JSON.parse(cached) : {};
    } catch {
      return {};
    }
  });

  const statusSaveTimerRef = useRef(null);
  const isInitialJobStatusLoadRef = useRef(true);

  useEffect(() => {
    let active = true;
    getSettings()
      .then(settings => {
        if (!active || !settings) return;
        if (settings.jobStatuses && typeof settings.jobStatuses === 'object') {
          setJobStatuses(prev => ({ ...prev, ...settings.jobStatuses }));
          try {
            localStorage.setItem('bulkmail_job_statuses', JSON.stringify(settings.jobStatuses));
          } catch {}
        }
        if (settings.activeTemplateTitle) {
          setActiveTemplateTitle(settings.activeTemplateTitle);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (isInitialJobStatusLoadRef.current) {
      isInitialJobStatusLoadRef.current = false;
      return;
    }
    if (statusSaveTimerRef.current) clearTimeout(statusSaveTimerRef.current);
    statusSaveTimerRef.current = setTimeout(() => {
      try {
        localStorage.setItem('bulkmail_job_statuses', JSON.stringify(jobStatuses));
      } catch {}
      saveSettings({ jobStatuses }).catch(() => {});
    }, 1000);
    return () => {
      if (statusSaveTimerRef.current) clearTimeout(statusSaveTimerRef.current);
    };
  }, [jobStatuses]);

  const [customColumns, setCustomColumns] = useState(() => {
    try {
      const cached = localStorage.getItem('bulkmail_custom_columns');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const clean = parsed.filter(c => typeof c === 'string' && c.trim().length > 0);
          if (clean.length > 0) return clean;
        }
      }
    } catch {}
    return ['FirstName', 'Company'];
  });

  const [rows, setRows] = useState(() => {
    try {
      const cached = localStorage.getItem('bulkmail_recipients_rows');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return ensureAtLeast15Rows(parsed);
        }
      }
    } catch {}
    return INITIAL_ROWS;
  });

  const [selectedRowIds, setSelectedRowIds] = useState(() => {
    try {
      const cached = localStorage.getItem('bulkmail_recipients_rows');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          return parsed.filter(r => r.email?.includes('@')).map(r => r.rowId);
        }
      }
    } catch {}
    return INITIAL_ROWS.filter(r => r.email?.includes('@')).map(r => r.rowId);
  });

  const [isSavingDb, setIsSavingDb] = useState(false);
  const [isFollowUpOpen, setIsFollowUpOpen] = useState(false);
  const debounceTimerRef = useRef(null);
  const isFirstLoadRef = useRef(true);

  useEffect(() => {
    let active = true;
    getRecipientSheet(userEmail)
      .then(sheet => {
        if (!active || !sheet) return;
        const loadedCols = Array.isArray(sheet.customColumns) && sheet.customColumns.length > 0
          ? sheet.customColumns
          : customColumns;

        if (Array.isArray(sheet.rows) && sheet.rows.length > 0) {
          const padded = ensureAtLeast15Rows(sheet.rows, loadedCols);
          setRows(padded);
          setSelectedRowIds(prev => {
            const validLoaded = padded.filter(r => r.email?.includes('@')).map(r => r.rowId);
            return validLoaded.length > 0 ? validLoaded : prev;
          });
          localStorage.setItem('bulkmail_recipients_rows', JSON.stringify(padded));
        }
        if (Array.isArray(sheet.customColumns) && sheet.customColumns.length > 0) {
          const clean = sheet.customColumns.filter(c => typeof c === 'string' && c.trim().length > 0);
          setCustomColumns(clean);
          localStorage.setItem('bulkmail_custom_columns', JSON.stringify(clean));
        }
      })
      .catch(err => {
        console.warn('[App] Local disk fetch notice (using cached sheet):', err.message);
      });

    return () => { active = false; };
  }, [userEmail]);

  useEffect(() => {

    if (isFirstLoadRef.current) {
      isFirstLoadRef.current = false;
      return;
    }

    try {
      localStorage.setItem('bulkmail_recipients_rows', JSON.stringify(rows));
      localStorage.setItem('bulkmail_custom_columns', JSON.stringify(customColumns));
    } catch {}

    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(async () => {
      try {
        setIsSavingDb(true);
        await saveRecipientSheet({ rows, customColumns, userEmail });
      } catch (err) {
        console.warn('[App] Local disk auto-save notice:', err.message);
      } finally {
        setIsSavingDb(false);
      }
    }, 400);

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [rows, customColumns, userEmail]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('local-saving-state', { detail: { saving: isSavingDb } }));
    }
  }, [isSavingDb]);

  const handlePlaceholdersChange = useCallback((keys) => {
    setPlaceholders(keys.filter(k => k !== 'email'));
  }, []);

  const handlePushContactToSheet = useCallback((contactOrList) => {
    const contacts = (Array.isArray(contactOrList) ? contactOrList : [contactOrList])
      .filter(c => c && c.email && c.email.trim());
    if (contacts.length === 0) return;

    const newRows = contacts.map((contact) => {
      const resolvedFirst = contact.FirstName || contact.HRName || '';
      const resolvedCompany = contact.Company || contact.company || '';

      const row = {
        FirstName: resolvedFirst,
        HRName: resolvedFirst,
        Company: resolvedCompany,
        ...(contact.placeholders || {}),
        ...contact,
        rowId: crypto.randomUUID(),
        email: contact.email.trim(),
        isFromVault: Boolean(contact.isFromVault),
        isFollowUp: contact.threadMode !== 'new_email',
        threadMode: contact.threadMode || (contact.isFromVault ? 'same_thread' : 'new_email'),
        vaultId: contact.vaultId || contact.id || null,
        originalSubject: contact.originalSubject || contact.subject || '',
        originalBody: contact.originalBody || contact.body || '',
        originalSentDate: contact.originalSentDate || contact.scheduledDeliveryTime || contact.sentAt || '',
      };

      customColumns.forEach(c => {
        if (contact[c] !== undefined) {
          row[c] = contact[c];
        } else if (row[c] === undefined) {
          row[c] = '';
        }
      });

      return row;
    });

    setRows(prevRows => {
      const list = [...prevRows];
      for (const newRow of newRows) {
        const emptyIdx = list.findIndex(r => !r.email || !r.email.trim());
        if (emptyIdx !== -1) {
          list[emptyIdx] = newRow;
        } else {
          list.push(newRow);
        }
      }
      return list;
    });

    const addedIds = newRows.map(r => r.rowId);
    setSelectedRowIds(prev => Array.from(new Set([...prev, ...addedIds])));
  }, [customColumns]);

  if (inProgress === InteractionStatus.Startup || inProgress === InteractionStatus.HandleRedirect) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-[#BE5103] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-[#8C7769] font-semibold tracking-wide">Connecting to Microsoft...</p>
        </div>
      </div>
    );
  }

  const searchParams = new URLSearchParams(window.location.search);
  const isDemo = searchParams.get('demo') === 'true' || searchParams.get('preview') === 'true';

  if (!isAuthenticated && !isDemo) return <LoginScreen />;

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        activeTemplateTitle={activeTemplateTitle}
        onOpenFollowUp={() => setIsFollowUpOpen(true)}
      />

      <div className="pointer-events-none fixed inset-0 overflow-hidden -z-10">
        <div
          className="absolute top-0 right-0 w-[600px] h-[600px] opacity-[0.14] blur-3xl rounded-full"
          style={{ background: 'radial-gradient(circle, #FFCE1B, transparent)' }}
        />
        <div
          className="absolute bottom-0 left-0 w-[500px] h-[500px] opacity-[0.09] blur-3xl rounded-full"
          style={{ background: 'radial-gradient(circle, #069494, transparent)' }}
        />
        <div
          className="absolute top-1/3 left-1/4 w-[450px] h-[450px] opacity-[0.07] blur-3xl rounded-full"
          style={{ background: 'radial-gradient(circle, #BE5103, transparent)' }}
        />
      </div>

      <main className="flex-1 max-w-[1520px] mx-auto w-full px-4 sm:px-6 pt-2.5 pb-6 flex flex-col gap-4">

        <BackgroundProgressHeader />

        <div className="animate-slide-up" style={{ animationDelay: '0.05s' }}>
          <TemplateManager
            subject={templateSubject}
            setSubject={setTemplateSubject}
            body={templateBody}
            setBody={setTemplateBody}
            customColumns={customColumns}
            rows={rows}
            onPlaceholdersChange={handlePlaceholdersChange}
            onActiveTemplateTitleChange={setActiveTemplateTitle}
            dispatchSlot={
              <DispatchPanel
                rows={rows}
                selectedRowIds={selectedRowIds}
                setSelectedRowIds={setSelectedRowIds}
                templateSubject={templateSubject}
                templateBody={templateBody}
                setJobStatuses={setJobStatuses}
              />
            }
          />
        </div>

        <div className="animate-slide-up" style={{ animationDelay: '0.1s' }}>
          <RecipientGrid
            placeholders={placeholders}
            customColumns={customColumns}
            setCustomColumns={setCustomColumns}
            rows={rows}
            setRows={setRows}
            selectedRowIds={selectedRowIds}
            setSelectedRowIds={setSelectedRowIds}
            jobStatuses={jobStatuses}
            isSavingDb={isSavingDb}
          />
        </div>
      </main>

      <FollowUpDrawer
        isOpen={isFollowUpOpen}
        onClose={() => setIsFollowUpOpen(false)}
        userEmail={userEmail}
        onPushToSheet={handlePushContactToSheet}
      />
    </div>
  );
}
