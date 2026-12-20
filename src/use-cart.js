import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { refreshCart } from './store';
import { trpc } from './trpc';

export function useCart(owner, catalog, onError) {
  const [saved, setSaved] = useState({ owner: null, items: [] });
  const [unavailableOwner, setUnavailableOwner] = useState(null);
  const active = useRef({ owner, catalog });
  active.current = { owner, catalog };
  const queue = useRef(Promise.resolve());

  const enqueue = useCallback((work) => {
    const customer = active.current.owner;
    if (!customer) return;
    queue.current = queue.current.then(async () => {
      if (active.current.owner !== customer) return false;
      const current = await trpc.cart.get.query();
      if (active.current.owner !== customer) return false;
      const result = await work(current, customer);
      if (active.current.owner !== customer) return false;
      setSaved({ owner: customer, items: result.items });
      setUnavailableOwner(null);
      return true;
    }).catch(error => {
      if (active.current.owner === customer) {
        setUnavailableOwner(customer);
        onError(error);
      }
      return false;
    });
    return queue.current;
  }, [onError]);

  const setCart = useCallback(update => enqueue(async (current, customer) => {
    const apply = async (snapshot) => {
      const items = refreshCart(snapshot.items, active.current.catalog);
      return trpc.cart.save.mutate({ version: snapshot.version, items: update(items) });
    };
    try {
      return await apply(current);
    } catch (error) {
      if (error.data?.code !== 'CONFLICT') throw error;
      const latest = await trpc.cart.get.query();
      return active.current.owner === customer ? apply(latest) : latest;
    }
  }), [enqueue]);

  useEffect(() => {
    if (!owner) {
      setSaved({ owner: null, items: [] });
      setUnavailableOwner(null);
      return;
    }
    const refresh = () => enqueue(current => current);
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [enqueue, owner]);

  const cart = useMemo(() => saved.owner === owner
    ? refreshCart(saved.items, catalog)
    : [], [saved, owner, catalog.allProducts, catalog.pricing]);
  return [cart, setCart, Boolean(owner && saved.owner !== owner && unavailableOwner !== owner)];
}
