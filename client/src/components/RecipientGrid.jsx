import { useRef, useCallback, useMemo, useState, useEffect } from 'react';
import { AgGridReact } from 'ag-grid-react';
import { ModuleRegistry, AllCommunityModule } from 'ag-grid-community';
import {
  Trash2,
  Plus,
  Upload,
  Lock,
  HelpCircle,
  X,
  Users,
  Sparkles,
  HardDrive,
  CheckSquare,
  Square,
  RefreshCw,
  CornerDownRight,
  Repeat,
  Mail,
} from 'lucide-react';
import StatusBadge from './StatusBadge';
import toast from 'react-hot-toast';

ModuleRegistry.registerModules([AllCommunityModule]);

const MIN_ROWS = 15;

export const isValidEmail = (str) => {
  if (!str || typeof str !== 'string') return false;
  const clean = str.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
};

function createBlankRow(customCols = []) {
  const r = { rowId: crypto.randomUUID(), email: '' };
  customCols.forEach(c => { r[c] = ''; });
  return r;
}

function ensureMin15(list = [], customCols = []) {
  const result = Array.isArray(list) ? [...list] : [];
  while (result.length < MIN_ROWS) {
    result.push(createBlankRow(customCols));
  }
  return result;
}

export default function RecipientGrid({
  placeholders = [],
  rows = [],
  setRows,
  selectedRowIds = [],
  setSelectedRowIds,
  jobStatuses = {},
  customColumns = [],
  setCustomColumns,
  isSavingDb = false,
  onSaveSheet,
}) {
  const gridRef = useRef(null);
  const gridContainerRef = useRef(null);
  const fileInputRef = useRef(null);
  const currentFocusRef = useRef(null);

  const [showAddColModal, setShowAddColModal] = useState(false);
  const [newColName, setNewColName] = useState('');

  const [handlePos, setHandlePos] = useState(null);
  const [dragState, setDragState] = useState(null);
  const [isEditing, setIsEditing] = useState(false);

  const allColumnKeys = useMemo(() => {
    const validCustom = (customColumns || [])
      .filter(c => typeof c === 'string' && c.trim().length > 0)
      .filter(c => !['email', 'ag-Grid-SelectionColumn', '_select_', '_select_right_', 'threadMode', 'status', 'rowId', 'isFromVault', 'isFollowUp', 'vaultId', 'originalSubject', 'originalBody', 'originalSentDate', 'placeholders'].includes(c));
    return ['email', ...validCustom];
  }, [customColumns]);

  useEffect(() => {
    if (Array.isArray(customColumns)) {
      const sanitized = customColumns.filter(c => typeof c === 'string' && c.trim().length > 0);
      if (sanitized.length !== customColumns.length) {
        setCustomColumns(sanitized);
      }
    }
  }, [customColumns, setCustomColumns]);

  useEffect(() => {
    if (rows.length < MIN_ROWS) {
      setRows(prev => ensureMin15(prev, customColumns));
    }
  }, [rows.length, customColumns, setRows]);

  const jobStatusesRef = useRef(jobStatuses);
  jobStatusesRef.current = jobStatuses;

  const toggleRowThreadMode = useCallback((rowId) => {
    if (typeof setRows !== 'function') return;
    setRows(prevRows => {
      return prevRows.map(r => {
        if (r.rowId === rowId) {
          const nextMode = r.threadMode === 'new_email' ? 'same_thread' : 'new_email';
          if (nextMode === 'same_thread') {
            toast.success(`Set to "Same Thread" (Will reply with Re: to ${r.email})`, { icon: '🔄', duration: 3000 });
          } else {
            toast('Set to "New Email" (Fresh standalone message)', { icon: '✉️', duration: 3000 });
          }
          return {
            ...r,
            threadMode: nextMode,
            isFollowUp: nextMode === 'same_thread',
          };
        }
        return r;
      });
    });
  }, [setRows]);

  const hasFollowUpRows = useMemo(() => {
    return (rows || []).some(r => Boolean(r && (r.isFromVault || r.vaultId || r.isFollowUp)));
  }, [rows]);

  const columnDefs = useMemo(() => {
    const cols = [];

    cols.push({
      colId: '_select_',
      headerName: '',
      pinned: 'left',
      lockPinned: true,
      width: 44,
      maxWidth: 44,
      minWidth: 44,
      flex: 0,
      suppressSizeToFit: true,
      suppressMovable: true,
      sortable: false,
      resizable: false,
      checkboxSelection: true,
      headerCheckboxSelection: true,
      cellClass: 'flex items-center justify-center',
      headerClass: 'flex items-center justify-center',
    });

    cols.push({
      field: 'email',
      headerName: 'Email Address (Permanent)',
      editable: true,
      minWidth: 220,
      flex: 2,
      cellStyle: { color: '#2D1E16', fontSize: '13px' },
      headerComponentParams: {
        isPermanent: true,
      },
      cellRenderer: (params) => {
        const val = (params.value || '').trim();
        if (!val) {
          return <span className="text-[#A89689]/60 italic text-xs">Enter email address...</span>;
        }

        const hasAt = val.includes('@');
        const isValid = isValidEmail(val);

        if (!hasAt) {
          return (
            <div className="flex items-center justify-between gap-1.5 w-full h-full" title="Missing '@' symbol. Please enter a valid email address.">
              <span className="font-semibold text-red-900 truncate">{val}</span>
              <span className="inline-flex items-center gap-0.5 text-[10px] font-black text-red-700 bg-red-100 border border-red-300 px-1.5 py-0.5 rounded flex-shrink-0 animate-pulse">
                ⚠️ Missing @
              </span>
            </div>
          );
        }

        if (!isValid) {
          return (
            <div className="flex items-center justify-between gap-1.5 w-full h-full" title="Incomplete email address (e.g. name@domain.com)">
              <span className="font-semibold text-amber-900 truncate">{val}</span>
              <span className="inline-flex items-center gap-0.5 text-[10px] font-black text-amber-800 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded flex-shrink-0">
                ⚠️ Incomplete
              </span>
            </div>
          );
        }

        return <span className="font-mono text-[13px] text-[#2D1E16]">{val}</span>;
      },
    });

    if (hasFollowUpRows) {
      cols.push({
        field: 'threadMode',
        headerName: 'Thread',
        width: 76,
        minWidth: 70,
        maxWidth: 86,
        flex: 0,
        suppressSizeToFit: true,
        editable: false,
        sortable: false,
        cellClass: 'flex items-center justify-center',
        headerClass: 'flex items-center justify-center',
        headerTooltip: 'Thread Mode: 🔁 Same Thread (Re:) vs ✉️ New Email',
        cellRenderer: (params) => {
          const data = params.data || {};
          const isFromVault = Boolean(data.isFromVault || data.vaultId || data.originalSubject);
          const mode = data.threadMode || (isFromVault ? 'same_thread' : 'new_email');
          const isSameThread = mode === 'same_thread';

          if (!data.email || !data.email.trim()) {
            return null;
          }

          if (isFromVault) {
            return (
              <div className="flex items-center justify-center h-full">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleRowThreadMode(data.rowId);
                  }}
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-xl transition-all cursor-pointer shadow-2xs border active:scale-90 ${
                    isSameThread
                      ? 'bg-amber-100/90 hover:bg-amber-200 text-amber-900 border-amber-300 hover:border-amber-400'
                      : 'bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#4B5563] border-[#D1D5DB]'
                  }`}
                  title={
                    isSameThread
                      ? `[ 🔁 Same Thread (Re:) ] Replying in same Outlook thread to ${data.originalSubject || 'Application'}. Click to toggle to New Email.`
                      : '[ ✉️ New Email ] Sending as fresh standalone email. Click to toggle to Same Thread.'
                  }
                >
                  {isSameThread ? (
                    <Repeat className="w-4 h-4 text-amber-800 stroke-[2.5]" />
                  ) : (
                    <Mail className="w-4 h-4 text-gray-600" />
                  )}
                </button>
              </div>
            );
          }

          return null;
        },
      });
    }

    const otherKeys = allColumnKeys.filter(k => k !== 'email' && typeof k === 'string' && k.trim().length > 0);
    otherKeys.forEach(key => {
      cols.push({
        field: key,
        headerName: key,
        editable: true,
        flex: 1,
        minWidth: 120,
        cellStyle: { color: '#2D1E16', fontSize: '13.5px' },
        headerComponentParams: {
          isPermanent: false,
          onRemove: () => handleRemoveCustomCol(key),
        },
      });
    });

    cols.push({
      headerName: 'Status',
      field: 'status',
      pinned: 'right',
      lockPinned: true,
      editable: false,
      width: 162,
      minWidth: 162,
      maxWidth: 162,
      flex: 0,
      suppressSizeToFit: true,
      resizable: false,
      suppressMovable: true,
      headerTooltip: 'Delivery status & delay in seconds',
      cellRenderer: (params) => {
        const status = jobStatusesRef.current?.[params.data?.rowId] ?? params.data?.status ?? 'pending';
        return (
          <div className="flex items-center h-full">
            <StatusBadge status={status} />
          </div>
        );
      },
    });

    cols.push({
      colId: '_select_right_',
      headerName: '',
      pinned: 'right',
      lockPinned: true,
      width: 48,
      maxWidth: 48,
      minWidth: 48,
      flex: 0,
      suppressSizeToFit: true,
      suppressMovable: true,
      sortable: false,
      resizable: false,
      checkboxSelection: true,
      headerCheckboxSelection: true,
      cellClass: 'flex items-center justify-center',
      headerClass: 'flex items-center justify-center',
      headerTooltip: 'Select / deselect row (quick action)',
    });

    return cols;
  }, [allColumnKeys, customColumns, hasFollowUpRows]);

  const defaultColDef = useMemo(() => ({
    resizable: true,
    sortable: false,
    suppressMovable: true,
    singleClickEdit: true,
    minWidth: 100,
    flex: 1,
  }), []);

  const hasUserResizedRef = useRef(false);

  const onColumnResized = useCallback((params) => {
    if (params.finished && (params.source === 'uiColumnResized' || params.source === 'uiColumnDragged')) {
      hasUserResizedRef.current = true;
    }
  }, []);

  const onGridSizeChanged = useCallback((params) => {
    if (hasUserResizedRef.current) return;
    try {
      params.api.sizeColumnsToFit();
    } catch {}
  }, []);

  const onFirstDataRendered = useCallback((params) => {
    if (hasUserResizedRef.current) return;
    try {
      params.api.sizeColumnsToFit();
    } catch {}
  }, []);

  const isSyncingSelectionRef = useRef(false);

  useEffect(() => {
    if (!gridRef.current?.api) return;
    const api = gridRef.current.api;
    const selSet = new Set(selectedRowIds);
    isSyncingSelectionRef.current = true;
    try {
      api.forEachNode(node => {
        if (!node.data?.rowId) return;
        const shouldSelect = selSet.has(node.data.rowId);
        if (node.isSelected() !== shouldSelect) {
          node.setSelected(shouldSelect, false);
        }
      });
    } finally {
      setTimeout(() => {
        isSyncingSelectionRef.current = false;
      }, 0);
    }
  }, [rows, selectedRowIds]);

  useEffect(() => {
    if (gridRef.current?.api?.refreshCells) {
      gridRef.current.api.refreshCells({ columns: ['status'], force: true });
    }
  }, [jobStatuses]);

  const onSelectionChanged = useCallback(() => {
    if (isSyncingSelectionRef.current || !gridRef.current?.api) return;
    const selectedNodes = gridRef.current.api.getSelectedNodes();
    const ids = selectedNodes.map(n => n.data?.rowId).filter(Boolean);
    if (setSelectedRowIds) {
      setSelectedRowIds(prev => {

        if (Array.isArray(prev) && prev.length === ids.length && prev.every((id, i) => id === ids[i])) {
          return prev;
        }
        return ids;
      });
    }
  }, [setSelectedRowIds]);

  const onGridReady = useCallback((params) => {
    try {
      params.api.sizeColumnsToFit();
    } catch {}

    const selSet = new Set(selectedRowIds);
    isSyncingSelectionRef.current = true;
    try {
      params.api.forEachNode(node => {
        if (node.data?.rowId && selSet.has(node.data.rowId)) {
          node.setSelected(true, false);
        }
      });
    } finally {
      setTimeout(() => {
        isSyncingSelectionRef.current = false;
        try {
          params.api.sizeColumnsToFit();
        } catch {}
      }, 50);
    }
  }, [selectedRowIds]);

  useEffect(() => {
    const container = gridContainerRef.current;
    if (!container) return;

    const fitCols = () => {
      if (hasUserResizedRef.current) return;
      if (gridRef.current?.api?.sizeColumnsToFit) {
        gridRef.current.api.sizeColumnsToFit();
      }
    };

    fitCols();
    const ro = new ResizeObserver(() => {
      fitCols();
    });
    ro.observe(container);

    window.addEventListener('resize', fitCols);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', fitCols);
    };
  }, [columnDefs, customColumns.length, hasFollowUpRows]);

  const updateHandlePos = useCallback(() => {
    if (!gridContainerRef.current) return;
    const focusedEl = gridContainerRef.current.querySelector('.ag-cell-focus');
    if (!focusedEl) {
      setHandlePos(null);
      return;
    }
    const colId = focusedEl.getAttribute('col-id');
    if (!colId || colId === 'status') {
      setHandlePos(null);
      return;
    }

    const cellRect = focusedEl.getBoundingClientRect();
    const containerRect = gridContainerRef.current.getBoundingClientRect();

    if (
      cellRect.bottom < containerRect.top + 28 ||
      cellRect.top > containerRect.bottom - 10 ||
      cellRect.right < containerRect.left + 15 ||
      cellRect.left > containerRect.right - 15
    ) {
      setHandlePos(null);
      return;
    }

    const rowEl = focusedEl.closest('.ag-row');
    const rawRowIdx = rowEl?.getAttribute('row-index');
    const domRowIndex = rawRowIdx !== null && rawRowIdx !== undefined ? parseInt(rawRowIdx, 10) : null;
    const rowIndex = currentFocusRef.current?.rowIndex ?? domRowIndex;

    setHandlePos({
      top: cellRect.bottom - containerRect.top - 5,
      left: cellRect.right - containerRect.left - 5,
      colId,
      rowIndex,
    });
  }, []);

  const onCellFocused = useCallback((params) => {
    if (params.rowIndex === null || params.rowIndex === undefined) {
      setHandlePos(null);
      currentFocusRef.current = null;
      return;
    }
    const colId = params.column?.getColId();
    currentFocusRef.current = { rowIndex: params.rowIndex, colId };
    requestAnimationFrame(updateHandlePos);
  }, [updateHandlePos]);

  const onCellClicked = useCallback(() => {
    requestAnimationFrame(updateHandlePos);
  }, [updateHandlePos]);

  const onCellEditingStarted = useCallback(() => {
    setIsEditing(true);
    requestAnimationFrame(updateHandlePos);
  }, [updateHandlePos]);

  const onCellEditingStopped = useCallback(() => {
    setIsEditing(false);
    setTimeout(updateHandlePos, 50);
  }, [updateHandlePos]);

  const onBodyScroll = useCallback(() => {
    updateHandlePos();
  }, [updateHandlePos]);

  const onCellKeyDown = useCallback((params) => {
    const { event, rowIndex, column, api } = params;
    const colId = column?.getColId();
    if (!api || !colId) return;

    if ((event.ctrlKey || event.metaKey) && (event.key === 'd' || event.key === 'D')) {
      event.preventDefault();
      if (rowIndex > 0 && colId && colId !== 'status') {
        if (colId === '_select_' || colId === '_select_right_') {
          const aboveRowId = rows[rowIndex - 1]?.rowId;
          const isAboveSelected = selectedRowIds.includes(aboveRowId) || (gridRef.current?.api?.getRowNode(aboveRowId)?.isSelected() ?? false);
          const currentRowId = rows[rowIndex]?.rowId;
          if (currentRowId && setSelectedRowIds) {
            setSelectedRowIds(prev => {
              if (isAboveSelected) {
                return Array.from(new Set([...(prev || []), currentRowId]));
              } else {
                return (prev || []).filter(id => id !== currentRowId);
              }
            });
            const node = gridRef.current?.api?.getRowNode(currentRowId);
            if (node && node.isSelected() !== isAboveSelected) {
              node.setSelected(isAboveSelected, false);
            }
            toast.success(`Filled down ${isAboveSelected ? 'checked (ticked)' : 'unchecked'} from row above`, { icon: '⬇️', duration: 1500 });
          }
          return;
        }

        const valAbove = rows[rowIndex - 1]?.[colId] ?? '';
        setRows(prev => {
          const next = [...prev];
          next[rowIndex] = { ...next[rowIndex], [colId]: valAbove };
          return next;
        });
        toast.success(`Filled down "${valAbove || '(blank)'}" from row above`, { icon: '⬇️', duration: 1500 });
      }
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'Down') {
      event.preventDefault();
      api.stopEditing(false);
      const nextRow = Math.min(rows.length - 1, rowIndex + 1);
      api.setFocusedCell(nextRow, colId);
      setTimeout(updateHandlePos, 30);
      if (nextRow >= rows.length - 2) {
        setRows(prev => {
          const next = [...prev];
          for (let i = 0; i < 5; i++) next.push(createBlankRow(customColumns));
          return next;
        });
      }
      return;
    }

    if (event.key === 'ArrowUp' || event.key === 'Up') {
      event.preventDefault();
      api.stopEditing(false);
      const prevRow = Math.max(0, rowIndex - 1);
      api.setFocusedCell(prevRow, colId);
      setTimeout(updateHandlePos, 30);
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      api.stopEditing(false);
      const nextRow = Math.min(rows.length - 1, rowIndex + 1);
      api.setFocusedCell(nextRow, colId);
      setTimeout(updateHandlePos, 30);
      if (nextRow >= rows.length - 2) {
        setRows(prev => {
          const next = [...prev];
          for (let i = 0; i < 5; i++) next.push(createBlankRow(customColumns));
          return next;
        });
      }
      return;
    }

    if (event.key === 'Tab') {
      if (rowIndex >= rows.length - 2) {
        setRows(prev => {
          const next = [...prev];
          for (let i = 0; i < 5; i++) {
            next.push(createBlankRow(customColumns));
          }
          return next;
        });
      }
    }
  }, [rows, customColumns, setRows, updateHandlePos, selectedRowIds, setSelectedRowIds]);

  const handleGridPaste = useCallback((e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
      return;
    }
    const text = e.clipboardData?.getData('text/plain');
    if (!text) return;
    const lines = text.trim().split(/\r?\n/).map(l => l.split('\t'));
    if (lines.length > 1 || lines[0].length > 1) {
      e.preventDefault();
      const sRow = currentFocusRef.current?.rowIndex ?? 0;
      const startCol = currentFocusRef.current?.colId ?? 'email';
      const colIndex = allColumnKeys.indexOf(startCol);
      if (colIndex === -1) return;

      setRows(prev => {
        const next = [...prev];
        while (next.length < sRow + lines.length) {
          next.push(createBlankRow(customColumns));
        }
        lines.forEach((line, rOffset) => {
          const targetRowIdx = sRow + rOffset;
          line.forEach((cellVal, cOffset) => {
            const targetCol = allColumnKeys[colIndex + cOffset];
            if (targetCol && targetCol !== '_select_' && targetCol !== '_select_right_' && targetCol !== 'status') {
              next[targetRowIdx] = { ...next[targetRowIdx], [targetCol]: cellVal.trim() };
            }
          });
        });
        return ensureMin15(next, customColumns);
      });
      toast.success(`Pasted ${lines.length} row(s) from clipboard!`, { icon: '📋' });
    }
  }, [allColumnKeys, customColumns, setRows]);

  const handleHandleMouseDown = (e) => {
    e.preventDefault();
    e.stopPropagation();

    let sourceValue = '';
    const focusedEl = gridContainerRef.current?.querySelector('.ag-cell-focus');
    const activeInput = focusedEl?.querySelector('input, textarea');
    if (activeInput && activeInput.value !== undefined) {
      sourceValue = activeInput.value;
    }

    if (gridRef.current?.api) {
      gridRef.current.api.stopEditing(false);
    }

    const sourceRowIndex = currentFocusRef.current?.rowIndex ?? handlePos?.rowIndex;
    const sourceColId = handlePos?.colId;
    if (sourceRowIndex === null || sourceRowIndex === undefined || !sourceColId) return;

    if (sourceColId === '_select_' || sourceColId === '_select_right_') {
      const sourceRowId = rows[sourceRowIndex]?.rowId;
      const isSelected = selectedRowIds.includes(sourceRowId) || (gridRef.current?.api?.getRowNode(sourceRowId)?.isSelected() ?? false);
      sourceValue = isSelected ? 'true' : 'false';
    } else if (!sourceValue) {
      sourceValue = rows[sourceRowIndex]?.[sourceColId] ?? '';
    }

    setDragState({
      isDragging: true,
      sourceRowIndex,
      sourceColId,
      sourceValue,
      targetRowIndex: sourceRowIndex,
    });

    const handleMouseMove = (moveEvt) => {

      let foundIdx = null;
      const els = document.elementsFromPoint(moveEvt.clientX, moveEvt.clientY);
      for (const el of els) {
        const rowEl = el.closest?.('.ag-row[row-index]');
        if (rowEl) {
          const rawIdx = rowEl.getAttribute('row-index');
          if (rawIdx !== null && rawIdx !== undefined) {
            const parsed = parseInt(rawIdx, 10);
            if (!isNaN(parsed)) {
              foundIdx = parsed;
              break;
            }
          }
        }
      }

      if (foundIdx === null && gridContainerRef.current) {
        const bodyViewport = gridContainerRef.current.querySelector('.ag-body-viewport');
        if (bodyViewport) {
          const rect = bodyViewport.getBoundingClientRect();
          const rowHeight = 42;
          const relativeY = moveEvt.clientY - rect.top + bodyViewport.scrollTop;
          const calcIdx = Math.max(0, Math.floor(relativeY / rowHeight));
          foundIdx = calcIdx;
        }
      }

      if (foundIdx !== null) {
        setDragState(prev => prev ? { ...prev, targetRowIndex: foundIdx } : null);
      }
    };

    const handleMouseUp = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);

      setDragState(current => {
        if (!current) return null;
        const { sourceRowIndex: sRow, targetRowIndex: tRow, sourceColId: col, sourceValue: val } = current;
        if (sRow !== null && tRow !== null && sRow !== tRow) {
          const minR = Math.min(sRow, tRow);
          const maxR = Math.max(sRow, tRow);

          if (col === '_select_' || col === '_select_right_') {
            const shouldSelect = val === 'true';
            const targetRowIds = [];
            for (let r = minR; r <= maxR; r++) {
              if (rows[r]?.rowId) {
                targetRowIds.push(rows[r].rowId);
              }
            }

            if (setSelectedRowIds) {
              setSelectedRowIds(prev => {
                const targetSet = new Set(targetRowIds);
                if (shouldSelect) {
                  return Array.from(new Set([...(prev || []), ...targetRowIds]));
                } else {
                  return (prev || []).filter(id => !targetSet.has(id));
                }
              });
            }

            if (gridRef.current?.api) {
              targetRowIds.forEach(id => {
                const node = gridRef.current.api.getRowNode(id);
                if (node && node.isSelected() !== shouldSelect) {
                  node.setSelected(shouldSelect, false);
                }
              });
            }

            const count = maxR - minR + 1;
            toast.success(`${shouldSelect ? 'Selected (ticked)' : 'Deselected'} ${count} rows!`, {
              icon: shouldSelect ? '☑️' : '◻️',
              duration: 2000,
            });
            return null;
          }

          setRows(prevRows => {
            const next = [...prevRows];

            while (next.length <= maxR) {
              next.push(createBlankRow(customColumns));
            }

            if (maxR >= next.length - 2) {
              for (let i = 0; i < 5; i++) {
                next.push(createBlankRow(customColumns));
              }
            }

            for (let r = minR; r <= maxR; r++) {
              next[r] = { ...next[r], [col]: val };
            }
            return ensureMin15(next, customColumns);
          });

          const count = maxR - minR + 1;
          toast.success(`Copied "${val || '(blank)'}" to ${count} rows!`, {
            icon: '📋',
            duration: 2000,
          });
        }
        return null;
      });

      setTimeout(updateHandlePos, 80);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const handleHandleDoubleClick = (e) => {
    e.preventDefault();
    e.stopPropagation();

    const sRow = currentFocusRef.current?.rowIndex ?? handlePos?.rowIndex;
    const col = handlePos?.colId;
    if (sRow === null || sRow === undefined || !col) return;

    if (col === '_select_' || col === '_select_right_') {
      const sourceRowId = rows[sRow]?.rowId;
      const shouldSelect = selectedRowIds.includes(sourceRowId) || (gridRef.current?.api?.getRowNode(sourceRowId)?.isSelected() ?? false);

      let lastDataRow = sRow;
      for (let i = sRow + 1; i < rows.length; i++) {
        const r = rows[i];
        if (r.email?.trim() || Object.entries(r).some(([k, v]) => k !== 'rowId' && String(v).trim())) {
          lastDataRow = i;
        }
      }

      if (lastDataRow > sRow) {
        const targetRowIds = [];
        for (let r = sRow + 1; r <= lastDataRow; r++) {
          if (rows[r]?.rowId) targetRowIds.push(rows[r].rowId);
        }

        if (setSelectedRowIds) {
          setSelectedRowIds(prev => {
            if (shouldSelect) {
              return Array.from(new Set([...(prev || []), ...targetRowIds]));
            } else {
              const targetSet = new Set(targetRowIds);
              return (prev || []).filter(id => !targetSet.has(id));
            }
          });
        }

        if (gridRef.current?.api) {
          targetRowIds.forEach(id => {
            const node = gridRef.current.api.getRowNode(id);
            if (node && node.isSelected() !== shouldSelect) {
              node.setSelected(shouldSelect, false);
            }
          });
        }

        toast.success(`Auto-${shouldSelect ? 'selected (ticked)' : 'deselected'} ${lastDataRow - sRow} row(s) below!`, {
          icon: shouldSelect ? '☑️' : '◻️',
        });
        setTimeout(updateHandlePos, 80);
      }
      return;
    }

    const val = rows[sRow]?.[col] ?? '';

    let lastDataRow = sRow;
    for (let i = sRow + 1; i < rows.length; i++) {
      const r = rows[i];
      if (r.email?.trim() || Object.entries(r).some(([k, v]) => k !== 'rowId' && String(v).trim())) {
        lastDataRow = i;
      }
    }

    if (lastDataRow > sRow) {
      setRows(prevRows => {
        const next = [...prevRows];
        for (let r = sRow + 1; r <= lastDataRow; r++) {
          next[r] = { ...next[r], [col]: val };
        }
        return next;
      });
      toast.success(`Auto-filled down ${lastDataRow - sRow} row(s) with "${val || '(blank)'}"`, {
        icon: '⚡',
      });
      setTimeout(updateHandlePos, 80);
    } else {
      toast('Drag the corner square down to copy into empty rows below.', { icon: 'ℹ️' });
    }
  };

  const dragOverlayStyle = useMemo(() => {
    if (!dragState || !gridContainerRef.current) return null;
    const { sourceRowIndex, targetRowIndex, sourceColId } = dragState;
    if (sourceRowIndex === null || targetRowIndex === null) return null;

    const minR = Math.min(sourceRowIndex, targetRowIndex);
    const maxR = Math.max(sourceRowIndex, targetRowIndex);

    const containerRect = gridContainerRef.current.getBoundingClientRect();
    const startEl = gridContainerRef.current.querySelector(`.ag-row[row-index="${minR}"] .ag-cell[col-id="${sourceColId}"]`);
    const endEl = gridContainerRef.current.querySelector(`.ag-row[row-index="${maxR}"] .ag-cell[col-id="${sourceColId}"]`);

    if (startEl && endEl) {
      const startRect = startEl.getBoundingClientRect();
      const endRect = endEl.getBoundingClientRect();
      return {
        top: startRect.top - containerRect.top,
        left: startRect.left - containerRect.left,
        width: startRect.width,
        height: endRect.bottom - startRect.top,
      };
    } else if (startEl) {
      const startRect = startEl.getBoundingClientRect();
      const rowHeight = startRect.height || 42;
      return {
        top: startRect.top - containerRect.top,
        left: startRect.left - containerRect.left,
        width: startRect.width,
        height: rowHeight * (maxR - minR + 1),
      };
    }
    return null;
  }, [dragState]);

  const onCellValueChanged = useCallback((e) => {
    const updatedRow = e.data;
    const rowIndex = e.rowIndex;

    setRows(prev => {
      let next = prev.map(r => (r.rowId === updatedRow.rowId ? { ...r, ...updatedRow } : r));

      if (rowIndex >= next.length - 3) {
        for (let i = 0; i < 5; i++) {
          next.push(createBlankRow(customColumns));
        }
      }
      return next;
    });

    if (e.colDef?.field === 'email' && e.newValue?.trim()) {
      if (e.node && !e.node.isSelected()) {
        e.node.setSelected(true);
      }
    }

    setTimeout(updateHandlePos, 50);
  }, [customColumns, setRows, updateHandlePos]);

  const handleAddCustomCol = (e) => {
    e?.preventDefault();
    const clean = newColName.trim().replace(/[^a-zA-Z0-9_]/g, '');
    if (!clean) {
      toast.error('Please enter a valid column name (letters/numbers)');
      return;
    }
    if (clean.toLowerCase() === 'email') {
      toast.error('Email is already a permanent column');
      return;
    }
    if (allColumnKeys.includes(clean)) {
      toast.error(`Column "${clean}" already exists`);
      return;
    }

    setCustomColumns(prev => [...prev, clean]);
    setRows(prev => prev.map(r => ({ ...r, [clean]: r[clean] ?? '' })));

    toast.success(`Added column "${clean}"`);
    setNewColName('');
    setShowAddColModal(false);
  };

  const handleRemoveCustomCol = (colKey) => {
    if (colKey === 'email') return;
    setCustomColumns(prev => prev.filter(c => c !== colKey));
    setRows(prev => prev.map(r => {
      const copy = { ...r };
      delete copy[colKey];
      return copy;
    }));
    toast.success(`Removed column "${colKey}"`);
  };

  const removeSelected = useCallback(() => {
    const selected = gridRef.current?.api?.getSelectedRows() ?? [];
    if (!selected.length) {
      toast.error('Select rows to delete by clicking their checkboxes');
      return;
    }
    const ids = new Set(selected.map(r => r.rowId));
    setRows(prev => {
      const remaining = prev.filter(r => !ids.has(r.rowId));
      return ensureMin15(remaining, customColumns);
    });
    setSelectedRowIds(prev => prev.filter(id => !ids.has(id)));
    toast.success(`Removed ${selected.length} row(s)`);
    setHandlePos(null);
  }, [customColumns, setRows, setSelectedRowIds]);

  const rowsWithValidEmail = useMemo(() => {
    return rows.filter(r => isValidEmail(r.email));
  }, [rows]);

  const rowsWithEmailCount = rowsWithValidEmail.length;

  const handleSelectAllWithEmail = () => {
    const withEmail = rowsWithValidEmail.map(r => r.rowId);
    if (setSelectedRowIds) setSelectedRowIds(withEmail);
    if (withEmail.length > 0) {
      toast.success(`Selected ${withEmail.length} recipient(s) with valid "@" email addresses`, { icon: '✅' });
    } else {
      toast.error('No valid emails with "@" found to select.', { icon: '⚠️' });
    }
  };

  const handleClearSelection = () => {
    if (setSelectedRowIds) setSelectedRowIds([]);
    toast('Deselected all rows', { icon: '◻️' });
  };

  const handleCsvUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result;
        if (!text) return;

        const lines = text.split(/\r?\n/).filter(line => line.trim().length > 0);
        if (lines.length < 2) {
          toast.error('CSV must have a header row and at least one data row');
          return;
        }

        const headers = lines[0].split(',').map(h => h.trim().replace(/^["']|["']$/g, ''));
        const emailIndex = headers.findIndex(h => /email/i.test(h));

        if (emailIndex === -1) {
          toast.error('CSV must have an "email" header column');
          return;
        }

        const newCols = headers
          .filter(h => !/email/i.test(h))
          .map(h => h.replace(/[^a-zA-Z0-9_]/g, ''))
          .filter(h => h.trim().length > 0);

        setCustomColumns(prev => [...new Set([...prev.filter(c => typeof c === 'string' && c.trim().length > 0), ...newCols])]);

        const parsedRows = [];
        const newSelectedIds = [];
        for (let i = 1; i < lines.length; i++) {
          const cells = lines[i].split(',').map(c => c.trim().replace(/^["']|["']$/g, ''));
          const emailVal = cells[emailIndex] || '';
          if (!emailVal) continue;

          const rowId = crypto.randomUUID();
          const rowData = { rowId, email: emailVal };

          headers.forEach((h, idx) => {
            if (idx !== emailIndex) {
              const cleanHeader = h.replace(/[^a-zA-Z0-9_]/g, '');
              rowData[cleanHeader] = cells[idx] ?? '';
            }
          });

          parsedRows.push(rowData);
          newSelectedIds.push(rowId);
        }

        if (parsedRows.length > 0) {
          setRows(prev => {
            const existingWithEmail = prev.filter(r => r.email?.trim());
            const combined = [...existingWithEmail, ...parsedRows];
            return ensureMin15(combined, [...customColumns, ...newCols]);
          });
          if (setSelectedRowIds) {
            setSelectedRowIds(prev => [...prev, ...newSelectedIds]);
          }
          toast.success(`Imported ${parsedRows.length} recipients from CSV!`);
        } else {
          toast.error('No valid rows found in CSV');
        }
      } catch (err) {
        console.error('CSV parse error:', err);
        toast.error('Failed to parse CSV file');
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  const selectedCount = selectedRowIds.length;

  return (
    <div className="glass-card p-6 flex flex-col gap-4 shadow-sm border border-[#F0E5DC]">

      <div className="flex flex-wrap items-center justify-between gap-4 pt-1.5 pb-4 border-b border-[#F0E5DC]">
        <div className="flex items-center gap-3.5">
          <div
            className="w-10 h-10 rounded-2xl flex items-center justify-center text-white shadow-xs flex-shrink-0"
            style={{ background: 'linear-gradient(135deg, #069494 0%, #047A7A 100%)' }}
          >
            <Users className="w-5 h-5" />
          </div>
          <div className="flex items-center gap-3">
            <h2 className="text-2xl sm:text-[25px] font-black text-[#2D1E16] tracking-tight leading-none">
              Recipients Spreadsheet
            </h2>
            {selectedCount > 0 && (
              <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#FAF0E6] text-[#9A3412] border border-[#FED7AA] animate-in fade-in duration-200">
                {selectedCount} selected
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">

          <button
            type="button"
            onClick={handleSelectAllWithEmail}
            className="btn-ghost text-xs flex items-center gap-1.5 py-1.5 px-2.5 text-[#069494] hover:text-[#047A7A] hover:bg-[#EBF8F8] border border-[#ACE3E3] rounded-xl transition-all"
            title="Check all rows that contain an email address"
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>Select with Email ({rowsWithEmailCount})</span>
          </button>

          {selectedCount > 0 && (
            <button
              type="button"
              onClick={handleClearSelection}
              className="btn-ghost text-xs flex items-center gap-1 py-1.5 px-2 text-[#8C7769] hover:text-[#2D1E16] hover:bg-[#FDF5EE] border border-[#E8DDD5] rounded-xl transition-all"
              title="Deselect all rows"
            >
              <Square className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}

          <button
            type="button"
            id="add-column-btn"
            onClick={() => setShowAddColModal(true)}
            className="btn-secondary text-xs flex items-center gap-1.5 py-1.5 px-3"
            title="Add a custom column to the spreadsheet"
          >
            <Plus className="w-3.5 h-3.5 text-[#BE5103]" />
            <span>Add Column</span>
          </button>

          <input
            type="file"
            ref={fileInputRef}
            onChange={handleCsvUpload}
            accept=".csv"
            className="hidden"
          />
          <button
            type="button"
            id="import-csv-btn"
            onClick={() => fileInputRef.current?.click()}
            className="btn-ghost text-xs flex items-center gap-1.5 py-1.5 px-3 text-[#069494] hover:text-[#047A7A] hover:bg-[#EBF8F8] border border-transparent hover:border-[#ACE3E3] rounded-xl transition-all"
            title="Import recipients from CSV file"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import CSV</span>
          </button>

          <button
            type="button"
            id="delete-selected-btn"
            onClick={removeSelected}
            className="btn-ghost text-xs text-[#B7410E] hover:text-[#7F2705] hover:bg-[#FDF4F0] py-1.5 px-2.5 rounded-xl border border-transparent hover:border-[#F7C4B2] transition-all"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete Selected</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap text-xs text-[#6E594D]">
        <span className="font-bold text-[#5C4537]">Active Columns:</span>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F7F2EE] text-[#4D3A2F] font-semibold border border-[#E8DDD5]">
          <Lock className="w-3 h-3 text-[#BE5103]" />
          Email Address (Permanent)
        </span>

        {customColumns.map(col => (
          <span
            key={col}
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#EBF8F8] text-[#057A7A] font-semibold border border-[#ACE3E3]"
          >
            <span>{col}</span>
            <button
              type="button"
              onClick={() => handleRemoveCustomCol(col)}
              title={`Remove column ${col}`}
              className="hover:text-[#B7410E] hover:bg-[#D5F1F1] rounded p-0.5 transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}

        {placeholders
          .filter(p => !customColumns.includes(p))
          .map(p => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setCustomColumns(prev => [...prev, p]);
                setRows(prev => prev.map(r => ({ ...r, [p]: r[p] ?? '' })));
                toast.success(`Added column "${p}"`);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FFFDF5] text-[#9E6700] hover:bg-[#FEF5D1] text-xs font-semibold border border-[#FDEEAA] transition-all cursor-pointer shadow-xs"
              title={`Click to add "${p}" column to spreadsheet`}
            >
              <Plus className="w-3 h-3 text-[#BE5103]" />
              <span>Add {p}</span>
            </button>
          ))}
      </div>

      <div
        ref={gridContainerRef}
        onPaste={handleGridPaste}
        className="relative ag-theme-quartz rounded-xl overflow-hidden border border-[#EFE6DE] w-full"
        style={{ height: '520px' }}
      >
        <AgGridReact
          ref={gridRef}
          rowData={rows}
          columnDefs={columnDefs}
          defaultColDef={defaultColDef}
          onGridSizeChanged={onGridSizeChanged}
          onFirstDataRendered={onFirstDataRendered}
          onColumnResized={onColumnResized}
          enterNavigatesVertically={true}
          enterNavigatesVerticallyAfterEdit={true}
          getRowId={p => p.data.rowId}
          rowSelection={{ mode: 'multiRow', enableClickSelection: false, checkboxes: false, headerCheckbox: false }}
          suppressRowClickSelection={true}
          onGridReady={onGridReady}
          onSelectionChanged={onSelectionChanged}
          onCellValueChanged={onCellValueChanged}
          onCellFocused={onCellFocused}
          onCellClicked={onCellClicked}
          onCellEditingStarted={onCellEditingStarted}
          onCellEditingStopped={onCellEditingStopped}
          onCellKeyDown={onCellKeyDown}
          onBodyScroll={onBodyScroll}
          animateRows={false}
          singleClickEdit={true}
          stopEditingWhenCellsLoseFocus={true}
          enableCellEditingOnBackspace={true}
        />

        {dragOverlayStyle && (
          <div
            className="drag-fill-overlay"
            style={dragOverlayStyle}
          />
        )}

        {handlePos && (
          <div
            className="cell-fill-handle"
            style={{
              top: `${handlePos.top}px`,
              left: `${handlePos.left}px`,
            }}
            onMouseDown={handleHandleMouseDown}
            onDoubleClick={handleHandleDoubleClick}
            title="Drag down to copy into rows below | Double-click to auto-fill | Ctrl+D to fill from above"
          />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between text-xs text-[#8C7769] pt-1 gap-2">
        <div className="flex items-center gap-3 flex-wrap">
          <p className="flex items-center gap-1">
            <HelpCircle className="w-3.5 h-3.5 text-[#BE5103]" />
            <span>Single-click any cell to edit. Press <kbd>Tab</kbd> to move across cells.</span>
          </p>
          <span className="hidden sm:inline text-[#D4C3B7]">•</span>
          <p className="flex items-center gap-1 font-medium text-[#2D1E16]">
            <CornerDownRight className="w-3.5 h-3.5 text-[#069494]" />
            <span>Drag cell corner square or press <kbd>Ctrl+D</kbd> to fill down.</span>
          </p>
        </div>
        <p className="text-[11px] font-medium text-[#057A7A] bg-[#EBF8F8] px-2.5 py-0.5 rounded-full border border-[#ACE3E3]">
          ✓ Always 15+ rows ready • Auto-expands on edit
        </p>
      </div>

      {showAddColModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-sm p-4 animate-fade-in">
          <div className="glass-card p-6 max-w-sm w-full shadow-card-lg border border-[#F0E5DC] animate-slide-up">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-lg flex items-center justify-center bg-[#FDF6F0] text-[#BE5103] border border-[#F7D0BA]">
                  <Sparkles className="w-3.5 h-3.5 text-[#FFCE1B]" />
                </div>
                <h3 className="text-sm font-bold text-[#2D1E16]">Add New Column</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddColModal(false)}
                className="text-[#8C7769] hover:text-[#2D1E16] p-1 rounded-lg hover:bg-[#FDF6F0]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#6E594D] mb-4 leading-relaxed">
              Enter a name for the new column (e.g. <code className="bg-[#F7F2EE] px-1 py-0.5 rounded font-mono text-[#2D1E16]">CompanyName</code>, <code className="bg-[#F7F2EE] px-1 py-0.5 rounded font-mono text-[#2D1E16]">RoleName</code>, <code className="bg-[#F7F2EE] px-1 py-0.5 rounded font-mono text-[#2D1E16]">JobLink</code>).
              You can use it in your template as <code className="text-[#069494] bg-[#EBF8F8] px-1 py-0.5 rounded font-mono font-semibold">{"{ColumnName}"}</code>.
            </p>

            <form onSubmit={handleAddCustomCol} className="flex flex-col gap-4">
              <input
                autoFocus
                type="text"
                placeholder="e.g. CompanyName"
                value={newColName}
                onChange={e => setNewColName(e.target.value)}
                className="input py-2.5 px-3.5 text-sm rounded-xl border border-[#E8DDD5] focus:border-[#BE5103]"
              />

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddColModal(false)}
                  className="btn-ghost text-xs py-2 px-3"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary text-xs py-2 px-4 font-bold"
                >
                  Add Column
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
