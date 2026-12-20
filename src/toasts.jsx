import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, CircleAlert, TriangleAlert, X } from 'lucide-react';
import { toastEvent } from './toast-events';

const icons = { success: CheckCircle2, error: CircleAlert, warning: TriangleAlert };

export function Toasts() {
  const [items, setItems] = useState([]);
  const [dialog, setDialog] = useState(null);
  const timers = useRef(new Map());
  const nextId = useRef(0);
  const recentlyShown = useRef(new Map());

  function dismiss(id) {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setItems(current => current.filter(item => item.id !== id));
  }

  useEffect(() => {
    const pending = timers.current;
    function updateDialog() {
      const open = document.querySelectorAll('dialog[open]');
      setDialog(open[open.length - 1] ?? null);
    }
    const root = document.getElementById('root');
    const observer = new MutationObserver(updateDialog);
    if (root) observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    updateDialog();
    function receive({ detail }) {
      const { tone, message } = detail;
      const key = `${tone}:${message}`;
      const now = Date.now();
      for (const [entry, at] of recentlyShown.current) {
        if (now - at >= 1100) recentlyShown.current.delete(entry);
      }
      if (recentlyShown.current.has(key)) return;
      recentlyShown.current.set(key, now);
      const id = ++nextId.current;
      setItems(current => [...current.slice(-2), { id, message, tone }]);
      pending.set(id, setTimeout(() => dismiss(id), tone === 'success' ? 4200 : 6500));
    }
    window.addEventListener(toastEvent, receive);
    return () => {
      window.removeEventListener(toastEvent, receive);
      observer.disconnect();
      pending.forEach(clearTimeout);
      pending.clear();
    };
  }, []);

  const stack = <div className="toast-stack">
    {items.map(({ id, message, tone }) => {
      const Icon = icons[tone];
      return <div key={id} className={`toast-notification toast-notification--${tone}`}>
        <Icon aria-hidden="true" size={20} />
        <span role={tone === 'success' ? 'status' : 'alert'}>{message}</span>
        <button type="button" aria-label="بستن اعلان" onClick={() => dismiss(id)}><X size={17} /></button>
      </div>;
    })}
  </div>;

  return dialog?.isConnected ? createPortal(stack, dialog) : stack;
}
