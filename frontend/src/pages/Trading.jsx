import { useEffect, useState } from "react";
import { getBalance, placeOrder, getOpenOrders, getOHLC, getTicker, getOrderBook, cancelOrder } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { toast } from "sonner";
import { ShoppingCart, X } from "lucide-react";

const PAIRS = ["XBTUSD", "ETHUSD", "SOLUSD", "ADAUSD", "DOTUSD", "AVAXUSD", "LINKUSD", "XRPUSD"];

export default function Trading() {
  const [pair, setPair] = useState("XBTUSD");
  const [interval, setInterval_] = useState(60);
  const [candles, setCandles] = useState([]);
  const [ticker, setTicker] = useState(null);
  const [book, setBook] = useState(null);
  const [balances, setBalances] = useState([]);
  const [openOrders, setOpenOrders] = useState({});
  const [keysMissing, setKeysMissing] = useState(false);

  // Order form
  const [side, setSide] = useState("buy");
  const [ordertype, setOrdertype] = useState("market");
  const [volume, setVolume] = useState("0.001");
  const [price, setPrice] = useState("");
  const [validateOnly, setValidateOnly] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const refreshMarket = async () => {
    try {
      const [o, t, b] = await Promise.all([
        getOHLC(pair, interval).catch(() => ({ candles: [] })),
        getTicker(pair).catch(() => null),
        getOrderBook(pair, 15).catch(() => null),
      ]);
      setCandles(o.candles || []);
      setTicker(t);
      setBook(b);
    } catch {}
  };

  const refreshAccount = async () => {
    try {
      const [bal, oo] = await Promise.all([
        getBalance().catch((e) => { if (e?.response?.status === 400) setKeysMissing(true); return { balances: [] }; }),
        getOpenOrders().catch(() => ({ open: {} })),
      ]);
      setBalances(bal.balances || []);
      setOpenOrders((oo && oo.open) || {});
      if ((bal.balances || []).length > 0) setKeysMissing(false);
    } catch {}
  };

  useEffect(() => { refreshMarket(); /* eslint-disable-next-line */ }, [pair, interval]);
  useEffect(() => {
    refreshAccount();
    const id = window.setInterval(() => { refreshMarket(); refreshAccount(); }, 15000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line
  }, [pair]);

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = { pair, type: side, ordertype, volume, validate_only: validateOnly };
      if (ordertype === "limit") payload.price = price;
      const r = await placeOrder(payload);
      toast.success(validateOnly ? "Order validated (dry-run)" : "Order placed");
      console.log("order", r);
      await refreshAccount();
    } catch (e) {
      toast.error("Order failed: " + (e?.response?.data?.detail || e.message));
    } finally {
      setSubmitting(false);
    }
  };

  const lastPrice = ticker ? Object.values(ticker)[0]?.c?.[0] : null;

  return (
    <div className="space-y-4" data-testid="trading-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Trading</h1>
          <p className="text-xs font-mono text-[#646A7A] mt-1">
            Place manual orders on Kraken · OHLC + Order Book · 24/7 · {pair}
            {lastPrice && <> · last <span className="text-zinc-100">{lastPrice}</span></>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={pair} onValueChange={setPair}>
            <SelectTrigger className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 w-32" data-testid="trading-pair-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-[#12141A] border-[#222630] font-mono text-xs">
              {PAIRS.map((p) => <SelectItem key={p} value={p} className="font-mono">{p}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={String(interval)} onValueChange={(v) => setInterval_(parseInt(v, 10))}>
            <SelectTrigger className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 w-24" data-testid="trading-interval-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-[#12141A] border-[#222630] font-mono text-xs">
              {[1, 5, 15, 30, 60, 240, 1440].map((m) => (
                <SelectItem key={m} value={String(m)} className="font-mono">{m}m</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {keysMissing && (
        <div className="panel p-3 border-amber-700 bg-amber-950/20 text-xs font-mono text-amber-400" data-testid="keys-missing-banner">
          KRAKEN_API_KEY / KRAKEN_PRIVATE_KEY not configured — set them in Config to enable account & trading.
        </div>
      )}

      <div className="grid grid-cols-12 gap-4">
        {/* Chart */}
        <div className="panel p-4 col-span-12 lg:col-span-8" data-testid="trading-chart">
          <div className="text-xs font-mono uppercase tracking-widest text-[#38BDF8] mb-3">Price · {pair}</div>
          <div style={{ width: "100%", height: 380, minHeight: 380 }}>
            <ResponsiveContainer width="100%" height="100%" minHeight={380}>
              <LineChart data={candles}>
                <CartesianGrid strokeDasharray="3 3" stroke="#222630" />
                <XAxis dataKey="time" stroke="#646A7A" fontSize={10}
                  tickFormatter={(t) => new Date(t * 1000).toLocaleTimeString()}
                  tick={{ fontFamily: "JetBrains Mono" }} />
                <YAxis stroke="#646A7A" fontSize={10} domain={["auto", "auto"]} tick={{ fontFamily: "JetBrains Mono" }} />
                <Tooltip
                  contentStyle={{ background: "#12141A", border: "1px solid #222630", borderRadius: 2, fontFamily: "JetBrains Mono", fontSize: 11 }}
                  labelFormatter={(t) => new Date(t * 1000).toLocaleString()}
                  itemStyle={{ color: "#fafafa" }} />
                <Line type="monotone" dataKey="close" stroke="#38BDF8" strokeWidth={1.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Order book */}
        <div className="panel col-span-12 lg:col-span-4" data-testid="orderbook">
          <div className="px-4 py-3 border-b border-[#222630]">
            <div className="text-xs font-mono uppercase tracking-widest text-[#38BDF8]">Order Book</div>
          </div>
          <div className="text-[11px] font-mono tabular-nums max-h-[380px] overflow-y-auto">
            <div className="grid grid-cols-3 px-3 py-1.5 text-[9px] uppercase tracking-widest text-[#646A7A] border-b border-[#222630]">
              <span>Price</span><span className="text-right">Size</span><span className="text-right">Total</span>
            </div>
            {(book?.asks || []).slice().reverse().map((a, i) => (
              <div key={`a-${i}`} className="grid grid-cols-3 px-3 py-0.5 hover:bg-[#1A1D24]">
                <span className="sig-sell">{a.price}</span>
                <span className="text-right text-[#A0A5B5]">{a.volume.toFixed(4)}</span>
                <span className="text-right text-[#646A7A]">{(a.price * a.volume).toFixed(2)}</span>
              </div>
            ))}
            <div className="px-3 py-1 bg-[#1A1D24] text-zinc-100 border-y border-[#222630]">
              <span className="text-[10px] uppercase text-[#646A7A]">Spread</span>{" "}
              {book && book.asks?.[0] && book.bids?.[0]
                ? (book.asks[0].price - book.bids[0].price).toFixed(4)
                : "—"}
            </div>
            {(book?.bids || []).map((b, i) => (
              <div key={`b-${i}`} className="grid grid-cols-3 px-3 py-0.5 hover:bg-[#1A1D24]">
                <span className="sig-buy">{b.price}</span>
                <span className="text-right text-[#A0A5B5]">{b.volume.toFixed(4)}</span>
                <span className="text-right text-[#646A7A]">{(b.price * b.volume).toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Order form */}
        <form onSubmit={submit} className="panel p-4 col-span-12 lg:col-span-4 space-y-3" data-testid="order-form">
          <div className="text-xs font-mono uppercase tracking-widest text-[#38BDF8]">Place order</div>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" onClick={() => setSide("buy")} data-testid="side-buy-btn"
              className={`rounded-sm font-mono uppercase tracking-wider text-xs ${side === "buy" ? "bg-[#38BDF8] text-[#08090C]" : "bg-[#12141A] text-[#A0A5B5] border border-[#222630]"}`}>
              Buy
            </Button>
            <Button type="button" onClick={() => setSide("sell")} data-testid="side-sell-btn"
              className={`rounded-sm font-mono uppercase tracking-wider text-xs ${side === "sell" ? "bg-[#F43F5E] text-white" : "bg-[#12141A] text-[#A0A5B5] border border-[#222630]"}`}>
              Sell
            </Button>
          </div>
          <div>
            <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Order type</label>
            <Select value={ordertype} onValueChange={setOrdertype}>
              <SelectTrigger className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" data-testid="ordertype-select"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-[#12141A] border-[#222630] font-mono text-xs">
                <SelectItem value="market">Market</SelectItem>
                <SelectItem value="limit">Limit</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Volume (base)</label>
            <Input value={volume} onChange={(e) => setVolume(e.target.value)} data-testid="volume-input"
              className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" />
          </div>
          {ordertype === "limit" && (
            <div>
              <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Limit price</label>
              <Input value={price} onChange={(e) => setPrice(e.target.value)} data-testid="price-input"
                className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" />
            </div>
          )}
          <div className="flex items-center justify-between text-xs font-mono text-[#A0A5B5]">
            <span>Validate only (dry-run)</span>
            <Switch checked={validateOnly} onCheckedChange={setValidateOnly} data-testid="validate-only-switch" />
          </div>
          <Button type="submit" disabled={submitting} data-testid="submit-order-btn"
            className={`w-full rounded-sm font-mono uppercase tracking-wider text-xs ${side === "buy" ? "bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#08090C]" : "bg-[#F43F5E] hover:bg-[#E11D48] text-white"}`}>
            <ShoppingCart className="w-3.5 h-3.5 mr-2" />
            {submitting ? "Submitting…" : `${validateOnly ? "Validate" : "Place"} ${side} ${ordertype}`}
          </Button>
        </form>

        {/* Balances */}
        <div className="panel col-span-12 lg:col-span-4" data-testid="balances-panel">
          <div className="px-4 py-3 border-b border-[#222630]">
            <div className="text-xs font-mono uppercase tracking-widest text-[#38BDF8]">Balances</div>
          </div>
          <div className="divide-y divide-[#222630] text-xs font-mono">
            {balances.length === 0 && (
              <div className="px-4 py-3 text-[#646A7A]">— no balances —</div>
            )}
            {balances.map((b) => (
              <div key={b.asset} className="grid grid-cols-2 px-4 py-1.5 hover:bg-[#1A1D24]">
                <span className="text-zinc-100">{b.asset}</span>
                <span className="text-right tabular-nums">{b.balance}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Open orders */}
        <div className="panel col-span-12 lg:col-span-4" data-testid="open-orders-panel">
          <div className="px-4 py-3 border-b border-[#222630]">
            <div className="text-xs font-mono uppercase tracking-widest text-[#38BDF8]">Open orders</div>
          </div>
          <div className="divide-y divide-[#222630] text-xs font-mono max-h-[260px] overflow-y-auto">
            {Object.keys(openOrders).length === 0 && (
              <div className="px-4 py-3 text-[#646A7A]">— no open orders —</div>
            )}
            {Object.entries(openOrders).map(([txid, o]) => (
              <div key={txid} className="px-4 py-2 hover:bg-[#1A1D24]" data-testid={`order-${txid}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-100 truncate" title={txid}>{txid.slice(0, 10)}…</span>
                  <button onClick={async () => { try { await cancelOrder(txid); toast.success("Cancelled"); refreshAccount(); } catch (e) { toast.error("Cancel failed"); }}}
                    className="text-[#F43F5E] hover:text-[#E11D48]" data-testid={`cancel-${txid}`}>
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="text-[#646A7A] text-[10px]">
                  {o?.descr?.type} {o?.descr?.ordertype} {o?.vol} @ {o?.descr?.price ?? "mkt"}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
