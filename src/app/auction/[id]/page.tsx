"use client";

import { useEffect, useState, useCallback, useRef, useMemo, memo } from "react";
import type { CSSProperties } from "react";
import { useParams } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PlayerDetailModal } from "@/components/player/PlayerDetailModal";
import { VenueDetailModal } from "@/components/venue/VenueDetailModal";
import { SellDialog } from "@/components/auction/SellDialog";
import { LineupsBoard, useMediaQuery } from "@/components/auction/LineupsBoard";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

// ── Types ──────────────────────────────────────────────────────────

export interface Participant {
  id: number;
  name: string;
  short_name: string;
  color: string;
  purse: number;
  remaining_purse: number;
  is_me: boolean | number;
}

export interface PoolPlayer {
  pool_id: number;
  player_id: number;
  name: string;
  country: string;
  role: string;
  bat_style: string;
  bowl_style: string;
  is_overseas: boolean | number;
  base_price: number;
  status: string;
  sold_to_participant: number | null;
  sold_price: number | null;
  sold_at: string | null;
  ipl_team: string;
  squad_number: number;
  efppm: number;
  exp_matches?: number | null; // games the engine expects him to play; efppm × this = tour total
  val_floor: number;
  val_expected: number;
  val_ceiling: number;
  matches: number;
  runs: number;
  bat_avg: number;
  bat_sr: number;
  fifties: number;
  hundreds: number;
  sixes: number;
  wickets: number;
  bowl_avg: number;
  bowl_econ: number;
  bowl_overs_avg: number | null;
  catches: number;
  avg_fantasy_points: number;
  availability: string | null;
  risk_note: string | null;
}

interface AuctionData {
  auction: {
    id: number;
    name: string;
    tournament_id: number;
    tournament_name: string;
    num_friends: number;
    purse_per_friend: number;
    players_per_friend: number;
    num_captains: number;
    num_vice_captains: number;
    status: string;
  };
  participants: Participant[];
  pool: PoolPlayer[];
  watchlist: Record<
    number,
    { color: string | null; priority: number; notes: string | null }
  >;
  teamPitchBreakdown: Record<string, { F: number; B: number; T: number }>;
  teamVenueSummary: Record<string, TeamVenueSummary> | null;
  hasVenueView: boolean;
  tourConsensus: TourConsensus | null;
}

interface TourConsensus {
  lean: "batting" | "bowling" | "balanced";
  marginPct: number;
  batFp: number | null;
  bowlFp: number | null;
  matches: number;
  formats: string[];
  gender: "male" | "female";
}

export type VenueClass = "bat_road" | "balanced" | "bowl_friendly";
export interface TeamVenueSummary {
  neutral: boolean;
  home: string | null;
  homeGames: number;
  homeType: VenueClass | null;
  batGames: number;
  balancedGames: number;
  bowlGames: number;
  breakdown?: Array<{
    venue: string;
    games: number;
    type: VenueClass | null;
    batIndex: number | null;
    batIndexMatches: number | null;
  }>;
}

// bat/bowl class → short pill label + color (bowl-friendly=green, balanced=amber, bat=red).
export const VENUE_CLASS_META: Record<VenueClass, { short: string; cls: string }> = {
  // Team-header classes are RELATIVE to the tour's other grounds (tourRelativeTypes), so the
  // wording says "leaning", not "friendly" — under D11 scoring bowlers out-earn batters at most
  // grounds, and the absolute fact lives in the venue modal ("Bowlers earn X% more here").
  bat_road: { short: "Bat-leaning", cls: "bg-red-600/80" },
  balanced: { short: "Typical", cls: "bg-amber-600/80" },
  bowl_friendly: { short: "Bowl-leaning", cls: "bg-emerald-600/80" },
};

// "Lord's, London" -> "Lord's"; "The Rose Bowl, Southampton" -> "The Rose Bowl".
export function shortVenue(canonical: string | null): string {
  if (!canonical) return "—";
  return canonical.split(",")[0].trim();
}

// IPL Best-of-12: top 12 are "Playing XII", rest are bench
export const PLAYING_XI_SIZE = 12;

// ── IPL Team Colors ────────────────────────────────────────────────

const IPL_COLORS: Record<string, string> = {
  CSK: "#FFC107",
  MI: "#004BA0",
  RCB: "#D32F2F",
  KKR: "#3A225D",
  DC: "#0078BC",
  SRH: "#FF822A",
  RR: "#EA1A85",
  PBKS: "#ED1B24",
  GT: "#1C3879",
  LSG: "#A72056",
};

// ── Configurable Price Slabs ──────────────────────────────────────

interface PriceSlab {
  min: number;
  color: string; // key into COLOR_PALETTE
}

// Colours listed by SALIENCE, GREEN FIRST — the user is tuned to GREEN = highest "most to bid"
// class. Intensity (dark-mode opacity) fades DOWN the ladder so the TOP band draws the most
// attention and the cheap bands recede — even the loud hues (amber/orange) are DIALLED DOWN here
// so they sit quietly on cheap tiers instead of stealing the eye. Keys kept backward-compatible
// with saved slab configs (localStorage 'auctionPriceSlabs'), so an existing green-top / amber+
// orange-cheap assignment now renders vivid-green-top → muted-orange-bottom with no remapping.
const COLOR_PALETTE: Record<string, {
  bgLight: string; bgDark: string;
  textLight: string; textDark: string;
  legendBg: string;
}> = {
  emerald: { bgLight: "bg-emerald-300", bgDark: "dark:bg-emerald-500/55", textLight: "text-emerald-900", textDark: "dark:text-emerald-50", legendBg: "bg-emerald-400 dark:bg-emerald-500/80" }, // 1 — GREEN, loudest / top bid
  violet:  { bgLight: "bg-violet-300",  bgDark: "dark:bg-violet-500/48",  textLight: "text-violet-900",  textDark: "dark:text-violet-50",  legendBg: "bg-violet-400 dark:bg-violet-500/75" },  // 2
  sky:     { bgLight: "bg-sky-300",     bgDark: "dark:bg-sky-500/42",     textLight: "text-sky-900",     textDark: "dark:text-sky-50",     legendBg: "bg-sky-400 dark:bg-sky-500/70" },        // 3
  fuchsia: { bgLight: "bg-fuchsia-300", bgDark: "dark:bg-fuchsia-500/37", textLight: "text-fuchsia-900", textDark: "dark:text-fuchsia-50", legendBg: "bg-fuchsia-400 dark:bg-fuchsia-500/65" }, // 4
  rose:    { bgLight: "bg-rose-300",    bgDark: "dark:bg-rose-500/33",    textLight: "text-rose-900",    textDark: "dark:text-rose-50",    legendBg: "bg-rose-400 dark:bg-rose-500/60" },      // 5
  teal:    { bgLight: "bg-teal-300",    bgDark: "dark:bg-teal-500/28",    textLight: "text-teal-900",    textDark: "dark:text-teal-50",    legendBg: "bg-teal-400 dark:bg-teal-500/55" },      // 6
  amber:   { bgLight: "bg-amber-200",   bgDark: "dark:bg-amber-500/20",   textLight: "text-amber-800",   textDark: "dark:text-amber-200",  legendBg: "bg-amber-300 dark:bg-amber-500/45" },    // 7 — muted (cheap)
  orange:  { bgLight: "bg-orange-200",  bgDark: "dark:bg-orange-500/16",  textLight: "text-orange-800",  textDark: "dark:text-orange-200", legendBg: "bg-orange-300 dark:bg-orange-500/40" },  // 8 — most muted (cheapest)
};

// Default bands (new auctions): GREEN top, fading down; cheap tiers stay muted.
const DEFAULT_SLABS: PriceSlab[] = [
  { min: 25, color: "emerald" },
  { min: 20, color: "violet" },
  { min: 15, color: "sky" },
  { min: 10, color: "fuchsia" },
  { min: 5,  color: "rose" },
];

// Module-level ref — synced from component state each render
let _activeSlabs: PriceSlab[] = DEFAULT_SLABS;

// ── Worth ramp: GOLD (top) → WHITE (base) ──────────────────────────
// A temperature scale, not a rainbow. Shade comes from the tier's RANK (positional), so it can't
// mis-map. Upper tiers are held DARK enough that the default light row-text stays readable — a
// gold→blue HUE swing gives a clear gradient without a lightness swing that would glow in dark
// mode. The base tier is a faint white tint (cheapest, near-neutral); its alpha is kept low so
// row text still reads over it. Edit PRICE_RAMP to retune (index 0 = top tier).
const PRICE_RAMP: string[] = [
  "rgba(245,158,11,0.66)",  // 1 gold — top worth, most premium
  "rgba(34,197,94,0.62)",   // 2 green — vivid & heavy, clearly the strongest of the green band
  "rgba(13,148,136,0.54)",  // 3 deep teal — darker/heavier than 4 (a light hue here would read weaker)
  "rgba(59,130,246,0.36)",  // 4 blue — lighter, recedes clearly below the teal above
  "rgba(129,140,248,0.24)", // 5 indigo (light)
  "rgba(255,255,255,0.16)", // 6 white — cheapest, faint near-neutral tint
];
const PRICE_BASE: string | null = null; // below the lowest tier → no fill (neutral cell)

// Expected games for display: whole numbers as-is, otherwise one decimal (10.5, 5.7).
function fmtGames(m: number): string {
  return Number.isInteger(m) ? String(m) : m.toFixed(1);
}

function priceRampHex(price: number): string | null {
  const sorted = [..._activeSlabs].sort((a, b) => b.min - a.min);
  for (let i = 0; i < sorted.length; i++) {
    if (price >= sorted[i].min) return PRICE_RAMP[Math.min(i, PRICE_RAMP.length - 1)];
  }
  return PRICE_BASE;
}

// Convert a #RRGGBB hex to an rgba() string at alpha `a` (for owner-colour tints).
export function hexA(hex: string, a: number): string {
  const h = hex.replace("#", "");
  if (h.length < 6) return hex;
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
}

// Inline background for an AVAILABLE player cell. Text stays the default light foreground — every
// ramp colour is dark enough for it (and the muted secondary text) to read. undefined = base tier.
export function rampStyle(price: number): { backgroundColor: string } | undefined {
  const hex = priceRampHex(price);
  return hex ? { backgroundColor: hex } : undefined;
}

export function getSlabLegend(slabs: PriceSlab[]) {
  const sorted = [...slabs].sort((a, b) => b.min - a.min);
  return sorted.map((s, i) => ({
    label: i === 0 ? `${s.min}+` : `${s.min}-${sorted[i - 1].min}`,
    hex: PRICE_RAMP[Math.min(i, PRICE_RAMP.length - 1)],
  }));
}

// Short role tag for the board cell.
export const ROLE_SHORT: Record<string, string> = { WK: "WK", BAT: "BAT", AR: "AR", BOWL: "BWL" };

// Bowling-type icon. PACE = comet ☄️ (right-arm) / horizontally mirrored (left-arm). SPIN = spiral
// 🌀 whose handedness shows the ball-turn: default = "clockwise" (off-spin / left-arm wrist-spin
// 'chinaman' — turns IN to a RH bat); mirrored = "anti-clockwise" (leg-spin / left-arm orthodox —
// turns AWAY). `mirror` is applied as a CSS scaleX(-1) at render.
function bowlInfo(style: string | null | undefined): { icon: string; mirror: boolean; title: string; pace: boolean } | null {
  if (!style) return null;
  const s = style.toLowerCase();
  const left = /left[\s-]?arm/.test(s) || /slow left/.test(s);
  if (/chinaman/.test(s) || (left && /wrist/.test(s)))
    return { icon: "🌀", mirror: false, title: "Left-arm wrist-spin (chinaman) — turns in to RH bat", pace: false };
  if (/orthodox/.test(s))
    return { icon: "🌀", mirror: true, title: "Left-arm orthodox (SLA) — turns away from RH bat", pace: false };
  if (/off/.test(s))
    return { icon: "🌀", mirror: false, title: "Off-spin — turns in to RH bat (clockwise)", pace: false };
  if (/leg/.test(s))
    return { icon: "🌀", mirror: true, title: "Leg-spin — turns away from RH bat (anti-clockwise)", pace: false };
  if (/fast|pace|medium|seam|quick/.test(s))
    return { icon: "☄️", mirror: left, title: (left ? "Left" : "Right") + "-arm pace", pace: true };
  return null;
}

// ── Main Page ──────────────────────────────────────────────────────

export default function AuctionPage() {
  const params = useParams();
  const auctionId = Number(params.id);

  const [data, setData] = useState<AuctionData | null>(null);
  const [loading, setLoading] = useState(true);
  // View: `null` = "user has not chosen", which resolves to Lineups on a phone and Grid on desktop.
  // The breakpoint comes from useMediaQuery (useSyncExternalStore) whose SERVER snapshot is false,
  // so SSR + hydration both render Grid and React swaps in the phone default afterwards — no
  // window read during render, no hydration mismatch, no setState-in-an-effect.
  const [view, setView] = useState<"grid" | "list" | "lineups" | null>(null);
  const isPhone = useMediaQuery("(max-width: 767px)");
  const activeView = view ?? (isPhone ? "lineups" : "grid");

  // Modal states
  const [selectedPlayerId, setSelectedPlayerId] = useState<number | null>(null);
  const [selectedVenue, setSelectedVenue] = useState<string | null>(null);
  const [sellPlayer, setSellPlayer] = useState<PoolPlayer | null>(null);
  const [showCalc, setShowCalc] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showIntel, setShowIntel] = useState(false);
  const [showAdvisor, setShowAdvisor] = useState(false);
  const [showAvailability, setShowAvailability] = useState(false);
  const [showLeaders, setShowLeaders] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showMoreNav, setShowMoreNav] = useState(false);

  // Price slab config
  const [priceSlabs, setPriceSlabs] = useState<PriceSlab[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("auctionPriceSlabs");
        if (saved) return JSON.parse(saved);
      } catch { /* ignore */ }
    }
    return DEFAULT_SLABS;
  });
  const [editingSlabs, setEditingSlabs] = useState(false);

  // Sync module-level ref so getPriceColor/getPriceTextColor use current config
  _activeSlabs = priceSlabs;

  const updateSlabs = (newSlabs: PriceSlab[]) => {
    setPriceSlabs(newSlabs);
    localStorage.setItem("auctionPriceSlabs", JSON.stringify(newSlabs));
  };

  // Masterlist search
  const [search, setSearch] = useState("");

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch(`/api/auction/${auctionId}`);
      const json = await res.json();
      setData(json);
    } catch (err) {
      console.error("Failed to fetch auction:", err);
    } finally {
      setLoading(false);
    }
  }, [auctionId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const toggleWatchlist = useCallback(async (playerId: number) => {
    const isWatched = data ? playerId in data.watchlist : false;
    if (isWatched) {
      await fetch(
        `/api/watchlist?auctionId=${auctionId}&playerId=${playerId}`,
        { method: "DELETE" }
      );
    } else {
      await fetch("/api/watchlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ auctionId, playerId }),
      });
    }
    fetchData();
  }, [auctionId, fetchData]);

  const handleUndo = useCallback(async (playerId: number) => {
    await fetch("/api/auction/undo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ auctionId, playerId }),
    });
    fetchData();
  }, [auctionId, fetchData]);

  const handleReorder = useCallback(async (team: string, playerOrder: number[]) => {
    await fetch("/api/pool/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ auctionId, iplTeam: team, playerOrder }),
    });
    // Refetch to get recalculated prices (squad position affects expected matches & pricing)
    fetchData();
  }, [auctionId, fetchData]);

  const handleRiskToggle = useCallback(async (poolId: number, currentNote: string | null) => {
    if (currentNote) {
      await fetch("/api/pool/update", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ poolId, risk_note: null }),
      });
    } else {
      const note = window.prompt(
        "Risk reason (e.g. foreign slot clash, injury prone, might be benched):"
      );
      if (note === null) return;
      await fetch("/api/pool/update", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ poolId, risk_note: note || "Risky" }),
      });
    }
    fetchData();
  }, [fetchData]);

  const handlePriceChange = async (poolId: number, newPrice: number) => {
    await fetch("/api/pool/update", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ poolId, val_expected: newPrice }),
    });
    fetchData();
  };

  // All hooks must be before early returns to satisfy Rules of Hooks
  const auction = data?.auction;
  const participants = data?.participants ?? [];
  const pool = data?.pool ?? [];
  const watchlist = data?.watchlist ?? {};
  const teamPitchBreakdown = data?.teamPitchBreakdown ?? {};
  const teamVenueSummary = data?.teamVenueSummary ?? null;
  const tourConsensus = data?.tourConsensus ?? null;
  const hasVenueView = data?.hasVenueView ?? false;
  const myParticipant = participants.find((p) => p.is_me);
  const myId = myParticipant?.id;

  // ── Dynamic pricing: market factor (memoized) ──
  const { marketFactor, getAdjustedPrice } = useMemo(() => {
    if (!auction) return { marketFactor: 1, getAdjustedPrice: (_p: PoolPlayer) => 0 };
    const totalRemainingPurse = participants.reduce((s, p) => s + p.remaining_purse, 0);
    const soldCount = pool.filter((p) => p.status === "SOLD").length;
    const totalSlots = auction.num_friends * auction.players_per_friend;
    const slotsRemaining = Math.max(1, totalSlots - soldCount);

    const availablePriced = pool
      .filter((p) => p.status === "AVAILABLE" && p.val_expected > 0)
      .sort((a, b) => b.val_expected - a.val_expected);
    const topN = availablePriced.slice(0, slotsRemaining);
    const sumTopNPrices = topN.reduce((s, p) => s + p.val_expected, 0);
    const mf = sumTopNPrices > 0 ? totalRemainingPurse / sumTopNPrices : 1;
    const clamped = Math.max(0.3, Math.min(2.0, mf));

    const getAdj = (p: PoolPlayer) => {
      if (p.val_expected <= 0) return 0;
      return Math.round(p.val_expected * clamped);
    };

    return { marketFactor: mf, getAdjustedPrice: getAdj };
  }, [pool, participants, auction]);

  // Group & sort players by IPL team (memoized)
  const sortedTeams = useMemo(() => {
    const teamGroups = new Map<string, PoolPlayer[]>();
    for (const p of pool) {
      const team = p.ipl_team || "Unknown";
      if (!teamGroups.has(team)) teamGroups.set(team, []);
      teamGroups.get(team)!.push(p);
    }
    for (const [, players] of teamGroups) {
      players.sort((a, b) => {
        const aXI = a.squad_number >= 1 && a.squad_number <= PLAYING_XI_SIZE;
        const bXI = b.squad_number >= 1 && b.squad_number <= PLAYING_XI_SIZE;
        if (aXI && !bXI) return -1;
        if (!aXI && bXI) return 1;
        if (aXI && bXI) return a.squad_number - b.squad_number;
        return (b.efppm || 0) - (a.efppm || 0);
      });
    }
    const teamOrder = ["CSK", "MI", "RCB", "KKR", "DC", "SRH", "RR", "PBKS", "GT", "LSG"];
    return [...teamGroups.entries()].sort(
      ([a], [b]) =>
        (teamOrder.indexOf(a) === -1 ? 99 : teamOrder.indexOf(a)) -
        (teamOrder.indexOf(b) === -1 ? 99 : teamOrder.indexOf(b))
    );
  }, [pool]);

  const getPlayerBg = useCallback((p: PoolPlayer): { cls: string; style?: { backgroundColor?: string; backgroundImage?: string } } => {
    if (p.status !== "SOLD" || !p.sold_to_participant) return { cls: "" };
    // My pick: solid DARK green + white text + ring — distinct from any worth-ramp green.
    if (p.sold_to_participant === myId) {
      return { cls: "text-white ring-1 ring-inset ring-green-400/60 font-medium", style: { backgroundColor: "#14532d" } };
    }
    // Opponent pick: a RIGHT ACCENT BAR (~25% of the row) in THAT owner's colour → reads "owned by
    // X" without a full-row wash that looks like a self-marked/watchlist highlight. The strip carries
    // a higher alpha than the old wash so the smaller area still reads. Uses backgroundImage so the
    // hover background-color still shows through the transparent left ¾. `to left` anchors the solid
    // stops to the RIGHT edge.
    const owner = participants.find((x) => x.id === p.sold_to_participant);
    const oc = owner ? owner.color : "#787878";
    return {
      cls: "",
      style: { backgroundImage: `linear-gradient(to left, ${hexA(oc, 0.72)} 0%, ${hexA(oc, 0.72)} 20%, ${hexA(oc, 0)} 27%)` },
    };
  }, [myId, participants]);

  const getWatchlistBorder = useCallback((playerId: number) => {
    if (playerId in watchlist) return "ring-2 ring-amber-500/60";
    return "";
  }, [watchlist]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">Loading auction...</p>
      </div>
    );
  }

  if (!data || !auction) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-red-500">Auction not found</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-background/95 backdrop-blur border-b border-border">
        {/* Row 1 — identity + live status */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 md:px-4 md:py-2.5">
          <a href="/" className="text-muted-foreground hover:text-foreground shrink-0 text-xl leading-none -mt-0.5 flex items-center justify-center w-8 h-8 -ml-1.5 md:w-auto md:h-auto md:ml-0" title="Back to home">&larr;</a>
          <div className="min-w-0">
            <h1 className="font-semibold text-base leading-tight truncate max-w-[52vw] md:max-w-[240px]">{auction.name}</h1>
            <div className="text-[11px] text-muted-foreground leading-tight truncate max-w-[52vw] md:max-w-[240px]">{auction.tournament_name}</div>
          </div>

          {/* Tour bat/bowl "general stats" chip — always visible; click for the venue breakdown */}
          {tourConsensus && tourConsensus.batFp != null && (() => {
            const { lean, marginPct, batFp, bowlFp, matches } = tourConsensus;
            const meta =
              lean === "bowling"
                ? { cls: "border-emerald-500/50 text-emerald-500", txt: `Bowlers +${marginPct}%`, emoji: "🎳" }
                : lean === "batting"
                ? { cls: "border-red-500/50 text-red-500", txt: `Batters +${marginPct}%`, emoji: "🏏" }
                : { cls: "border-amber-500/50 text-amber-500", txt: "Balanced", emoji: "⚖️" };
            const clickable = hasVenueView;
            return (
              <button
                type="button"
                disabled={!clickable}
                onClick={() => clickable && setSelectedVenue("__ALL__")}
                title={`Tour lean (${tourConsensus.formats.join("+")} history, ${matches} matches): bat ${batFp} vs bowl ${bowlFp} avg fantasy pts.${clickable ? " Click for the venue breakdown." : ""}`}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-2 min-h-[40px] md:py-1 md:min-h-0 text-xs font-medium ${meta.cls} ${clickable ? "hover:bg-foreground/5 cursor-pointer" : "cursor-default"}`}
              >
                <span aria-hidden>{meta.emoji}</span>
                <span className="opacity-70">Tour lean:</span> {meta.txt}
              </button>
            );
          })()}

          <div className="hidden md:block flex-1" />

          {/* Purse — the live-critical info, given more weight.
              Phone: one full-width row that scrolls sideways inside itself, so a 6-friend
              auction can't stack six chips and push the board off-screen. */}
          {/* On a phone in Lineups the wallet legend inside the board already shows every purse AND
              doubles as the colour key, so this strip would be the same numbers twice — and the fold
              is exactly what the XI needs. Desktop keeps it. */}
          <div className={`${activeView === "lineups" ? "hidden md:flex" : "flex"} items-center gap-1.5 w-full order-last overflow-x-auto md:w-auto md:order-none md:flex-wrap md:overflow-visible`}>
            {participants.map((p) => {
              const pct = p.purse > 0 ? Math.max(0, Math.min(1, p.remaining_purse / p.purse)) : 0;
              const low = pct < 0.2;
              return (
                <div
                  key={p.id}
                  className={`flex shrink-0 items-center gap-1.5 pl-2 pr-2.5 py-1.5 md:py-1 rounded-lg border bg-card ${low ? "border-red-500/60" : "border-border"}`}
                  title={`${p.short_name}: ${p.remaining_purse.toFixed(1)} of ${p.purse} left`}
                >
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                  <span className="text-xs font-medium">{p.short_name}</span>
                  <span className={`text-sm font-semibold tabular-nums ${low ? "text-red-500" : ""}`}>{p.remaining_purse.toFixed(1)}</span>
                  <span className="text-[10px] text-muted-foreground tabular-nums">/{p.purse}</span>
                </div>
              );
            })}
          </div>

          {/* Market factor badge */}
          <div className={`text-xs px-2 py-1 rounded-full border ${marketFactor > 1.05 ? "border-green-500 text-green-600 dark:text-green-400" : marketFactor < 0.95 ? "border-red-500 text-red-600 dark:text-red-400" : "border-border text-muted-foreground"}`}
            title={`Market factor: prices ${marketFactor > 1 ? "inflated" : "discounted"} by ${((marketFactor - 1) * 100).toFixed(0)}% based on remaining purse vs top player values`}
          >
            Mkt {marketFactor.toFixed(2)}x
          </div>
        </div>{/* end Row 1 */}

        {/* Row 2 — controls.
            On a phone in Lineups every child of this row has moved to the bottom bar, so the row
            itself would render as an empty band holding just the settings and theme icons — a whole
            row of a fold that exists to show eleven players. Collapse it and put those two icons in
            the bottom bar's More sheet instead. */}
        <div className={`${activeView === "lineups" ? "hidden md:flex" : "flex"} flex-wrap items-center gap-2 px-3 py-1.5 md:px-4 border-t border-border/60`}>
          {/* Price tiers — click to edit.
              Hidden on a phone in Lineups: those bands colour the Grid/Masterlist cards by price,
              but in Lineups colour means OWNERSHIP, so showing a second colour scale next to it is
              actively misleading as well as costing a row of the fold. */}
          <div className={`relative ${activeView === "lineups" ? "hidden md:block" : ""}`}>
            <div
              className="flex flex-wrap items-center gap-1 cursor-pointer min-h-[40px] md:flex-nowrap md:min-h-0"
              onClick={() => setEditingSlabs((v) => !v)}
              title="Click to edit price tiers"
            >
              {getSlabLegend(priceSlabs).map((s) => (
                <div key={s.label} style={{ backgroundColor: s.hex }} className="text-[9px] px-1.5 py-0.5 rounded text-white/90">
                  {s.label}
                </div>
              ))}
              <span className="text-[9px] text-muted-foreground/50 ml-0.5">✎</span>
            </div>
            {editingSlabs && (
              <SlabEditor
                slabs={priceSlabs}
                onChange={updateSlabs}
                onClose={() => setEditingSlabs(false)}
              />
            )}
          </div>

          {/* View toggle — desktop only; on a phone this lives in the bottom bar. */}
          <div className="hidden md:flex rounded-lg border border-border overflow-hidden">
            <button
              onClick={() => setView("grid")}
              className={`px-3 py-1.5 text-sm min-h-[40px] md:min-h-0 ${
                activeView === "grid"
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-muted"
              }`}
            >
              Grid
            </button>
            <button
              onClick={() => setView("lineups")}
              className={`px-3 py-1.5 text-sm min-h-[40px] md:min-h-0 border-l border-border ${
                activeView === "lineups"
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-muted"
              }`}
            >
              Lineups
            </button>
            <button
              onClick={() => setView("list")}
              className={`px-3 py-1.5 text-sm min-h-[40px] md:min-h-0 border-l border-border ${
                activeView === "list"
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-muted"
              }`}
            >
              Masterlist
            </button>
          </div>

          <div className="hidden md:block flex-1" />

          {/* Panel toggles — grouped, secondary (segmented control) */}
          <div className="hidden md:flex flex-wrap items-center gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5 md:flex-nowrap">
            <HeaderToggle active={showCalc} onClick={() => setShowCalc((v) => !v)}>Calc</HeaderToggle>
            <HeaderToggle active={showIntel} onClick={() => setShowIntel((v) => !v)}>Intel</HeaderToggle>
            <HeaderToggle active={showAvailability} onClick={() => setShowAvailability((v) => !v)} alert={pool.some((p) => p.availability && p.availability !== "FIT")}>Availability</HeaderToggle>
            <HeaderToggle active={showLeaders} onClick={() => setShowLeaders((v) => !v)}>Leaders</HeaderToggle>
            <HeaderToggle active={showAdvisor} onClick={() => setShowAdvisor((v) => !v)}>Advisor</HeaderToggle>
          </div>

          {/* Primary action */}
          <button
            onClick={() => setShowChat((v) => !v)}
            className={`hidden md:block px-3 py-1.5 text-sm rounded-lg font-medium transition-colors min-h-[40px] md:min-h-0 ${showChat ? "bg-primary text-primary-foreground" : "bg-foreground/90 text-background hover:bg-foreground"}`}
          >
            Quick Sell
          </button>

          {/* Utilities */}
          <div className="flex items-center gap-1 pl-2 ml-auto md:ml-0.5 border-l border-border">
            <button
              onClick={() => setShowSettings((v) => !v)}
              className={`w-10 h-10 md:w-8 md:h-8 flex items-center justify-center rounded-lg text-base transition-colors ${showSettings ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
              title="Settings"
            >
              ⚙
            </button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {editingSlabs && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/40 p-4 pt-24"
          onClick={() => setEditingSlabs(false)}
        >
          <div className="relative mx-auto w-64 max-w-full" onClick={(e) => e.stopPropagation()}>
            <SlabEditor
              slabs={priceSlabs}
              onChange={updateSlabs}
              onClose={() => setEditingSlabs(false)}
            />
          </div>
        </div>
      )}

      {/* ── Mobile bottom nav ──────────────────────────────────────────
          On a phone the header's toolbars (view toggle, panel toggles, Quick Sell) are hidden and
          live down here instead. They were costing ~3 rows of a screen whose whole job is showing an
          XI in one fold. Thumb-reachable, and Quick Sell — the only write action — never costs a tab
          switch. Desktop keeps the header exactly as it was. */}
      <div className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
        {showMoreNav && (
          <div className="grid grid-cols-3 gap-1 p-2 border-b border-border">
            {([
              ["Calc", showCalc, () => setShowCalc((v) => !v), false],
              ["Intel", showIntel, () => setShowIntel((v) => !v), false],
              ["Availability", showAvailability, () => setShowAvailability((v) => !v),
                pool.some((p) => p.availability && p.availability !== "FIT")],
              ["Leaders", showLeaders, () => setShowLeaders((v) => !v), false],
              ["Advisor", showAdvisor, () => setShowAdvisor((v) => !v), false],
              ["Settings", showSettings, () => setShowSettings((v) => !v), false],
            ] as [string, boolean, () => void, boolean][]).map(([label, active, toggle, alert]) => (
              <button
                key={label}
                onClick={() => { toggle(); setShowMoreNav(false); }}
                className={`relative min-h-[42px] rounded-lg px-2 text-xs font-medium transition-colors ${
                  active ? "bg-primary text-primary-foreground" : "bg-muted/60 hover:bg-muted"
                }`}
              >
                {label}
                {alert && <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-red-500" />}
              </button>
            ))}
            {/* Row 2 is collapsed on a phone, so the theme toggle lives here rather than nowhere. */}
            <div className="min-h-[42px] flex items-center justify-center rounded-lg bg-muted/60">
              <ThemeToggle />
            </div>
          </div>
        )}
        <div className="grid grid-cols-5">
          {([
            ["Lineups", activeView === "lineups", () => { setView("lineups"); setShowMoreNav(false); }],
            ["Grid", activeView === "grid", () => { setView("grid"); setShowMoreNav(false); }],
            ["List", activeView === "list", () => { setView("list"); setShowMoreNav(false); }],
          ] as [string, boolean, () => void][]).map(([label, active, go]) => (
            <button
              key={label}
              onClick={go}
              className={`min-h-[52px] text-[11px] font-semibold transition-colors ${
                active
                  ? "text-primary shadow-[inset_0_2px_0_var(--color-primary)]"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
          <button
            onClick={() => setShowMoreNav((v) => !v)}
            className={`relative min-h-[52px] text-[11px] font-semibold transition-colors ${
              showMoreNav ? "text-primary" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            More
            {pool.some((p) => p.availability && p.availability !== "FIT") && !showMoreNav && (
              <span className="absolute top-2.5 right-1/4 w-1.5 h-1.5 rounded-full bg-red-500" />
            )}
          </button>
          <button
            onClick={() => { setShowChat((v) => !v); setShowMoreNav(false); }}
            className={`min-h-[52px] text-[11px] font-bold transition-colors ${
              showChat ? "bg-primary text-primary-foreground" : "bg-foreground/90 text-background"
            }`}
          >
            Sell
          </button>
        </div>
      </div>

      {/* Auction Settings Panel */}
      {showSettings && (
        <AuctionSettings
          auction={auction}
          auctionId={auctionId}
          onUpdate={fetchData}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Auction Intelligence Panel */}
      {showIntel && (
        <AuctionIntel
          pool={pool}
          participants={participants}
          myId={myId}
          pursePerFriend={auction.purse_per_friend}
          playersPerFriend={auction.players_per_friend}
          getAdjustedPrice={getAdjustedPrice}
        />
      )}

      {/* Availability Panel */}
      {showAvailability && (
        <AvailabilityPanel pool={pool} onUpdate={fetchData} />
      )}

      {/* Budget Planner — docked under the header (persistent strip, never overlays the board) */}
      {showCalc && (
        <BudgetCalculator
          auctionId={auction.id}
          purse={auction.purse_per_friend}
          playersPerFriend={auction.players_per_friend}
          boughtPlayers={pool.filter((p) => p.status === "SOLD" && p.sold_to_participant === myId)}
        />
      )}

      {/* Points Leaders — per-season leaderboard of squad players (pick aid) */}
      {showLeaders && <PointsLeadersPanel tournamentId={auction.tournament_id} />}

      {/* Content — pb clears the fixed mobile bottom nav so the last row is never trapped under it. */}
      <div className="flex pb-16 md:pb-0">
        <div className="flex-1 min-w-0">
          {activeView === "grid" ? (
            <SquadGrid
              sortedTeams={sortedTeams}
              watchlist={watchlist}
              myId={myId}
              participants={participants}
              auctionId={auctionId}
              getPlayerBg={getPlayerBg}
              getWatchlistBorder={getWatchlistBorder}
              onPlayerClick={setSelectedPlayerId}
              onSellClick={setSellPlayer}
              onWatchlistToggle={toggleWatchlist}
              onUndo={handleUndo}
              onReorder={handleReorder}
              onPriceChange={handlePriceChange}
              onRiskToggle={handleRiskToggle}
              getAdjustedPrice={getAdjustedPrice}
              marketFactor={marketFactor}
              teamPitchBreakdown={teamPitchBreakdown}
              teamVenueSummary={teamVenueSummary}
              onVenueClick={setSelectedVenue}
            />
          ) : activeView === "lineups" ? (
            <LineupsBoard
              getAdjustedPrice={getAdjustedPrice}
              slabLegend={getSlabLegend(priceSlabs)}
              onEditSlabs={() => setEditingSlabs(true)}
              sortedTeams={sortedTeams}
              participants={participants}
              myId={myId}
              teamVenueSummary={teamVenueSummary}
              onPlayerClick={setSelectedPlayerId}
              onVenueClick={setSelectedVenue}
            />
          ) : (
            <Masterlist
              pool={pool}
              search={search}
              onSearchChange={setSearch}
              watchlist={watchlist}
              myId={myId}
              participants={participants}
              getPlayerBg={getPlayerBg}
              onPlayerClick={setSelectedPlayerId}
              onSellClick={setSellPlayer}
              onWatchlistToggle={toggleWatchlist}
              onPriceChange={handlePriceChange}
              onRiskToggle={handleRiskToggle}
              getAdjustedPrice={getAdjustedPrice}
              marketFactor={marketFactor}
            />
          )}
        </div>
      </div>

      {/* Player Detail Modal */}
      {selectedPlayerId && (() => {
        const sp = pool.find((p) => p.player_id === selectedPlayerId);
        return (
          <PlayerDetailModal
            playerId={selectedPlayerId}
            onClose={() => setSelectedPlayerId(null)}
            tour={auction?.tournament_name}
            riskNote={sp?.risk_note}
            poolId={sp?.pool_id}
            playerStatus={sp?.status}
            isWatched={sp ? sp.player_id in watchlist : false}
            onRiskToggle={handleRiskToggle}
            onSell={sp?.status === "AVAILABLE" ? () => { setSelectedPlayerId(null); setSellPlayer(sp); } : undefined}
            onUndo={sp?.status === "SOLD" ? () => { handleUndo(sp.player_id); setSelectedPlayerId(null); } : undefined}
            onWatchlist={sp ? () => toggleWatchlist(sp.player_id) : undefined}
          />
        );
      })()}

      {/* Venue Detail Modal */}
      {selectedVenue !== null && auction && (
        <VenueDetailModal
          tour={auction.tournament_name}
          initialVenue={selectedVenue === "__ALL__" ? null : selectedVenue}
          onClose={() => setSelectedVenue(null)}
        />
      )}

      {/* Floating panels — Quick Sell + AI Advisor.
          Desktop is untouched: each panel is its own fixed box pinned bottom-right / bottom-left.
          On a phone those fixed pixel widths overflow the screen and cover each other, so both
          share ONE bottom-sheet stack that is capped to 70vh (the board stays visible above it)
          and splits the space when both are open. `md:contents` dissolves this wrapper from `md:`
          up so each panel falls back to its own fixed positioning. */}
      {(showChat || showAdvisor) && (
        <div className="fixed inset-x-0 bottom-0 z-50 flex h-[70vh] flex-col gap-1 md:contents">
          {showChat && (
            <QuickSellChat auctionId={auctionId} onSold={fetchData} onClose={() => setShowChat(false)} />
          )}

          {showAdvisor && (
            <AuctionAdvisor
              pool={pool}
              participants={participants}
              myId={myId}
              marketFactor={marketFactor}
              getAdjustedPrice={getAdjustedPrice}
              pursePerFriend={auction.purse_per_friend}
              playersPerFriend={auction.players_per_friend}
              watchlist={watchlist}
              teamPitchBreakdown={teamPitchBreakdown}
              onClose={() => setShowAdvisor(false)}
            />
          )}
        </div>
      )}

      {/* Sell Dialog */}
      {sellPlayer && (
        <SellDialog
          open={!!sellPlayer}
          onClose={() => setSellPlayer(null)}
          playerName={sellPlayer.name}
          playerId={sellPlayer.player_id}
          basePrice={sellPlayer.base_price}
          auctionId={auctionId}
          participants={participants}
          onSold={fetchData}
        />
      )}
    </div>
  );
}

// ── Squad Grid Component (with drag & drop) ───────────────────────

function SquadGrid({
  sortedTeams,
  watchlist,
  myId,
  participants,
  auctionId,
  getPlayerBg,
  getWatchlistBorder,
  onPlayerClick,
  onSellClick,
  onWatchlistToggle,
  onUndo,
  onReorder,
  onPriceChange,
  onRiskToggle,
  getAdjustedPrice,
  marketFactor,
  teamPitchBreakdown,
  teamVenueSummary,
  onVenueClick,
}: {
  sortedTeams: [string, PoolPlayer[]][];
  watchlist: Record<number, unknown>;
  myId: number | undefined;
  participants: Participant[];
  auctionId: number;
  getPlayerBg: (p: PoolPlayer) => { cls: string; style?: { backgroundColor?: string; backgroundImage?: string } };
  getWatchlistBorder: (id: number) => string;
  onPlayerClick: (id: number) => void;
  onSellClick: (p: PoolPlayer) => void;
  onWatchlistToggle: (id: number) => void;
  onUndo: (id: number) => void;
  onReorder: (team: string, playerOrder: number[]) => void;
  onPriceChange: (poolId: number, price: number) => void;
  onRiskToggle: (poolId: number, currentNote: string | null) => void;
  getAdjustedPrice: (p: PoolPlayer) => number;
  marketFactor: number;
  teamPitchBreakdown: Record<string, { F: number; B: number; T: number }>;
  teamVenueSummary: Record<string, TeamVenueSummary> | null;
  onVenueClick: (canonical: string) => void;
}) {
  return (
    // Desktop: one long horizontal track of fixed-width team columns, scrolling inside THIS box.
    // Phone: the same columns stack vertically full-width (the track's min-width is applied only
    // from `md:` up, via the --board-min-w custom property) so the page never scrolls sideways.
    <div className="overflow-x-auto p-3 md:p-4">
      <div
        className="flex flex-col gap-3 md:flex-row md:min-w-[var(--board-min-w)]"
        style={{ "--board-min-w": `${sortedTeams.length * 220}px` } as CSSProperties}
      >
        {sortedTeams.map(([team, players]) => (
          <TeamColumn
            key={team}
            team={team}
            players={players}
            watchlist={watchlist}
            myId={myId}
            getPlayerBg={getPlayerBg}
            getWatchlistBorder={getWatchlistBorder}
            onPlayerClick={onPlayerClick}
            onSellClick={onSellClick}
            onWatchlistToggle={onWatchlistToggle}
            onUndo={onUndo}
            onReorder={(order) => onReorder(team, order)}
            onPriceChange={onPriceChange}
            onRiskToggle={onRiskToggle}
            getAdjustedPrice={getAdjustedPrice}
            marketFactor={marketFactor}
            pitchBreakdown={teamPitchBreakdown[team]}
            venueSummary={teamVenueSummary?.[team]}
            onVenueClick={onVenueClick}
          />
        ))}
      </div>
    </div>
  );
}

// ── Sortable Team Column ───────────────────────────────────────────

function TeamColumn({
  team,
  players: initialPlayers,
  watchlist,
  myId,
  getPlayerBg,
  getWatchlistBorder,
  onPlayerClick,
  onSellClick,
  onWatchlistToggle,
  onUndo,
  onReorder,
  onPriceChange,
  onRiskToggle,
  getAdjustedPrice,
  marketFactor,
  pitchBreakdown,
  venueSummary,
  onVenueClick,
}: {
  team: string;
  players: PoolPlayer[];
  watchlist: Record<number, unknown>;
  myId: number | undefined;
  getPlayerBg: (p: PoolPlayer) => { cls: string; style?: { backgroundColor?: string; backgroundImage?: string } };
  getWatchlistBorder: (id: number) => string;
  onPlayerClick: (id: number) => void;
  onSellClick: (p: PoolPlayer) => void;
  onWatchlistToggle: (id: number) => void;
  onUndo: (id: number) => void;
  onReorder: (playerOrder: number[]) => void;
  onPriceChange: (poolId: number, price: number) => void;
  onRiskToggle: (poolId: number, currentNote: string | null) => void;
  getAdjustedPrice: (p: PoolPlayer) => number;
  marketFactor: number;
  pitchBreakdown?: { F: number; B: number; T: number };
  venueSummary?: TeamVenueSummary;
  onVenueClick?: (canonical: string) => void;
}) {
  const [players, setPlayers] = useState(initialPlayers);
  // Phone-only: the columns are stacked, so let a team be folded away to shorten the scroll.
  // Never applied from `md:` up — the desktop board always shows every column in full.
  const [collapsed, setCollapsed] = useState(false);

  // Sync with parent when data refreshes
  useEffect(() => {
    setPlayers(initialPlayers);
  }, [initialPlayers]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = players.findIndex(
      (p) => String(p.player_id) === String(active.id)
    );
    const newIndex = players.findIndex(
      (p) => String(p.player_id) === String(over.id)
    );

    if (oldIndex === -1 || newIndex === -1) return;

    const newOrder = arrayMove(players, oldIndex, newIndex);
    // Update squad numbers: 1-based
    const renumbered = newOrder.map((p, i) => ({
      ...p,
      squad_number: i + 1,
    }));
    setPlayers(renumbered);

    // Persist to backend
    onReorder(renumbered.map((p) => p.player_id));
  };

  const playerIds = players.map((p) => String(p.player_id));
  const overseasInXII = players.filter((p, i) => i < PLAYING_XI_SIZE && p.is_overseas).length;

  return (
    <div className="flex-shrink-0 w-full md:w-[210px]">
      {/* Team Header. pr-12 below md reserves the fold button's column so it can never sit on
          top of the venue chip underneath it; md:px-3 restores the original desktop padding. */}
      <div
        className={`relative rounded-t-lg pl-3 pr-12 py-2 md:px-3 text-white font-bold text-center text-sm ${collapsed ? "rounded-b-lg md:rounded-b-none" : ""}`}
        style={{ backgroundColor: IPL_COLORS[team] || "#555" }}
      >
        {/* Fold/unfold this team — phone only (see `collapsed` above) */}
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="md:hidden absolute right-1 top-1 w-9 h-9 flex items-center justify-center rounded text-white/80 hover:bg-black/20 text-xs font-normal"
          aria-expanded={!collapsed}
          title={collapsed ? `Show ${team} players` : `Hide ${team} players`}
        >
          {collapsed ? "▼" : "▲"}
        </button>
        <div>
          {team}
          {!venueSummary && pitchBreakdown && (pitchBreakdown.F + pitchBreakdown.B + pitchBreakdown.T) > 0 ? (
            <span className="ml-1 font-normal text-xs opacity-80" title="Flat / Balanced / Tricky pitches">
              ({pitchBreakdown.F}F+{pitchBreakdown.B}B+{pitchBreakdown.T}T)
            </span>
          ) : (
            <span className="ml-1 font-normal text-xs opacity-80">
              ({players.length})
            </span>
          )}
          <span className={`ml-1 text-[10px] font-normal ${overseasInXII > 4 ? "bg-red-600 px-1 rounded" : "opacity-80"}`}
            title={`${overseasInXII}/4 overseas in Playing XII`}>
            ✈{overseasInXII}/4
          </span>
        </div>
        {venueSummary && (() => {
          // null when nothing on this team's schedule has a usable sample (e.g. an all-new ground):
          // show no class rather than the old all-zero fallthrough to "bowl_friendly".
          const counted = venueSummary.bowlGames + venueSummary.batGames + venueSummary.balancedGames;
          const dominant: VenueClass | null =
            venueSummary.homeType ??
            (counted === 0
              ? null
              : venueSummary.bowlGames >= venueSummary.batGames && venueSummary.bowlGames >= venueSummary.balancedGames
              ? "bowl_friendly"
              : venueSummary.batGames >= venueSummary.balancedGames
              ? "bat_road"
              : "balanced");
          const meta = dominant ? VENUE_CLASS_META[dominant] : null;
          return (
            <button
              type="button"
              onClick={() => onVenueClick?.(venueSummary.home ?? "__ALL__")}
              title="Venue conditions — click for the full breakdown (bat/bowl + curated spin/pace read)"
              className="mt-1 w-full flex items-center justify-center gap-1 rounded bg-black/25 hover:bg-black/40 transition-colors px-1.5 py-0.5 text-[10px] font-normal"
            >
              <span aria-hidden>🏟</span>
              {venueSummary.neutral ? (
                <span className="truncate">Neutral · {venueSummary.bowlGames + venueSummary.balancedGames + venueSummary.batGames}g</span>
              ) : (
                <span className="truncate">
                  {shortVenue(venueSummary.home)} · {venueSummary.homeGames}g home
                </span>
              )}
              {meta && <span className={`shrink-0 rounded px-1 leading-tight ${meta.cls}`}>{meta.short}</span>}
            </button>
          );
        })()}
        {/* Venue MIX — how many of this team's games fall on each kind of ground.
            Ba = bat-friendly, Bo = bowl-friendly, Ne = neutral/balanced. Classes come from the
            measured Bat Index (batting-FP / bowling-FP per ground), reporting only — venue does
            not affect any price. */}
        {venueSummary && (venueSummary.batGames + venueSummary.balancedGames + venueSummary.bowlGames) > 0 && (
          <div
            className="mt-0.5 w-full flex items-center justify-center gap-1.5 text-[10px] leading-tight"
            title={(() => {
              // Ground-by-ground detail: how many games where, and that ground's Bat Index.
              const rows = (venueSummary.breakdown ?? []).map((b) => {
                const cls = b.type === "bat_road" ? "Ba" : b.type === "bowl_friendly" ? "Bo" : b.type === "balanced" ? "Ne" : "not counted";
                const idx = b.batIndex != null ? b.batIndex.toFixed(3) : "no sample";
                const n = b.batIndexMatches != null ? ` from ${b.batIndexMatches}m` : "";
                return `${b.games}g  ${shortVenue(b.venue)} — ${idx} ${cls}${n}`;
              });
              return [
                "Games by ground, with each ground's Bat Index",
                ...rows,
                "",
                "Bat Index = batting-FP / bowling-FP at that ground.",
                "Classes compare each ground with the OTHER grounds in this tour (±3% of their median).",
                "Ba = bat-leaning · Bo = bowl-leaning · Ne = typical. Grounds with no usable sample aren't counted.",
                "Reporting only — venue does not affect any price.",
              ].join("\n");
            })()}
          >
            {/* Colours MUST track VENUE_CLASS_META (bat = red, balanced = amber, bowl = emerald),
                which is what the class pill directly above uses. These were inverted — a team with a
                green "Bowl-friendly" pill showed its Bo count in red, in the same header. */}
            <span className={venueSummary.batGames ? "text-rose-300" : "text-white/35"}>
              {venueSummary.batGames} Ba
            </span>
            <span className="text-white/25">·</span>
            <span className={venueSummary.bowlGames ? "text-emerald-300" : "text-white/35"}>
              {venueSummary.bowlGames} Bo
            </span>
            <span className="text-white/25">·</span>
            <span className={venueSummary.balancedGames ? "text-amber-300" : "text-white/35"}>
              {venueSummary.balancedGames} Ne
            </span>
          </div>
        )}
      </div>

      {/* Players — sortable */}
      <div className={`border border-t-0 border-border rounded-b-lg bg-card ${collapsed ? "hidden md:block" : ""}`}>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={playerIds}
            strategy={verticalListSortingStrategy}
          >
            {players.map((p, idx) => (
              <SortablePlayerCard
                key={p.player_id}
                player={p}
                index={idx}
                totalPlayers={players.length}
                bgClass={getPlayerBg(p).cls}
                soldStyle={getPlayerBg(p).style}
                watchlistClass={getWatchlistBorder(p.player_id)}
                isWatched={p.player_id in watchlist}
                isMine={p.status === "SOLD" && p.sold_to_participant === myId}
                onTap={() => onPlayerClick(p.player_id)}
                onSell={() => onSellClick(p)}
                onWatchlist={() => onWatchlistToggle(p.player_id)}
                onUndo={() => onUndo(p.player_id)}
                onPriceChange={(price) => onPriceChange(p.pool_id, price)}
                onRiskToggle={() => onRiskToggle(p.pool_id, p.risk_note)}
                adjustedPrice={getAdjustedPrice(p)}
                marketFactor={marketFactor}
              />
            ))}
          </SortableContext>
        </DndContext>
      </div>
    </div>
  );
}

// ── Sortable Player Card ───────────────────────────────────────────

function SortablePlayerCard({
  player: p,
  index,
  totalPlayers,
  bgClass,
  soldStyle,
  watchlistClass,
  isWatched,
  isMine,
  onTap,
  onSell,
  onWatchlist,
  onUndo,
  onPriceChange,
  onRiskToggle,
  adjustedPrice,
  marketFactor,
}: {
  player: PoolPlayer;
  index: number;
  totalPlayers: number;
  bgClass: string;
  soldStyle?: { backgroundColor?: string; backgroundImage?: string };
  watchlistClass: string;
  isWatched: boolean;
  isMine: boolean;
  onTap: () => void;
  onSell: () => void;
  onWatchlist: () => void;
  onUndo: () => void;
  onPriceChange: (price: number) => void;
  onRiskToggle: () => void;
  adjustedPrice: number;
  marketFactor: number;
}) {
  const [editingPrice, setEditingPrice] = useState(false);
  const [priceInput, setPriceInput] = useState("");
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: String(p.player_id) });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 50 : undefined,
  };

  const showBenchSeparator = index === PLAYING_XI_SIZE && totalPlayers > PLAYING_XI_SIZE;
  const sqNum = index + 1;
  const rStyle = !bgClass && p.status === "AVAILABLE" && adjustedPrice > 0 ? rampStyle(adjustedPrice) : undefined;
  // Show the base (OG) price in brackets whenever the market-adjusted price actually differs from it.
  const showBaseDiff = p.val_expected > 0 && Math.abs(adjustedPrice - p.val_expected) >= 0.05;
  const bowl = bowlInfo(p.bowl_style);

  return (
    <>
      {showBenchSeparator && (
        <div className="text-center text-[10px] text-muted-foreground py-1 border-t border-dashed border-border">
          BENCH
        </div>
      )}
      <div
        ref={setNodeRef}
        style={{ ...style, ...(soldStyle || rStyle || {}) }}
        className={`group px-2 py-2 md:py-1.5 border-b border-border last:border-b-0 hover:bg-muted/30 transition-colors ${bgClass} ${watchlistClass} ${
          isDragging ? "shadow-lg bg-card" : ""
        }`}
      >
        <div className="flex items-start gap-1">
          {/* Drag handle */}
          <button
            {...attributes}
            {...listeners}
            className="text-muted-foreground/40 hover:text-muted-foreground cursor-grab active:cursor-grabbing mt-0.5 touch-none"
            title="Drag to reorder"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor">
              <circle cx="3" cy="2" r="1" />
              <circle cx="7" cy="2" r="1" />
              <circle cx="3" cy="5" r="1" />
              <circle cx="7" cy="5" r="1" />
              <circle cx="3" cy="8" r="1" />
              <circle cx="7" cy="8" r="1" />
            </svg>
          </button>

          {/* Watchlist star */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onWatchlist();
            }}
            className={`text-base leading-none px-1 py-0.5 md:px-0 md:py-0 md:text-xs mt-0.5 ${
              isWatched
                ? "text-amber-400"
                : "text-muted-foreground/40 hover:text-amber-400"
            }`}
            title={isWatched ? "Remove from watchlist" : "Add to watchlist"}
          >
            {isWatched ? "\u2605" : "\u2606"}
          </button>

          {/* Player info — click opens detail */}
          <div className="flex-1 min-w-0 cursor-pointer" onClick={onTap}>
            {/* Row 1: Name (full width at rest, truncated on hover to fit actions) */}
            <div className="flex items-center gap-1">
              <span className={`text-[10px] w-3 shrink-0 ${isMine ? "text-white/70" : "text-muted-foreground/60"}`}>
                {sqNum}
              </span>
              <span className={`text-xs font-medium ${
                p.status === "SOLD"
                  ? isMine
                    ? "text-white font-bold"
                    : "line-through text-muted-foreground"
                  : ""
              }`}>{p.name}</span>
              <span className="shrink-0 text-[8px] font-semibold px-1 rounded bg-foreground/10 text-foreground/70 leading-none" title={`Role: ${p.role}`}>{ROLE_SHORT[p.role] ?? p.role}</span>
              {bowl && p.role !== "BAT" && p.role !== "WK" && (
                <span className="shrink-0 text-xs leading-none" style={{ display: "inline-block", transform: bowl.mirror ? "scaleX(-1)" : undefined }} title={`${bowl.title}${p.bowl_style ? " · " + p.bowl_style.replace(/\[\[|\]\]/g, "") : ""}`}>{bowl.icon}</span>
              )}
              {p.is_overseas ? (
                <span className={`text-lg shrink-0 leading-none ${isMine ? "text-yellow-300" : "text-blue-400"}`} title="Overseas">✈</span>
              ) : null}
              {p.risk_note && (
                <span className="text-[9px] shrink-0 text-red-500" title={p.risk_note}>⚠</span>
              )}
            </div>
            {/* Row 2: EFPPM + Price — shown for AVAILABLE **and** SOLD (keeps row height + always
                shows EFPPM). Sold shows the price it went for; secondary text uses opacity so it
                stays readable on any cell colour. */}
            {/* Row 2: batting position + EFPPM + price (left); sell/risk/undo actions (right, on hover) */}
            <div className="flex items-center gap-1 ml-4 min-h-[15px]">
              {p.efppm > 0 && (
                <span className="text-[9px] opacity-70">{p.efppm.toFixed(0)} FP</span>
              )}
              {p.efppm > 0 && p.exp_matches != null && (
                <span
                  className="text-[9px] opacity-70 whitespace-nowrap"
                  title={`${p.efppm.toFixed(0)} points a game × ${fmtGames(p.exp_matches)} expected games = ${Math.round(p.efppm * p.exp_matches)} tour points (the tour total is what best-N counts)`}
                >
                  · {fmtGames(p.exp_matches)}g · {Math.round(p.efppm * p.exp_matches)}
                </span>
              )}
              {p.status === "SOLD" && (
                <span className="text-xs font-bold" title="Sold price">
                  {p.sold_price != null ? p.sold_price.toFixed(1) : "—"}
                </span>
              )}
              {p.status !== "SOLD" && adjustedPrice > 0 && !editingPrice && (
                <span
                  className="text-xs font-bold cursor-pointer hover:underline"
                  title={`Base: ${p.val_expected?.toFixed(1)} | Mkt: ${marketFactor.toFixed(2)}x | Floor: ${p.val_floor?.toFixed(1)} | Ceil: ${p.val_ceiling?.toFixed(1)} — Click to edit base`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPriceInput(p.val_expected.toFixed(1));
                    setEditingPrice(true);
                  }}
                >
                  {adjustedPrice.toFixed(1)}
                  {showBaseDiff && (
                    <span className="text-[8px] font-normal opacity-60 ml-0.5">
                      ({p.val_expected.toFixed(1)})
                    </span>
                  )}
                </span>
              )}
              {editingPrice && (
                <input
                  type="number"
                  step="0.5"
                  className="w-12 text-xs px-1 py-0 h-4 border rounded bg-background text-right font-bold"
                  value={priceInput}
                  autoFocus
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setPriceInput(e.target.value)}
                  onBlur={() => {
                    const val = parseFloat(priceInput);
                    if (!isNaN(val) && val > 0) onPriceChange(val);
                    setEditingPrice(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      const val = parseFloat(priceInput);
                      if (!isNaN(val) && val > 0) onPriceChange(val);
                      setEditingPrice(false);
                    }
                    if (e.key === "Escape") setEditingPrice(false);
                  }}
                />
              )}
              {/* Row actions. Desktop keeps them hover-revealed; on touch there is no hover, so
                  below `md:` they are always on (and given a real tap target). */}
              {p.status === "SOLD" ? (
                <button
                  onClick={(e) => { e.stopPropagation(); onUndo(); }}
                  className="ml-auto text-[10px] px-2 py-1 md:px-0 md:py-0 md:text-[9px] opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity text-muted-foreground/60 hover:text-foreground shrink-0"
                >
                  undo
                </button>
              ) : (
                <span className="ml-auto flex items-center gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity shrink-0">
                  <button
                    onClick={(e) => { e.stopPropagation(); onSell(); }}
                    className="text-[10px] px-2 py-1 md:text-[9px] md:px-1 md:py-0.5 rounded text-muted-foreground hover:text-foreground"
                  >
                    sell
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); onRiskToggle(); }}
                    className={`text-[10px] px-2 py-1 md:text-[9px] md:px-1 md:py-0.5 rounded ${p.risk_note ? "text-red-500 hover:text-red-400" : "text-muted-foreground/50 hover:text-red-500"}`}
                    title={p.risk_note ? `Risk: ${p.risk_note} — click to clear` : "Flag as risky"}
                  >
                    {p.risk_note ? "⚠✕" : "⚠"}
                  </button>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

// ── Masterlist Component ───────────────────────────────────────────

function Masterlist({
  pool,
  search,
  onSearchChange,
  watchlist,
  myId,
  participants,
  getPlayerBg,
  onPlayerClick,
  onSellClick,
  onWatchlistToggle,
  onPriceChange,
  onRiskToggle,
  getAdjustedPrice,
  marketFactor,
}: {
  pool: PoolPlayer[];
  search: string;
  onSearchChange: (s: string) => void;
  watchlist: Record<number, unknown>;
  myId: number | undefined;
  participants: Participant[];
  getPlayerBg: (p: PoolPlayer) => { cls: string; style?: { backgroundColor?: string; backgroundImage?: string } };
  onPlayerClick: (id: number) => void;
  onSellClick: (p: PoolPlayer) => void;
  onWatchlistToggle: (id: number) => void;
  onPriceChange: (poolId: number, price: number) => void;
  onRiskToggle: (poolId: number, currentNote: string | null) => void;
  getAdjustedPrice: (p: PoolPlayer) => number;
  marketFactor: number;
}) {
  const [sortBy, setSortBy] = useState("efppm");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const filtered = pool
    .filter((p) =>
      !search || p.name.toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) => {
      const key = sortBy as keyof PoolPlayer;
      const va = (a[key] as number) || 0;
      const vb = (b[key] as number) || 0;
      return sortDir === "desc" ? vb - va : va - vb;
    });

  const handleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(col);
      setSortDir("desc");
    }
  };

  const SortInd = ({ col }: { col: string }) =>
    sortBy === col ? (
      <span className="ml-1">{sortDir === "desc" ? "\u2193" : "\u2191"}</span>
    ) : null;

  return (
    <div className="p-3 md:p-4">
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <Input
          placeholder="Search player..."
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          className="max-w-xs h-10 md:h-8"
        />
        <Badge variant="secondary">{filtered.length} players</Badge>
        {/* Phone only: the stat columns are dropped from the table to keep it inside 390px —
            say where they went, since tapping a row is how you reach them. */}
        <span className="text-[11px] text-muted-foreground md:hidden">
          Tap a player for stats
        </span>
      </div>

      <div className="rounded-lg border border-border overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead className="w-8 hidden md:table-cell">#</TableHead>
              <TableHead className="w-5"></TableHead>
              <TableHead>Player</TableHead>
              <TableHead>Team</TableHead>
              <TableHead
                className="text-right cursor-pointer"
                onClick={() => handleSort("efppm")}
              >
                EFPPM <SortInd col="efppm" />
              </TableHead>
              <TableHead
                className="text-right cursor-pointer"
                onClick={() => handleSort("val_expected")}
              >
                <span className="md:hidden">Price</span>
                <span className="hidden md:inline">Exp. Price</span> <SortInd col="val_expected" />
              </TableHead>
              <TableHead
                className="text-right cursor-pointer hidden md:table-cell"
                onClick={() => handleSort("matches")}
              >
                Mat <SortInd col="matches" />
              </TableHead>
              <TableHead
                className="text-right cursor-pointer hidden md:table-cell"
                onClick={() => handleSort("runs")}
              >
                Runs <SortInd col="runs" />
              </TableHead>
              <TableHead
                className="text-right cursor-pointer hidden md:table-cell"
                onClick={() => handleSort("wickets")}
              >
                Wkts <SortInd col="wickets" />
              </TableHead>
              <TableHead className="text-right hidden md:table-cell">Ov/M</TableHead>
              <TableHead className="w-12 hidden md:table-cell"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((p, idx) => (
              <TableRow
                key={p.player_id}
                className={`group cursor-pointer hover:bg-muted/30 ${getPlayerBg(p).cls}`}
                style={getPlayerBg(p).style || (p.status === "AVAILABLE" ? rampStyle(getAdjustedPrice(p)) : undefined)}
                onClick={() => onPlayerClick(p.player_id)}
              >
                <TableCell className="text-muted-foreground text-xs hidden md:table-cell">
                  {idx + 1}
                </TableCell>
                <TableCell>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onWatchlistToggle(p.player_id);
                    }}
                    className={`text-base leading-none px-1 py-1 md:px-0 md:py-0 md:text-sm ${
                      p.player_id in watchlist
                        ? "text-amber-400"
                        : "text-muted-foreground/40 hover:text-amber-400"
                    }`}
                  >
                    {p.player_id in watchlist ? "\u2605" : "\u2606"}
                  </button>
                </TableCell>
                <TableCell className={`font-medium whitespace-normal md:whitespace-nowrap ${
                  p.status === "SOLD"
                    ? p.sold_to_participant === myId
                      ? "text-white font-bold"
                      : "line-through text-muted-foreground"
                    : ""
                }`}>
                  {p.name}
                  {p.is_overseas ? (
                    <span className="text-lg text-blue-400 ml-1 leading-none" title="Overseas">✈</span>
                  ) : null}
                  {p.risk_note && (
                    <span className="text-[10px] ml-1 text-red-500" title={p.risk_note}>⚠</span>
                  )}
                </TableCell>
                <TableCell>
                  <span
                    className="text-xs font-bold"
                    style={{ color: IPL_COLORS[p.ipl_team] }}
                  >
                    {p.ipl_team}
                  </span>
                </TableCell>
                <TableCell className="text-right font-bold text-amber-600 dark:text-amber-400">
                  {p.efppm?.toFixed(1) || "—"}
                  {p.efppm > 0 && p.exp_matches != null && (
                    <div className="text-[10px] font-normal text-muted-foreground whitespace-nowrap">
                      {fmtGames(p.exp_matches)}g · {Math.round(p.efppm * p.exp_matches)} pts
                    </div>
                  )}
                </TableCell>
                <TableCell className="text-right font-bold">
                  <div className="flex flex-col items-end">
                    <EditablePrice
                      value={p.val_expected}
                      floor={p.val_floor}
                      ceiling={p.val_ceiling}
                      onChange={(v) => onPriceChange(p.pool_id, v)}
                      adjustedPrice={getAdjustedPrice(p)}
                      marketFactor={marketFactor}
                    />
                  </div>
                </TableCell>
                <TableCell className="text-right hidden md:table-cell">
                  {p.matches || "—"}
                </TableCell>
                <TableCell className="text-right hidden md:table-cell">{p.runs || "—"}</TableCell>
                <TableCell className="text-right hidden md:table-cell">
                  {p.wickets || "—"}
                </TableCell>
                <TableCell className="text-right text-muted-foreground hidden md:table-cell">
                  {p.bowl_overs_avg != null ? p.bowl_overs_avg.toFixed(1) : "—"}
                </TableCell>
                {/* Hover-only actions: desktop convenience. On a phone these are unreachable
                    (no hover) and there is no room, so the column is dropped — the same
                    sell / risk actions live in the player detail sheet a tap away. */}
                <TableCell className="hidden md:table-cell">
                  <span className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    {p.status === "AVAILABLE" && (
                      <button
                        className="text-[10px] px-1.5 py-0.5 rounded text-muted-foreground hover:text-foreground"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSellClick(p);
                        }}
                      >
                        sell
                      </button>
                    )}
                    <button
                      className={`text-[10px] px-1 py-0.5 rounded ${p.risk_note ? "text-red-500 hover:text-red-400" : "text-muted-foreground/50 hover:text-red-500"}`}
                      title={p.risk_note ? `Risk: ${p.risk_note} — click to clear` : "Flag as risky"}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRiskToggle(p.pool_id, p.risk_note);
                      }}
                    >
                      {p.risk_note ? "⚠✕" : "⚠"}
                    </button>
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

// ── Editable Price Cell ───────────────────────────────────────────

function EditablePrice({
  value,
  floor,
  ceiling,
  onChange,
  adjustedPrice,
  marketFactor,
}: {
  value: number;
  floor: number;
  ceiling: number;
  onChange: (v: number) => void;
  adjustedPrice?: number;
  marketFactor?: number;
}) {
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState("");

  const displayPrice = adjustedPrice ?? value;
  // Show the base (OG) price in brackets whenever the market-adjusted price actually differs from it.
  const showBaseDiff = value > 0 && Math.abs(displayPrice - value) >= 0.05;

  if (editing) {
    return (
      <input
        type="number"
        step="0.5"
        className="w-16 text-xs px-1 py-0.5 border rounded bg-background text-right"
        value={input}
        autoFocus
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setInput(e.target.value)}
        onBlur={() => {
          const val = parseFloat(input);
          if (!isNaN(val) && val > 0) onChange(val);
          setEditing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            const val = parseFloat(input);
            if (!isNaN(val) && val > 0) onChange(val);
            setEditing(false);
          }
          if (e.key === "Escape") setEditing(false);
        }}
      />
    );
  }

  return (
    <span
      className="cursor-pointer hover:underline"
      title={`Base: ${value?.toFixed(1)} | Mkt: ${(marketFactor ?? 1).toFixed(2)}x | Range: ${floor?.toFixed(1)} - ${ceiling?.toFixed(1)} — Click to edit base`}
      onClick={(e) => {
        e.stopPropagation();
        setInput(value ? value.toFixed(1) : "0");
        setEditing(true);
      }}
    >
      {displayPrice ? `${displayPrice.toFixed(1)}Cr` : "—"}
      {showBaseDiff && (
        <span className="text-[9px] font-normal text-muted-foreground/60 ml-1">
          ({value.toFixed(1)})
        </span>
      )}
    </span>
  );
}

// ── Budget Calculator Sidebar ─────────────────────────────────────

interface BudgetSlab {
  id: number;
  count: number;
  price: number;
}

// ── Slab Editor (popover) ─────────────────────────────────────────

function SlabEditor({
  slabs,
  onChange,
  onClose,
}: {
  slabs: PriceSlab[];
  onChange: (s: PriceSlab[]) => void;
  onClose: () => void;
}) {
  const sorted = [...slabs].sort((a, b) => b.min - a.min);

  const updateSlab = (idx: number, field: "min" | "color", value: string | number) => {
    const next = sorted.map((s, i) =>
      i === idx ? { ...s, [field]: field === "min" ? Number(value) : value } : s
    );
    onChange(next);
  };

  const removeSlab = (idx: number) => {
    if (sorted.length <= 1) return;
    onChange(sorted.filter((_, i) => i !== idx));
  };

  const addSlab = () => {
    const lowestMin = sorted.length > 0 ? sorted[sorted.length - 1].min : 10;
    onChange([...sorted, { min: Math.max(1, lowestMin - 5), color: "green" }]);
  };

  return (
    <div className="absolute top-full left-0 mt-1 z-50 bg-card border border-border rounded-lg shadow-lg p-3 w-64 max-w-[calc(100vw-2rem)]">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-bold">Price Tiers</span>
        <button onClick={onClose} className="text-muted-foreground hover:text-foreground text-xs w-9 h-9 -mr-2 -my-2 flex items-center justify-center md:w-auto md:h-auto md:m-0">✕</button>
      </div>
      <div className="space-y-1.5">
        {sorted.map((slab, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <span className="text-[10px] text-muted-foreground w-4 shrink-0">≥</span>
            <input
              type="number"
              min={1}
              step={1}
              value={slab.min}
              onChange={(e) => updateSlab(i, "min", e.target.value)}
              className="w-12 text-base h-9 md:text-xs md:h-auto px-1.5 py-0.5 border rounded bg-background text-right"
            />
            <span className="flex-1 text-[10px] text-muted-foreground">tier {i + 1} · Cr</span>
            <div className="w-5 h-5 rounded shrink-0 border border-border" style={{ backgroundColor: PRICE_RAMP[Math.min(i, PRICE_RAMP.length - 1)] }} title={`tier ${i + 1} shade`} />
            <button
              onClick={() => removeSlab(i)}
              className="text-[10px] text-muted-foreground/50 hover:text-red-500 shrink-0 px-2 py-2 md:px-0 md:py-0"
              title="Remove tier"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between mt-2 pt-2 border-t border-border">
        <button onClick={addSlab} className="text-[10px] text-primary hover:underline py-2 md:py-0">
          + Add tier
        </button>
        <button
          onClick={() => onChange([...DEFAULT_SLABS])}
          className="text-[10px] text-muted-foreground hover:underline py-2 md:py-0"
        >
          Reset defaults
        </button>
      </div>
    </div>
  );
}

// ── Budget Calculator Sidebar ─────────────────────────────────────

function BudgetCalculator({
  auctionId,
  purse,
  playersPerFriend,
  boughtPlayers,
}: {
  auctionId: number;
  purse: number;
  playersPerFriend: number;
  boughtPlayers: PoolPlayer[];
}) {
  const boughtCount = boughtPlayers.length;
  const boughtSpend = boughtPlayers.reduce((s, p) => s + (p.sold_price || 0), 0);
  const remainingPurse = purse - boughtSpend;
  const remainingSlots = playersPerFriend - boughtCount;

  const STORAGE_KEY = `budget-calc-slabs-${auctionId}`;
  const DEFAULT_SLABS: BudgetSlab[] = [
    { id: 1, count: 3, price: 25 },
    { id: 2, count: 5, price: 15 },
    { id: 3, count: 7, price: 10 },
    { id: 4, count: 10, price: 5 },
    { id: 5, count: 10, price: 2 },
  ];

  const [slabs, setSlabs] = useState<BudgetSlab[]>(() => {
    if (typeof window === "undefined") return DEFAULT_SLABS;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : DEFAULT_SLABS;
    } catch { return DEFAULT_SLABS; }
  });

  // Persist to localStorage on every change
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(slabs)); } catch {}
  }, [slabs, STORAGE_KEY]);

  const totalPlayers = slabs.reduce((s, sl) => s + sl.count, 0);
  const totalSpend = slabs.reduce((s, sl) => s + sl.count * sl.price, 0);
  const remaining = remainingPurse - totalSpend;
  const playersRemaining = remainingSlots - totalPlayers;

  const updateSlab = (id: number, field: "count" | "price", value: number) => {
    setSlabs((prev) =>
      prev.map((s) => (s.id === id ? { ...s, [field]: value } : s))
    );
  };

  const addSlab = () => {
    setSlabs((prev) => [
      ...prev,
      { id: Date.now(), count: 1, price: 1 },
    ]);
  };

  const removeSlab = (id: number) => {
    setSlabs((prev) => prev.filter((s) => s.id !== id));
  };

  return (
    <div className="border-b border-border bg-card px-3 py-2 md:px-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {/* Meta */}
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <h3 className="font-bold text-sm">Budget Planner</h3>
          {boughtCount > 0 && (
            <span className="text-xs px-2 py-0.5 rounded bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800 text-green-700 dark:text-green-400 font-medium">
              Bought {boughtCount} · {boughtSpend.toFixed(1)}Cr
            </span>
          )}
          <span className="text-xs text-muted-foreground">
            Left: {remainingPurse.toFixed(1)}Cr · {remainingSlots} slots
          </span>
        </div>

        {/* Slabs — horizontal */}
        <div className="flex flex-wrap items-center gap-1.5">
          {slabs.map((slab) => (
            <div key={slab.id} className="flex items-center gap-1 rounded border border-border bg-background px-1.5 py-1">
              <input
                type="number"
                min={0}
                className="w-10 text-base h-9 md:text-sm md:h-auto px-1 py-0.5 border rounded bg-background text-center"
                value={slab.count}
                onChange={(e) =>
                  updateSlab(slab.id, "count", parseInt(e.target.value) || 0)
                }
              />
              <span className="text-xs text-muted-foreground">×</span>
              <input
                type="number"
                min={0}
                step={0.5}
                className="w-12 text-base h-9 md:text-sm md:h-auto px-1 py-0.5 border rounded bg-background text-right"
                value={slab.price}
                onChange={(e) =>
                  updateSlab(slab.id, "price", parseFloat(e.target.value) || 0)
                }
              />
              <span className="text-xs text-muted-foreground">Cr</span>
              <span className="text-xs text-muted-foreground tabular-nums">= {(slab.count * slab.price).toFixed(1)}</span>
              <button
                onClick={() => removeSlab(slab.id)}
                className="text-xs text-muted-foreground hover:text-destructive ml-0.5 px-1.5 py-1 md:px-0 md:py-0"
              >
                ×
              </button>
            </div>
          ))}
          <button
            onClick={addSlab}
            className="text-xs text-primary hover:underline px-2 py-2 md:px-1 md:py-0"
          >
            + Add
          </button>
        </div>

        {/* Summary — inline, pushed right */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 ml-auto text-sm md:flex-nowrap md:shrink-0">
          <span>
            Players{" "}
            <span className={totalPlayers === remainingSlots ? "text-green-600 font-bold" : totalPlayers > remainingSlots ? "text-red-500 font-bold" : "font-bold"}>
              {totalPlayers}/{remainingSlots}
            </span>
            {playersRemaining > 0 && (
              <span className="text-muted-foreground ml-1">({playersRemaining} left)</span>
            )}
          </span>
          <span>
            Spend <span className="font-bold">{totalSpend.toFixed(1)}Cr</span>
          </span>
          <span>
            Remaining{" "}
            <span
              className={`font-bold ${
                remaining < 0
                  ? "text-red-500"
                  : remaining < 10
                    ? "text-amber-500"
                    : "text-green-600"
              }`}
            >
              {remaining.toFixed(1)}Cr
            </span>
          </span>
        </div>
      </div>

      {/* Distribution bar */}
      <div className="flex h-2 rounded overflow-hidden border border-border mt-2">
        {slabs.filter(s => s.count > 0).map((slab) => {
          const pct = (slab.count * slab.price / Math.max(remainingPurse, 1)) * 100;
          return (
            <div
              key={slab.id}
              className={priceRampHex(slab.price) ? "" : "bg-muted"}
              style={{ width: `${Math.max(pct, 2)}%`, backgroundColor: priceRampHex(slab.price) ?? undefined }}
              title={`${slab.count} x ${slab.price}Cr = ${(slab.count * slab.price).toFixed(1)}Cr`}
            />
          );
        })}
        {remaining > 0 && (
          <div
            className="bg-muted/50"
            style={{ width: `${(remaining / Math.max(remainingPurse, 1)) * 100}%` }}
            title={`Unallocated: ${remaining.toFixed(1)}Cr`}
          />
        )}
      </div>
    </div>
  );
}

// ── Auction Intelligence Panel ─────────────────────────────────────

function AuctionIntel({
  pool,
  participants,
  myId,
  pursePerFriend,
  playersPerFriend,
  getAdjustedPrice,
}: {
  pool: PoolPlayer[];
  participants: Participant[];
  myId: number | undefined;
  pursePerFriend: number;
  playersPerFriend: number;
  getAdjustedPrice: (p: PoolPlayer) => number;
}) {
  const totalPlayers = pool.length;
  const soldPlayers = pool.filter((p) => p.status === "SOLD");
  const availablePlayers = pool.filter((p) => p.status === "AVAILABLE");
  const pctSold = totalPlayers > 0 ? soldPlayers.length / totalPlayers : 0;

  // Auction phase
  const phase = pctSold < 0.3 ? "Early" : pctSold < 0.7 ? "Mid" : "Late";
  const phaseColor = phase === "Early" ? "text-blue-600 dark:text-blue-400" : phase === "Mid" ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400";

  // Per-friend stats (enhanced with avg EFPPM)
  const friendStats = participants.map((f) => {
    const bought = soldPlayers.filter((p) => p.sold_to_participant === f.id);
    const roles = { BAT: 0, BOWL: 0, AR: 0, WK: 0 };
    let totalSpent = 0;
    let totalEfppm = 0;
    for (const p of bought) {
      if (p.role in roles) roles[p.role as keyof typeof roles]++;
      totalSpent += p.sold_price || 0;
      totalEfppm += p.efppm || 0;
    }
    const slotsLeft = Math.max(0, playersPerFriend - bought.length);
    const avgPerSlot = slotsLeft > 0 ? f.remaining_purse / slotsLeft : 0;
    const avgEfppm = bought.length > 0 ? totalEfppm / bought.length : 0;
    const avgSpend = bought.length > 0 ? totalSpent / bought.length : 0;
    return { ...f, bought: bought.length, roles, totalSpent, slotsLeft, avgPerSlot, avgEfppm, avgSpend };
  });

  // Price trend: avg(sold_price / val_expected) for sales with estimates
  const salesWithEst = soldPlayers.filter((p) => p.sold_price && p.val_expected > 0);
  const avgPremium = salesWithEst.length > 0
    ? salesWithEst.reduce((s, p) => s + p.sold_price! / p.val_expected, 0) / salesWithEst.length
    : 1;

  // Money on table
  const totalRemainingPurse = participants.reduce((s, p) => s + p.remaining_purse, 0);
  const totalAvailableValue = availablePlayers.reduce((s, p) => s + (p.val_expected || 0), 0);
  const purseRatio = totalAvailableValue > 0 ? totalRemainingPurse / totalAvailableValue : 1;

  // Budget exhaustion flags
  const avgBudgetPerSlot = pursePerFriend / playersPerFriend;
  const budgetTight = friendStats.filter((f) => f.slotsLeft > 0 && f.avgPerSlot < 2);
  const cashHeavy = friendStats.filter((f) => f.slotsLeft > 0 && f.avgPerSlot > avgBudgetPerSlot * 1.5);

  // Steals & overpays
  const auctionSteals = soldPlayers
    .filter((p) => p.sold_price && p.val_expected && p.sold_price < p.val_expected * 0.6)
    .sort((a, b) => (a.sold_price! / a.val_expected) - (b.sold_price! / b.val_expected))
    .slice(0, 3);
  const overpays = soldPlayers
    .filter((p) => p.sold_price && p.val_expected && p.sold_price > p.val_expected * 1.5)
    .sort((a, b) => (b.sold_price! / b.val_expected) - (a.sold_price! / a.val_expected))
    .slice(0, 3);

  // Scarcity: per role, quality threshold = median EFPPM of sold players
  const soldEfppms = soldPlayers.filter((p) => p.efppm > 0).map((p) => p.efppm).sort((a, b) => a - b);
  const medianSoldEfppm = soldEfppms.length > 0 ? soldEfppms[Math.floor(soldEfppms.length / 2)] : 30;
  const scarcityAlerts = (["BAT", "BOWL", "AR", "WK"] as const).map((role) => {
    const quality = availablePlayers.filter((p) => p.role === role && p.efppm >= medianSoldEfppm);
    return { role, total: availablePlayers.filter((p) => p.role === role).length, quality: quality.length, names: quality.slice(0, 3).map((p) => p.name) };
  }).filter((r) => r.quality <= 3 && r.quality > 0);

  // Top targets by absolute EFPPM
  const topTargets = availablePlayers
    .filter((p) => p.efppm > 0)
    .sort((a, b) => b.efppm - a.efppm)
    .slice(0, 5);

  return (
    <div className="border-b border-border bg-muted/20 px-3 py-3 md:px-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

        {/* Column 1: Progress + Friend Stats */}
        <div>
          <div className="flex items-center gap-2 mb-2">
            <h3 className="text-xs font-bold uppercase text-muted-foreground">Progress</h3>
            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${phaseColor} bg-current/10`}>
              {phase}
            </span>
          </div>
          <div className="flex items-center gap-2 mb-2">
            <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all"
                style={{ width: `${pctSold * 100}%` }}
              />
            </div>
            <span className="text-xs font-medium">
              {soldPlayers.length}/{totalPlayers}
            </span>
          </div>
          <div className="space-y-1">
            {friendStats.map((f) => (
              <div key={f.id} className="flex flex-wrap items-center gap-1.5 text-[11px] md:flex-nowrap">
                <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: f.color }} />
                <span className={`font-medium ${f.id === myId ? "text-green-600 dark:text-green-400" : ""}`}>
                  {f.short_name}
                </span>
                <span className="text-muted-foreground">{f.bought}/{playersPerFriend}</span>
                <span className="text-muted-foreground/60 text-[10px]">
                  {f.roles.BAT}B {f.roles.BOWL}Bw {f.roles.AR}AR {f.roles.WK}WK
                </span>
                {f.bought > 0 && (
                  <span className="text-amber-600 dark:text-amber-400 text-[10px] font-medium" title="Avg EFPPM per player">
                    {f.avgEfppm.toFixed(0)}fp
                  </span>
                )}
                <span className="ml-auto text-muted-foreground">
                  {f.remaining_purse.toFixed(0)} Cr
                </span>
                {f.slotsLeft > 0 && (
                  <span className={`text-[9px] ${f.avgPerSlot < 2 ? "text-red-500" : "text-muted-foreground/50"}`} title="Avg budget per remaining slot">
                    ({f.avgPerSlot.toFixed(1)}/slot)
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Column 2: Strategic Insights */}
        <div>
          <h3 className="text-xs font-bold uppercase text-muted-foreground mb-2">Strategy</h3>
          <div className="space-y-1.5">
            {/* Price trend */}
            {salesWithEst.length >= 3 && (
              <div className={`text-[11px] px-2 py-1 rounded ${
                avgPremium > 1.1
                  ? "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300"
                  : avgPremium < 0.9
                    ? "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300"
                    : "bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300"
              }`}>
                {avgPremium > 1.05
                  ? `Prices running hot: selling at ${((avgPremium - 1) * 100).toFixed(0)}% above estimates`
                  : avgPremium < 0.95
                    ? `Bargain phase: selling at ${((1 - avgPremium) * 100).toFixed(0)}% below estimates`
                    : "Prices tracking estimates closely"}
              </div>
            )}

            {/* Money on table */}
            <div className={`text-[11px] px-2 py-1 rounded ${
              purseRatio > 1.3
                ? "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300"
                : purseRatio < 0.8
                  ? "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300"
                  : "bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300"
            }`}>
              {totalRemainingPurse.toFixed(0)} Cr chasing {totalAvailableValue.toFixed(0)} Cr of player value
              {purseRatio > 1.3 ? " — expect inflation" : purseRatio < 0.8 ? " — bargains ahead" : ""}
            </div>

            {/* Budget exhaustion */}
            {budgetTight.length > 0 && (
              <div className="text-[11px] px-2 py-1 rounded bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300">
                Budget tight: {budgetTight.map((f) => `${f.short_name} (${f.avgPerSlot.toFixed(1)}/slot)`).join(", ")}
              </div>
            )}
            {cashHeavy.length > 0 && (
              <div className="text-[11px] px-2 py-1 rounded bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300">
                Cash heavy: {cashHeavy.map((f) => `${f.short_name} (${f.avgPerSlot.toFixed(1)}/slot)`).join(", ")}
              </div>
            )}

            {/* Scarcity */}
            {scarcityAlerts.map((a) => (
              <div key={a.role} className="text-[11px] px-2 py-1 rounded bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300">
                Only {a.quality} quality {a.role} left: {a.names.join(", ")}
              </div>
            ))}
          </div>

          {/* Steals & Overpays */}
          {(auctionSteals.length > 0 || overpays.length > 0) && (
            <div className="mt-3 space-y-1">
              {auctionSteals.map((p) => {
                const buyer = participants.find((f) => f.id === p.sold_to_participant);
                return (
                  <div key={p.player_id} className="text-[10px] text-green-600 dark:text-green-400">
                    STEAL: {p.name} → {buyer?.short_name} @ {p.sold_price} (est. {p.val_expected.toFixed(1)})
                  </div>
                );
              })}
              {overpays.map((p) => {
                const buyer = participants.find((f) => f.id === p.sold_to_participant);
                return (
                  <div key={p.player_id} className="text-[10px] text-red-500">
                    OVERPAY: {p.name} → {buyer?.short_name} @ {p.sold_price} (est. {p.val_expected.toFixed(1)})
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Column 3: Market Dynamics */}
        <div>
          <h3 className="text-xs font-bold uppercase text-muted-foreground mb-2">
            Top Targets Available
          </h3>
          <div className="space-y-1">
            {topTargets.map((p) => (
              <div key={p.player_id} className="flex flex-wrap items-center gap-1.5 text-[11px] md:flex-nowrap">
                <span className="font-medium truncate">{p.name}</span>
                <span className="text-muted-foreground/60 text-[10px] shrink-0">{p.role}</span>
                <span className="ml-auto text-amber-600 dark:text-amber-400 font-bold shrink-0">
                  {p.efppm.toFixed(0)} FP
                </span>
                <span className="text-muted-foreground shrink-0">
                  {getAdjustedPrice(p).toFixed(1)} Cr
                </span>
              </div>
            ))}
            {topTargets.length === 0 && (
              <p className="text-[11px] text-muted-foreground">No data yet</p>
            )}
          </div>

          {/* Available by role */}
          <div className="mt-3">
            <h3 className="text-xs font-bold uppercase text-muted-foreground mb-1">
              Available by Role
            </h3>
            <div className="flex gap-3 text-[11px]">
              {(["BAT", "BOWL", "AR", "WK"] as const).map((role) => {
                const count = availablePlayers.filter((p) => p.role === role).length;
                return (
                  <span key={role} className="text-muted-foreground">
                    <span className="font-medium">{role}</span>: {count}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Tier Analysis + Value Efficiency */}
      <TierAnalysis pool={pool} participants={participants} myId={myId} getAdjustedPrice={getAdjustedPrice} />
    </div>
  );
}

// ── Quick Sell Chat ───────────────────────────────────────────────

interface ChatMessage {
  id: number;
  type: "user" | "success" | "error";
  text: string;
}

function QuickSellChat({
  auctionId,
  onSold,
  onClose,
}: {
  auctionId: number;
  onSold: () => void;
  /** Phone only — dismisses the bottom sheet (desktop closes it from the header toggle). */
  onClose?: () => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 0,
      type: "success",
      text: 'Friend | Player Price Player Price ...\nSingle: "Nishant | Kohli 25"\nBulk: "Pradeep | Abhishek 45 Head 36 Bumrah 21"\nSheet: paste it as-is — friend name, then Sr. No / Player / Price rows.\nAuto-overwrites if already sold.',
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  let msgId = useRef(1);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Auto-focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const send = async () => {
    const msg = input.trim();
    if (!msg || sending) return;

    const userMsg: ChatMessage = {
      id: msgId.current++,
      type: "user",
      text: msg,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/auction/quick-sell", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ auctionId, message: msg }),
      });
      const json = await res.json();

      if (json.summary) {
        // Has results (full or partial success)
        setMessages((prev) => [
          ...prev,
          {
            id: msgId.current++,
            type: json.success ? "success" : "error",
            text: json.summary,
          },
        ]);
        onSold();
      } else if (json.error) {
        setMessages((prev) => [
          ...prev,
          {
            id: msgId.current++,
            type: "error",
            text: json.error,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: msgId.current++,
            type: "error",
            text: `Unexpected response: ${JSON.stringify(json)}`,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: msgId.current++, type: "error", text: "Network error" },
      ]);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-card border-t border-border rounded-t-xl rounded-b-none shadow-2xl z-50 md:fixed md:bottom-4 md:right-4 md:w-[380px] md:h-[400px] md:flex-none md:border md:rounded-b-xl">
      {/* Header */}
      <div className="relative px-4 py-2 border-b border-border bg-muted/30 rounded-t-xl">
        <span className="text-sm font-bold">Quick Sell</span>
        <span className="text-[10px] text-muted-foreground ml-2">
          Friend | Player & Price
        </span>
        {onClose && (
          <button
            onClick={onClose}
            className="md:hidden absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-muted-foreground hover:text-foreground"
            title="Close Quick Sell"
          >
            ✕
          </button>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`text-xs px-3 py-2 rounded-lg whitespace-pre-wrap ${
              m.type === "user"
                ? "bg-primary text-primary-foreground ml-8"
                : m.type === "success"
                  ? "bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-200 mr-8"
                  : "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 mr-8"
            }`}
          >
            {m.text}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="p-2 border-t border-border">
        {/* text-base below md: iOS auto-zooms the whole page on focusing any input under 16px */}
        <div className="flex gap-2">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") send();
            }}
            placeholder="Pradeep | Kohli 25 Bumrah 21 Head 36"
            className="flex-1 min-w-0 text-base md:text-sm px-3 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
            disabled={sending}
          />
          <button
            onClick={send}
            disabled={sending || !input.trim()}
            className="shrink-0 px-3 py-2 min-h-[44px] md:min-h-0 text-sm rounded-lg bg-primary text-primary-foreground disabled:opacity-50"
          >
            {sending ? "..." : "Send"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Tier Analysis (Intel Row 2) ───────────────────────────────────

function TierAnalysis({
  pool, participants, myId, getAdjustedPrice,
}: {
  pool: PoolPlayer[];
  participants: Participant[];
  myId: number | undefined;
  getAdjustedPrice: (p: PoolPlayer) => number;
}) {
  const available = pool.filter((p) => p.status === "AVAILABLE" && p.efppm > 0);
  const sold = pool.filter((p) => p.status === "SOLD");
  const sorted = [...available].sort((a, b) => b.efppm - a.efppm);
  // Tier definitions based on price
  const premium = sorted.filter((p) => getAdjustedPrice(p) >= 10);
  const mid = sorted.filter((p) => getAdjustedPrice(p) >= 4 && getAdjustedPrice(p) < 10);
  const value = sorted.filter((p) => getAdjustedPrice(p) >= 2 && getAdjustedPrice(p) < 4);
  const base = sorted.filter((p) => getAdjustedPrice(p) < 2);

  // Role breakdown: avg EFPPM by role (available only)
  const roleStats = (["BAT", "WK", "AR", "BOWL"] as const).map((role) => {
    const rolePlayers = available.filter((p) => p.role === role).sort((a, b) => b.efppm - a.efppm);
    const top5 = rolePlayers.slice(0, 5);
    const avgEfppm = rolePlayers.length > 0 ? rolePlayers.reduce((s, p) => s + p.efppm, 0) / rolePlayers.length : 0;
    const top5Avg = top5.length > 0 ? top5.reduce((s, p) => s + p.efppm, 0) / top5.length : 0;
    const avgPrice = rolePlayers.length > 0 ? rolePlayers.reduce((s, p) => s + getAdjustedPrice(p), 0) / rolePlayers.length : 0;
    const fpPerCr = avgPrice > 0 ? avgEfppm / avgPrice : 0;
    return { role, count: rolePlayers.length, avgEfppm, top5Avg, avgPrice, fpPerCr, best: top5 };
  });

  // Per-friend: who has the best C/VC material?
  const friendSquads = participants.map((f) => {
    const bought = sold.filter((p) => p.sold_to_participant === f.id).sort((a, b) => b.efppm - a.efppm);
    const topEfppm = bought.length > 0 ? bought[0].efppm : 0;
    const top3Avg = bought.slice(0, 3).reduce((s, p) => s + p.efppm, 0) / Math.max(bought.slice(0, 3).length, 1);
    const totalFp = bought.reduce((s, p) => s + p.efppm * 14, 0); // rough season estimate
    const premiumCount = bought.filter((p) => p.efppm >= 70).length;
    return { ...f, topEfppm, top3Avg, totalFp, premiumCount, bought: bought.length };
  });

  // Value insight: base-price players with high EFPPM (steals waiting to happen)
  const baseGems = base
    .filter((p) => p.efppm >= 45)
    .sort((a, b) => b.efppm - a.efppm)
    .slice(0, 5);

  // EFPPM gap: difference between tier boundaries
  const premiumFloor = premium.length > 0 ? premium[premium.length - 1].efppm : 0;
  const midFloor = mid.length > 0 ? mid[mid.length - 1].efppm : 0;

  return (
    <div className="mt-3 pt-3 border-t border-border">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

        {/* Tier Breakdown */}
        <div>
          <h3 className="text-xs font-bold uppercase text-muted-foreground mb-2">Tier Breakdown (Available)</h3>
          <div className="space-y-1.5">
            {[
              { label: "Premium (10+ Cr)", players: premium, color: "text-red-500", bg: "bg-red-500/10" },
              { label: "Mid (4-9 Cr)", players: mid, color: "text-amber-500", bg: "bg-amber-500/10" },
              { label: "Value (2-3 Cr)", players: value, color: "text-blue-500", bg: "bg-blue-500/10" },
              { label: "Base (1 Cr)", players: base, color: "text-muted-foreground", bg: "bg-muted/30" },
            ].map((tier) => {
              const avgFp = tier.players.length > 0
                ? tier.players.reduce((s, p) => s + p.efppm, 0) / tier.players.length : 0;
              return (
                <div key={tier.label} className={`text-[11px] px-2 py-1 rounded ${tier.bg}`}>
                  <div className="flex items-center justify-between">
                    <span className={`font-bold ${tier.color}`}>{tier.label}</span>
                    <span className="text-muted-foreground">{tier.players.length} players</span>
                  </div>
                  <div className="text-[10px] text-muted-foreground/70">
                    Avg {avgFp.toFixed(0)} FP/match · ~{(avgFp * 14).toFixed(0)} FP/season
                  </div>
                </div>
              );
            })}
          </div>
          {premiumFloor > 0 && (
            <div className="mt-2 text-[10px] text-muted-foreground/60">
              Premium cutoff: {premiumFloor.toFixed(0)} EFPPM · Mid cutoff: {midFloor.toFixed(0)} EFPPM
            </div>
          )}
        </div>

        {/* FP/Cr Efficiency by Role */}
        <div>
          <h3 className="text-xs font-bold uppercase text-muted-foreground mb-2">Value by Role (FP per Cr)</h3>
          <div className="space-y-2">
            {roleStats.map((r) => (
              <div key={r.role} className="text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="font-bold">{r.role}</span>
                  <span className={`font-bold ${r.fpPerCr > 20 ? "text-green-500" : r.fpPerCr > 10 ? "text-amber-500" : "text-red-500"}`}>
                    {r.fpPerCr.toFixed(1)} FP/Cr
                  </span>
                </div>
                <div className="text-[10px] text-muted-foreground/70">
                  {r.count} avail · Top-5 avg: {r.top5Avg.toFixed(0)} FP · Avg price: {r.avgPrice.toFixed(0)} Cr
                </div>
              </div>
            ))}
          </div>

          {/* Base price gems */}
          {baseGems.length > 0 && (
            <div className="mt-3">
              <h3 className="text-xs font-bold uppercase text-green-500 mb-1">Base Price Gems (1 Cr, 45+ FP)</h3>
              {baseGems.map((p) => (
                <div key={p.player_id} className="text-[10px] flex items-center gap-1">
                  <span className="font-medium">{p.name}</span>
                  <span className="text-muted-foreground/60">{p.role}</span>
                  <span className="ml-auto text-green-500 font-bold">{p.efppm.toFixed(0)} FP</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Squad Comparison */}
        <div>
          <h3 className="text-xs font-bold uppercase text-muted-foreground mb-2">Squad Power Rankings</h3>
          <div className="space-y-2">
            {friendSquads.sort((a, b) => b.totalFp - a.totalFp).map((f, i) => (
              <div key={f.id} className={`text-[11px] px-2 py-1.5 rounded ${f.id === myId ? "bg-green-500/10 ring-1 ring-green-500/30" : "bg-muted/30"}`}>
                <div className="flex items-center justify-between">
                  <span className="font-bold">{i === 0 ? "👑 " : ""}{f.name}</span>
                  <span className="font-bold text-amber-500">{f.totalFp.toFixed(0)} FP est.</span>
                </div>
                <div className="text-[10px] text-muted-foreground/70 flex flex-wrap gap-x-2 md:flex-nowrap md:gap-2">
                  <span>{f.bought} bought</span>
                  <span>Best: {f.topEfppm.toFixed(0)} FP</span>
                  <span>Top-3 avg: {f.top3Avg.toFixed(0)}</span>
                  <span>{f.premiumCount} premium</span>
                </div>
              </div>
            ))}
            {friendSquads.every((f) => f.bought === 0) && (
              <div className="text-[11px] text-muted-foreground/60 text-center py-2">
                No players sold yet — squad rankings will appear after first sales
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Auction Settings ──────────────────────────────────────────────

function AuctionSettings({
  auction,
  auctionId,
  onUpdate,
  onClose,
}: {
  auction: AuctionData["auction"];
  auctionId: number;
  onUpdate: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(auction.name);
  const [numFriends, setNumFriends] = useState(auction.num_friends);
  const [purse, setPurse] = useState(auction.purse_per_friend);
  const [ppf, setPpf] = useState(auction.players_per_friend);
  const [numC, setNumC] = useState(auction.num_captains);
  const [numVC, setNumVC] = useState(auction.num_vice_captains);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    // 1. Save config
    await fetch(`/api/auction/${auctionId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        num_friends: numFriends,
        purse_per_friend: purse,
        players_per_friend: ppf,
        num_captains: numC,
        num_vice_captains: numVC,
      }),
    });
    // 2. Recalculate valuations with new config
    await fetch("/api/auction/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tournamentId: auction.tournament_id }),
    });
    setSaving(false);
    onUpdate();
    onClose();
  };

  const Field = ({ label, value, onChange, min = 1, step = 1 }: {
    label: string; value: number; onChange: (v: number) => void; min?: number; step?: number;
  }) => (
    <div className="flex items-center justify-between gap-3">
      <label className="text-xs text-muted-foreground">{label}</label>
      <input
        type="number"
        min={min}
        step={step}
        className="w-20 text-base h-10 md:text-sm md:h-auto border rounded px-2 py-1 bg-background text-right"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );

  return (
    <div className="mx-3 mb-3 md:mx-4 border border-border rounded-lg bg-card overflow-hidden max-w-md">
      <div className="px-3 py-2 bg-muted/30 border-b border-border font-bold text-sm">
        Auction Settings
      </div>
      <div className="p-3 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <label className="text-xs text-muted-foreground">Auction Name</label>
          <input
            className="w-48 max-w-[60%] text-base h-10 md:max-w-none md:text-sm md:h-auto border rounded px-2 py-1 bg-background"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <Field label="Friends" value={numFriends} onChange={setNumFriends} />
        <Field label="Purse per Friend (Cr)" value={purse} onChange={setPurse} step={10} />
        <Field label="Players per Friend" value={ppf} onChange={setPpf} />
        <Field label="Captains per Friend" value={numC} onChange={setNumC} />
        <Field label="Vice-Captains per Friend" value={numVC} onChange={setNumVC} />

        <div className="flex items-center gap-2 pt-2 border-t border-border">
          <button
            className="flex-1 text-sm px-3 py-2.5 min-h-[42px] md:py-1.5 md:min-h-0 rounded bg-primary text-primary-foreground disabled:opacity-50"
            onClick={save}
            disabled={saving}
          >
            {saving ? "Saving..." : "Save & Recalculate"}
          </button>
          <button
            className="text-sm px-3 py-2.5 min-h-[42px] md:py-1.5 md:min-h-0 rounded border hover:bg-muted"
            onClick={onClose}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Header toggle (segmented-control button) ──────────────────────
function HeaderToggle({ active, onClick, alert, children }: { active: boolean; onClick: () => void; alert?: boolean; children: string }) {
  return (
    <button
      onClick={onClick}
      className={`relative px-2.5 py-2 min-h-[38px] md:py-1 md:min-h-0 text-xs rounded-md transition-colors ${active ? "bg-background shadow-sm text-foreground font-medium" : "text-muted-foreground hover:text-foreground"}`}
    >
      {children}
      {alert && <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-red-500 ring-2 ring-background" />}
    </button>
  );
}

// ── Points Leaders Panel ──────────────────────────────────────────

interface LeaderRow {
  id: number; name: string; role: string; isOverseas: boolean; team: string | null;
  total: number; inns: number; avg: number;
  seasons: Record<number, { inns: number; total: number; avg: number }>;
}
interface LeadersData {
  config: { kind: "franchise" | "international"; format: string; label: string };
  seasons: number[];
  leaders: LeaderRow[];
  poolSize: number;
}

function PointsLeadersPanel({ tournamentId }: { tournamentId: number }) {
  const [data, setData] = useState<LeadersData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  // null = the API's default order (latest season's points, tie-break 2-season total).
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true); setError(false);
    fetch(`/api/tournaments/${tournamentId}/points-leaders`)
      .then((r) => r.json())
      .then((d) => { if (alive) { setData(d); setLoading(false); } })
      .catch(() => { if (alive) { setError(true); setLoading(false); } });
    return () => { alive = false; };
  }, [tournamentId]);

  if (loading) {
    return <div className="border-b border-border bg-card px-4 py-3 text-sm text-muted-foreground">Loading points leaders…</div>;
  }
  if (error || !data) {
    return <div className="border-b border-border bg-card px-4 py-3 text-sm text-red-500">Couldn’t load points leaders.</div>;
  }
  if (data.seasons.length === 0 || data.leaders.length === 0) {
    return (
      <div className="border-b border-border bg-card px-4 py-3 text-sm text-muted-foreground">
        No {data.config.label} points history for these squads yet.
      </div>
    );
  }

  // Latest season FIRST (leftmost). Ranking (from the API) is by latest-season points, so a
  // strong single season ranks high instead of being buried. Trend = rank movement older → latest.
  const cols = [...data.seasons].sort((a, b) => b - a);
  const newest = Math.max(...data.seasons);
  const oldest = Math.min(...data.seasons);

  // Rank within each season (by that season's total, desc) — drives the trend arrow.
  const seasonRank: Record<number, Map<number, number>> = {};
  for (const yr of cols) {
    const withData = data.leaders
      .filter((p) => p.seasons[yr])
      .sort((a, b) => p2(b, yr) - p2(a, yr));
    const m = new Map<number, number>();
    withData.forEach((p, i) => m.set(p.id, i + 1));
    seasonRank[yr] = m;
  }
  function p2(p: LeaderRow, yr: number) { return p.seasons[yr]?.total ?? 0; }

  // Rank movement older → latest (also the sort value for the Trend column).
  function trendOf(p: LeaderRow) {
    const rNew = seasonRank[newest].get(p.id);
    const rOld = seasonRank[oldest].get(p.id);
    return rNew != null && rOld != null ? rOld - rNew : null; // +ve = climbed
  }

  // Sortable columns. Default (sort === null) is the API order = latest season, desc.
  const activeKey = sort?.key ?? `y${newest}`;
  const activeDir = sort?.dir ?? "desc";
  // A player with no innings in a season has no value for that column — such rows always sink
  // to the bottom, in BOTH directions (an asc sort on 2024 should surface the lowest real
  // score, not the players who didn't play).
  function sortValue(p: LeaderRow): number | string | null {
    if (activeKey === "name") return p.name.toLowerCase();
    if (activeKey === "total") return p.inns ? p.total : null;
    if (activeKey === "avg") return p.inns ? p.avg : null;
    if (activeKey === "trend") return trendOf(p);
    const yr = Number(activeKey.slice(1));
    return p.seasons[yr] ? p2(p, yr) : null;
  }
  const rows = [...data.leaders].sort((a, b) => {
    const va = sortValue(a), vb = sortValue(b);
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    const cmp = typeof va === "string" ? va.localeCompare(vb as string) : (va as number) - (vb as number);
    const dirCmp = activeDir === "asc" ? cmp : -cmp;
    // Stable, meaningful tie-break: 2-season total (matches the API's tie-break).
    return dirCmp !== 0 ? dirCmp : b.total - a.total;
  });

  function toggleSort(key: string) {
    setSort((prev) => {
      const cur = prev ?? { key: `y${newest}`, dir: "desc" as const };
      if (cur.key === key) return { key, dir: cur.dir === "desc" ? "asc" : "desc" };
      // First click on a new column: names read best A→Z, numbers best-first.
      return { key, dir: key === "name" ? "asc" : "desc" };
    });
  }

  const sortLabel =
    activeKey === "name" ? "name" :
    activeKey === "total" ? "2-season total" :
    activeKey === "avg" ? "avg" :
    activeKey === "trend" ? "trend" :
    activeKey.slice(1);

  const kindLabel = data.config.kind === "franchise" ? "last 2 editions" : "this year + last";

  return (
    <div className="border-b border-border bg-card">
      <div className="px-3 py-2 md:px-4 flex items-center gap-2 flex-wrap">
        <h3 className="font-bold text-sm">Points Leaders</h3>
        <span className="text-xs text-muted-foreground">
          {data.config.label} · {cols.join(" & ")} ({kindLabel}) · sorted by {sortLabel} {activeDir === "desc" ? "↓" : "↑"} · squad players only · {data.leaders.length} shown
        </span>
        {sort && (
          <button
            onClick={() => setSort(null)}
            className="text-xs text-muted-foreground hover:text-foreground underline"
          >
            reset
          </button>
        )}
      </div>
      {/* overflow-x so the leaderboard scrolls sideways INSIDE this box on a phone instead of
          squeezing (or widening the page); min-w only bites below the desktop breakpoint. */}
      <div className="max-h-[62vh] overflow-y-auto overflow-x-auto">
        <table className="w-full min-w-[560px] md:min-w-0 text-xs">
          <thead className="sticky top-0 bg-card border-y border-border">
            <tr className="text-muted-foreground">
              <th className="text-left font-medium px-3 py-1.5 w-8">#</th>
              <th className="text-left font-medium px-2 py-1.5">
                <SortTh label="Player" col="name" activeKey={activeKey} activeDir={activeDir} onSort={toggleSort} />
              </th>
              {cols.map((yr) => (
                <th key={yr} className="text-right font-medium px-2 py-1.5">
                  <SortTh label={String(yr)} col={`y${yr}`} align="right" activeKey={activeKey} activeDir={activeDir} onSort={toggleSort} />
                </th>
              ))}
              <th className="text-right font-medium px-2 py-1.5">
                <SortTh label="Trend" col="trend" align="right" activeKey={activeKey} activeDir={activeDir} onSort={toggleSort} />
              </th>
              <th className="text-right font-medium px-2 py-1.5">
                <SortTh label="Total" col="total" align="right" activeKey={activeKey} activeDir={activeDir} onSort={toggleSort} />
              </th>
              <th className="text-right font-medium px-3 py-1.5">
                <SortTh label="Avg" col="avg" align="right" activeKey={activeKey} activeDir={activeDir} onSort={toggleSort} />
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p, i) => {
              const delta = trendOf(p);
              return (
                <tr key={p.id} className="border-b border-border/50 hover:bg-muted/40">
                  <td className="px-3 py-1.5 text-muted-foreground tabular-nums">{i + 1}</td>
                  <td className="px-2 py-1.5">
                    <span className="font-medium">{p.name}</span>
                    {p.isOverseas && <span className="text-blue-400 ml-1" title="Overseas">✈</span>}
                    <span className="text-muted-foreground ml-1">{p.team} · {p.role}</span>
                  </td>
                  {cols.map((yr) => {
                    const s = p.seasons[yr];
                    return (
                      <td key={yr} className={`px-2 py-1.5 text-right tabular-nums ${activeKey === `y${yr}` ? "font-semibold" : ""}`}>
                        {s ? (
                          <span title={`${s.inns} inns · avg ${s.avg}`}>
                            {s.total}<span className="text-muted-foreground/60 text-[10px]"> /{s.inns}</span>
                          </span>
                        ) : (
                          <span className="text-muted-foreground/40">—</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {delta == null ? (
                      <span className="text-muted-foreground/40">—</span>
                    ) : delta > 0 ? (
                      <span className="text-green-500" title={`Up ${delta} places vs ${oldest}`}>▲{delta}</span>
                    ) : delta < 0 ? (
                      <span className="text-red-500" title={`Down ${-delta} places vs ${oldest}`}>▼{-delta}</span>
                    ) : (
                      <span className="text-muted-foreground">–</span>
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-right font-bold tabular-nums">{p.total}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{p.avg}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Clickable column header for the Points Leaders table: click to sort, click again to flip.
function SortTh({
  label, col, align = "left", activeKey, activeDir, onSort,
}: {
  label: string; col: string; align?: "left" | "right";
  activeKey: string; activeDir: "asc" | "desc"; onSort: (col: string) => void;
}) {
  const active = activeKey === col;
  return (
    <button
      onClick={() => onSort(col)}
      title={`Sort by ${label}`}
      className={`inline-flex items-center gap-0.5 font-medium hover:text-foreground ${
        active ? "text-foreground" : ""
      } ${align === "right" ? "flex-row-reverse" : ""}`}
    >
      <span>{label}</span>
      <span className={`text-[9px] ${active ? "" : "opacity-25"}`}>
        {active ? (activeDir === "desc" ? "▼" : "▲") : "▼"}
      </span>
    </button>
  );
}

// ── Availability Panel ────────────────────────────────────────────

function AvailabilityPanel({ pool, onUpdate }: { pool: PoolPlayer[]; onUpdate: () => void }) {
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editStatus, setEditStatus] = useState("FIT");
  const [editNote, setEditNote] = useState("");

  const affected = pool.filter((p) => p.availability && p.availability !== "FIT");
  const unavailable = affected.filter((p) => p.availability === "UNAVAILABLE");
  const doubtful = affected.filter((p) => p.availability === "DOUBTFUL");
  const injured = affected.filter((p) => p.availability === "INJURED");

  // Search: show matching players from full pool (to add new flags)
  const searchResults = search.length >= 2
    ? pool.filter((p) => p.name.toLowerCase().includes(search.toLowerCase())).slice(0, 8)
    : [];

  const saveEdit = async (poolId: number) => {
    await fetch("/api/auction/availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ poolId, availability: editStatus, newsNotes: editNote }),
    });
    // Also update risk_note for display
    await fetch("/api/pool/update", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ poolId, risk_note: editNote || null }),
    });
    setEditingId(null);
    onUpdate();
  };

  const StatusBadge = ({ status }: { status: string }) => {
    const colors: Record<string, string> = {
      UNAVAILABLE: "bg-red-600 text-white",
      INJURED: "bg-orange-600 text-white",
      DOUBTFUL: "bg-yellow-600 text-black",
      FIT: "bg-green-600 text-white",
    };
    return (
      <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold shrink-0 ${colors[status] || "bg-muted"}`}>
        {status}
      </span>
    );
  };

  const PlayerRow = ({ p }: { p: PoolPlayer }) => {
    const isEditing = editingId === p.pool_id;
    return (
      <div className="py-2 px-3 border-b border-border last:border-b-0">
        <div className="flex flex-wrap items-center gap-2 md:flex-nowrap">
          <StatusBadge status={p.availability || "FIT"} />
          <span className="text-xs font-medium">{p.name}</span>
          {p.is_overseas ? <span className="text-sm text-blue-400">✈</span> : null}
          <span className="text-[10px] text-muted-foreground px-1.5 py-0.5 rounded bg-muted/50">{p.ipl_team}</span>
          <span className="text-[10px] text-muted-foreground">{p.role}</span>
          <button
            className="ml-auto text-[10px] text-muted-foreground hover:text-foreground px-2 py-1.5 md:px-0 md:py-0"
            onClick={() => {
              if (isEditing) { setEditingId(null); return; }
              setEditingId(p.pool_id);
              setEditStatus(p.availability || "FIT");
              setEditNote(p.risk_note || "");
            }}
          >
            {isEditing ? "cancel" : "edit"}
          </button>
        </div>
        {p.risk_note && !isEditing && (
          <div className="text-[11px] text-muted-foreground/80 mt-1 ml-0 md:ml-[72px] leading-snug">
            {p.risk_note}
          </div>
        )}
        {isEditing && (
          <div className="flex flex-wrap items-center gap-2 mt-2 ml-0 md:flex-nowrap md:ml-[72px]">
            <select
              className="text-base h-10 md:text-xs md:h-auto border rounded px-1.5 py-1 bg-background"
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value)}
            >
              <option value="FIT">FIT</option>
              <option value="DOUBTFUL">DOUBTFUL</option>
              <option value="INJURED">INJURED</option>
              <option value="UNAVAILABLE">UNAVAILABLE</option>
            </select>
            <input
              className="text-base h-10 md:text-xs md:h-auto border rounded px-2 py-1 bg-background flex-1 min-w-0"
              placeholder="Reason / notes"
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
            />
            <button
              className="text-xs px-3 py-2.5 md:px-2 md:py-1 bg-primary text-primary-foreground rounded"
              onClick={() => saveEdit(p.pool_id)}
            >
              Save
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="mx-3 mb-3 md:mx-4 border border-border rounded-lg bg-card overflow-hidden">
      <div className="px-3 py-2 bg-muted/30 border-b border-border flex flex-wrap items-center gap-x-3 gap-y-2 md:flex-nowrap">
        <span className="font-bold text-sm">Availability Tracker</span>
        <span className="text-xs text-muted-foreground">
          {unavailable.length} out · {injured.length} injured · {doubtful.length} doubtful
        </span>
        <input
          className="w-full text-base h-10 md:ml-auto md:text-xs md:h-auto md:w-48 border rounded px-2 py-1 bg-background"
          placeholder="Search player to update..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Search results */}
      {searchResults.length > 0 && (
        <div className="border-b border-border">
          <div className="px-3 py-1 bg-blue-500/10 text-[11px] font-bold text-blue-400 uppercase tracking-wider">
            Search Results
          </div>
          {searchResults.map((p) => <PlayerRow key={`s-${p.pool_id}`} p={p} />)}
        </div>
      )}

      {affected.length === 0 && searchResults.length === 0 && (
        <div className="p-3 text-sm text-center text-green-400">
          All players fit and available
        </div>
      )}

      {unavailable.length > 0 && (
        <div>
          <div className="px-3 py-1 bg-red-500/10 text-[11px] font-bold text-red-400 uppercase tracking-wider">
            Ruled Out — Full Season ({unavailable.length})
          </div>
          {unavailable.map((p) => <PlayerRow key={p.pool_id} p={p} />)}
        </div>
      )}
      {injured.length > 0 && (
        <div>
          <div className="px-3 py-1 bg-orange-500/10 text-[11px] font-bold text-orange-400 uppercase tracking-wider">
            Injured ({injured.length})
          </div>
          {injured.map((p) => <PlayerRow key={p.pool_id} p={p} />)}
        </div>
      )}
      {doubtful.length > 0 && (
        <div>
          <div className="px-3 py-1 bg-yellow-500/10 text-[11px] font-bold text-yellow-500 uppercase tracking-wider">
            Doubtful / Late ({doubtful.length})
          </div>
          {doubtful.map((p) => <PlayerRow key={p.pool_id} p={p} />)}
        </div>
      )}
    </div>
  );
}

// ── AI Auction Advisor ────────────────────────────────────────────

function buildAuctionContext(
  pool: PoolPlayer[],
  participants: Participant[],
  myId: number | undefined,
  marketFactor: number,
  getAdjustedPrice: (p: PoolPlayer) => number,
  pursePerFriend: number,
  playersPerFriend: number,
  watchlist: Record<number, { color: string | null; priority: number; notes: string | null }>,
  teamPitchBreakdown: Record<string, { F: number; B: number; T: number }>,
): string {
  const sold = pool.filter((p) => p.status === "SOLD");
  const available = pool.filter((p) => p.status === "AVAILABLE");
  const pctSold = pool.length > 0 ? sold.length / pool.length : 0;
  const phase = pctSold < 0.3 ? "Early" : pctSold < 0.7 ? "Mid" : "Late";

  const withEst = sold.filter((p) => p.sold_price && p.val_expected > 0);
  const avgPremium = withEst.length > 0
    ? withEst.reduce((s, p) => s + p.sold_price! / p.val_expected, 0) / withEst.length
    : 1;

  const lines: string[] = [];

  // A. Auction rules
  lines.push("AUCTION RULES:");
  lines.push(`- ${participants.length}-friend fantasy auction for IPL 2026 using Dream11 scoring.`);
  lines.push(`- Each friend drafts ${playersPerFriend} players from a shared pool within a ${pursePerFriend} Cr budget.`);
  lines.push("- NO overseas cap, NO role restrictions, NO minimum by role. A friend can pick 15 batters if they want.");
  lines.push("- The ONLY goal is maximizing total Dream11 fantasy points across all IPL matches. Role balance is irrelevant.");
  lines.push("- Dream11 scoring: Runs +1/run, +4 bonus at 50, +8 at 100, +2/six. Wickets +25/wkt, +8 for 4-fer, +16 for 5-fer. Catches +8, Stumpings +12. Economy & SR bonuses/penalties apply (min 2 overs / 10 balls). Captain gets 2x points, Vice-captain 1.5x.");
  lines.push("");

  // B. Terminology
  lines.push("KEY TERMS:");
  lines.push("- EFPPM = Expected Fantasy Points Per Match (higher = better). This is the primary value metric.");
  lines.push("- Market Factor = totalRemainingPurse / sum(top N expected prices). >1 means money is chasing fewer players (inflation).");
  lines.push("- Adj Price = val_expected × marketFactor (what a player would likely sell for now).");
  lines.push("- val_floor / val_ceiling = estimated min/max price range.");
  lines.push("");

  // C. Auction state
  lines.push(`AUCTION STATE: ${phase} phase, ${sold.length}/${pool.length} sold (${(pctSold * 100).toFixed(0)}%), market factor ${marketFactor.toFixed(2)}x, avg sale premium ${avgPremium.toFixed(2)}x`);
  lines.push("");

  // D. Participants with bought players
  lines.push("PARTICIPANTS:");
  lines.push("Name | Purse Left | Slots Left | Avg EFPPM | Cr/Slot");
  for (const f of participants) {
    const bought = sold.filter((p) => p.sold_to_participant === f.id);
    let totalEfppm = 0;
    for (const p of bought) totalEfppm += p.efppm || 0;
    const slotsLeft = playersPerFriend - bought.length;
    const avgPerSlot = slotsLeft > 0 ? (f.remaining_purse / slotsLeft).toFixed(1) : "0";
    const avgEfppm = bought.length > 0 ? (totalEfppm / bought.length).toFixed(0) : "-";
    const meTag = f.id === myId ? " (ME)" : "";
    lines.push(`${f.name}${meTag} | ${f.remaining_purse.toFixed(1)}Cr | ${slotsLeft} slots | avg ${avgEfppm} EFPPM | ${avgPerSlot}Cr/slot`);
    if (bought.length > 0) {
      const boughtList = bought
        .sort((a, b) => (b.sold_price || 0) - (a.sold_price || 0))
        .map((p) => `${p.name} (${p.role}, ${p.sold_price}Cr, EFPPM ${p.efppm.toFixed(0)})`)
        .join(", ");
      lines.push(`  Bought: ${boughtList}`);
    }
  }
  lines.push("");

  // E. Watchlist (available only)
  const watchedAvailable = available.filter((p) => p.player_id in watchlist);
  if (watchedAvailable.length > 0) {
    lines.push("MY WATCHLIST (priority targets still available):");
    for (const p of watchedAvailable.sort((a, b) => (watchlist[a.player_id]?.priority || 0) - (watchlist[b.player_id]?.priority || 0))) {
      const w = watchlist[p.player_id];
      const notes = w?.notes ? ` — ${w.notes}` : "";
      lines.push(`- ${p.name} | ${p.role} | EFPPM ${p.efppm.toFixed(1)} | Adj ${getAdjustedPrice(p).toFixed(1)}Cr${notes}`);
    }
    lines.push("");
  }

  // F. Top available players (expanded + stats)
  const topAvail = available.filter((p) => p.efppm > 0).sort((a, b) => b.efppm - a.efppm).slice(0, 50);
  lines.push("TOP 50 AVAILABLE PLAYERS (by EFPPM):");
  lines.push("Name | Role | OVS | EFPPM | Base | Adj | Team | M | Key Stats | AvgFP | Risk");
  for (const p of topAvail) {
    const ovs = p.is_overseas ? "Y" : "N";
    let stats = "";
    if (p.role === "BAT" || p.role === "WK") {
      stats = `Avg:${p.bat_avg?.toFixed(1) || "-"} SR:${p.bat_sr?.toFixed(0) || "-"} 50s:${p.fifties || 0} 100s:${p.hundreds || 0}`;
    } else if (p.role === "BOWL") {
      stats = `Econ:${p.bowl_econ?.toFixed(1) || "-"} Wkts:${p.wickets || 0} BwlAvg:${p.bowl_avg?.toFixed(1) || "-"}`;
    } else {
      stats = `Avg:${p.bat_avg?.toFixed(1) || "-"} SR:${p.bat_sr?.toFixed(0) || "-"} Econ:${p.bowl_econ?.toFixed(1) || "-"} Wkts:${p.wickets || 0}`;
    }
    const risk = p.risk_note || (p.availability && p.availability !== "FIT" ? p.availability : "-");
    lines.push(`${p.name} | ${p.role} | ${ovs} | ${p.efppm.toFixed(1)} | ${p.val_expected.toFixed(1)} | ${getAdjustedPrice(p).toFixed(1)} | ${p.ipl_team} | ${p.matches || 0} | ${stats} | ${p.avg_fantasy_points?.toFixed(0) || "-"} | ${risk}`);
  }
  lines.push("");

  // G. Pitch breakdown
  if (Object.keys(teamPitchBreakdown).length > 0) {
    lines.push("TEAM PITCH BREAKDOWN (IPL 2026 — Phase 1 schedule, F=Flat/batting, B=Balanced, T=Tricky/bowling):");
    for (const [team, pb] of Object.entries(teamPitchBreakdown)) {
      lines.push(`${team}: ${pb.F}F + ${pb.B}B + ${pb.T}T`);
    }
    lines.push("");
  }

  // H. Recent sales (by recency)
  const recentSales = sold
    .filter((p) => p.sold_price)
    .sort((a, b) => {
      if (a.sold_at && b.sold_at) return b.sold_at.localeCompare(a.sold_at);
      return (b.sold_price || 0) - (a.sold_price || 0);
    })
    .slice(0, 20);
  if (recentSales.length > 0) {
    lines.push("RECENT SALES (newest first):");
    lines.push("Player | Role | Buyer | Price | Est | Premium");
    for (const p of recentSales) {
      const buyer = participants.find((f) => f.id === p.sold_to_participant);
      const premium = p.val_expected > 0 ? (p.sold_price! / p.val_expected).toFixed(2) + "x" : "-";
      lines.push(`${p.name} | ${p.role} | ${buyer?.short_name || "?"} | ${p.sold_price}Cr | ${p.val_expected.toFixed(1)}Cr | ${premium}`);
    }
  }

  return lines.join("\n");
}

interface AdvisorMessage {
  id: number;
  role: "user" | "assistant" | "error";
  content: string;
}

function AuctionAdvisor({
  pool,
  participants,
  myId,
  marketFactor,
  getAdjustedPrice,
  pursePerFriend,
  playersPerFriend,
  watchlist,
  teamPitchBreakdown,
  onClose,
}: {
  pool: PoolPlayer[];
  participants: Participant[];
  myId: number | undefined;
  marketFactor: number;
  getAdjustedPrice: (p: PoolPlayer) => number;
  pursePerFriend: number;
  playersPerFriend: number;
  watchlist: Record<number, { color: string | null; priority: number; notes: string | null }>;
  teamPitchBreakdown: Record<string, { F: number; B: number; T: number }>;
  /** Phone only — dismisses the bottom sheet (desktop closes it from the header toggle). */
  onClose?: () => void;
}) {
  const [messages, setMessages] = useState<AdvisorMessage[]>([
    { id: 0, role: "assistant", content: "Ask me anything — \"Should I bid 16 for Pant?\", \"Who should I target next?\", \"Will Pradeep run out of budget?\"" },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const msgId = useRef(1);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const send = async () => {
    const q = input.trim();
    if (!q || sending) return;

    const userMsg: AdvisorMessage = { id: msgId.current++, role: "user", content: q };
    const assistantMsg: AdvisorMessage = { id: msgId.current++, role: "assistant", content: "" };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setInput("");
    setSending(true);

    const history = messages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .slice(-20)
      .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

    const context = buildAuctionContext(pool, participants, myId, marketFactor, getAdjustedPrice, pursePerFriend, playersPerFriend, watchlist, teamPitchBreakdown);

    try {
      const res = await fetch("/api/auction/advisor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ context, question: q, history }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Request failed" }));
        setMessages((prev) =>
          prev.map((m) => m.id === assistantMsg.id ? { ...m, role: "error", content: err.error || "Request failed" } : m)
        );
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        setMessages((prev) =>
          prev.map((m) => m.id === assistantMsg.id ? { ...m, role: "error", content: "No response stream" } : m)
        );
        return;
      }

      const decoder = new TextDecoder();
      let accumulated = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulated += decoder.decode(value, { stream: true });
        const current = accumulated;
        setMessages((prev) =>
          prev.map((m) => m.id === assistantMsg.id ? { ...m, content: current } : m)
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Network error";
      setMessages((prev) =>
        prev.map((m) => m.id === assistantMsg.id ? { ...m, role: "error", content: msg } : m)
      );
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-card border-t border-border rounded-t-xl rounded-b-none shadow-xl z-50 md:fixed md:bottom-4 md:left-4 md:w-[400px] md:h-[440px] md:flex-none md:border md:rounded-t-lg md:rounded-b-lg">
      <div className="relative px-3 py-2 border-b border-border bg-muted/30 rounded-t-lg">
        <div className="font-bold text-sm">AI Advisor</div>
        <div className="text-[10px] text-muted-foreground">Strategy questions with full auction context</div>
        {onClose && (
          <button
            onClick={onClose}
            className="md:hidden absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-muted-foreground hover:text-foreground"
            title="Close AI Advisor"
          >
            ✕
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`text-sm px-3 py-2 rounded-lg whitespace-pre-wrap ${
              m.role === "user"
                ? "bg-primary text-primary-foreground ml-8"
                : m.role === "error"
                  ? "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 mr-8"
                  : "bg-muted mr-8"
            }`}
          >
            {m.content || (sending ? "..." : "")}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <div className="p-2 border-t border-border">
        {/* text-base below md: iOS auto-zooms the whole page on focusing any input under 16px */}
        <div className="flex gap-2">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") send();
            }}
            placeholder="Should I bid 16 for Pant?"
            className="flex-1 min-w-0 text-base md:text-sm px-3 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
            disabled={sending}
          />
          <button
            onClick={send}
            disabled={sending || !input.trim()}
            className="shrink-0 px-3 py-2 min-h-[44px] md:min-h-0 text-sm rounded-lg bg-primary text-primary-foreground disabled:opacity-50"
          >
            {sending ? "..." : "Ask"}
          </button>
        </div>
      </div>
    </div>
  );
}
