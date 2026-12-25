import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  ExternalLink,
  FlaskConical,
  Gift,
  Headphones,
  Home,
  Loader2,
  MessageSquare,
  Monitor,
  ShieldAlert,
  Smartphone,
  Trophy,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  attemptTerminateSession,
  checkWallAccess,
  WALL_GUARD_CONFIG,
} from '../lib/wallGuard';

import cavemanImg from '../assets/images/offer_caveman_survivor_1798207225634.jpg';
import bubblePopImg from '../assets/images/offer_bubble_pop_1798207224601.jpg';
import rocketHitImg from '../assets/images/offer_rocket_hit_1798207224794.jpg';
import eggDefenseImg from '../assets/images/offer_egg_defense_1798207225253.jpg';
import blueGemImg from '../assets/images/offer_blue_gem_1798207243889.jpg';
import gameCoinsImg from '../assets/images/offer_game_coins_1798207243236.jpg';

interface FeaturedOffer {
  id: string;
  category: string;
  title: string;
  payout: string;
  badge?: string;
  image?: string;
  wordmark?: { text: string; bg: string };
  devices: ('android' | 'ios' | 'desktop')[];
  highlighted?: boolean;
}

interface WallItem {
  id: string;
  name: string;
  type: 'Offers' | 'Surveys' | 'Watch';
  boost?: string;
  active?: boolean;
  logo: React.ReactNode;
}

type WallState =
  | { status: 'closed' }
  | { status: 'checking' }
  | { status: 'allowed'; wallLink: string }
  | { status: 'review'; message: string }
  | { status: 'error'; message: string };

const FEATURED_OFFERS: FeaturedOffer[] = [
  {
    id: 'bluegem-gg',
    category: 'CASINO',
    title: 'BlueGem.gg',
    payout: '$3,103.00',
    wordmark: { text: 'BLUEGEM', bg: 'bg-[#04060a]' },
    devices: ['desktop', 'ios', 'android'],
  },
  {
    id: 'thecollectibles',
    category: 'PURCHASE',
    title: 'thecollectibles.io',
    payout: '$60.33',
    badge: 'Hubstudio',
    wordmark: {
      text: 'THE COLLECTIBLES',
      bg: 'bg-gradient-to-br from-[#23272f] via-[#12151a] to-[#080a0d]',
    },
    devices: ['desktop', 'ios', 'android'],
    highlighted: true,
  },
  {
    id: 'bluegem-deposit',
    category: 'PURCHASE',
    title: 'BlueGem - Register + Deposit',
    payout: '$1,982.22',
    image: blueGemImg,
    devices: ['desktop', 'ios', 'android'],
  },
  {
    id: 'caveman-survivor',
    category: 'GAME',
    title: 'Caveman Survivor',
    payout: '$132.40',
    image: cavemanImg,
    devices: ['android'],
  },
  {
    id: 'bubble-pop',
    category: 'APP',
    title: 'Bubble Pop Legends - Android - WW - CPE',
    payout: '$9.52',
    image: bubblePopImg,
    devices: ['android'],
  },
  {
    id: 'game-cashouts',
    category: 'GAME',
    title: 'Game Cashouts – Play & Earn',
    payout: '$0.94',
    image: gameCoinsImg,
    devices: ['android'],
  },
  {
    id: 'rocket-hit',
    category: 'GAME',
    title: 'Rocket Hit',
    payout: '$47.41',
    image: rocketHitImg,
    devices: ['android'],
  },
  {
    id: 'egg-defense',
    category: 'GAME',
    title: 'Egg Defense',
    payout: '$88.74',
    image: eggDefenseImg,
    devices: ['android'],
  },
];

// Single active protected wall (Hang My Ads → configured WALL_LINK). Zero Torox references.
const WALLS: WallItem[] = [
  {
    id: 'partner_wall',
    name: 'Hang My Ads',
    type: 'Offers',
    boost: '+100%',
    active: true,
    logo: (
      <div className="text-xl font-black tracking-tight">
        <span className="text-white">HANG</span>
        <span className="text-amber-400">ADS</span>
      </div>
    ),
  },
  {
    id: 'prime-surveys',
    name: 'Prime Surveys',
    type: 'Surveys',
    boost: '+50%',
    logo: (
      <div className="flex items-center gap-1.5 font-bold text-base">
        <span className="w-6 h-6 rounded-md bg-sky-500/20 border border-sky-400/50 text-sky-400 flex items-center justify-center text-sm font-black">
          P
        </span>
        <span className="text-sky-400">Prime Insights</span>
      </div>
    ),
  },
  {
    id: 'prime-earn',
    name: 'Prime Earn',
    type: 'Offers',
    logo: (
      <div className="flex items-center gap-1.5 font-bold text-base">
        <span className="w-6 h-6 rounded-md bg-blue-500/20 border border-blue-400/50 text-blue-400 flex items-center justify-center text-sm font-black">
          P
        </span>
        <span className="text-blue-400">Prime Earn</span>
      </div>
    ),
  },
  {
    id: 'adscend-media',
    name: 'Adscend Media',
    type: 'Offers',
    logo: (
      <div className="flex flex-col items-center leading-none">
        <span className="text-sky-400 text-xl font-black tracking-tight">A</span>
        <span className="text-slate-100 text-sm font-semibold tracking-tight">AdscendMedia</span>
      </div>
    ),
  },
  {
    id: 'adtowall',
    name: 'AdToWall',
    type: 'Offers',
    logo: (
      <div className="flex items-center gap-1.5 text-lg font-semibold text-white tracking-tight">
        <span className="text-emerald-400 font-black">▲</span>
        <span>dtowall</span>
      </div>
    ),
  },
  {
    id: 'revu',
    name: 'RevU',
    type: 'Offers',
    logo: (
      <div className="text-2xl font-black tracking-tight">
        <span className="text-white">Rev</span>
        <span className="text-sky-400">U</span>
      </div>
    ),
  },
  {
    id: 'mychips',
    name: 'MyChips',
    type: 'Offers',
    logo: (
      <div className="flex flex-col items-center leading-tight">
        <span className="w-7 h-2.5 rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400 mb-0.5" />
        <span className="text-white italic font-bold text-base">myChips</span>
      </div>
    ),
  },
  {
    id: 'mm-wall',
    name: 'MM Wall',
    type: 'Offers',
    logo: (
      <div className="flex flex-col items-center leading-none font-black">
        <span className="text-yellow-300 text-xl tracking-tight">MM</span>
        <span className="text-white text-lg tracking-wide">WALL</span>
      </div>
    ),
  },
  {
    id: 'ayet-studios',
    name: 'Aye-T Studios',
    type: 'Offers',
    logo: (
      <div className="text-sm font-black tracking-widest text-white">
        AYE<span className="text-amber-400">T</span>STUDIOS
      </div>
    ),
  },
  {
    id: 'adgate-media',
    name: 'AdGate Media',
    type: 'Offers',
    logo: (
      <div className="text-base font-medium tracking-tight text-slate-100">
        <span className="font-bold">AdGate</span>
        <span className="text-slate-400">media</span>
      </div>
    ),
  },
  {
    id: 'lootably',
    name: 'Lootably',
    type: 'Offers',
    logo: (
      <div className="flex items-center gap-1.5 text-xl font-black text-white tracking-tight">
        <Gift className="w-5 h-5 text-amber-400" aria-hidden="true" />
        <span>lootably</span>
      </div>
    ),
  },
  {
    id: 'timewall',
    name: 'TimeWall',
    type: 'Watch',
    logo: <span className="text-base font-bold text-cyan-300">TimeWall</span>,
  },
];

const EXTRA_WALLS: WallItem[] = [
  {
    id: 'cpx-research',
    name: 'CPX Research',
    type: 'Surveys',
    logo: <span className="text-base font-bold text-sky-400">CPX Research</span>,
  },
  {
    id: 'bitlabs',
    name: 'BitLabs',
    type: 'Surveys',
    logo: <span className="text-base font-bold text-indigo-400">BitLabs</span>,
  },
];

type WallFilter = 'All' | 'Offers' | 'Surveys' | 'Watch';

function DeviceIcons({ devices }: { devices: ('android' | 'ios' | 'desktop')[] }) {
  return (
    <div className="absolute top-2 right-2 flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/70 text-white/90">
      {devices.includes('desktop') && <Monitor className="w-3 h-3" aria-hidden="true" />}
      {devices.includes('android') && <Smartphone className="w-3 h-3" aria-hidden="true" />}
      {devices.includes('ios') && <span className="text-[10px] font-bold leading-none">iOS</span>}
    </div>
  );
}

export function EarnPortalPage() {
  const [mode, setMode] = useState<'earn' | 'games'>('earn');
  const [wallFilter, setWallFilter] = useState<WallFilter>('All');
  const [showAllWalls, setShowAllWalls] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [wallState, setWallState] = useState<WallState>({ status: 'closed' });
  const [vpnLocked, setVpnLocked] = useState<string | null>(null);
  const [sessionState, setSessionState] = useState<'checking' | 'authenticated' | 'unauthorized'>(
    'checking'
  );
  const [sessionUser, setSessionUser] = useState<{ fullName: string; email: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const checkingRef = useRef(false);
  const consecutiveBgFailuresRef = useRef(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2800);
  }, []);

  const triggerVpnLockdown = useCallback((message?: string) => {
    setWallState({ status: 'closed' });
    setVpnLocked(message || WALL_GUARD_CONFIG.vpnBlockedMessage);
    attemptTerminateSession();
  }, []);

  // Verify authenticated registration session cookie issued by /api/register
  useEffect(() => {
    let active = true;
    fetch('/api/user/session', { cache: 'no-store', credentials: 'same-origin' })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          setSessionState('unauthorized');
          return;
        }
        const data = (await res.json().catch(() => ({}))) as {
          authenticated?: boolean;
          user?: { fullName?: string; email?: string };
        };
        if (data.authenticated && data.user?.email) {
          setSessionUser({
            fullName: data.user.fullName || data.user.email,
            email: data.user.email,
          });
          setSessionState('authenticated');
        } else {
          setSessionState('unauthorized');
        }
      })
      .catch(() => {
        if (!active) return;
        setSessionState('unauthorized');
      });

    return () => {
      active = false;
    };
  }, []);

  // Continuous background protection while the portal (or embedded wall) is open
  useEffect(() => {
    if (sessionState !== 'authenticated') return;
    let active = true;

    const runBackgroundCheck = async () => {
      if (!active || checkingRef.current) return;
      checkingRef.current = true;
      const result = await checkWallAccess({
        mode: 'background',
      });
      checkingRef.current = false;
      if (!active) return;

      if (result.status === 'unauthorized') {
        setWallState({ status: 'closed' });
        setSessionState('unauthorized');
        return;
      }

      if (result.status === 'block') {
        consecutiveBgFailuresRef.current = 0;
        triggerVpnLockdown(result.message);
        return;
      }

      if (result.status === 'review') {
        consecutiveBgFailuresRef.current = 0;
        setWallState({ status: 'review', message: result.message });
        return;
      }

      if (result.status === 'error') {
        consecutiveBgFailuresRef.current += 1;
        if (consecutiveBgFailuresRef.current >= 2) {
          triggerVpnLockdown(
            'تعذّر التحقق من الاتصال الأمني. تأكد من عدم حجب فحوصات الحماية ثم أعد فتح الصفحة.'
          );
        }
        return;
      }

      consecutiveBgFailuresRef.current = 0;
    };

    void runBackgroundCheck();
    const interval = window.setInterval(() => {
      void runBackgroundCheck();
    }, WALL_GUARD_CONFIG.backgroundIntervalMs);

    const onFocusOrOnline = () => {
      void runBackgroundCheck();
    };
    window.addEventListener('focus', onFocusOrOnline);
    window.addEventListener('online', onFocusOrOnline);

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocusOrOnline);
      window.removeEventListener('online', onFocusOrOnline);
    };
  }, [sessionState, triggerVpnLockdown]);

  const visibleWalls = useMemo(() => {
    const pool = showAllWalls ? [...WALLS, ...EXTRA_WALLS] : WALLS;
    if (wallFilter === 'All') return pool;
    return pool.filter((w) => w.type === wallFilter);
  }, [wallFilter, showAllWalls]);

  // Mandatory fresh Re-check on EVERY click before allowing access to [WALL_LINK]
  const handleOpenActiveWall = async () => {
    if (vpnLocked) {
      attemptTerminateSession();
      return;
    }

    setWallState({ status: 'checking' });
    checkingRef.current = true;

    const result = await checkWallAccess({
      mode: 'click',
      wallId: WALL_GUARD_CONFIG.activeWallId,
    });

    checkingRef.current = false;

    if (result.status === 'unauthorized') {
      setWallState({ status: 'closed' });
      setSessionState('unauthorized');
      return;
    }

    if (result.status === 'block') {
      triggerVpnLockdown(result.message);
      return;
    }

    if (result.status === 'review') {
      setWallState({ status: 'review', message: result.message });
      return;
    }

    if (result.status === 'error') {
      setWallState({ status: 'error', message: result.message });
      return;
    }

    setWallState({ status: 'allowed', wallLink: result.wallLink });
  };

  const handleWallClick = (wall: WallItem) => {
    if (wall.active) {
      void handleOpenActiveWall();
      return;
    }
    showToast(`${wall.name} is inactive in this preview. Open Hang My Ads to continue.`);
  };

  if (sessionState === 'checking') {
    return (
      <div
        dir="rtl"
        className="min-h-screen flex items-center justify-center bg-[#090d14] text-slate-100 p-6"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 className="w-7 h-7 text-sky-400 animate-spin" aria-hidden="true" />
          <p className="text-sm text-slate-300">جاري التحقق من جلسة التسجيل...</p>
        </div>
      </div>
    );
  }

  if (sessionState === 'unauthorized') {
    return (
      <div
        dir="rtl"
        className="min-h-screen flex items-center justify-center bg-[#090d14] text-slate-100 p-6"
      >
        <div
          role="alert"
          className="w-full max-w-md rounded-2xl bg-[#101722] border border-slate-700/80 p-8 text-center space-y-5 shadow-2xl"
        >
          <div className="w-14 h-14 mx-auto rounded-2xl bg-sky-500/15 border border-sky-500/40 text-sky-400 flex items-center justify-center">
            <ShieldAlert className="w-7 h-7" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-black text-white">يلزم التسجيل أولاً</h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              لا يمكن الدخول إلى هذه الصفحة مباشرةً. يرجى إتمام التسجيل واجتياز الفحص الأمني أولاً.
            </p>
          </div>
          <a
            href="/register"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-[#2da6f7] hover:bg-[#1e96e8] text-white text-xs font-bold transition-colors"
          >
            الذهاب إلى صفحة التسجيل
          </a>
        </div>
      </div>
    );
  }

  // Final locked screen when VPN is detected (fallback when browser blocks window.close())
  if (vpnLocked) {
    return (
      <div
        dir="rtl"
        className="min-h-screen flex items-center justify-center bg-[#090d14] text-slate-100 p-6"
      >
        <div
          role="alert"
          className="w-full max-w-md rounded-2xl bg-[#101722] border border-red-500/50 p-8 text-center space-y-5 shadow-2xl"
        >
          <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/15 border border-red-500/40 text-red-400 flex items-center justify-center">
            <ShieldAlert className="w-7 h-7" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-black text-white">{vpnLocked}</h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              تم إيقاف الانتقال وإغلاق الجلسة فوراً بسبب اكتشاف VPN أو Proxy. أغلق أي VPN وحاول مرة
              أخرى من اتصال مباشر.
            </p>
          </div>
          <button
            type="button"
            onClick={() => attemptTerminateSession()}
            className="px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            إغلاق النافذة
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      dir="ltr"
      className="min-h-screen flex bg-[#090d14] text-slate-100 font-sans selection:bg-sky-500/30"
    >
      {/* Left Sidebar */}
      {sidebarOpen && (
        <aside className="hidden md:flex flex-col w-[224px] shrink-0 bg-[#0d131c] border-r border-slate-800/70 sticky top-0 h-screen">
          <div className="px-3 pt-4 pb-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="w-7 h-7 rounded-lg bg-slate-800/70 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Collapse sidebar"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <div className="flex-1 flex items-center p-0.5 rounded-lg bg-[#151d29] border border-slate-800/80">
              <button
                type="button"
                onClick={() => setMode('earn')}
                className={`flex-1 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  mode === 'earn' ? 'bg-[#2da6f7] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Earn
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('games');
                  showToast('Games tab preview — switch back to Earn for offer walls.');
                }}
                className={`flex-1 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  mode === 'games' ? 'bg-[#2da6f7] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Games
              </button>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-5 text-xs">
            <div className="space-y-1">
              <div className="px-2.5 pb-1 text-[10px] font-semibold tracking-wider text-slate-500">
                EARN
              </div>
              <button
                type="button"
                onClick={() => setMode('earn')}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-[#16283a] text-sky-400 font-semibold cursor-pointer"
              >
                <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Home</span>
              </button>
              <button
                type="button"
                onClick={() => void handleOpenActiveWall()}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/50 transition-colors cursor-pointer"
              >
                <ClipboardList className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Tasks</span>
              </button>
              <button
                type="button"
                onClick={() => showToast('No active tasks started yet.')}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/50 transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>My Tasks</span>
              </button>
              <button
                type="button"
                onClick={() => setWallFilter('Surveys')}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/50 transition-colors cursor-pointer"
              >
                <MessageSquare className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Surveys</span>
              </button>
            </div>

            <div className="space-y-2">
              <div className="px-2.5 text-[10px] font-semibold tracking-wider text-slate-500">
                RACES
              </div>
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#141b25] border border-slate-800/70">
                <div className="flex items-center gap-2 min-w-0">
                  <Trophy className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">Monthly Race</div>
                    <div className="text-[10px] text-slate-500">Prize pool</div>
                  </div>
                </div>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 shrink-0">
                  $2,500
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#141b25] border border-slate-800/70">
                <div className="flex items-center gap-2 min-w-0">
                  <Trophy className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">Daily Race</div>
                    <div className="text-[10px] text-slate-500">Prize pool</div>
                  </div>
                </div>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 shrink-0">
                  $50
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <div className="px-2.5 pb-1 text-[10px] font-semibold tracking-wider text-slate-500">
                MORE
              </div>
              {(
                [
                  [Gift, 'Rewards'],
                  [UserPlus, 'Affiliates'],
                  [FlaskConical, 'The Lab'],
                  [Headphones, 'Live Support'],
                ] as const
              ).map(([Icon, label]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => showToast(`${label} section preview.`)}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/50 transition-colors cursor-pointer"
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </nav>
        </aside>
      )}

      {/* Right Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-14 px-4 sm:px-6 flex items-center justify-between gap-4 bg-[#0b1018]/95 backdrop-blur-sm border-b border-slate-800/70">
          <div className="flex items-center gap-3">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="px-2.5 py-1 text-xs rounded-md bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              >
                Menu
              </button>
            )}
            <span className="text-xl font-black tracking-tight">
              <span className="text-white">Earn</span>
              <span className="text-[#2da6f7]">Lab</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => showToast('Current available balance: $0.25')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#151e2b] border border-slate-700/70 text-xs font-mono font-bold text-white cursor-pointer"
            >
              <span className="text-sky-400">$</span>
              <span className="tabular-nums">0.25</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => showToast('Wallet preview.')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#2da6f7] hover:bg-[#1e96e8] text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Wallet</span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => showToast('You have 9+ reward notifications.')}
              className="relative p-1.5 text-slate-300 hover:text-white cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              <span className="absolute -top-0.5 -right-1 px-1 rounded-full bg-sky-500 text-[9px] font-bold text-white leading-tight">
                9+
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                showToast(`Signed in as ${sessionUser?.fullName || 'User'}`)
              }
              className="flex items-center gap-2 text-xs font-semibold text-white cursor-pointer"
            >
              <span className="w-7 h-7 rounded-md bg-gradient-to-br from-fuchsia-500 to-purple-700 flex items-center justify-center text-xs font-bold">
                {(sessionUser?.fullName || 'U').charAt(0).toUpperCase()}
              </span>
              <span className="hidden sm:inline">{sessionUser?.fullName || 'User'}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:inline" aria-hidden="true" />
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 max-w-[1440px] w-full mx-auto space-y-8">
          {/* Featured Offers Strip */}
          <section className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
            {FEATURED_OFFERS.map((offer) => (
              <div
                key={offer.id}
                onClick={() => void handleOpenActiveWall()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') void handleOpenActiveWall();
                }}
                className="group rounded-xl overflow-hidden bg-[#131b26] border border-slate-800/80 hover:border-sky-500/60 transition-colors flex flex-col cursor-pointer"
              >
                <div className="relative aspect-square overflow-hidden bg-[#0a0e15]">
                  {offer.image ? (
                    <img
                      src={offer.image}
                      alt={offer.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div
                      className={`w-full h-full ${offer.wordmark?.bg ?? 'bg-slate-950'} flex items-center justify-center p-3 text-center`}
                    >
                      <span className="text-white font-black tracking-tight text-sm leading-tight">
                        {offer.wordmark?.text}
                      </span>
                    </div>
                  )}
                  <DeviceIcons devices={offer.devices} />
                  {offer.badge && (
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-semibold text-slate-200">
                      {offer.badge}
                    </span>
                  )}
                </div>

                <div className="p-2.5 flex flex-col justify-between flex-1 gap-2">
                  <div>
                    <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                      {offer.category}
                    </div>
                    <div className="text-xs font-semibold text-white line-clamp-2 leading-snug mt-0.5">
                      {offer.title}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs font-mono font-bold text-[#38bdf8] tabular-nums">
                      {offer.payout}
                    </span>
                    <span
                      className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${
                        offer.highlighted
                          ? 'bg-[#2da6f7] text-white'
                          : 'bg-[#1a2535] text-sky-400 group-hover:bg-[#2da6f7] group-hover:text-white'
                      }`}
                    >
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </section>

          {/* Featured Surveys */}
          <section className="space-y-3">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">Featured Surveys</h2>
                <p className="text-xs text-slate-400">
                  Explore our handpicked selection of surveys just for you
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWallFilter('Surveys')}
                className="text-xs font-semibold text-[#38bdf8] hover:text-sky-300 cursor-pointer shrink-0"
              >
                View All
              </button>
            </div>

            <div className="rounded-xl bg-[#111923] border border-slate-800/80 p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-[#16283a] text-sky-400 flex items-center justify-center shrink-0">
                  <ClipboardList className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-white">Qualification</span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      1 minute
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Tell the survey providers a few things about you and they match surveys to you
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => showToast('Surveys qualification is inactive in this preview.')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2da6f7] hover:bg-[#1e96e8] text-white text-xs font-bold transition-colors shrink-0 cursor-pointer"
              >
                <span>Get Started</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </section>

          {/* Walls Section (Single active protected wall backed by configured WALL_LINK) */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">Walls</h2>
                <p className="text-xs text-slate-400">
                  Offer, survey and watch walls with thousands of tasks to complete
                </p>
              </div>

              <div
                className="inline-flex items-center p-0.5 rounded-lg bg-[#111923] border border-slate-800/80"
                role="group"
                aria-label="Filter offer walls"
              >
                {(['All', 'Offers', 'Surveys', 'Watch'] as WallFilter[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setWallFilter(f)}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      wallFilter === f
                        ? 'bg-[#202c3d] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {visibleWalls.map((wall) => (
                <button
                  key={wall.id}
                  type="button"
                  onClick={() => handleWallClick(wall)}
                  className={`relative rounded-xl border p-4 h-[116px] flex flex-col items-center justify-between transition-all text-center cursor-pointer ${
                    wall.active
                      ? 'bg-[#131d2c] border-sky-500/70 hover:border-sky-400 hover:bg-[#162336] ring-1 ring-sky-500/20'
                      : 'bg-[#111822] border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  {wall.boost && (
                    <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[10px] font-mono font-bold">
                      {wall.boost}
                    </span>
                  )}

                  {wall.active && (
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[9px] font-bold uppercase tracking-wide">
                      Active
                    </span>
                  )}

                  <div className="flex-1 flex items-center justify-center w-full pt-2">
                    {wall.logo}
                  </div>

                  <div className="leading-tight">
                    <div className="text-xs font-bold text-white">{wall.name}</div>
                    <div className="text-[10px] text-slate-400">{wall.type}</div>
                  </div>
                </button>
              ))}
            </div>

            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setShowAllWalls((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#141c27] hover:bg-[#1a2433] border border-slate-800 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
              >
                {showAllWalls ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Show less</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>View all walls</span>
                  </>
                )}
              </button>
            </div>
          </section>
        </main>
      </div>

      {/* Floating Bottom-Right Support Buttons */}
      <div className="fixed bottom-4 right-4 z-30 flex flex-col gap-2">
        <button
          type="button"
          onClick={() => showToast('Support preview.')}
          className="w-9 h-9 rounded-xl bg-[#151e2b] border border-slate-700/80 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          aria-label="Support headset"
        >
          <Headphones className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => showToast('Live chat preview.')}
          className="w-9 h-9 rounded-xl bg-[#2da6f7] hover:bg-[#1e96e8] text-white flex items-center justify-center cursor-pointer"
          aria-label="Live chat"
        >
          <MessageSquare className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg bg-[#16202e] border border-slate-700 text-xs font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}

      {/* Protected External Offer Wall Modal (loads [WALL_LINK] only after click-time re-check passes) */}
      {wallState.status !== 'closed' && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
          <div
            className={`w-full rounded-2xl bg-[#101722] border border-slate-700/80 shadow-2xl flex flex-col overflow-hidden ${
              wallState.status === 'allowed' ? 'max-w-5xl h-[88vh]' : 'max-w-lg'
            }`}
          >
            {/* Modal Header */}
            <div className="px-4 py-3 flex items-center justify-between gap-3 bg-[#101722] border-b border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="text-sm font-black tracking-tight">
                  <span className="text-white">HANG</span>
                  <span className="text-amber-400">ADS</span>
                </span>
                <span className="text-xs text-slate-400">Offer Wall</span>
              </div>

              <div className="flex items-center gap-2">
                {wallState.status === 'allowed' && (
                  <a
                    href={wallState.wallLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#192434] hover:bg-[#223045] text-xs font-semibold text-sky-300 transition-colors"
                  >
                    <span>Open externally</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setWallState({ status: 'closed' })}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                  aria-label="Close offer wall"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 min-h-0 flex flex-col">
              {wallState.status === 'checking' && (
                <div className="py-16 px-6 flex flex-col items-center justify-center gap-3 text-center">
                  <Loader2 className="w-7 h-7 text-sky-400 animate-spin" aria-hidden="true" />
                  <div className="text-sm font-semibold text-white">
                    جاري إعادة فحص الاتصال...
                  </div>
                  <p className="text-xs text-slate-400 max-w-xs">
                    يتم التحقق الأمني من اتصالك قبل فتح الحائط.
                  </p>
                </div>
              )}

              {wallState.status === 'review' && (
                <div className="py-10 px-6 flex flex-col items-center text-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 flex items-center justify-center">
                    <Clock className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5 max-w-md">
                    <h3 className="text-base font-bold text-white">طلب مراجعة أمنية</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">{wallState.message}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setWallState({ status: 'closed' })}
                    className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    إغلاق
                  </button>
                </div>
              )}

              {wallState.status === 'error' && (
                <div className="py-10 px-6 flex flex-col items-center text-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center">
                    <Users className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <p className="text-xs text-slate-300 max-w-md">{wallState.message}</p>
                  <button
                    type="button"
                    onClick={() => void handleOpenActiveWall()}
                    className="px-4 py-2 rounded-lg bg-[#2da6f7] hover:bg-[#1e96e8] text-white text-xs font-bold cursor-pointer"
                  >
                    إعادة المحاولة
                  </button>
                </div>
              )}

              {wallState.status === 'allowed' && (
                <iframe
                  src={wallState.wallLink}
                  title="Offer Wall"
                  className="w-full flex-1 bg-white border-0"
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
