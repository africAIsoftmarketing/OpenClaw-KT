import { useEffect, useState } from "react";
import { getConfig, putConfig } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Eye, EyeOff, Save } from "lucide-react";
import { toast } from "sonner";

const KT_GROUPS = {
  Broker: ["KRAKEN_API_KEY", "KRAKEN_PRIVATE_KEY", "OPENCLAW_MODE", "TRADING_ENABLED"],
  Risk: [
    "MAX_DAILY_LOSS_USD", "MAX_POSITION_SIZE_USD", "MAX_OPEN_POSITIONS",
    "STOP_LOSS_PERCENT", "TAKE_PROFIT_PERCENT", "MAX_ORDER_VALUE_USD", "RISK_PER_TRADE_PERCENT",
  ],
  Strategy: [
    "STRATEGY_PRIMARY", "SIGNAL_THRESHOLD", "LOOKBACK_PERIOD",
    "SMA_FAST", "SMA_SLOW", "RSI_PERIOD", "RSI_OVERSOLD", "RSI_OVERBOUGHT",
  ],
  Scanner: ["SCANNER_QUOTE", "SCANNER_MIN_VOLUME_USD"],
  Market: ["MARKET_OPEN", "MARKET_CLOSE", "TIMEZONE", "CURRENCY", "EXCHANGE", "BASE_QUOTE"],
};

const LLM_GROUPS = {
  Provider: ["LLM_PROVIDER"],
  OpenRouter: ["OPENROUTER_API_KEY", "OPENROUTER_BASE_URL"],
  LMStudio: ["LMSTUDIO_URL"],
  "Models per task": ["LLM_MODEL_SIGNAL", "LLM_MODEL_RISK", "LLM_MODEL_SENTIMENT", "LLM_MODEL_SUMMARY"],
};

const SECRET_KEYS = new Set(["KRAKEN_API_KEY", "KRAKEN_PRIVATE_KEY", "OPENROUTER_API_KEY"]);

function Field({ k, value, onChange }) {
  const [show, setShow] = useState(false);
  const isSecret = SECRET_KEYS.has(k);
  return (
    <div className="flex flex-col gap-1" data-testid={`field-${k}`}>
      <label className="text-[10px] font-mono uppercase tracking-widest text-[#646A7A]">{k}</label>
      <div className="relative">
        <Input
          type={isSecret && !show ? "password" : "text"}
          value={value ?? ""}
          onChange={(e) => onChange(k, e.target.value)}
          className="bg-black border-[#222630] font-mono text-xs rounded-sm h-9 pr-9"
          data-testid={`input-${k}`}
        />
        {isSecret && (
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-[#646A7A] hover:text-zinc-200"
            data-testid={`toggle-secret-${k}`}
          >
            {show ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>
    </div>
  );
}

function Group({ title, keys, values, onChange }) {
  return (
    <div className="panel p-5 space-y-3" data-testid={`group-${title}`}>
      <h3 className="text-xs font-mono uppercase tracking-widest text-[#38BDF8]">{title}</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {keys.map((k) => <Field key={k} k={k} value={values[k]} onChange={onChange} />)}
      </div>
    </div>
  );
}

export default function Config() {
  const [values, setValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("kt");

  useEffect(() => {
    (async () => {
      try {
        const r = await getConfig();
        setValues(r.values || {});
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const onChange = (k, v) => setValues((prev) => ({ ...prev, [k]: v }));

  const save = async () => {
    setSaving(true);
    try {
      await putConfig(values);
      toast.success("Config saved");
    } catch {
      toast.error("Save failed");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="text-sm text-[#646A7A] font-mono">Loading config…</div>;

  return (
    <div className="space-y-6" data-testid="config-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Configuration</h1>
          <p className="text-xs font-mono text-[#646A7A] mt-1">Environment variables · persisted on Droplet (MongoDB)</p>
        </div>
        <Button onClick={save} disabled={saving} data-testid="save-config-btn"
          className="bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#08090C] rounded-sm font-mono uppercase tracking-wider text-xs">
          <Save className="w-3.5 h-3.5 mr-2" />
          {saving ? "Saving…" : "Save config"}
        </Button>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="bg-[#12141A] border border-[#222630] rounded-sm h-9 p-0.5">
          <TabsTrigger value="kt" data-testid="tab-kt"
            className="rounded-sm data-[state=active]:bg-[#1A1D24] data-[state=active]:text-[#38BDF8] text-xs font-mono uppercase tracking-wider px-4">
            KT
          </TabsTrigger>
          <TabsTrigger value="llm" data-testid="tab-llm"
            className="rounded-sm data-[state=active]:bg-[#1A1D24] data-[state=active]:text-[#38BDF8] text-xs font-mono uppercase tracking-wider px-4">
            LLM
          </TabsTrigger>
        </TabsList>

        <TabsContent value="kt" className="space-y-4 mt-4">
          {Object.entries(KT_GROUPS).map(([title, keys]) => (
            <Group key={title} title={title} keys={keys} values={values} onChange={onChange} />
          ))}
        </TabsContent>
        <TabsContent value="llm" className="space-y-4 mt-4">
          {Object.entries(LLM_GROUPS).map(([title, keys]) => (
            <Group key={title} title={title} keys={keys} values={values} onChange={onChange} />
          ))}
        </TabsContent>
      </Tabs>
    </div>
  );
}
