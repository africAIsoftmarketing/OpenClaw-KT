import { useEffect, useState } from "react";
import { getAlerts, createAlert, deleteAlert } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Bell, Trash2, Plus } from "lucide-react";
import { toast } from "sonner";

export default function Alerts() {
  const [alerts, setAlerts] = useState([]);
  const [pair, setPair] = useState("XBTUSD");
  const [condition, setCondition] = useState("price_above");
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    try {
      const r = await getAlerts();
      setAlerts(r);
    } catch {}
  };

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 15000);
    return () => clearInterval(id);
  }, []);

  const create = async (e) => {
    e.preventDefault();
    if (!value) return toast.error("Value is required");
    setBusy(true);
    try {
      await createAlert({ pair, condition, value: parseFloat(value), note, enabled: true });
      toast.success("Alert created");
      setValue(""); setNote("");
      refresh();
    } catch (e) {
      toast.error("Create failed: " + (e?.response?.data?.detail || e.message));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id) => {
    try { await deleteAlert(id); toast.success("Deleted"); refresh(); }
    catch { toast.error("Delete failed"); }
  };

  return (
    <div className="space-y-4" data-testid="alerts-page">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Alerts</h1>
        <p className="text-xs font-mono text-[#646A7A] mt-1">Price alerts evaluated every 30s using Kraken public ticker. Triggers logged to Logs.</p>
      </div>

      <form onSubmit={create} className="panel p-4 grid grid-cols-1 md:grid-cols-5 gap-3" data-testid="alert-form">
        <div>
          <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Pair</label>
          <Input value={pair} onChange={(e) => setPair(e.target.value.toUpperCase())} placeholder="XBTUSD"
            className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" data-testid="alert-pair-input" />
        </div>
        <div>
          <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Condition</label>
          <Select value={condition} onValueChange={setCondition}>
            <SelectTrigger className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" data-testid="alert-condition-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-[#12141A] border-[#222630] font-mono text-xs">
              <SelectItem value="price_above">price ≥</SelectItem>
              <SelectItem value="price_below">price ≤</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Value</label>
          <Input type="number" step="any" value={value} onChange={(e) => setValue(e.target.value)} placeholder="65000"
            className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" data-testid="alert-value-input" />
        </div>
        <div className="md:col-span-1">
          <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">Note</label>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="optional"
            className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 mt-1" data-testid="alert-note-input" />
        </div>
        <div className="flex items-end">
          <Button type="submit" disabled={busy} data-testid="alert-submit-btn"
            className="w-full bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#08090C] rounded-sm font-mono uppercase tracking-wider text-xs h-9">
            <Plus className="w-3.5 h-3.5 mr-2" /> {busy ? "…" : "Add alert"}
          </Button>
        </div>
      </form>

      <div className="panel" data-testid="alerts-list">
        <div className="px-4 py-3 border-b border-[#222630] text-xs font-mono uppercase tracking-widest text-[#38BDF8] flex items-center gap-2">
          <Bell className="w-3.5 h-3.5" /> Active alerts ({alerts.length})
        </div>
        <div className="divide-y divide-[#222630]">
          {alerts.length === 0 && (
            <div className="px-4 py-6 text-xs font-mono text-[#646A7A]">No alerts yet.</div>
          )}
          {alerts.map((a) => (
            <div key={a.id} className="grid grid-cols-12 gap-2 px-4 py-2 text-xs font-mono items-center hover:bg-[#1A1D24]"
              data-testid={`alert-row-${a.id}`}>
              <span className="col-span-2 text-zinc-100">{a.pair}</span>
              <span className="col-span-2 text-[#A0A5B5]">{a.condition}</span>
              <span className="col-span-2 text-zinc-100 tabular-nums">{a.value}</span>
              <span className="col-span-2 text-[#646A7A] truncate" title={a.note}>{a.note || "—"}</span>
              <span className="col-span-2">
                {a.triggered ? (
                  <span className="text-amber-400">
                    triggered @ {a.triggered_price ?? "—"}
                  </span>
                ) : (
                  <span className="text-[#38BDF8]">armed</span>
                )}
              </span>
              <span className="col-span-2 text-right">
                <button onClick={() => remove(a.id)} className="text-[#F43F5E] hover:text-[#E11D48]" data-testid={`alert-delete-${a.id}`}>
                  <Trash2 className="w-3.5 h-3.5 inline" />
                </button>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
