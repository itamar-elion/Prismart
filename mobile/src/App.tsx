import { Assistant_600SemiBold } from '@expo-google-fonts/assistant/600SemiBold';
import { Fredoka_500Medium } from '@expo-google-fonts/fredoka/500Medium';
import { Fredoka_600SemiBold } from '@expo-google-fonts/fredoka/600SemiBold';
import * as Crypto from 'expo-crypto';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useUser } from './auth/session.ts';
import { useHome } from './home.ts';
import type { ListStore } from './list/store.ts';
import { useList } from './list/useList.ts';
import { useProducts } from './match/useProducts.ts';
import { useNearby } from './nearby/useNearby.ts';
import type { HistoryStore } from './runout/store.ts';
import { useHistory } from './runout/useHistory.ts';
import { useSettings } from './settings/useSettings.ts';
import type { SettingsStore } from './settings/useSettings.ts';
import { askPrices } from './shop/useAnswer.ts';
import type { Ask } from './shop/useAnswer.ts';
import { supabase } from './supabase.ts';
import type { Supabase } from './supabase.ts';
import type { Reader } from './trips/reader.ts';
import { ticksInTrip } from './trips/atHome.ts';
import { PriceTrips } from './trips/PriceTrips.tsx';
import { receiptReader } from './trips/reader.ts';
import { correct } from './trips/receipt.ts';
import { withReceiptShops } from './trips/receiptShops.ts';
import { finishedTrips, goTo, openTrip } from './trips/trips.ts';
import { useBranches } from './trips/useBranches.ts';
import type { Branch } from './trips/useBranches.ts';
import { useTrips } from './trips/useTrips.ts';
import type { TripsStore } from './trips/useTrips.ts';
import { Button, Rtl, Txt } from './ui/basics.tsx';
import { BudgetScreen } from './ui/Budget.tsx';
import { Layer, PastScreens } from './ui/PastScreens.tsx';
import type { Past } from './ui/PastScreens.tsx';
import { HouseholdSheet, NoHousehold } from './ui/Household.tsx';
import { ListScreen } from './ui/ListScreen.tsx';
import { SettingsScreen } from './ui/Settings.tsx';
import { ShoppingScreen } from './ui/Shopping.tsx';
import { Tabs } from './ui/Tabs.tsx';
import { color } from './ui/theme.ts';
import { WhereScreen } from './ui/Where.tsx';
import { Centered, Welcome } from './ui/Welcome.tsx';

export function App() {
  const [loaded, error] = useFonts({ Assistant_600SemiBold, Fredoka_500Medium, Fredoka_600SemiBold });
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Rtl style={{ flex: 1, backgroundColor: color.cream }}>
        {(loaded || error) && (supabase ? <Account supabase={supabase} /> : <PhoneOnly />)}
      </Rtl>
    </SafeAreaProvider>
  );
}

function PhoneOnly() {
  const list = useList(null);
  const history = useHistory(list, null);
  const settings = useSettings(null);
  const nearby = useNearby(list, settings, null);
  const trips = useTrips(null);
  const onTick = useMemo(() => list && trips && settings && ticksInTrip(list, trips, settings), [list, trips, settings]);
  const [screen, setScreen] = useState<Screen>('list');
  const [open, setOpen] = useState(false);
  if (open && list && settings) return <SettingsScreen settings={settings} list={list} nearby={nearby} onClose={() => setOpen(false)} />;
  return list && (
    <Screens
      list={list} trips={trips} settings={settings} branches={NO_BRANCHES} ask={null} reader={null} history={history} now={screen} onChange={setScreen}
      home={<ListScreen onTick={onTick} list={list} history={history} nearby={nearby} onSettings={() => setOpen(true)} notice="השיתוף עוד לא מחובר. בינתיים הרשימה נשמרת רק בטלפון הזה." />}
    />
  );
}

const NO_BRANCHES: Branch[] = [];

type ScreensProps = {
  list: ListStore; trips: TripsStore | null; settings: SettingsStore | null; branches: Branch[]; ask: Ask | null; reader: Reader | null; history: HistoryStore | null; home: ReactNode;
  now: Screen; onChange: (screen: Screen) => void;
};
type Screen = 'list' | 'shopping' | 'budget';

/** The list at home, the shopping itself, and what it all came to. */
function Screens({ list, trips, settings, branches, ask, reader, history, home, now, onChange }: ScreensProps) {
  const [summary, setSummary] = useState<string | null>(null);
  const [past, setPast] = useState<Past[]>([]);
  const openPast = (next: Past) => setPast((all) => [...all, next]);
  const onReceipt = reader && (() => openPast({ kind: 'receipt', into: null }));
  const get = useCallback(() => trips?.get() ?? null, [trips]);
  const shown = useSyncExternalStore(trips?.subscribe ?? NEVER, get, get);
  const shopping = shown !== null && openTrip(shown.state) !== null;
  const finished = useMemo(() => (shown ? finishedTrips(shown.state) : []), [shown]);
  return (
    <>
      {trips && settings && ask && <PriceTrips list={list} trips={trips} settings={settings} ask={ask} />}
      <Tabs
        tabs={[
          { key: 'list', label: 'הרשימה', icon: 'list' },
          { key: 'shopping', label: 'קנייה', icon: 'cart', mark: shopping },
          { key: 'budget', label: 'תקציב', icon: 'wallet' },
        ]}
        now={now} onChange={(key) => { setSummary(null); setPast([]); onChange(key); }}
        onBack={past.length ? () => setPast((all) => all.slice(0, -1)) : null}
      >
        <Layer isTop={past.length === 0} style={{ flex: 1 }}>
          {now === 'shopping' && trips && settings
            ? (
              <ShoppingScreen
                list={list} trips={trips} settings={settings} branches={branches} ask={ask} reader={reader}
                summary={summary} onSummary={setSummary}
                onPast={() => openPast({ kind: 'all' })} onReceipt={onReceipt} onDone={() => onChange('list')}
              />
            )
            : now === 'budget' && settings ? <BudgetScreen trips={finished} settings={settings} ask={ask} change={trips?.change ?? null} onPast={() => openPast({ kind: 'all' })} /> : home}
        </Layer>
        {trips && past.length > 0 && (
          <PastScreens list={list} trips={trips} finished={finished} branches={branches} reader={reader} history={history} past={past} onPast={setPast} />
        )}
      </Tabs>
    </>
  );
}

const NEVER = () => () => undefined;

function Account({ supabase }: { supabase: Supabase }) {
  const user = useUser(supabase);
  if (user === undefined) return <Centered />;
  if (user === null) return <Welcome supabase={supabase} />;
  return <Home key={user} supabase={supabase} user={user} />;
}

function Home({ supabase, user }: { supabase: Supabase; user: string }) {
  const { home, failed, refresh, choose } = useHome(supabase, user);
  // What was not sent yet stays on the phone, and goes out when the same person signs in again.
  const signOut = () => void supabase.auth.signOut({ scope: 'local' });

  if (home === undefined) {
    return (
      <Centered>
        {failed && (
          <>
            <Txt>אין חיבור כרגע, ואי אפשר לפתוח את הרשימה בפעם הראשונה בלעדיו.</Txt>
            <Button label="לנסות שוב" onPress={refresh} />
          </>
        )}
      </Centered>
    );
  }
  if (home === null) return <NoHousehold supabase={supabase} user={user} onOpen={choose} onSignOut={signOut} />;
  return <SharedList key={home} supabase={supabase} user={user} home={home} onOpen={choose} onDenied={refresh} onSignOut={signOut} />;
}

type SharedProps = {
  supabase: Supabase; user: string; home: string;
  onOpen: (home: string) => void; onDenied: () => void; onSignOut: () => void;
};

function SharedList({ supabase, user, home, onOpen, onDenied, onSignOut }: SharedProps) {
  const list = useList({ supabase, user, home });
  const settings = useSettings({ supabase, user, home });
  const nearby = useNearby(list, settings, supabase);
  const products = useProducts(supabase);
  const history = useHistory(list, { supabase, user, home });
  const trips = useTrips({ supabase, user, home });
  const onTick = useMemo(() => list && trips && settings && ticksInTrip(list, trips, settings), [list, trips, settings]);
  const branches = useBranches(supabase);
  const [menu, setMenu] = useState(false);
  const [screen, setScreen] = useState<Screen>('list');
  const [open, setOpen] = useState(false);
  /** Which basket is being compared: its key, or true for choosing one. */
  const [where, setWhere] = useState<string | boolean>(false);
  // Every price in the app takes in what the household's receipts taught.
  const ask = useMemo<Ask>(() => {
    const fromFiles = askPrices(supabase);
    return async (wanted) => {
      const prices = await fromFiles(wanted);
      if (!trips) return prices;
      const finished = finishedTrips(trips.get().state);
      return withReceiptShops(correct(prices, finished, Date.now()), finished, Date.now());
    };
  }, [supabase, trips]);
  const reader = useMemo(() => receiptReader(supabase), [supabase]);
  return (
    <>
      {open && list && settings
        ? <SettingsScreen settings={settings} list={list} nearby={nearby} onClose={() => setOpen(false)} onAccount={() => setMenu(true)} />
        : where && list && settings && products
          ? (
            <WhereScreen
              start={where === true ? null : where} list={list} settings={settings} products={products} ask={ask} onClose={() => setWhere(false)}
              going={() => (trips && openTrip(trips.get().state)?.shop) ?? null}
              onShop={trips && ((shop) => {
                trips.change((now) => goTo(now, Crypto.randomUUID(), shop, Date.now()));
                setWhere(false);
                setScreen('shopping');
              })}
            />
          )
          : list && (
            <Screens
              list={list} trips={trips} settings={settings} branches={branches} ask={ask} reader={reader} history={history} now={screen} onChange={setScreen}
              home={(
                <ListScreen
                  list={list} products={products} history={history} nearby={nearby} settings={settings}
                  onTick={onTick} onSettings={() => setOpen(true)} onMenu={() => setMenu(true)} onWhere={(key) => setWhere(key ?? true)} ask={ask}
                />
              )}
            />
          )}
      {list && <DeniedWatch list={list} onDenied={onDenied} />}
      {menu && (
        <HouseholdSheet
          supabase={supabase} home={home} onOpen={onOpen} onClose={() => setMenu(false)} onSignOut={onSignOut}
        />
      )}
    </>
  );
}

/** Someone taken out of the household is shown what they still belong to. */
function DeniedWatch({ list, onDenied }: { list: ListStore; onDenied: () => void }) {
  const { status } = useSyncExternalStore(list.subscribe, list.get, list.get);
  useEffect(() => { if (status === 'denied') onDenied(); }, [status, onDenied]);
  return null;
}
