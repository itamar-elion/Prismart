import type { Found, Options } from '@prismart/match';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { Item } from '../list/list.ts';
import type { Supabase } from '../supabase.ts';
import { openProducts } from './products.ts';
import type { Products } from './products.ts';

/** So that a second tap does not answer for the next item, which would appear under the finger. */
const PAUSE_MS = 500;

/** null while no prices are loaded: there is nothing to choose from yet. */
export function useProducts(supabase: Supabase): Products | null {
  const [products, setProducts] = useState<Products | null>(null);

  useEffect(() => {
    let done = false;
    const look = async () => {
      if (done) return;
      const { data } = await supabase.from('branches').select('id').limit(1);
      if (done || !data?.length) return;
      done = true;
      setProducts(openProducts(async (terms) => {
        const found = await supabase.rpc('search_products', { p_terms: terms });
        if (found.error) throw found.error;
        return found.data as Found[];
      }));
    };
    void look();
    const active = AppState.addEventListener('change', (state) => { if (state === 'active') void look(); });
    return () => {
      done = true;
      active.remove();
    };
  }, [supabase]);

  return products;
}

export type Question = { item: Item; options: Options };

/** The first of `items` that there is something to offer for. */
export function useQuestion(products: Products | null, items: Item[]): Question | null {
  const [question, setQuestion] = useState<Question | null>(null);
  const key = items.map((item) => `${item.id} ${item.category} ${item.name}`).join('|');

  useEffect(() => {
    let current = true;
    setQuestion((shown) => (shown && items.some(({ id, name }) => id === shown.item.id && name === shown.item.name) ? shown : null));
    void (async () => {
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      for (const item of products ? items : []) {
        if (!current) return;
        // Without reception nobody is asked; the next change to the list tries again.
        const options = await products!.optionsFor(item).catch(() => null);
        if (!options || !current) return;
        if (options.options.length) return setQuestion({ item, options });
      }
    })();
    return () => { current = false; };
    // `key` stands for the items, which are new objects every time.
  }, [products, key]);

  return question;
}
