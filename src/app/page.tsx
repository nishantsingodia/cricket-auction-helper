"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/ThemeToggle";

interface Auction {
  id: number;
  name: string;
  tournament_name: string;
  match_format: string;
  num_friends: number;
  purse_per_friend: number;
  players_per_friend: number;
  status: string;
  created_at: string;
  total_players: number;
  sold_players: number;
}

interface FriendInput {
  name: string;
  shortName: string;
  isMe: boolean;
}

export default function HomePage() {
  const router = useRouter();
  const [auctions, setAuctions] = useState<Auction[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  // Tournament options for the player pool source
  const TOURNAMENTS = [
    {
      id: "IPL 2026",
      label: "IPL 2026",
      format: "T20",
      note: "Squads auto-fetched from official sources",
    },
    {
      id: "Women's T20 WC 2026",
      label: "Women's T20 WC 2026",
      format: "T20",
      note: "10 nations · official announced squads",
    },
    {
      id: "MLC 2026",
      label: "MLC 2026",
      format: "T20",
      note: "6 USA franchises · valued on MLC 2023-25 + IPL/T20I",
    },
    {
      id: "LPL 2026",
      label: "LPL 2026",
      format: "T20",
      note: "5 Sri Lanka franchises · valued on LPL + IPL/T20I form (venue-neutral)",
    },
    {
      id: "CPL 2026",
      label: "CPL 2026",
      format: "T20",
      note: "7 Caribbean franchises · valued on CPL 2025/24 + franchise-T20 form, bowl-leaning venues",
    },
    {
      id: "WCPL 2026",
      label: "WCPL 2026",
      format: "T20",
      note: "4 Caribbean franchises · 8 matches, all at Kensington Oval · valued on WCPL 2025/24 + WPL/WBBL/T20I form, venue-neutral",
    },
    {
      id: "WBBL 2026",
      label: "WBBL|12 2026",
      format: "T20",
      note: "8 Australian franchises · 10 league games + 3 finals · valued on WBBL 2025/24 + WPL/T20I form",
    },
    {
      id: "BBL 2026-27",
      label: "BBL|16 2026-27",
      format: "T20",
      note: "8 Australian clubs · 10 league games + 4 finals · max 3 overseas in an XI · valued on BBL|15/14 + franchise-T20/T20I form",
    },
    {
      id: "ETPL 2026",
      label: "ETPL 2026",
      format: "T20",
      note: "6 NED/SCO/IRE franchises · inaugural season, no league history · valued on Blast/Hundred + all-T20 form, venue-neutral",
    },
    {
      id: "India vs England Men's T20 2026",
      label: "India vs England Men's T20 2026",
      format: "T20",
      note: "5-match bilateral T20I · recent T20I + IPL form, bowl-leaning venues",
    },
    {
      // The id MUST equal IND_VS_WI_T20_2026_NAME — /api/pool/fetch branches on tournament_name.
      id: "India vs West Indies Men's T20I 2026",
      label: "India vs West Indies Men's T20I 2026",
      format: "T20",
      note: "Bilateral T20I · recent T20I (top-8) + IPL/CPL form, 60/40 recency",
    },
    {
      // The id MUST equal ENG_SL_IND_AFG_T20_2026_NAME — /api/pool/fetch branches on tournament_name.
      id: "ENG v SL + IND v AFG T20I 2026",
      label: "ENG v SL + IND v AFG T20I 2026",
      format: "T20",
      note: "TWIN bilateral \u00b7 2 concurrent 3-match T20I series, 4 teams, one purse \u00b7 opposition-adjusted, widest quality gate (AFG have no cricsheet T20I data)",
    },
    {
      // The id MUST equal PAK_SL_IND_WI_T20_2026_NAME — /api/pool/fetch branches on tournament_name.
      id: "PAK v SL + IND v WI T20I 2026",
      label: "PAK v SL + IND v WI T20I 2026",
      format: "T20",
      note: "TWIN bilateral \u00b7 PAK v SL (3) + IND v WI T20Is 2\u20134, 4 teams, one purse \u00b7 opposition-adjusted (WI \u22126%)",
    },
    {
      // The id MUST equal PAK_ENG_SL_ODI_TRI_2026_NAME \u2014 /api/pool/fetch reads the tri-odi-tours registry.
      id: "PAK v ENG v SL ODI Tri-Series 2026",
      label: "PAK v ENG v SL ODI Tri-Series 2026",
      format: "ODI",
      note: "ODI tri-series (Pakistan) \u00b7 double round robin + final \u00b7 ODI form, 36mo, weak-opp discounted",
    },
    {
      // The id MUST equal AFG_BAN_ZIM_ODI_TRI_2026_NAME \u2014 /api/pool/fetch branches on tournament_name.
      id: "AFG v BAN v ZIM ODI Tri-Series 2026",
      label: "AFG v BAN v ZIM ODI Tri-Series 2026",
      format: "ODI",
      note: "ODI tri-series (UAE) \u00b7 3 league games + final \u00b7 ODI form, AFG via franchise-T20 proxy (cricsheet withholds AFG)",
    },
    {
      // The id MUST equal SA_AUS_ENG_SL_ODI_2026_NAME \u2014 /api/pool/fetch branches on tournament_name.
      id: "SA v AUS + ENG v SL ODI 2026",
      label: "SA v AUS + ENG v SL ODI 2026",
      format: "ODI",
      note: "TWIN bilateral (ODI) \u00b7 2 concurrent 3-match ODI series, 4 teams, one purse \u00b7 ODI-only form vs top-8, 36mo windows, opposition-adjusted",
    },
    {
      id: "The Hundred Men 2026",
      label: "The Hundred Men 2026",
      format: "T20",
      note: "8 franchises · D11 Hundred FPS · Hundred+T20/IPL form, bowl-leaning venues",
    },
    {
      id: "The Hundred Women 2026",
      label: "The Hundred Women 2026",
      format: "T20",
      note: "8 franchises · D11 Hundred FPS · Hundred+WPL form, bowl-leaning venues",
    },
    {
      id: "Ireland vs West Indies Women's ODI 2026",
      label: "Ireland vs West Indies Women's ODI 2026",
      format: "ODI",
      note: "3-match women's ODI bilateral · valued on women's ODI form (36mo), venue-neutral",
    },
    {
      id: "New Zealand vs West Indies Men's ODI 2026",
      label: "New Zealand vs West Indies Men's ODI 2026",
      format: "ODI",
      note: "5-match men's ODI bilateral · ODI form vs top-8 (36mo) · bowl-leaning Caribbean venues",
    },
    {
      // The id MUST equal ENG_VS_PAK_TEST_2026_NAME — /api/pool/fetch branches on tournament_name.
      id: "England vs Pakistan Men's Test 2026",
      label: "England vs Pakistan Men's Test 2026",
      format: "TEST",
      note: "3-Test bilateral · D11 Test FPS scored per innings · red-ball form only (60mo), FC display-only",
    },
    {
      // The id MUST equal SA_VS_AUS_TEST_2026_NAME — registered in src/lib/squads/test-tours.ts.
      id: "South Africa vs Australia Men's Test 2026",
      label: "South Africa vs Australia Men's Test 2026",
      format: "TEST",
      note: "3-Test bilateral · D11 Test FPS scored per innings · red-ball form only (60mo), FC display-only",
    },
    {
      // The id MUST equal TESTS_TWIN_2026_NAME — registered in src/lib/squads/test-tours.ts.
      id: "SA v ENG + AUS v NZ Men's Tests 2026-27",
      label: "SA v ENG + AUS v NZ Men's Tests 2026-27 (twin)",
      format: "TEST",
      note: "Twin Test pool · SA v ENG 3 Tests + AUS v NZ Tests 2–4 (Adelaide / MCG / SCG) · red-ball form (60mo) + county/Shield prior",
    },
    {
      // The id MUST equal SA_VS_ENG_TEST_2026_NAME — registered in src/lib/squads/test-tours.ts.
      id: "South Africa vs England Men's Test 2026-27",
      label: "South Africa vs England Men's Test 2026-27",
      format: "TEST",
      note: "3-Test bilateral (Wanderers / Centurion / Newlands) · D11 Test FPS per innings · red-ball form (60mo) + county-form prior",
    },
  ];

  // Create form state
  const [tournament, setTournament] = useState("IPL 2026");
  const [auctionName, setAuctionName] = useState("Friends IPL Draft 2026");
  const [numFriends, setNumFriends] = useState(4);
  const [purse, setPurse] = useState(120);
  const [playersPerFriend, setPlayersPerFriend] = useState(15);
  const [numCaptains, setNumCaptains] = useState(1);
  const [numViceCaptains, setNumViceCaptains] = useState(1);
  // Movable-armband house rule: in-tournament C/VC changes allowed per friend (0 = off).
  const [changesAllowed, setChangesAllowed] = useState(0);
  // Best-N-of-M house rule: only each friend's best N picks score (0/blank = every pick counts).
  const [countingPicks, setCountingPicks] = useState(0);
  const [friends, setFriends] = useState<FriendInput[]>([
    { name: "", shortName: "", isMe: true },
    { name: "", shortName: "", isMe: false },
    { name: "", shortName: "", isMe: false },
    { name: "", shortName: "", isMe: false },
  ]);
  const [creating, setCreating] = useState(false);
  const [fetchingSquads, setFetchingSquads] = useState(false);

  useEffect(() => {
    fetch("/api/auctions")
      .then((r) => r.json())
      .then((data) => setAuctions(data.auctions || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  // Sync friends list with numFriends
  useEffect(() => {
    setFriends((prev) => {
      const next: FriendInput[] = [];
      for (let i = 0; i < numFriends; i++) {
        next.push(
          prev[i] || {
            name: "",
            shortName: "",
            isMe: i === 0 && !prev.some((f) => f.isMe),
          }
        );
      }
      // Ensure exactly one isMe
      if (!next.some((f) => f.isMe) && next.length > 0) {
        next[0].isMe = true;
      }
      return next;
    });
  }, [numFriends]);

  const updateFriend = (
    idx: number,
    field: keyof FriendInput,
    value: string | boolean
  ) => {
    setFriends((prev) => {
      const next = [...prev];
      if (field === "isMe") {
        next.forEach((f, i) => (f.isMe = i === idx));
      } else {
        next[idx] = { ...next[idx], [field]: value };
      }
      return next;
    });
  };

  const handleCreate = async () => {
    const filledFriends = friends.filter((f) => f.name.trim());
    if (filledFriends.length !== numFriends) {
      alert("Please fill in all friend names");
      return;
    }

    setCreating(true);
    try {
      const res = await fetch("/api/auctions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: auctionName,
          numFriends,
          pursePerFriend: purse,
          playersPerFriend,
          numCaptains,
          numViceCaptains,
          changesAllowed,
          countingPicks: countingPicks > 0 ? countingPicks : null,
          tournamentName: tournament,
          matchFormat:
            TOURNAMENTS.find((t) => t.id === tournament)?.format || "T20",
          friends: friends.map((f) => ({
            name: f.name.trim(),
            shortName:
              f.shortName.trim() ||
              f.name.trim().substring(0, 3).toUpperCase(),
            isMe: f.isMe,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      const auctionId = data.auctionId;

      // Fetch IPL squads
      setFetchingSquads(true);
      const fetchRes = await fetch("/api/pool/fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ auctionId }),
      });

      const fetchData = await fetchRes.json();
      if (!fetchRes.ok) {
        console.error("Squad fetch failed:", fetchData.error);
      }

      router.push(`/auction/${auctionId}`);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to create auction");
      setCreating(false);
      setFetchingSquads(false);
    }
  };

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="mb-8 text-center relative">
          <div className="absolute right-0 top-0">
            <ThemeToggle />
          </div>
          <h1 className="text-4xl font-bold text-foreground">
            Cricket Auction Helper
          </h1>
          <p className="text-muted-foreground mt-2">
            Fantasy Cricket Auction Intelligence Engine
          </p>
        </div>

        {/* Existing Auctions */}
        {!showCreate && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold">Your Auctions</h2>
              <Button size="lg" onClick={() => setShowCreate(true)}>
                + Create New Auction
              </Button>
            </div>

            {loading ? (
              <p className="text-muted-foreground text-center py-12">
                Loading...
              </p>
            ) : auctions.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="py-12 text-center">
                  <p className="text-muted-foreground mb-4">
                    No auctions yet. Create your first one!
                  </p>
                  <Button onClick={() => setShowCreate(true)}>
                    Create New Auction
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-4">
                {auctions.map((a) => (
                  <Card
                    key={a.id}
                    className="cursor-pointer hover:bg-muted/30 transition-colors"
                    onClick={() => router.push(`/auction/${a.id}`)}
                  >
                    <CardContent className="flex items-center justify-between py-4">
                      <div>
                        <h3 className="font-semibold text-lg">{a.name}</h3>
                        <p className="text-sm text-muted-foreground">
                          {a.tournament_name} &middot; {a.num_friends} friends
                          &middot; {a.purse_per_friend} Cr purse
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right text-sm">
                          <p className="font-medium">
                            {a.sold_players}/{a.total_players} sold
                          </p>
                          <p className="text-muted-foreground">
                            {new Date(a.created_at).toLocaleDateString()}
                          </p>
                        </div>
                        <Badge
                          variant={
                            a.status === "COMPLETED"
                              ? "default"
                              : a.status === "LIVE"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {a.status}
                        </Badge>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Create New Auction */}
        {showCreate && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold">Create New Auction</h2>
              <Button variant="ghost" onClick={() => setShowCreate(false)}>
                Cancel
              </Button>
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Tournament</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {TOURNAMENTS.map((t) => {
                    const selected = tournament === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTournament(t.id)}
                        className={`text-left rounded-lg border p-3 transition-colors ${
                          selected
                            ? "border-primary bg-primary/10"
                            : "border-border hover:bg-muted/40"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{t.label}</span>
                          <Badge variant="outline" className="text-xs">
                            {t.format}
                          </Badge>
                          {selected && (
                            <Badge className="text-xs ml-auto">Selected</Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-1">
                          {t.note}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Auction Setup</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <label className="text-sm font-medium mb-1 block">
                    Auction Name
                  </label>
                  <Input
                    value={auctionName}
                    onChange={(e) => setAuctionName(e.target.value)}
                    placeholder="e.g., Friends IPL Draft 2026"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <label className="text-sm font-medium mb-1 block">
                      Friends
                    </label>
                    <Input
                      type="number"
                      min={2}
                      max={10}
                      value={numFriends}
                      onChange={(e) =>
                        setNumFriends(
                          Math.max(
                            2,
                            Math.min(10, parseInt(e.target.value) || 2)
                          )
                        )
                      }
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1 block">
                      Purse (Cr)
                    </label>
                    <Input
                      type="number"
                      min={10}
                      value={purse}
                      onChange={(e) =>
                        setPurse(parseFloat(e.target.value) || 120)
                      }
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1 block">
                      Players/Friend
                    </label>
                    <Input
                      type="number"
                      min={5}
                      max={25}
                      value={playersPerFriend}
                      onChange={(e) =>
                        setPlayersPerFriend(parseInt(e.target.value) || 15)
                      }
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1 block">
                      C / VC
                    </label>
                    <div className="flex gap-2">
                      <Input
                        type="number"
                        min={0}
                        max={3}
                        value={numCaptains}
                        onChange={(e) =>
                          setNumCaptains(parseInt(e.target.value) || 1)
                        }
                        className="w-16"
                        title="Captains"
                      />
                      <Input
                        type="number"
                        min={0}
                        max={3}
                        value={numViceCaptains}
                        onChange={(e) =>
                          setNumViceCaptains(parseInt(e.target.value) || 1)
                        }
                        className="w-16"
                        title="Vice-Captains"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1 block">
                      Changes
                    </label>
                    <Input
                      type="number"
                      min={0}
                      max={10}
                      value={changesAllowed}
                      onChange={(e) =>
                        setChangesAllowed(
                          Math.max(0, parseInt(e.target.value) || 0)
                        )
                      }
                      title="In-tournament C/VC armband changes allowed per friend (0 = fixed armband). >0 widens the C/VC price premium and lowers its peak, since the captaincy multiplier is shared across your top players over the season."
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1 block">
                      Best N count
                    </label>
                    <Input
                      type="number"
                      min={0}
                      max={playersPerFriend}
                      value={countingPicks}
                      onChange={(e) =>
                        setCountingPicks(
                          Math.max(0, parseInt(e.target.value) || 0)
                        )
                      }
                      title="Only each friend's best N picks score (e.g. 16 of 20, 40 of 45). 0 = every pick counts. The non-counting picks are priced at the floor."
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Friends</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {friends.map((f, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <span className="text-sm text-muted-foreground w-6">
                      {i + 1}.
                    </span>
                    <Input
                      value={f.name}
                      onChange={(e) => updateFriend(i, "name", e.target.value)}
                      placeholder={`Friend ${i + 1} name`}
                      className="flex-1"
                    />
                    <Input
                      value={f.shortName}
                      onChange={(e) =>
                        updateFriend(i, "shortName", e.target.value)
                      }
                      placeholder="Short"
                      className="w-20"
                      maxLength={4}
                    />
                    <label className="flex items-center gap-1 cursor-pointer text-sm whitespace-nowrap">
                      <input
                        type="radio"
                        name="isMe"
                        checked={f.isMe}
                        onChange={() => updateFriend(i, "isMe", true)}
                        className="accent-green-500"
                      />
                      Me
                    </label>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Button
              size="lg"
              className="w-full"
              onClick={handleCreate}
              disabled={creating}
            >
              {fetchingSquads
                ? "Fetching IPL Squads..."
                : creating
                  ? "Creating Auction..."
                  : "Create Auction & Fetch Squads"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
