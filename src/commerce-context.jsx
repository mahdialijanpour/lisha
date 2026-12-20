import React, { createContext, useContext, useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { printingEnabled } from '../shared/print-spec';
import { emptyStorefront } from '../shared/storefront';
import { trpc } from './trpc';
import { useRouter } from 'next/navigation';
import { catalogEvent, catalogStorageKey } from './toast-events';
const Auth = createContext(),
  Catalog = createContext();
export const useAuth = () => useContext(Auth);
export const useCatalog = () => useContext(Catalog);
export const assetUrl = (image) => (image?.startsWith('/') ? image : `/assets/${image}`);
export function CommerceProvider({ children, initialCatalog }) {
  const router = useRouter();
  const [customer, setCustomer] = useState(null),
    [authLoading, setAuthLoading] = useState(true),
    [mode, setMode] = useState('unavailable'),
    [authError, setAuthError] = useState('');
  const [catalog, setCatalog] = useState(initialCatalog),
    [error, setError] = useState('');
  const pending = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++pending.current;
    try {
      const result = await trpc.catalog.query();
      if (id === pending.current) {
        setCatalog(result);
        setError('');
      }
    } catch (e) {
      if (id === pending.current) setError(e.message);
    }
  }, []);
  const categoryNames = useMemo(
    () =>
      Object.fromEntries([
        ['all', 'همه‌ی گوگولی‌ها'],
        ...(catalog?.categories || []).map((c) => [c.id, c.name]),
      ]),
    [catalog?.categories],
  );
  const refreshAuth = useCallback(async () => {
    try {
      const result = await trpc.auth.session.query();
      setCustomer(result.customer);
      setMode(result.mode);
      setAuthError('');
    } catch (e) {
      setAuthError(e.message);
    } finally {
      setAuthLoading(false);
    }
  }, []);
  useEffect(() => {
    refresh();
    refreshAuth();
    const focus = () => {
      refresh();
      refreshAuth();
    };
    window.addEventListener('focus', focus);
    return () => window.removeEventListener('focus', focus);
  }, [refresh, refreshAuth]);
  useEffect(() => {
    function changed() {
      refresh();
      router.refresh();
    }
    function changedInAnotherTab(event) {
      if (event.key === catalogStorageKey) changed();
    }
    window.addEventListener(catalogEvent, changed);
    window.addEventListener('storage', changedInAnotherTab);
    return () => {
      window.removeEventListener(catalogEvent, changed);
      window.removeEventListener('storage', changedInAnotherTab);
    };
  }, [refresh, router]);
  const logout = async () => {
    await trpc.auth.logout.mutate();
    setCustomer(null);
  };
  return (
    <Auth.Provider
      value={{
        customer,
        setCustomer,
        loading: authLoading,
        mode,
        error: authError,
        refresh: refreshAuth,
        logout,
      }}
    >
      <Catalog.Provider
        value={{
          categories: catalog?.categories || [],
          categoryNames,
          articles: catalog?.articles || [],
          products: (catalog?.products || []).filter((p) => p.type === 'ready'),
          allProducts: catalog?.products || [],
          storefront: catalog?.storefront || emptyStorefront,
          printingEnabled: printingEnabled(catalog?.products || [], catalog?.pricing),
          pricing: catalog?.pricing || null,
          shippingFee: catalog?.shippingFee,
          shippingPolicy: catalog?.shippingPolicy,
          payment: catalog?.payment,
          loading: !catalog && !error,
          error,
          refresh,
        }}
      >
        {children}
      </Catalog.Provider>
    </Auth.Provider>
  );
}
