import { useState, useEffect, useRef } from "react";

// ─── CONFIG ────────────────────────────────────────────────────────────────
const SUPABASE_URL = "https://qvuxdgpdetiowvrpkyrf.supabase.co";
const SUPABASE_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF2dXhkZ3BkZXRpb3d2cnBreXJmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAwNjI0ODcsImV4cCI6MjA5NTYzODQ4N30.4b28wZGmw74HHla9HtW7A-C0kTF76V-c_y9TDBZ3NsQ";
const PAYSTACK_KEY = "pk_live_9bb5ae14a41b7f6974e745afce8bf0e7d487fb06";

// ─── SUPABASE MINI CLIENT (no external import needed) ──────────────────────
function createSupabase(url, key) {
  const headers = { "Content-Type": "application/json", "apikey": key, "Authorization": `Bearer ${key}` };

  const authHeaders = (token) => ({ ...headers, "Authorization": `Bearer ${token}` });

  let currentSession = null;
  let authListeners = [];

  const getSession = async () => {
    const stored = localStorage.getItem("apex_session");
    if (stored) { currentSession = JSON.parse(stored); return { data: { session: currentSession } }; }
    return { data: { session: null } };
  };

  const signUp = async ({ email, password }) => {
    const res = await fetch(`${url}/auth/v1/signup`, { method: "POST", headers, body: JSON.stringify({ email, password }) });
    const data = await res.json();
    if (data.access_token) {
      currentSession = { access_token: data.access_token, user: data.user };
      localStorage.setItem("apex_session", JSON.stringify(currentSession));
      authListeners.forEach(l => l("SIGNED_IN", currentSession));
    }
    return { data, error: data.error ? { message: data.msg || data.error_description || "Signup failed" } : null };
  };

  const signInWithPassword = async ({ email, password }) => {
    const res = await fetch(`${url}/auth/v1/token?grant_type=password`, { method: "POST", headers, body: JSON.stringify({ email, password }) });
    const data = await res.json();
    if (data.access_token) {
      currentSession = { access_token: data.access_token, user: data.user };
      localStorage.setItem("apex_session", JSON.stringify(currentSession));
      authListeners.forEach(l => l("SIGNED_IN", currentSession));
      return { data: { session: currentSession, user: data.user }, error: null };
    }
    return { data: {}, error: { message: "Invalid email or password." } };
  };

  const signOut = async () => {
    const session = JSON.parse(localStorage.getItem("apex_session") || "null");
    if (session) await fetch(`${url}/auth/v1/logout`, { method: "POST", headers: authHeaders(session.access_token) });
    localStorage.removeItem("apex_session");
    currentSession = null;
    authListeners.forEach(l => l("SIGNED_OUT", null));
    return { error: null };
  };

  const resetPasswordForEmail = async (email) => {
    await fetch(`${url}/auth/v1/recover`, { method: "POST", headers, body: JSON.stringify({ email }) });
    return { error: null };
  };

  const onAuthStateChange = (cb) => {
    authListeners.push(cb);
    return { data: { subscription: { unsubscribe: () => { authListeners = authListeners.filter(l => l !== cb); } } } };
  };

  const getToken = () => {
    const s = JSON.parse(localStorage.getItem("apex_session") || "null");
    return s?.access_token || SUPABASE_ANON;
  };

  const from = (table) => {
    let _filters = [];
    let _select = "*";
    let _order = null;
    let _limit = null;
    let _isSingle = false;

    const buildQuery = () => {
      let q = `${url}/rest/v1/${table}?select=${_select}`;
      _filters.forEach(f => { q += `&${f.col}=${f.op}.${f.val}`; });
      if (_order) q += `&order=${_order.col}.${_order.dir}`;
      if (_limit) q += `&limit=${_limit}`;
      return q;
    };

    const obj = {
      select: (s = "*") => { _select = s; return obj; },
      eq: (col, val) => { _filters.push({ col, op: "eq", val }); return obj; },
      order: (col, { ascending = true } = {}) => { _order = { col, dir: ascending ? "asc" : "desc" }; return obj; },
      limit: (n) => { _limit = n; return obj; },
      single: () => { _isSingle = true; return obj; },
      then: (resolve) => {
        const token = getToken();
        fetch(buildQuery(), { headers: authHeaders(token) })
          .then(r => r.json())
          .then(data => {
            if (_isSingle) resolve({ data: Array.isArray(data) ? data[0] || null : data, error: null });
            else resolve({ data: Array.isArray(data) ? data : [], error: null });
          })
          .catch(() => resolve({ data: null, error: { message: "Fetch failed" } }));
        return { catch: () => {} };
      },
      insert: async (body) => {
        const token = getToken();
        const res = await fetch(`${url}/rest/v1/${table}`, { method: "POST", headers: { ...authHeaders(token), "Prefer": "return=representation" }, body: JSON.stringify(body) });
        const data = await res.json();
        return { data, error: null };
      },
      update: (body) => {
        const doUpdate = async () => {
          const token = getToken();
          let q = `${url}/rest/v1/${table}?`;
          _filters.forEach(f => { q += `${f.col}=${f.op}.${f.val}&`; });
          const res = await fetch(q, { method: "PATCH", headers: { ...authHeaders(token), "Prefer": "return=representation" }, body: JSON.stringify(body) });
          const data = await res.json();
          return { data, error: null };
        };
        return { eq: (col, val) => { _filters.push({ col, op: "eq", val }); return { then: (r) => { doUpdate().then(r); return { catch: () => {} }; } }; } };
      },
    };
    return obj;
  };

  return { auth: { getSession, signUp, signInWithPassword, signOut, resetPasswordForEmail, onAuthStateChange }, from };
}

const supabase = createSupabase(SUPABASE_URL, SUPABASE_ANON);

// ─── DATA ───────────────────────────────────────────────────────────────────
const PLANS = [
  { id: "student", name: "Student", price: 3, ghs: 45, color: "#4ECDC4", badge: "🎓 For Students", tagline: "Start your journey while still in school", features: ["3 business models","15 AI coaching sessions/mo","Basic progress tracker","Student community access","Weekly starter tips"], locked: ["Full roadmaps","Revenue goal tracker","Templates","Business plan generator"], limit: { models: 3, sessions: 15 }, paystackAmount: 300 },
  { id: "basic", name: "Basic", price: 7, ghs: 105, color: "#FFE66D", badge: "🚀 Most Accessible", tagline: "For anyone ready to start building", features: ["4 business models","20 AI coaching sessions/mo","Basic progress tracker","Action checklists","Resource links"], locked: ["Full roadmaps","Revenue goal tracker","Templates","Business plan generator"], limit: { models: 4, sessions: 20 }, paystackAmount: 700 },
  { id: "pro", name: "Pro", price: 19, ghs: 285, color: "#FF6B35", badge: "⭐ Most Popular", tagline: "For serious entrepreneurs ready to scale", popular: true, features: ["All 6 business models","Unlimited AI coaching","Full progress dashboard","Complete roadmaps","Revenue goal tracker","Templates & swipe files","Weekly group coaching","Private Pro community"], locked: ["Business plan generator","Team seats (5)","Priority support"], limit: { models: 6, sessions: Infinity }, paystackAmount: 1900 },
  { id: "business", name: "Business", price: 49, ghs: 735, color: "#C3A6FF", badge: "💎 Full Power", tagline: "For founders building real companies", features: ["All 6 business models + custom","Unlimited AI coaching","AI Business Plan Generator","Revenue & expense tracker","5 team seats","White-label reports","1-on-1 strategy sessions","Priority 24/7 support"], locked: [], limit: { models: 6, sessions: Infinity }, paystackAmount: 4900 },
];

const BUSINESSES = [
  { id: "ecommerce", icon: "🛍️", title: "E-Commerce & Dropshipping", tagline: "Sell products without holding inventory", color: "#FF6B35", minPlan: "student", roadmap: ["Pick a profitable niche","Find reliable suppliers","Build your store","Run paid ads","Optimize & scale"], tools: ["Shopify","DSers","Meta Ads","TikTok Ads","Canva"], tips: ["Start with $200 ad budget","Test 5 products before scaling","Use AliExpress or CJ Dropshipping"] },
  { id: "freelancing", icon: "💼", title: "Freelancing", tagline: "Turn your skills into consistent income", color: "#4ECDC4", minPlan: "student", roadmap: ["Identify your skill","Build a portfolio","Create profiles","Land first clients","Raise rates & scale"], tools: ["Upwork","Fiverr","Notion","Calendly","Stripe"], tips: ["Niche down to stand out","Deliver fast, ask for reviews","Retainer clients = stable income"] },
  { id: "content", icon: "🎬", title: "Content Creation", tagline: "Build an audience, monetize your passion", color: "#FFE66D", minPlan: "student", roadmap: ["Pick niche + platform","Post consistently 90 days","Grow to 1000 followers","Monetize","Diversify income"], tools: ["CapCut","Canva","TubeBuddy","Beehiiv","Gumroad"], tips: ["Hook viewers in first 3 seconds","Repurpose across platforms","Build an email list you own"] },
  { id: "affiliate", icon: "🔗", title: "Affiliate Marketing", tagline: "Earn commissions promoting others' products", color: "#A8E6CF", minPlan: "basic", roadmap: ["Choose niche with buying intent","Join affiliate programs","Create content","Drive traffic","Scale what converts"], tools: ["Amazon Associates","ClickBank","Impact","Ahrefs","WordPress"], tips: ["High-ticket = fewer sales needed","Product reviews rank well","Build email list to promote to"] },
  { id: "digitalproducts", icon: "📦", title: "Digital Products", tagline: "Create once, sell forever", color: "#C3A6FF", minPlan: "basic", roadmap: ["Validate your idea","Create the product","Set up your store","Launch to audience","Automate & upsell"], tools: ["Gumroad","Lemon Squeezy","Notion","Canva","ConvertKit"], tips: ["Solve a painful specific problem","Price higher than you think","Bundles increase order value"] },
  { id: "saas", icon: "⚙️", title: "SaaS / App Building", tagline: "Build software people pay for monthly", color: "#FF8B94", minPlan: "pro", roadmap: ["Find a recurring problem","Validate with customers","Build MVP","Get first 10 users","Iterate & scale"], tools: ["Bubble","Webflow","Stripe","Supabase","PostHog"], tips: ["Charge before you build","Niche SaaS beats broad tools","MRR is the most valuable metric"] },
];

const APEX_PROMPT = `You are Apex — an elite online business coach. Sharp, direct, motivating, and deeply practical. Be concise (3-5 sentences), specific with tools/tactics, always end with a clear next action. No fluff. Give the real stuff.`;

const QUIZ = [
  { q: "What's your current situation?", opts: ["Still in school / university","Working a 9-5","Unemployed / looking for income","Already have a side hustle"] },
  { q: "How much time can you dedicate weekly?", opts: ["1-5 hours","5-15 hours","15-30 hours","Full time grind"] },
  { q: "What's your starting budget?", opts: ["$0 — broke but hungry","$50-200","$200-500","$500+"] },
  { q: "What excites you most?", opts: ["Creating videos / content","Building & selling products","Helping people with my skills","Building tech / software"] },
  { q: "What's your top goal?", opts: ["Quick cash in 30 days","Passive income machine","Build a personal brand","Launch a real startup"] },
];

const getPlanIdx = (id) => PLANS.findIndex(p => p.id === id);
const canAccess = (minPlan, userPlan) => getPlanIdx(userPlan) >= getPlanIdx(minPlan);

// ─── PAYSTACK HOOK ──────────────────────────────────────────────────────────
function usePaystack() {
  useEffect(() => {
    if (!window.PaystackPop) {
      const s = document.createElement("script");
      s.src = "https://js.paystack.co/v1/inline.js";
      document.head.appendChild(s);
    }
  }, []);
  const pay = ({ email, amount, planId, onSuccess, onClose }) => {
    if (!window.PaystackPop) { alert("Paystack loading, please try again in a moment."); return; }
    const handler = window.PaystackPop.setup({ key: PAYSTACK_KEY, email, amount: amount * 100, currency: "USD", ref: `apex_${planId}_${Date.now()}`, metadata: { plan: planId }, callback: onSuccess, onClose });
    handler.openIframe();
  };
  return { pay };
}

// ─── APP ────────────────────────────────────────────────────────────────────
export default function App() {
  const [screen, setScreen] = useState("landing");
  const [authMode, setAuthMode] = useState("login");
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authEmail, setAuthEmail] = useState("");
  const [authPass, setAuthPass] = useState("");
  const [authName, setAuthName] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [selectedBiz, setSelectedBiz] = useState(null);
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [progress, setProgress] = useState({});
  const [goals, setGoals] = useState({ monthly: "", achieved: 0 });
  const [quizStep, setQuizStep] = useState(0);
  const [hoveredPlan, setHoveredPlan] = useState(null);
  const [toast, setToast] = useState(null);
  const [payLoading, setPayLoading] = useState(false);
  const messagesEnd = useRef(null);
  const { pay } = usePaystack();

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) { setUser(session.user); loadProfile(session.user.id); setScreen("dashboard"); }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
      if (session?.user) { setUser(session.user); loadProfile(session.user.id); }
      else { setUser(null); setProfile(null); }
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => { messagesEnd.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const showToast = (msg, type = "success") => { setToast({ msg, type }); setTimeout(() => setToast(null), 3500); };

  const loadProfile = async (uid) => {
    const { data } = await supabase.from("profiles").select("*").eq("id", uid).single();
    if (data) {
      setProfile(data);
      const { data: prog } = await supabase.from("progress").select("*").eq("user_id", uid);
      if (prog) { const p = {}; prog.forEach(r => { p[r.business_id] = r.steps_completed; }); setProgress(p); }
      const { data: g } = await supabase.from("goals").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(1).single();
      if (g) setGoals({ monthly: g.monthly_target, achieved: g.achieved });
    }
  };

  const handleSignup = async () => {
    if (!authName.trim() || !authEmail.trim() || !authPass.trim()) { setAuthError("Please fill all fields."); return; }
    if (authPass.length < 6) { setAuthError("Password must be at least 6 characters."); return; }
    setAuthLoading(true); setAuthError("");
    const { data, error } = await supabase.auth.signUp({ email: authEmail, password: authPass });
    if (error) { setAuthError(error.message); setAuthLoading(false); return; }
    if (data?.user) {
      await supabase.from("profiles").update({ name: authName, plan: "free", trial_active: true, trial_start: new Date().toISOString() }).eq("id", data.user.id);
      setUser(data.user); await loadProfile(data.user.id);
      showToast("Welcome to Apex! 🎉"); setScreen("pricing");
    }
    setAuthLoading(false);
  };

  const handleLogin = async () => {
    if (!authEmail.trim() || !authPass.trim()) { setAuthError("Please enter email and password."); return; }
    setAuthLoading(true); setAuthError("");
    const { data, error } = await supabase.auth.signInWithPassword({ email: authEmail, password: authPass });
    if (error) { setAuthError("Invalid email or password."); setAuthLoading(false); return; }
    if (data?.user) { setUser(data.user); await loadProfile(data.user.id); showToast("Welcome back! 💪"); setScreen("dashboard"); }
    setAuthLoading(false);
  };

  const handleReset = async () => {
    if (!authEmail.trim()) { setAuthError("Enter your email."); return; }
    setAuthLoading(true);
    await supabase.auth.resetPasswordForEmail(authEmail);
    showToast("Reset link sent!"); setAuthLoading(false); setAuthMode("login");
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setUser(null); setProfile(null); setProgress({}); setGoals({ monthly: "", achieved: 0 });
    setScreen("landing"); showToast("Logged out successfully.");
  };

  const handleSubscribe = async (plan) => {
    if (!user) { setScreen("auth"); setAuthMode("signup"); return; }
    setPayLoading(true);
    pay({ email: user.email, amount: plan.paystackAmount, planId: plan.id,
      onSuccess: async (res) => {
        await supabase.from("profiles").update({ plan: plan.id, trial_active: false }).eq("id", user.id);
        await supabase.from("subscriptions").insert({ user_id: user.id, plan: plan.id, paystack_ref: res.reference, status: "active" });
        await loadProfile(user.id); showToast(`🎉 You're now on ${plan.name}!`); setScreen("dashboard"); setPayLoading(false);
      },
      onClose: () => { showToast("Payment cancelled.", "error"); setPayLoading(false); },
    });
  };

  const startFreeTrial = async (plan) => {
    if (!user) { setScreen("auth"); setAuthMode("signup"); return; }
    await supabase.from("profiles").update({ plan: plan.id, trial_active: true, trial_start: new Date().toISOString() }).eq("id", user.id);
    await loadProfile(user.id); showToast(`🎉 ${plan.name} trial started!`); setScreen("dashboard");
  };

  const markStep = async (bizId, stepIdx) => {
    if (!user) return;
    const newVal = Math.max(progress[bizId] || 0, stepIdx + 1);
    setProgress(p => ({ ...p, [bizId]: newVal }));
    const { data } = await supabase.from("progress").select("id").eq("user_id", user.id).eq("business_id", bizId).single();
    if (data) { await supabase.from("progress").update({ steps_completed: newVal }).eq("id", data.id); }
    else { await supabase.from("progress").insert({ user_id: user.id, business_id: bizId, steps_completed: newVal }); }
  };

  const saveGoal = async (monthly, achieved) => {
    if (!user) return;
    setGoals({ monthly, achieved });
    const { data } = await supabase.from("goals").select("id").eq("user_id", user.id).single();
    if (data) { await supabase.from("goals").update({ monthly_target: monthly, achieved }).eq("id", data.id); }
    else { await supabase.from("goals").insert({ user_id: user.id, monthly_target: monthly, achieved, month: new Date().toISOString().slice(0, 7) }); }
  };

  const openBiz = async (biz) => {
    if (!user) { setScreen("auth"); setAuthMode("login"); return; }
    if (!canAccess(biz.minPlan, profile?.plan || "free")) { setScreen("upgrade"); return; }
    setSelectedBiz(biz);
    const { data: hist } = await supabase.from("chats").select("*").eq("user_id", user.id).eq("business_id", biz.id).order("created_at", { ascending: true }).limit(30);
    if (hist && hist.length > 0) { setMessages(hist.map(h => ({ role: h.role, content: h.content }))); }
    else {
      const welcome = { role: "assistant", content: `Hey ${profile?.name || ""}! I'm Apex. You've chosen **${biz.title}** — great move. ${biz.tagline}. Tell me where you're starting from and I'll map your exact next steps.` };
      setMessages([welcome]);
      await supabase.from("chats").insert({ user_id: user.id, business_id: biz.id, role: "assistant", content: welcome.content });
    }
    setScreen("chat");
  };

  const sendChat = async () => {
    if (!chatInput.trim() || chatLoading) return;
    const plan = PLANS.find(p => p.id === (profile?.plan || "free"));
    const limit = plan?.limit?.sessions || 0;
    const used = profile?.sessions_used || 0;
    if (limit !== Infinity && used >= limit) { setScreen("upgrade"); return; }
    const userMsg = { role: "user", content: chatInput };
    const newMsgs = [...messages, userMsg];
    setMessages(newMsgs); setChatInput(""); setChatLoading(true);
    await supabase.from("chats").insert({ user_id: user.id, business_id: selectedBiz.id, role: "user", content: chatInput });
    await supabase.from("profiles").update({ sessions_used: used + 1 }).eq("id", user.id);
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: "claude-sonnet-4-20250514", max_tokens: 1000, system: `${APEX_PROMPT}\nBusiness: ${selectedBiz?.title}. User: ${profile?.name}. Plan: ${profile?.plan}. Tools: ${selectedBiz?.tools?.join(", ")}.`, messages: newMsgs.map(m => ({ role: m.role, content: m.content })) }),
      });
      const d = await res.json();
      const reply = d.content?.[0]?.text || "Try again in a moment.";
      setMessages(prev => [...prev, { role: "assistant", content: reply }]);
      await supabase.from("chats").insert({ user_id: user.id, business_id: selectedBiz.id, role: "assistant", content: reply });
    } catch { setMessages(prev => [...prev, { role: "assistant", content: "Connection issue — try again." }]); }
    setChatLoading(false);
  };

  // ── STYLES ──
  const C = {
    app: { minHeight: "100vh", background: "#07070F", color: "#EDE8DF", fontFamily: "'Palatino Linotype','Book Antiqua',Palatino,Georgia,serif", overflowX: "hidden" },
    bg: { position: "fixed", inset: 0, zIndex: 0, background: "radial-gradient(ellipse at 15% 50%,rgba(255,107,53,0.07) 0%,transparent 55%),radial-gradient(ellipse at 85% 15%,rgba(195,166,255,0.06) 0%,transparent 55%),#07070F", pointerEvents: "none" },
    z: { position: "relative", zIndex: 1 },
    nav: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "1rem 1.5rem", borderBottom: "1px solid rgba(255,255,255,0.06)", position: "sticky", top: 0, zIndex: 50, background: "rgba(7,7,15,0.92)", backdropFilter: "blur(10px)" },
    logo: { fontSize: "1.4rem", fontWeight: 800, color: "#FF6B35", letterSpacing: "-0.03em", cursor: "pointer" },
    eyebrow: { display: "inline-block", background: "rgba(255,107,53,0.1)", border: "1px solid rgba(255,107,53,0.28)", color: "#FF6B35", borderRadius: 100, padding: "0.28rem 1rem", fontSize: "0.7rem", letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: "1.5rem" },
    h1: { fontSize: "clamp(2.2rem,7vw,5rem)", fontWeight: 400, lineHeight: 1.06, marginBottom: "1.1rem", letterSpacing: "-0.02em" },
    accent: { color: "#FF6B35", fontStyle: "italic" },
    sub: { fontSize: "1rem", color: "#777", lineHeight: 1.8, maxWidth: 480, margin: "0 auto 2rem" },
    btnOrange: { background: "#FF6B35", color: "#07070F", border: "none", borderRadius: 6, padding: "0.8rem 2rem", fontSize: "0.92rem", fontFamily: "inherit", fontWeight: 700, cursor: "pointer" },
    btnGhost: { background: "transparent", color: "#EDE8DF", border: "1px solid rgba(237,232,223,0.18)", borderRadius: 6, padding: "0.8rem 1.5rem", fontSize: "0.88rem", fontFamily: "inherit", cursor: "pointer" },
    btnSm: (c) => ({ background: c, color: "#07070F", border: "none", borderRadius: 5, padding: "0.5rem 1rem", fontSize: "0.76rem", fontFamily: "inherit", fontWeight: 700, cursor: "pointer" }),
    btnLink: { background: "none", border: "none", color: "#FF6B35", fontFamily: "inherit", fontSize: "0.83rem", cursor: "pointer", padding: 0, textDecoration: "underline" },
    input: { background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 7, padding: "0.8rem 1rem", color: "#EDE8DF", fontFamily: "inherit", fontSize: "0.88rem", outline: "none", width: "100%", boxSizing: "border-box", marginBottom: "0.7rem" },
    card: { background: "#0D0D18", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 12, padding: "1.8rem" },
    sep: { borderTop: "1px solid rgba(255,255,255,0.06)", margin: "1rem 0" },
    back: { background: "none", border: "none", color: "#555", fontFamily: "inherit", fontSize: "0.8rem", cursor: "pointer", padding: "1rem 1.5rem", display: "flex", alignItems: "center", gap: 5 },
    grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: "1px", background: "rgba(255,255,255,0.05)" },
    bubble: (r) => ({ maxWidth: "78%", alignSelf: r==="user"?"flex-end":"flex-start", background: r==="user"?"#FF6B35":"rgba(255,255,255,0.07)", color: r==="user"?"#07070F":"#EDE8DF", padding: "0.8rem 1rem", borderRadius: r==="user"?"16px 16px 4px 16px":"16px 16px 16px 4px", fontSize: "0.87rem", lineHeight: 1.7, fontFamily: "inherit" }),
    toast: (t) => ({ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", background: t==="error"?"#1a0808":"#0d0d1a", border: `1px solid ${t==="error"?"#e74c3c":"#FF6B35"}`, color: "#EDE8DF", padding: "0.7rem 1.4rem", borderRadius: 8, fontSize: "0.82rem", zIndex: 9999, whiteSpace: "nowrap", boxShadow: "0 8px 32px rgba(0,0,0,0.5)" }),
  };

  const renderText = (t) => t.split("**").map((p, i) => i % 2 === 1 ? <strong key={i}>{p}</strong> : p);
  const currentPlan = PLANS.find(p => p.id === (profile?.plan || "free")) || PLANS[0];
  const accessCount = BUSINESSES.filter(b => canAccess(b.minPlan, profile?.plan || "free")).length;
  const totalSteps = Object.values(progress).reduce((a, b) => a + b, 0);

  // ── LANDING ──
  if (screen === "landing") return (
    <div style={C.app}><div style={C.bg}/>
    <div style={C.z}>
      <nav style={C.nav}>
        <div style={C.logo}>APEX</div>
        <div style={{ display:"flex", gap:"0.6rem" }}>
          <button style={C.btnGhost} onClick={()=>{setScreen("auth");setAuthMode("login");}}>Log in</button>
          <button style={C.btnOrange} onClick={()=>{setScreen("auth");setAuthMode("signup");}}>Try Free</button>
        </div>
      </nav>
      <div style={{ textAlign:"center", padding:"4rem 1.5rem 2.5rem", maxWidth:780, margin:"0 auto" }}>
        <div style={C.eyebrow}>AI Business Coach · 4 Plans · 3-Day Free Trial</div>
        <h1 style={C.h1}>Your coach to<br/><span style={C.accent}>online income.</span></h1>
        <p style={C.sub}>Step-by-step roadmaps, unlimited AI coaching, and real tools to launch and grow your online business.</p>
        <div style={{ display:"flex", gap:"0.5rem", justifyContent:"center", flexWrap:"wrap", marginBottom:"2rem" }}>
          {[["#4ECDC4","🎓 From $3/mo"],["#FF6B35","🔥 6 Models"],["#C3A6FF","⚡ AI Coaching"],["#FFE66D","🌍 Sell Globally"]].map(([c,t])=>(
            <span key={t} style={{ background:c+"18", border:`1px solid ${c}33`, color:c, borderRadius:100, padding:"0.22rem 0.7rem", fontSize:"0.7rem", fontWeight:600 }}>{t}</span>
          ))}
        </div>
        <div style={{ display:"flex", gap:"0.8rem", justifyContent:"center", flexWrap:"wrap" }}>
          <button style={C.btnOrange} onClick={()=>{setScreen("auth");setAuthMode("signup");}}>Start Free Trial →</button>
          <button style={C.btnGhost} onClick={()=>setScreen("pricing")}>View Pricing</button>
        </div>
      </div>
      <div style={{ ...C.grid, maxWidth:880, margin:"0 auto" }}>
        {[["12,400+","Users","#FF6B35"],["6","Business models","#4ECDC4"],["$0","To start","#FFE66D"],["🌍","Sell globally","#C3A6FF"]].map(([n,l,c])=>(
          <div key={l} style={{ background:"#07070F", padding:"1.5rem", textAlign:"center" }}>
            <div style={{ fontSize:"1.8rem", fontWeight:700, color:c }}>{n}</div>
            <div style={{ fontSize:"0.72rem", color:"#444", marginTop:3 }}>{l}</div>
          </div>
        ))}
      </div>
      <div style={{ textAlign:"center", padding:"2.5rem 1.5rem 1rem" }}>
        <div style={{ fontSize:"0.68rem", color:"#333", textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:"1.5rem" }}>What you get</div>
        <div style={{ ...C.grid, maxWidth:900, margin:"0 auto" }}>
          {[["🗺️","Roadmaps","Clear step-by-step phases for every business model"],["🤖","AI Coaching","Ask Apex anything — real answers, no fluff"],["📊","Dashboard","Track progress, streaks & milestones"],["🎯","Goal Tracker","Set income targets, track earnings (Pro+)"],["📋","Templates","Plug-and-play scripts, emails, ad copy"],["🧠","Business Plan","AI-generated full business plan (Business)"]].map(([ic,t,d])=>(
            <div key={t} style={{ background:"#07070F", padding:"1.5rem" }}>
              <div style={{ fontSize:"1.6rem", marginBottom:"0.4rem" }}>{ic}</div>
              <div style={{ fontWeight:600, fontSize:"0.88rem", marginBottom:"0.3rem" }}>{t}</div>
              <div style={{ color:"#444", fontSize:"0.76rem", lineHeight:1.55 }}>{d}</div>
            </div>
          ))}
        </div>
      </div>
      <div style={{ textAlign:"center", padding:"2.5rem 1.5rem" }}>
        <button style={{ ...C.btnOrange, fontSize:"1rem", padding:"0.9rem 2.2rem" }} onClick={()=>{setScreen("auth");setAuthMode("signup");}}>Start Your Free 3-Day Trial →</button>
        <p style={{ color:"#333", fontSize:"0.72rem", marginTop:"0.8rem" }}>No credit card required · Cancel anytime</p>
      </div>
      <div style={{ textAlign:"center", padding:"1.2rem", borderTop:"1px solid rgba(255,255,255,0.04)", color:"#252525", fontSize:"0.68rem" }}>© 2026 Apex Business Coach · Paystack Secured · Supabase Powered</div>
    </div>
    {toast && <div style={C.toast(toast.type)}>{toast.msg}</div>}
    </div>
  );

  // ── AUTH ──
  if (screen === "auth") return (
    <div style={C.app}><div style={C.bg}/>
    <div style={C.z}>
      <nav style={C.nav}>
        <div style={C.logo} onClick={()=>setScreen("landing")}>APEX</div>
        <button style={C.back} onClick={()=>setScreen("landing")}>← Back</button>
      </nav>
      <div style={{ minHeight:"88vh", display:"flex", alignItems:"center", justifyContent:"center", padding:"1.5rem" }}>
        <div style={{ ...C.card, width:"100%", maxWidth:400 }}>
          <div style={{ textAlign:"center", marginBottom:"1.5rem" }}>
            <div style={{ fontSize:"2rem", marginBottom:"0.4rem" }}>⚡</div>
            <div style={{ fontWeight:700, fontSize:"1.2rem" }}>{authMode==="login"?"Welcome back":"Join Apex"}</div>
            <div style={{ color:"#555", fontSize:"0.8rem", marginTop:3 }}>{authMode==="login"?"Sign in to your account":"Start your 3-day free trial"}</div>
          </div>
          {authError && <div style={{ background:"rgba(255,80,80,0.08)", border:"1px solid rgba(255,80,80,0.25)", borderRadius:6, padding:"0.55rem 0.85rem", fontSize:"0.8rem", color:"#ff8080", marginBottom:"0.8rem" }}>{authError}</div>}
          {authMode==="signup" && <input style={C.input} placeholder="Your first name" value={authName} onChange={e=>setAuthName(e.target.value)}/>}
          <input style={C.input} placeholder="Email address" type="email" value={authEmail} onChange={e=>setAuthEmail(e.target.value)}/>
          {authMode!=="reset" && <input style={C.input} placeholder="Password (min 6 chars)" type="password" value={authPass} onChange={e=>setAuthPass(e.target.value)} onKeyDown={e=>e.key==="Enter"&&(authMode==="login"?handleLogin():handleSignup())}/>}
          <button style={{ ...C.btnOrange, width:"100%", padding:"0.85rem", opacity:authLoading?0.6:1, marginTop:"0.3rem" }} onClick={authMode==="login"?handleLogin:authMode==="signup"?handleSignup:handleReset} disabled={authLoading}>
            {authLoading?"Please wait...":(authMode==="login"?"Sign In →":authMode==="signup"?"Create Free Account →":"Send Reset Link")}
          </button>
          <div style={C.sep}/>
          <div style={{ textAlign:"center", fontSize:"0.8rem", color:"#555", display:"flex", flexDirection:"column", gap:"0.45rem" }}>
            {authMode==="login" && <><span>No account? <button style={C.btnLink} onClick={()=>{setAuthMode("signup");setAuthError("");}}>Sign up free</button></span><button style={C.btnLink} onClick={()=>{setAuthMode("reset");setAuthError("");}}>Forgot password?</button></>}
            {authMode==="signup" && <span>Have an account? <button style={C.btnLink} onClick={()=>{setAuthMode("login");setAuthError("");}}>Sign in</button></span>}
            {authMode==="reset" && <button style={C.btnLink} onClick={()=>{setAuthMode("login");setAuthError("");}}>← Back to sign in</button>}
          </div>
        </div>
      </div>
    </div>
    {toast && <div style={C.toast(toast.type)}>{toast.msg}</div>}
    </div>
  );

  // ── PRICING ──
  if (screen === "pricing") return (
    <div style={C.app}><div style={C.bg}/>
    <div style={C.z}>
      <nav style={C.nav}>
        <div style={C.logo} onClick={()=>setScreen(user?"dashboard":"landing")}>APEX</div>
        {user ? <button style={C.btnGhost} onClick={()=>setScreen("dashboard")}>Dashboard</button> : <button style={C.btnGhost} onClick={()=>{setScreen("auth");setAuthMode("login");}}>Log in</button>}
      </nav>
      <div style={{ textAlign:"center", padding:"2.5rem 1.5rem 1.5rem" }}>
        <div style={C.eyebrow}>Choose Your Plan</div>
        <h2 style={{ fontSize:"clamp(1.4rem,4vw,2.2rem)", fontWeight:400, marginBottom:"0.4rem" }}>Start free. Scale when ready.</h2>
        <p style={{ color:"#555", fontSize:"0.82rem" }}>All plans include 3-day free trial · Paystack secured · Mobile Money accepted</p>
      </div>
      <div style={{ ...C.grid, maxWidth:1080, margin:"0 auto" }}>
        {PLANS.map(p=>(
          <div key={p.id} style={{ background:hoveredPlan===p.id?"rgba(255,255,255,0.03)":"#07070F", padding:"1.8rem 1.5rem", display:"flex", flexDirection:"column", gap:"0.5rem", cursor:"pointer", transition:"background 0.2s", position:"relative", outline:p.popular?`2px solid ${p.color}`:"none" }}
            onMouseEnter={()=>setHoveredPlan(p.id)} onMouseLeave={()=>setHoveredPlan(null)}>
            {p.popular && <div style={{ position:"absolute", top:-1, right:14, background:p.color, color:"#07070F", fontSize:"0.58rem", fontWeight:800, padding:"0.2rem 0.65rem", borderRadius:"0 0 5px 5px", letterSpacing:"0.1em" }}>POPULAR</div>}
            <div style={{ fontSize:"0.68rem", color:p.color, fontWeight:700, letterSpacing:"0.05em" }}>{p.badge}</div>
            <div style={{ fontSize:"1.35rem", fontWeight:700 }}>{p.name}</div>
            <div style={{ fontSize:"2.2rem", fontWeight:700, color:p.color, lineHeight:1 }}>${p.price}<span style={{ fontSize:"0.85rem", fontWeight:400, color:"#444" }}>/mo</span></div>
            <div style={{ fontSize:"0.72rem", color:"#444" }}>≈ GHS {p.ghs}/month</div>
            <div style={C.sep}/>
            {p.features.map(f=><div key={f} style={{ fontSize:"0.76rem", color:"#999", display:"flex", gap:6, alignItems:"flex-start" }}><span style={{ color:p.color, flexShrink:0 }}>✓</span>{f}</div>)}
            {p.locked.length>0 && <>{p.locked.map(f=><div key={f} style={{ fontSize:"0.72rem", color:"#333", display:"flex", gap:6 }}><span style={{ flexShrink:0 }}>🔒</span>{f}</div>)}</>}
            <div style={{ marginTop:"auto", paddingTop:"1rem", display:"flex", flexDirection:"column", gap:"0.45rem" }}>
              <button style={{ ...C.btnSm(p.color), padding:"0.65rem", fontSize:"0.8rem" }} onClick={()=>startFreeTrial(p)}>Start Free Trial →</button>
              <button style={{ background:"transparent", border:`1px solid ${p.color}44`, color:p.color, borderRadius:5, padding:"0.5rem", fontSize:"0.72rem", fontFamily:"inherit", cursor:"pointer" }} onClick={()=>handleSubscribe(p)}>{payLoading?"Processing...":"Subscribe $"+p.price+"/mo"}</button>
            </div>
          </div>
        ))}
      </div>
      <div style={{ textAlign:"center", padding:"1.5rem", color:"#2a2a2a", fontSize:"0.68rem" }}>Secured by Paystack · USD & GHS · Mobile Money · Cancel anytime</div>
    </div>
    {toast && <div style={C.toast(toast.type)}>{toast.msg}</div>}
    </div>
  );

  // ── QUIZ ──
  if (screen === "quiz") {
    const q = QUIZ[quizStep];
    return (
      <div style={C.app}><div style={C.bg}/>
      <div style={{ position:"fixed", top:0, left:0, height:3, background:"#FF6B35", width:`${(quizStep/QUIZ.length)*100}%`, transition:"width 0.4s", zIndex:99 }}/>
      <div style={C.z}>
        <button style={C.back} onClick={()=>setScreen("dashboard")}>← Back</button>
        <div style={{ minHeight:"90vh", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"1.5rem", textAlign:"center" }}>
          <div style={{ ...C.eyebrow, marginBottom:"1.5rem" }}>Question {quizStep+1} of {QUIZ.length}</div>
          <div style={{ fontSize:"clamp(1.2rem,4vw,1.9rem)", marginBottom:"1.8rem", maxWidth:500, lineHeight:1.35 }}>{q.q}</div>
          <div style={{ display:"flex", flexDirection:"column", gap:"0.6rem", width:"100%", maxWidth:400 }}>
            {q.opts.map(opt=>(
              <button key={opt} style={{ background:"rgba(255,255,255,0.04)", border:"1px solid rgba(255,255,255,0.08)", borderRadius:8, padding:"0.8rem 1.2rem", color:"#EDE8DF", fontFamily:"inherit", fontSize:"0.88rem", cursor:"pointer", textAlign:"left" }}
                onMouseEnter={e=>{e.target.style.borderColor="#FF6B35";e.target.style.color="#FF6B35";}}
                onMouseLeave={e=>{e.target.style.borderColor="rgba(255,255,255,0.08)";e.target.style.color="#EDE8DF";}}
                onClick={()=>{ if(quizStep<QUIZ.length-1){setQuizStep(s=>s+1);}else{setQuizStep(0);setScreen("pricing");} }}>{opt}</button>
            ))}
          </div>
        </div>
      </div>
      </div>
    );
  }

  // ── DASHBOARD ──
  if (screen === "dashboard") return (
    <div style={C.app}><div style={C.bg}/>
    <div style={C.z}>
      <nav style={C.nav}>
        <div style={C.logo}>APEX</div>
        <div style={{ display:"flex", gap:"0.5rem", alignItems:"center", flexWrap:"wrap" }}>
          {profile?.trial_active && <span style={{ background:"rgba(255,107,53,0.12)", border:"1px solid rgba(255,107,53,0.3)", color:"#FF6B35", borderRadius:100, padding:"0.2rem 0.65rem", fontSize:"0.65rem", fontWeight:700 }}>⏳ TRIAL</span>}
          <span style={{ background:(currentPlan?.color||"#FF6B35")+"18", color:currentPlan?.color||"#FF6B35", border:`1px solid ${(currentPlan?.color||"#FF6B35")}33`, borderRadius:100, padding:"0.18rem 0.65rem", fontSize:"0.65rem", fontWeight:700 }}>{currentPlan?.name}</span>
          <span style={{ fontSize:"0.78rem", color:"#444" }}>{profile?.name}</span>
          <button style={{ ...C.btnSm("rgba(255,255,255,0.05)"), color:"#666", fontSize:"0.7rem" }} onClick={handleLogout}>Logout</button>
        </div>
      </nav>

      {/* Stats */}
      <div style={{ ...C.grid, marginBottom:"1px" }}>
        {[[`${profile?.streak||0}d`,"Streak 🔥","#FF6B35"],[`${accessCount}/6`,"Unlocked","#4ECDC4"],[totalSteps,"Steps done","#FFE66D"],[(currentPlan?.limit?.sessions===Infinity?"∞":Math.max(0,(currentPlan?.limit?.sessions||0)-(profile?.sessions_used||0))),"Sessions left","#C3A6FF"]].map(([n,l,c])=>(
          <div key={l} style={{ background:"#07070F", padding:"1.2rem", borderLeft:`3px solid ${c}` }}>
            <div style={{ fontSize:"1.7rem", fontWeight:700, color:c }}>{n}</div>
            <div style={{ fontSize:"0.65rem", color:"#444", textTransform:"uppercase", letterSpacing:"0.1em", marginTop:2 }}>{l}</div>
          </div>
        ))}
      </div>

      {/* Goal tracker - Pro/Business */}
      {(profile?.plan==="pro"||profile?.plan==="business") && (
        <div style={{ padding:"1rem 1.5rem", background:"rgba(255,107,53,0.04)", borderBottom:"1px solid rgba(255,255,255,0.05)", display:"flex", gap:"0.8rem", alignItems:"center", flexWrap:"wrap" }}>
          <span style={{ fontSize:"0.65rem", color:"#444", textTransform:"uppercase", letterSpacing:"0.1em" }}>Monthly Goal</span>
          <input style={{ ...C.input, width:100, marginBottom:0, padding:"0.32rem 0.7rem", fontSize:"0.8rem" }} placeholder="$500" value={goals.monthly} onChange={e=>saveGoal(e.target.value, goals.achieved)}/>
          <div style={{ flex:1, minWidth:120 }}>
            <div style={{ height:4, background:"rgba(255,255,255,0.06)", borderRadius:2, overflow:"hidden" }}>
              <div style={{ height:"100%", width:`${Math.min(100,(goals.achieved/(parseInt(goals.monthly)||1))*100)}%`, background:"#FF6B35", borderRadius:2, transition:"width 0.4s" }}/>
            </div>
            <div style={{ fontSize:"0.65rem", color:"#444", marginTop:3 }}>${goals.achieved} · GHS {(goals.achieved*15).toLocaleString()}</div>
          </div>
          <button style={C.btnSm("#FF6B35")} onClick={()=>saveGoal(goals.monthly,(parseFloat(goals.achieved)||0)+50)}>+$50</button>
        </div>
      )}

      {/* Business grid */}
      <div style={{ padding:"1.2rem 1.5rem 0.5rem" }}>
        <div style={{ fontSize:"0.65rem", color:"#333", textTransform:"uppercase", letterSpacing:"0.12em" }}>Choose a business to coach</div>
      </div>
      <div style={C.grid}>
        {BUSINESSES.map(biz=>{
          const locked = !canAccess(biz.minPlan, profile?.plan||"free");
          const prog = progress[biz.id]||0;
          const pct = Math.round((prog/biz.roadmap.length)*100);
          return (
            <div key={biz.id} style={{ background:"#07070F", padding:"1.5rem", cursor:locked?"default":"pointer", opacity:locked?0.4:1, transition:"background 0.2s", position:"relative" }}
              onMouseEnter={e=>{if(!locked)e.currentTarget.style.background="rgba(255,255,255,0.025)";}}
              onMouseLeave={e=>{e.currentTarget.style.background="#07070F";}}
              onClick={()=>openBiz(biz)}>
              {locked && <div style={{ position:"absolute", top:10, right:10, fontSize:"0.6rem", background:"rgba(255,255,255,0.04)", color:"#444", borderRadius:4, padding:"0.15rem 0.45rem" }}>🔒 {biz.minPlan}+</div>}
              <div style={{ fontSize:"1.8rem", marginBottom:"0.4rem" }}>{biz.icon}</div>
              <div style={{ fontWeight:700, fontSize:"0.88rem", marginBottom:"0.2rem" }}>{biz.title}</div>
              <div style={{ fontSize:"0.72rem", color:"#444", marginBottom:"0.8rem", lineHeight:1.5 }}>{biz.tagline}</div>
              <div style={{ height:3, background:"rgba(255,255,255,0.06)", borderRadius:2, overflow:"hidden", marginBottom:4 }}>
                <div style={{ height:"100%", width:`${pct}%`, background:biz.color, borderRadius:2 }}/>
              </div>
              <div style={{ fontSize:"0.65rem", color:"#333" }}>{prog}/{biz.roadmap.length} steps · {pct}%</div>
              {!locked && <div style={{ marginTop:"0.7rem", fontSize:"0.7rem", color:biz.color }}>Coach me →</div>}
            </div>
          );
        })}
      </div>

      {(profile?.plan==="student"||profile?.plan==="basic"||!profile?.plan) && (
        <div style={{ background:"rgba(255,107,53,0.05)", padding:"1.5rem", textAlign:"center", borderTop:"1px solid rgba(255,255,255,0.04)" }}>
          <div style={{ fontWeight:700, marginBottom:"0.3rem", fontSize:"0.92rem" }}>🔒 Unlock all 6 business models</div>
          <div style={{ color:"#555", fontSize:"0.8rem", marginBottom:"1rem" }}>Upgrade to Pro ($19/mo) — unlimited coaching + revenue tracker</div>
          <button style={C.btnOrange} onClick={()=>setScreen("pricing")}>Upgrade Now →</button>
        </div>
      )}
      <div style={{ textAlign:"center", padding:"1.5rem", color:"#1e1e1e", fontSize:"0.65rem" }}>© 2026 Apex Coach</div>
    </div>
    {toast && <div style={C.toast(toast.type)}>{toast.msg}</div>}
    </div>
  );

  // ── CHAT ──
  if (screen==="chat"&&selectedBiz) {
    const plan = PLANS.find(p=>p.id===(profile?.plan||"free"));
    const prog = progress[selectedBiz.id]||0;
    return (
      <div style={{ ...C.app, display:"flex", flexDirection:"column", height:"100vh" }}>
        <div style={C.bg}/>
        <div style={{ ...C.z, display:"flex", flexDirection:"column", height:"100vh" }}>
          <div style={{ padding:"0.7rem 1.2rem", borderBottom:"1px solid rgba(255,255,255,0.06)", background:"rgba(7,7,15,0.95)", display:"flex", alignItems:"center", gap:"0.7rem", flexWrap:"wrap", flexShrink:0 }}>
            <button style={{ ...C.back, padding:0 }} onClick={()=>setScreen("dashboard")}>← Back</button>
            <span style={{ fontSize:"1.2rem" }}>{selectedBiz.icon}</span>
            <div style={{ flex:1 }}>
              <div style={{ fontWeight:700, fontSize:"0.85rem" }}>{selectedBiz.title}</div>
              <div style={{ fontSize:"0.65rem", color:"#444" }}>{plan?.limit?.sessions===Infinity?"Unlimited":Math.max(0,(plan?.limit?.sessions||0)-(profile?.sessions_used||0))} sessions left</div>
            </div>
          </div>
          <div style={{ padding:"0.5rem 1.2rem", borderBottom:"1px solid rgba(255,255,255,0.05)", display:"flex", gap:"0.35rem", flexWrap:"wrap", flexShrink:0 }}>
            {selectedBiz.roadmap.map((step,i)=>(
              <button key={step} onClick={()=>markStep(selectedBiz.id,i)} style={{ padding:"0.2rem 0.6rem", borderRadius:100, fontSize:"0.65rem", border:`1px solid ${i<prog?selectedBiz.color:"rgba(255,255,255,0.07)"}`, background:i<prog?selectedBiz.color+"22":"transparent", color:i<prog?selectedBiz.color:"#444", cursor:"pointer", fontFamily:"inherit" }}>
                {i+1}. {step}
              </button>
            ))}
          </div>
          {(profile?.plan==="pro"||profile?.plan==="business") && (
            <div style={{ padding:"0.4rem 1.2rem", borderBottom:"1px solid rgba(255,255,255,0.04)", display:"flex", gap:"0.4rem", overflowX:"auto", flexShrink:0 }}>
              {selectedBiz.tips.map(t=><div key={t} style={{ background:"rgba(255,255,255,0.03)", borderRadius:5, padding:"0.3rem 0.65rem", fontSize:"0.65rem", color:"#555", whiteSpace:"nowrap", flexShrink:0 }}>💡 {t}</div>)}
            </div>
          )}
          <div style={{ flex:1, overflowY:"auto", padding:"1rem 1.2rem", display:"flex", flexDirection:"column", gap:"0.8rem" }}>
            {messages.map((m,i)=><div key={i} style={C.bubble(m.role)}>{renderText(m.content)}</div>)}
            {chatLoading && <div style={{ color:"#444", fontSize:"0.78rem", fontStyle:"italic" }}>Apex is thinking…</div>}
            <div ref={messagesEnd}/>
          </div>
          <div style={{ display:"flex", gap:"0.6rem", padding:"0.8rem 1.2rem 1rem", borderTop:"1px solid rgba(255,255,255,0.06)", background:"rgba(7,7,15,0.95)", flexShrink:0 }}>
            <input style={{ ...C.input, flex:1, marginBottom:0 }} placeholder={`Ask Apex about ${selectedBiz.title}…`} value={chatInput} onChange={e=>setChatInput(e.target.value)} onKeyDown={e=>e.key==="Enter"&&sendChat()}/>
            <button style={{ ...C.btnOrange, padding:"0.8rem 1.2rem", fontSize:"1rem" }} onClick={sendChat}>↑</button>
          </div>
        </div>
        {toast && <div style={C.toast(toast.type)}>{toast.msg}</div>}
      </div>
    );
  }

  // ── UPGRADE ──
  if (screen==="upgrade") return (
    <div style={C.app}><div style={C.bg}/>
    <div style={C.z}>
      <button style={C.back} onClick={()=>setScreen("dashboard")}>← Dashboard</button>
      <div style={{ minHeight:"88vh", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"1.5rem", textAlign:"center" }}>
        <div style={{ fontSize:"2.5rem", marginBottom:"0.8rem" }}>🔒</div>
        <h2 style={{ fontSize:"clamp(1.5rem,5vw,2.5rem)", fontWeight:400, marginBottom:"0.6rem" }}>Unlock your full potential.</h2>
        <p style={{ color:"#555", maxWidth:380, lineHeight:1.7, marginBottom:"2rem", fontSize:"0.88rem" }}>You're on <strong style={{ color:currentPlan?.color }}>{currentPlan?.name}</strong>. Upgrade for more models, unlimited coaching & powerful tools.</p>
        <div style={{ ...C.grid, width:"100%", maxWidth:680, marginBottom:"1.5rem" }}>
          {PLANS.filter(p=>getPlanIdx(p.id)>getPlanIdx(profile?.plan||"free")).map(p=>(
            <div key={p.id} style={{ background:"#07070F", padding:"1.4rem" }}>
              <div style={{ color:p.color, fontWeight:700, marginBottom:"0.25rem", fontSize:"0.9rem" }}>{p.name}</div>
              <div style={{ fontSize:"1.5rem", fontWeight:700, color:p.color }}>${p.price}<span style={{ fontSize:"0.72rem", color:"#444" }}>/mo</span></div>
              <div style={{ fontSize:"0.68rem", color:"#444", marginBottom:"0.8rem" }}>GHS {p.ghs}</div>
              <div style={{ display:"flex", flexDirection:"column", gap:"0.35rem" }}>
                <button style={{ ...C.btnSm(p.color), padding:"0.55rem" }} onClick={()=>startFreeTrial(p)}>Free Trial</button>
                <button style={{ background:"transparent", border:`1px solid ${p.color}44`, color:p.color, borderRadius:5, padding:"0.45rem", fontSize:"0.7rem", fontFamily:"inherit", cursor:"pointer" }} onClick={()=>handleSubscribe(p)}>Subscribe</button>
              </div>
            </div>
          ))}
        </div>
        <button style={C.btnGhost} onClick={()=>setScreen("dashboard")}>Stay on {currentPlan?.name}</button>
      </div>
    </div>
    {toast && <div style={C.toast(toast.type)}>{toast.msg}</div>}
    </div>
  );

  return null;
}
